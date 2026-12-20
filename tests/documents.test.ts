import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, documentText, listDocuments, permanentlyDeleteDocument, saveDocument, wordCount, emptyDocument } from '../src/lib/documents'
import { validateImport } from '../src/lib/importDocument'

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), single: vi.fn(), select: vi.fn(), insert: vi.fn(), from: vi.fn() }))
vi.mock('../src/lib/supabase', () => ({
  getSupabase: () => ({ rpc: mocks.rpc, from: mocks.from }),
}))
beforeEach(() => {
  vi.resetAllMocks()
  mocks.from.mockReturnValue({ insert: mocks.insert })
  mocks.insert.mockReturnValue({ select: mocks.select })
  mocks.select.mockReturnValue({ single: mocks.single })
})
describe('document persistence', () => {
  it('loads only card previews and resolves owner names', async () => {
    const order = vi.fn().mockResolvedValue({ data: [{
      id: 'doc-1', title: 'Notes', owner_id: 'owner-1', is_deleted: false,
      updated_at: '2026-01-01', preview: { type: 'paragraph' },
    }], error: null })
    const select = vi.fn().mockReturnValue({ order })
    mocks.from.mockReturnValue({ select })
    mocks.rpc.mockResolvedValue({ data: [{ document_id: 'doc-1', owner_name: 'Alex' }], error: null })
    const [doc] = await listDocuments()
    expect(select).toHaveBeenCalledWith('id,title,owner_id,is_deleted,updated_at,preview:content->content->0')
    expect(doc.owner_name).toBe('Alex')
    expect(doc).not.toHaveProperty('content')
  })

  it('explains when the permanent deletion migration is missing', async () => {
    mocks.rpc.mockResolvedValue({ error: { code: 'PGRST202' } })
    await expect(permanentlyDeleteDocument('doc-1')).rejects.toThrow('Permanent deletion is not configured')
    expect(mocks.rpc).toHaveBeenCalledWith('permanently_delete_document', { doc_id: 'doc-1' })
  })

  it('creates a document for the authenticated owner with structured content', async () => {
    const row = { id: 'doc-1', title: 'Notes' }
    mocks.single.mockResolvedValue({ data: row, error: null })
    await expect(createDocument('owner-1', ' Notes ')).resolves.toEqual(row)
    expect(mocks.insert).toHaveBeenCalledWith({ owner_id: 'owner-1', title: 'Notes', content: emptyDocument })
  })
  it('passes the expected version to the save RPC and propagates conflicts', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: 4, error: null })
    await expect(saveDocument('doc-1', emptyDocument, 3)).resolves.toBe(4)
    expect(mocks.rpc).toHaveBeenCalledWith('save_document', { doc_id: 'doc-1', body: emptyDocument, expected_version: 3 })
    mocks.rpc.mockResolvedValueOnce({ data: null, error: new Error('Document changed') })
    await expect(saveDocument('doc-1', emptyDocument, 3)).rejects.toThrow('Document changed')
  })
  it('recovers from a legacy RETURNING policy rejection without bypassing RLS', async () => {
    const row = { id: 'doc-1', title: 'Notes' }
    mocks.single.mockResolvedValue({ data: null, error: { code: '42501', message: 'new row violates row-level security policy' } })
    const lookup = { eq: vi.fn(), single: vi.fn().mockResolvedValue({ data: { id: 'doc-1' }, error: null }) }
    lookup.eq.mockReturnValue(lookup)
    const rename = { eq: vi.fn(), select: vi.fn(), single: vi.fn().mockResolvedValue({ data: row, error: null }) }
    rename.eq.mockReturnValue(rename); rename.select.mockReturnValue(rename)
    mocks.from
      .mockReturnValueOnce({ insert: mocks.insert })
      .mockReturnValueOnce({ insert: vi.fn().mockResolvedValue({ error: null }) })
      .mockReturnValueOnce({ select: () => lookup })
      .mockReturnValueOnce({ update: () => rename })
    await expect(createDocument('owner-1', 'Notes')).resolves.toEqual(row)
    expect(rename.eq).toHaveBeenCalledWith('id', 'doc-1')
  })
  it('propagates authorization failures', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: new Error('Access denied') })
    await expect(saveDocument('doc-1', emptyDocument, 0)).rejects.toThrow('Access denied')
  })
})
describe('document utilities', () => {
  it('counts text across paragraphs and handles an empty document', () => {
    const text = documentText({ type: 'doc', content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Hello world' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Again' }] },
    ] })
    expect(wordCount(text)).toBe(3)
    expect(wordCount(documentText(emptyDocument))).toBe(0)
  })
  it('rejects unsupported, oversized and empty imports', () => {
    expect(() => validateImport({ name: 'file.exe', size: 1 })).toThrow('DOCX, TXT, or MD')
    expect(() => validateImport({ name: 'file.md', size: 2097153 })).toThrow('2 MB')
    expect(() => validateImport({ name: 'file.txt', size: 0 })).toThrow('empty')
    expect(() => validateImport({ name: 'file.MD', size: 20 })).not.toThrow()
    expect(() => validateImport({ name: 'file.DOCX', size: 20 })).not.toThrow()
    expect(() => validateImport({ name: 'file.doc', size: 20 })).toThrow()
    expect(() => validateImport({ name: 'file.markdown', size: 20 })).toThrow()
  })
})
