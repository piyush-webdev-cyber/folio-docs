import { Extension } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { ySyncPluginKey } from '@tiptap/y-tiptap'
import type { Doc, Transaction } from 'yjs'
import type { Awareness } from 'y-protocols/awareness'
import { safeColor } from './collaboratorCaret'

type Change = { from: number; to: number; deleted: boolean; expires: number; color?: string }
const highlightKey = new PluginKey<Change[]>('remoteChangeHighlight')
const duration = 5000

export function changedRange(before: ProseMirrorNode, after: ProseMirrorNode) {
  const from = before.content.findDiffStart(after.content)
  if (from === null) return null
  const end = before.content.findDiffEnd(after.content)
  if (!end) return null
  // Repeated text can make the common prefix and suffix overlap.
  const overlap = Math.max(0, from - Math.min(end.a, end.b))
  const to = end.b + overlap
  return { from, to: Math.max(from, to), deleted: to <= from && end.a + overlap > from }
}

export function remoteAuthorColor(transaction: Transaction, awareness: Awareness | null) {
  if (transaction.local || !awareness) return undefined
  const authors = Array.from(transaction.afterState).filter(([id, clock]) => clock > (transaction.beforeState.get(id) ?? 0))
  if (authors.length !== 1) return undefined
  const color: unknown = awareness.getStates().get(authors[0][0])?.user?.color
  return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? safeColor(color) : undefined
}

export const RemoteChangeHighlight = Extension.create<{ document: Doc | null; awareness: Awareness | null }>({
  name: 'remoteChangeHighlight',
  addOptions: () => ({ document: null, awareness: null }),
  addProseMirrorPlugins() {
    const thisOptions = this.options
    let armed = false
    let incomingColor: string | undefined
    return [new Plugin<Change[]>({
      key: highlightKey,
      state: {
        init: () => [],
        apply(tr, previous) {
          const now = Date.now()
          const changes = previous.filter(change => change.expires > now).flatMap(change => {
            if (!tr.docChanged) return [change]
            const from = tr.mapping.map(change.from, 1)
            const to = tr.mapping.map(change.to, -1)
            return change.deleted ? [{ ...change, from, to: from }] : to > from ? [{ ...change, from, to }] : []
          })
          const sync = tr.getMeta(ySyncPluginKey) as { isChangeOrigin?: boolean; isUndoRedoOperation?: boolean } | undefined
          if (armed && tr.docChanged && sync?.isChangeOrigin && !sync.isUndoRedoOperation) {
            const range = changedRange(tr.before, tr.doc)
            if (range) changes.push({ ...range, color: incomingColor, expires: now + duration })
          }
          return changes.slice(-100)
        },
      },
      props: {
        decorations(state) {
          const changes = highlightKey.getState(state) ?? []
          return DecorationSet.create(state.doc, changes.flatMap(change => {
            if (change.deleted) return [Decoration.widget(change.from, () => {
              const marker = document.createElement('span')
              marker.className = 'remote-deletion-marker'
              marker.textContent = '−'
              marker.title = 'Recent collaborator deletion'
              marker.setAttribute('aria-label', 'Recent collaborator deletion')
              marker.contentEditable = 'false'
              return marker
            }, { side: -1 })]
            return change.to > change.from ? [Decoration.inline(change.from, change.to, {
              class: 'remote-change-highlight', ...(change.color ? { style: '--remote-color: ' + change.color } : {}),
            })] : []
          }))
        },
      },
      view(view) {
        const doc = thisOptions.document
        const beforeObservers = (transaction: Transaction) => { incomingColor = remoteAuthorColor(transaction, thisOptions.awareness) }
        const afterTransaction = () => { incomingColor = undefined }
        doc?.on('beforeObserverCalls', beforeObservers)
        doc?.on('afterTransaction', afterTransaction)
        queueMicrotask(() => { if (!view.isDestroyed) armed = true })
        let timer: ReturnType<typeof setTimeout> | undefined
        const schedule = () => {
          clearTimeout(timer)
          const changes = highlightKey.getState(view.state) ?? []
          if (changes.length) timer = setTimeout(() => {
            if (!view.isDestroyed) view.dispatch(view.state.tr.setMeta(highlightKey, 'expire'))
          }, Math.max(0, Math.min(...changes.map(change => change.expires)) - Date.now()))
        }
        return { update: schedule, destroy: () => {
          clearTimeout(timer)
          doc?.off('beforeObserverCalls', beforeObservers)
          doc?.off('afterTransaction', afterTransaction)
        } }
      },
    })]
  },
})
