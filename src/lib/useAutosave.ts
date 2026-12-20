import { useCallback, useEffect, useRef, useState } from 'react'
import { useBlocker } from 'react-router-dom'
import type { JSONContent } from '@tiptap/core'
import { saveDocument } from './documents'
import { errorMessage } from './supabase'

export type SaveStatus = 'saved' | 'saving' | 'error'
const SAVE_DEBOUNCE_MS = 1000
export function useAutosave(id: string, initialVersion: number, enabled: boolean) {
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [error, setError] = useState('')
  const version = useRef(initialVersion)
  const pending = useRef<JSONContent | null>(null)
  const running = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const dirty = useRef(false)
  const lastChange = useRef(0)
  const flush = useCallback(async (): Promise<void> => {
    if (!enabled || running.current || !pending.current) return
    running.current = true
    let saved = false
    setStatus('saving')
    try {
      const body = pending.current
      pending.current = null
      try { version.current = await saveDocument(id, body, version.current); saved = true }
      catch (e) { if (!pending.current) pending.current = body; throw e }
      setError('')
      if (!pending.current) {
        dirty.current = false
        setStatus('saved')
      }
    } catch (e) { setError(errorMessage(e)); setStatus('error') }
    finally { running.current = false }
    if (saved && pending.current) {
      clearTimeout(timer.current)
      timer.current = setTimeout(() => void flush(), Math.max(0, SAVE_DEBOUNCE_MS - (Date.now() - lastChange.current)))
    }
  }, [id, enabled])
  const change = useCallback((body: JSONContent) => {
    if (!enabled) return
    pending.current = body; dirty.current = true; setStatus('saving')
    lastChange.current = Date.now()
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), SAVE_DEBOUNCE_MS)
  }, [enabled, flush])
  useEffect(() => () => clearTimeout(timer.current), [])
  return { status, error, change, retry: flush }
}
export function useUnsavedGuard(unsaved: boolean) {
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (unsaved) { event.preventDefault(); event.returnValue = '' }
    }
    window.addEventListener('beforeunload', beforeUnload)
    return () => window.removeEventListener('beforeunload', beforeUnload)
  }, [unsaved])
  const blocker = useBlocker(() => unsaved)
  useEffect(() => {
    if (blocker.state === 'blocked') {
      if (window.confirm('Your latest changes have not been saved. Leave this document?')) blocker.proceed()
      else blocker.reset()
    }
  }, [blocker])
}
