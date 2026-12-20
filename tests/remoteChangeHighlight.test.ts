import { describe, expect, it } from 'vitest'
import { getSchema } from '@tiptap/core'
import { baseExtensions } from '../src/lib/editorExtensions'
import { changedRange, remoteAuthorColor } from '../src/lib/remoteChangeHighlight'
import * as Y from 'yjs'
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate } from 'y-protocols/awareness'

const schema = getSchema(baseExtensions())
const doc = (text: string) => schema.nodeFromJSON({ type: 'doc', content: [{ type: 'paragraph',
  content: text ? [{ type: 'text', text }] : [] }] })

describe('collaborator change ranges', () => {
  it('uses the remote author’s presence color for incoming content', () => {
    const author = new Y.Doc(), receiver = new Y.Doc()
    const authorPresence = new Awareness(author), receiverPresence = new Awareness(receiver)
    authorPresence.setLocalStateField('user', { color: '#0f766e' })
    applyAwarenessUpdate(receiverPresence, encodeAwarenessUpdate(authorPresence, [author.clientID]), 'remote')
    let color: string | undefined
    receiver.on('beforeObserverCalls', transaction => { color = remoteAuthorColor(transaction, receiverPresence) })
    author.getText('body').insert(0, 'New text')
    Y.applyUpdate(receiver, Y.encodeStateAsUpdate(author))
    expect(color).toBe('#0f766e')
    authorPresence.destroy(); receiverPresence.destroy(); author.destroy(); receiver.destroy()
  })
  it('finds inserted text including repeated characters', () => {
    expect(changedRange(doc('Hello'), doc('Hello!'))).toEqual({ from: 6, to: 7, deleted: false })
    expect(changedRange(doc('aaa'), doc('aaaa'))).toEqual({ from: 4, to: 5, deleted: false })
  })
  it('marks deletions and ignores unchanged content', () => {
    expect(changedRange(doc('Hello!'), doc('Hello'))).toEqual({ from: 6, to: 6, deleted: true })
    expect(changedRange(doc('Hello'), doc('Hello'))).toBeNull()
  })
})
