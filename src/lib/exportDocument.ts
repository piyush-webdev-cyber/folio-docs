import type { JSONContent } from '@tiptap/core'
import { DOMSerializer, type Node as ProseMirrorNode } from '@tiptap/pm/model'

const escapeText = (text: string) => text.replace(/([\\`*_{}\[\]<>#!|])/g, '\\$1')
const fenceFor = (text: string, minimum: number) => '`'.repeat(Math.max(minimum, ...Array.from(text.matchAll(/`+/g), match => match[0].length + 1)))
function wrap(text: string, open: string, close = open) {
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)
  return match && match[2] ? match[1] + open + match[2] + close + match[3] : text
}
function inline(node: JSONContent): string {
  if (node.type === 'hardBreak') return '  \n'
  if (node.type !== 'text') return (node.content ?? []).map(inline).join('')
  const raw = node.text ?? ''
  const marks = node.marks ?? []
  let text = marks.some(mark => mark.type === 'code') ? (() => {
    const fence = fenceFor(raw, 1)
    const pad = /^`|`$|^ | $/.test(raw) ? ' ' : ''
    return fence + pad + raw + pad + fence
  })() : escapeText(raw)
  for (const mark of marks) {
    if (mark.type === 'bold') text = wrap(text, '**')
    else if (mark.type === 'italic') text = wrap(text, '*')
    else if (mark.type === 'strike') text = wrap(text, '~~')
    else if (mark.type === 'underline') text = wrap(text, '<u>', '</u>')
    else if (mark.type === 'link' && typeof mark.attrs?.href === 'string') {
      const href = mark.attrs.href.replace(/[<>\s\\]/g, char => encodeURIComponent(char))
      text = '[' + text + '](<' + href + '>)'
    }
  }
  return text
}
function block(node: JSONContent): string {
  const children = node.content ?? []
  const blocks = () => children.map(block).join('\n\n')
  switch (node.type) {
    case 'doc': return blocks()
    case 'paragraph': return children.map(inline).join('')
      .replace(/^(\s*)([-+])(?=\s)/gm, '$1\\$2')
      .replace(/^(\s*\d+)([.)])(?=\s)/gm, '$1\\$2')
    case 'heading': return '#'.repeat(Math.min(6, Math.max(1, Number(node.attrs?.level) || 1))) + ' ' + children.map(inline).join('')
    case 'horizontalRule': return '---'
    case 'blockquote': return blocks().split('\n').map(line => '> ' + line).join('\n')
    case 'codeBlock': {
      const text = children.map(child => child.text ?? '').join('')
      const fence = fenceFor(text, 3)
      const language = typeof node.attrs?.language === 'string' ? node.attrs.language.replace(/[^\w+-]/g, '') : ''
      return fence + language + '\n' + text + '\n' + fence
    }
    case 'bulletList':
    case 'orderedList': {
      const start = Number(node.attrs?.start) || 1
      return children.map((item, index) => {
        const prefix = node.type === 'orderedList' ? (start + index) + '. ' : '- '
        const content = (item.content ?? []).map(block).join('\n\n').split('\n')
        return prefix + (content.shift() ?? '') + content.map(line => '\n' + (line ? ' '.repeat(prefix.length) + line : '')).join('')
      }).join('\n')
    }
    default: return children.length ? blocks() : inline(node)
  }
}
export function toMarkdown(content: JSONContent) {
  return block(content).trimEnd() + '\n'
}
export function exportFilename(title: string, extension: string) {
  const name = title.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/g, '').slice(0, 180) || 'Document'
  return name + '.' + extension
}
export function downloadMarkdown(content: JSONContent, title: string) {
  const url = URL.createObjectURL(new Blob([toMarkdown(content)], { type: 'text/markdown;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url; link.download = exportFilename(title, 'md')
  document.body.appendChild(link); link.click(); link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function printDocument(doc: ProseMirrorNode, title: string) {
  const page = document.createElement('article')
  page.className = 'folio-print-document'
  page.appendChild(DOMSerializer.fromSchema(doc.type.schema).serializeFragment(doc.content))
  const previousTitle = document.title
  const cleanup = () => { page.remove(); document.title = previousTitle; window.removeEventListener('afterprint', cleanup) }
  document.title = exportFilename(title, 'pdf').replace(/\.pdf$/i, '')
  document.body.appendChild(page)
  window.addEventListener('afterprint', cleanup)
  try { window.print() } catch (error) { cleanup(); throw error }
}
