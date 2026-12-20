import { useEffect, useState } from 'react'
import { getSchema, type JSONContent } from '@tiptap/core'
import { prosemirrorJSONToYDoc, yDocToProsemirrorJSON } from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate } from 'y-protocols/awareness'
import { baseExtensions } from './editorExtensions'
import { getDocument, saveDocument, type DocumentRecord, type Role } from './documents'
import { errorMessage, getSupabase } from './supabase'
import type { SaveStatus } from './useAutosave'

type StoredContent = JSONContent & { _folioYjs?: string }
type Message = { kind: 'update' | 'state' | 'request' | 'awareness'; data?: string; target?: number }
const remote = Symbol('remote')
const schema = getSchema(baseExtensions())

function encode(bytes: Uint8Array) {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
  return btoa(binary)
}
function decode(value: string) {
  return Uint8Array.from(atob(value), char => char.charCodeAt(0))
}
function snapshot(doc: Y.Doc): StoredContent {
  return { ...yDocToProsemirrorJSON(doc, 'default') as JSONContent, _folioYjs: encode(Y.encodeStateAsUpdate(doc)) }
}

export function useRealtimeCollaboration(initial: DocumentRecord, role: Role, enabled: boolean) {
  const [session, setSession] = useState<{ ydoc: Y.Doc; provider: { awareness: Awareness } } | null>(null)
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [error, setError] = useState('')
  const [connected, setConnected] = useState(false)
  const [modified, setModified] = useState(initial.updated_at)
  const [people, setPeople] = useState<{ id: number; name: string; color: string }[]>([])
  useEffect(() => {
    if (!enabled) return
    const db = getSupabase()
    const doc = new Y.Doc()
    const awareness = new Awareness(doc)
    const canEdit = role !== 'viewer'
    let active = true, joined = false, initialized = false, saving = false, revision = 0
    let version = initial.version
    let timer: ReturnType<typeof setTimeout> | undefined
    const queued: Message[] = []
    const channel = db.channel('folio:' + initial.id, { config: { private: true, broadcast: { self: false, ack: true } } })
    const fail = (message: string) => {
      if (active) { setError(message); setStatus('error') }
    }
    const send = (message: Message) => {
      if (!joined || !canEdit) return
      void channel.send({ type: 'broadcast', event: 'yjs', payload: message }).then(result => {
        if (result !== 'ok') fail('Live update could not be sent. Check your connection.')
      }).catch(e => fail(errorMessage(e)))
    }
    const sendState = (target?: number) => send({ kind: 'state', data: encode(Y.encodeStateAsUpdate(doc)), target })
    const applyMessage = (message: Message) => {
      if (!message || typeof message !== 'object') return
      if (message.target !== undefined && message.target !== doc.clientID) return
      if (message.kind === 'request') {
        if (initialized && canEdit) { sendState(message.target); send({ kind: 'awareness', data: encode(encodeAwarenessUpdate(awareness, [doc.clientID])) }) }
        return
      }
      if (!message.data || typeof message.data !== 'string') return
      try {
        if (message.kind === 'state' && !initialized) {
          Y.applyUpdate(doc, decode(message.data), remote)
          initialized = true
          if (active) setSession({ ydoc: doc, provider: { awareness } })
          queued.splice(0).forEach(applyMessage)
        } else if (!initialized) queued.push(message)
        else if (message.kind === 'update' || message.kind === 'state') Y.applyUpdate(doc, decode(message.data), remote)
        else if (message.kind === 'awareness') applyAwarenessUpdate(awareness, decode(message.data), remote)
      } catch { fail('An invalid live update was received.') }
    }
    async function persist() {
      if (!active || !initialized || !canEdit || saving) return
      saving = true
      const atRevision = revision
      try {
        for (let attempt = 0; attempt < 5; attempt++) {
          const body = snapshot(doc)
          try {
            version = await saveDocument(initial.id, body, version)
            if (!active) return
            setModified(new Date().toISOString())
            if (revision === atRevision) { setStatus('saved'); setError('') }
            sendState()
            break
          } catch (e) {
            const latest = await getDocument(initial.id)
            if (latest.document.version === version || attempt === 4) throw e
            version = latest.document.version
            const state = (latest.document.content as StoredContent)._folioYjs
            if (!state) throw new Error('Document format changed. Reopen the document.')
            Y.applyUpdate(doc, decode(state), remote)
          }
        }
      } catch (e) { fail(errorMessage(e)) }
      finally { saving = false }
      if (active && revision !== atRevision) schedule()
    }
    function schedule() {
      if (!canEdit || !initialized) return
      revision++
      if (active) setStatus('saving')
      clearTimeout(timer)
      timer = setTimeout(() => void persist(), 1000)
    }
    const onUpdate = (update: Uint8Array, origin: unknown) => {
      if (!initialized) return
      if (origin !== remote && canEdit) {
        send({ kind: 'awareness', data: encode(encodeAwarenessUpdate(awareness, [doc.clientID])) })
        send({ kind: 'update', data: encode(update) })
      }
      if (canEdit) schedule()
    }
    doc.on('update', onUpdate)
    awareness.on('update', (_change: unknown, origin: unknown) => {
      if (origin !== remote && initialized && canEdit)
        send({ kind: 'awareness', data: encode(encodeAwarenessUpdate(awareness, [doc.clientID])) })
      if (active) setPeople(Array.from(awareness.getStates()).flatMap(([id, value]) =>
        value.user && typeof value.user.name === 'string' && typeof value.user.color === 'string'
          ? [{ id, name: value.user.name as string, color: value.user.color as string }] : []))
    })
    async function initialize() {
      for (let attempt = 0; attempt < 5 && active; attempt++) {
        const latest = await getDocument(initial.id)
        if (initialized) return
        version = latest.document.version
        const state = (latest.document.content as StoredContent)._folioYjs
        if (state) {
          Y.applyUpdate(doc, decode(state), remote)
          initialized = true
        } else if (canEdit) {
          const seed = prosemirrorJSONToYDoc(schema, latest.document.content, 'default')
          const body = snapshot(seed)
          try {
            version = await saveDocument(initial.id, body, version)
            Y.applyUpdate(doc, Y.encodeStateAsUpdate(seed), remote)
            initialized = true
          } catch (e) {
            const newer = await getDocument(initial.id)
            if (newer.document.version === version) throw e
          } finally { seed.destroy() }
        }
        if (initialized) {
          if (!active) return
          setSession({ ydoc: doc, provider: { awareness } })
          if (canEdit) { sendState(); send({ kind: 'request', target: doc.clientID }) }
          return
        }
        if (!canEdit) return
      }
      if (active) fail('Could not initialize the live document. Reopen it to retry.')
    }
    channel.on('broadcast', { event: 'yjs' }, ({ payload }) => {
      const message = payload as Message
      if (message?.kind === 'request') {
        if (initialized && canEdit) {
          sendState()
          send({ kind: 'awareness', data: encode(encodeAwarenessUpdate(awareness, [doc.clientID])) })
        }
      } else applyMessage(message)
    })
    async function subscribe() {
      const { data, error: authError } = await db.auth.getSession()
      if (authError || !data.session) throw new Error('Sign in again to connect to the live document.')
      const authorization = await db.rpc('folio_realtime_role', { topic: 'folio:' + initial.id })
      if (authorization.error?.code === 'PGRST202') {
        throw new Error('Realtime setup is incomplete. Run 202612200002_realtime_collaboration.sql in the Supabase SQL Editor, then refresh.')
      }
      if (authorization.error) throw authorization.error
      if (!authorization.data) throw new Error('You no longer have access to this live document.')
      await db.realtime.setAuth(data.session.access_token)
      if (!active) return
      channel.subscribe((state) => {
      if (!active) return
      if (state === 'SUBSCRIBED') {
        joined = true; setConnected(true); setError('')
        if (initialized) { if (canEdit) sendState(); return }
        void initialize().catch(e => fail(errorMessage(e)))
      } else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT' || state === 'CLOSED') {
        joined = false; setConnected(false)
        fail('Live connection unavailable. Check your connection and apply the Realtime authorization migration.')
      }
      })
    }
    void subscribe().catch(e => fail(errorMessage(e)))
    return () => {
      active = false; clearTimeout(timer); doc.off('update', onUpdate)
      void db.removeChannel(channel); awareness.destroy(); doc.destroy()
    }
  }, [initial.id, role, enabled])
  return { session, status, error, connected, modified, people }
}
