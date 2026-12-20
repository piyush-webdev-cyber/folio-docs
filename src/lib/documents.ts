import type { JSONContent } from '@tiptap/core'
import { z } from 'zod'
import { getSupabase } from './supabase'

export type Permission = 'viewer' | 'editor'
export type Role = Permission | 'owner'
export interface DocumentRecord {
  id: string
  title: string
  content: JSONContent
  owner_id: string
  is_deleted: boolean
  version: number
  collaboration_enabled: boolean
  created_at: string
  updated_at: string
  owner_name?: string
}
export type DocumentSummary = Pick<DocumentRecord, 'id' | 'title' | 'owner_id' | 'is_deleted' | 'updated_at' | 'owner_name'> & {
  preview: JSONContent | null
}
export interface Collaborator {
  user_id: string
  email: string
  full_name: string | null
  permission: Permission
}
export const emptyDocument: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] }
export const titleSchema = z.string().trim().min(1).max(200)
export const emailSchema = z.email()
const fields = 'id,title,content,owner_id,is_deleted,version,collaboration_enabled,created_at,updated_at'
export async function listDocuments(): Promise<DocumentSummary[]> {
  const db = getSupabase()
  const [{ data, error }, owners] = await Promise.all([
    db.from('documents').select('id,title,owner_id,is_deleted,updated_at,preview:content->content->0').order('updated_at', { ascending: false }),
    db.rpc('document_owner_names'),
  ])
  if (error) throw error
  if (owners.error) throw owners.error
  const names = new Map<string, string>((owners.data ?? []).map((o: { document_id: string; owner_name: string }) => [o.document_id, o.owner_name]))
  return ((data ?? []) as DocumentSummary[]).map(doc => ({ ...doc, owner_name: names.get(doc.id) }))
}
export async function createDocument(ownerId: string, title = 'Untitled document', content: JSONContent = emptyDocument) {
  const validatedTitle = titleSchema.parse(title)
  const { data, error } = await getSupabase().from('documents')
    .insert({ owner_id: ownerId, title: validatedTitle, content }).select(fields).single()
  if (error) {
    // Older installations may reject RETURNING because their read policy
    // looks up the new row through a stable function.
    if (error.code !== '42501' || !error.message.includes('row-level security')) throw error
    const temporaryTitle = 'Folio draft ' + crypto.randomUUID()
    const db = getSupabase()
    const inserted = await db.from('documents').insert({ owner_id: ownerId, title: temporaryTitle, content })
    if (inserted.error) throw inserted.error
    const found = await db.from('documents').select('id').eq('owner_id', ownerId).eq('title', temporaryTitle).single()
    if (found.error) throw found.error
    const renamed = await db.from('documents').update({ title: validatedTitle }).eq('id', found.data.id).select(fields).single()
    if (renamed.error) throw renamed.error
    return renamed.data as DocumentRecord
  }
  return data as DocumentRecord
}
export async function getDocument(id: string) {
  const db = getSupabase()
  const [{ data, error }, role] = await Promise.all([
    db.from('documents').select(fields).eq('id', id).single(),
    db.rpc('document_role', { doc_id: id }),
  ])
  if (error) throw error
  if (role.error) throw role.error
  if (!role.data) throw new Error('Document access denied.')
  return { document: data as DocumentRecord, role: role.data as Role }
}
export async function renameDocument(id: string, title: string) {
  const { error } = await getSupabase().from('documents').update({ title: titleSchema.parse(title) }).eq('id', id).select('id').single()
  if (error) throw error
}
export async function setDeleted(id: string, deleted: boolean) {
  const { error } = await getSupabase().rpc('set_document_deleted', { doc_id: id, deleted })
  if (error) throw error
}
export async function permanentlyDeleteDocument(id: string) {
  const { error } = await getSupabase().rpc('permanently_delete_document', { doc_id: id })
  if (error?.code === 'PGRST202') {
    throw new Error('Permanent deletion is not configured yet. Run the permanent delete migration in Supabase SQL Editor, then try again.')
  }
  if (error) throw error
}
export async function saveDocument(id: string, content: JSONContent, version: number) {
  const { data, error } = await getSupabase().rpc('save_document', { doc_id: id, body: content, expected_version: version })
  if (error) throw error
  return Number(data)
}
export async function listCollaborators(id: string): Promise<Collaborator[]> {
  const { data, error } = await getSupabase().rpc('list_document_collaborators', { doc_id: id })
  if (error) throw error
  return data as Collaborator[]
}
export async function shareDocument(id: string, email: string, permission: Permission) {
  const { error } = await getSupabase().rpc('share_document', { doc_id: id, invite_email: emailSchema.parse(email), access_level: permission })
  if (error) throw error
}
export async function removeCollaborator(id: string, userId: string) {
  const { error } = await getSupabase().rpc('remove_document_collaborator', { doc_id: id, target_id: userId })
  if (error) throw error
}
export function documentText(content: JSONContent): string {
  if (content.type === 'text') return content.text ?? ''
  return (content.content ?? []).map(documentText).join(content.type === 'doc' ? '\n' : '')
}
export function wordCount(text: string) {
  return text.trim() ? text.trim().split(/\s+/u).length : 0
}
export function initials(name: string) {
  return name.trim().split(/[\s@.]+/u).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase()).join('') || 'U'
}
export function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value))
}
