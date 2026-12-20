import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import mammoth from 'mammoth'
import { isUnsupportedMime } from '../src/lib/importDocument'

describe('Word import conversion', () => {
  it('recognizes MIME rejection without hiding other storage failures', () => {
    expect(isUnsupportedMime({ message: 'mime type application/vnd.openxmlformats-officedocument.wordprocessingml.document is not supported' })).toBe(true)
    expect(isUnsupportedMime({ message: 'new row violates row-level security policy' })).toBe(false)
    expect(isUnsupportedMime({ message: 'Payload too large' })).toBe(false)
  })
  it('converts a Word document into editable formatted text', async () => {
    const buffer = readFileSync(new URL('./fixtures/example.docx', import.meta.url))
    const result = await mammoth.convertToHtml({ buffer })
    expect(result.value).toContain('<strong>Editable Word text</strong>')
  })
})
