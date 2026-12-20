import { generateJSON } from '@tiptap/core'
import { marked } from 'marked'
import { baseExtensions } from './editorExtensions'
import { getSupabase } from './supabase'
import { createDocument } from './documents'

export function validateImport(file: Pick<File, 'name' | 'size'>) {
  if (!/\.(docx|txt|md)$/i.test(file.name)) throw new Error('Choose a DOCX, TXT, or MD file.')
  if (file.size > 2 * 1024 * 1024) throw new Error('Files must be 2 MB or smaller.')
  if (!file.size) throw new Error('The selected file is empty.')
}
const docxType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
export async function convertWordDocument(arrayBuffer: ArrayBuffer) {
  const { default: mammoth } = await import('mammoth')
  try {
    const result = await mammoth.convertToHtml({ arrayBuffer }, {
      externalFileAccess: false,
      convertImage: mammoth.images.imgElement(async () => ({ src: '' })),
    })
    return result.value
  } catch {
    throw new Error('Could not read this DOCX file. Check that it is a valid, unencrypted Word document.')
  }
}
function cleanImportHtml(html: string) {
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  parsed.querySelectorAll('script,style,iframe,object,embed,img,svg,video,audio,link,meta').forEach(element => element.remove())
  for (const element of parsed.body.querySelectorAll('*')) {
    for (const attribute of Array.from(element.attributes)) {
      if (attribute.name === 'href' && element.tagName === 'A') {
        const href = attribute.value.trim()
        if (/^(https?:|mailto:)/i.test(href)) continue
      }
      if (attribute.name === 'start' && element.tagName === 'OL' && /^\d+$/.test(attribute.value)) continue
      element.removeAttribute(attribute.name)
    }
  }
  return parsed.body.innerHTML
}
export function isUnsupportedMime(error: { message?: string }) {
  return /mime type.*(?:not supported|not allowed|unsupported)/i.test(error.message ?? '')
}
function escapeHtml(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
export async function importDocument(file: File, userId: string) {
  validateImport(file)
  const extension = file.name.split('.').pop()!.toLowerCase()
  let html: string
  if (extension === 'docx') html = await convertWordDocument(await file.arrayBuffer())
  else {
    const text = await file.text()
    html = extension === 'md' ? await marked.parse(text) : text.split(/\r?\n/).map(line => '<p>' + escapeHtml(line) + '</p>').join('')
  }
  const content = generateJSON(cleanImportHtml(html), baseExtensions())
  const path = userId + '/' + crypto.randomUUID() + '.' + extension
  const contentType = extension === 'docx' ? docxType : extension === 'md' ? 'text/markdown' : 'text/plain'
  const storage = getSupabase().storage.from('document-imports')
  const { error } = await storage.upload(path, file, { contentType })
  if (error) {
    // Older buckets may lack the DOCX MIME type. The editable content can still
    // be saved without retaining the original Word file.
    if (extension === 'docx' && isUnsupportedMime(error)) {
      const document = await createDocument(userId, file.name.replace(/\.[^.]+$/, '').slice(0, 200) || 'Imported document', content)
      return { document, originalStored: false }
    }
    throw error
  }
  try {
    const document = await createDocument(userId, file.name.replace(/\.[^.]+$/, '').slice(0, 200) || 'Imported document', content)
    return { document, originalStored: true }
  } catch (e) {
    await storage.remove([path])
    throw e
  }
}
