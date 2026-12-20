import { describe, expect, it } from 'vitest'
import { getSchema } from '@tiptap/core'
import { prosemirrorJSONToYDoc, yDocToProsemirrorJSON } from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import { baseExtensions } from '../src/lib/editorExtensions'

describe('collaboration serialization', () => {
  it('preserves font family, size and color in collaborative snapshots', () => {
    const schema = getSchema(baseExtensions())
    const seed = prosemirrorJSONToYDoc(schema, {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{
        type: 'text', text: 'Styled text',
        marks: [{ type: 'textStyle', attrs: { fontFamily: 'Georgia', fontSize: '18pt', color: '#4f46c7' } }],
      }] }],
    }, 'default')
    const restored = yDocToProsemirrorJSON(seed, 'default')
    const text = JSON.stringify(restored)
    expect(text).toContain('Georgia')
    expect(text).toContain('18pt')
    expect(text).toContain('#4f46c7')
    expect(() => schema.nodeFromJSON(restored).check()).not.toThrow()
    seed.destroy()
  })
  it('merges concurrent edits and preserves formatting through a Yjs round trip', () => {
    const schema = getSchema(baseExtensions())
    const seed = prosemirrorJSONToYDoc(schema, {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello', marks: [{ type: 'bold' }] }] }],
    }, 'default')
    const other = new Y.Doc()
    Y.applyUpdate(other, Y.encodeStateAsUpdate(seed))
    const first = seed.getXmlFragment('default').get(0) as Y.XmlElement
    const second = other.getXmlFragment('default').get(0) as Y.XmlElement
    ;(first.get(0) as Y.XmlText).insert(0, 'A ')
    ;(second.get(0) as Y.XmlText).insert(5, ' B')
    Y.applyUpdate(seed, Y.encodeStateAsUpdate(other))
    Y.applyUpdate(other, Y.encodeStateAsUpdate(seed))
    const json = yDocToProsemirrorJSON(seed, 'default')
    expect(json).toEqual(yDocToProsemirrorJSON(other, 'default'))
    expect(schema.nodeFromJSON(json).textContent).toBe('A Hello B')
    expect(JSON.stringify(json)).toContain('bold')
    expect(() => schema.nodeFromJSON(json).check()).not.toThrow()
    seed.destroy(); other.destroy()
  })
})
