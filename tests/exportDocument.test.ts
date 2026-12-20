import { describe, expect, it } from 'vitest'
import { marked } from 'marked'
import { exportFilename, toMarkdown } from '../src/lib/exportDocument'

const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] })

describe('document export', () => {
  it('exports headings, formatting, links, lists and quotes as Markdown', () => {
    const markdown = toMarkdown({ type: 'doc', content: [
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Notes' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Important', marks: [{ type: 'bold' }] },
        { type: 'text', text: ' link', marks: [{ type: 'link', attrs: { href: 'https://example.com' } }] }] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph('First')] },
        { type: 'listItem', content: [paragraph('Second')] }] },
      { type: 'blockquote', content: [paragraph('Quoted')] },
    ] })
    expect(markdown).toContain('## Notes')
    expect(markdown).toContain('**Important**')
    expect(markdown).toContain('- First\n- Second')
    expect(markdown).toContain('> Quoted')
    const html = marked.parse(markdown) as string
    expect(html).toContain('<strong>Important</strong>')
    expect(html).toContain('href="https://example.com"')
    expect(html).toContain('<ul>')
  })
  it('escapes literal Markdown and preserves code fences', () => {
    const markdown = toMarkdown({ type: 'doc', content: [paragraph('- literal *text*'),
      { type: 'codeBlock', content: [{ type: 'text', text: '```\nexample' }] }] })
    expect(markdown).toContain('\\- literal \\*text\\*')
    expect(markdown).toContain('````\n```\nexample\n````')
  })
  it('uses a safe download filename', () => {
    expect(exportFilename('Plan / Draft: 1', 'md')).toBe('Plan - Draft- 1.md')
    expect(exportFilename('  ', 'pdf')).toBe('Document.pdf')
  })
})
