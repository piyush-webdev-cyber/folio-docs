import 'dotenv/config'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { HocuspocusProvider } from '@hocuspocus/provider'
import * as Y from 'yjs'

const url = process.env.SUPABASE_URL ?? ''
const key = process.env.SUPABASE_ANON_KEY ?? ''
const service = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
const socket = process.env.COLLAB_TEST_URL ?? 'ws://localhost:1234'
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(url) || !/^ws:\/\/(localhost|127\.0\.0\.1):\d+$/.test(socket) || !key || !service)
  throw new Error('This test requires local Supabase and a local collaboration server.')
const auth = { persistSession: false, autoRefreshToken: false }
const admin = createClient(url, service, { auth })
const ids: string[] = []
const providers: HocuspocusProvider[] = []
const docs: Y.Doc[] = []
let documentId = ''
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
async function until(check: () => boolean, label: string) {
  for (let i = 0; i < 150; i++) { if (check()) return; await sleep(100) }
  throw new Error('Timed out waiting for ' + label)
}
try {
  const users = []
  for (const role of ['owner', 'editor', 'viewer']) {
    const email = role + '-' + randomUUID() + '@example.test'
    const password = randomUUID() + 'Aa1!'
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true })
    if (created.error || !created.data.user) throw created.error ?? new Error('User creation failed')
    ids.push(created.data.user.id)
    const client = createClient(url, key, { auth })
    const signedIn = await client.auth.signInWithPassword({ email, password })
    if (signedIn.error || !signedIn.data.session) throw signedIn.error ?? new Error('Login failed')
    users.push({ client, token: signedIn.data.session.access_token, id: created.data.user.id, email })
  }
  const [owner, editor, viewer] = users
  const created = await owner.client.from('documents').insert({ owner_id: owner.id, title: 'Collaboration smoke test',
    content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Start' }] }] } }).select('id').single()
  if (created.error) throw created.error
  documentId = created.data.id
  for (const [person, role] of [[editor, 'editor'], [viewer, 'viewer']] as const) {
    const result = await owner.client.rpc('share_document', { doc_id: documentId, invite_email: person.email, access_level: role })
    if (result.error) throw result.error
  }
  const denied = await viewer.client.rpc('save_document', { doc_id: documentId, body: { type: 'doc' }, expected_version: 0 })
  assert.equal(denied.error?.code, '42501')
  const synced = [false, false, false]
  users.forEach((user, index) => {
    const doc = new Y.Doc()
    docs.push(doc)
    providers.push(new HocuspocusProvider({ url: socket, name: documentId, document: doc, token: user.token,
      onSynced: ({ state }) => { synced[index] = state } }))
  })
  await until(() => synced.every(Boolean), 'all clients to sync')
  const paragraph = docs[0].getXmlFragment('default').get(0)
  assert.ok(paragraph instanceof Y.XmlElement)
  const text = paragraph.get(0)
  assert.ok(text instanceof Y.XmlText)
  text.insert(text.length, ' together')
  await until(() => docs[1].getXmlFragment('default').toString().includes('together') &&
    docs[2].getXmlFragment('default').toString().includes('together'), 'remote updates')
  const editorParagraph = docs[1].getXmlFragment('default').get(0)
  assert.ok(editorParagraph instanceof Y.XmlElement)
  const editorText = editorParagraph.get(0)
  assert.ok(editorText instanceof Y.XmlText)
  editorText.insert(0, 'Editors: ')
  await until(() => docs[0].getXmlFragment('default').toString().includes('Editors:'), 'editor update')
  await sleep(4000)
  const saved = await owner.client.from('documents').select('content,collaboration_enabled').eq('id', documentId).single()
  if (saved.error) throw saved.error
  assert.equal(saved.data.collaboration_enabled, true)
  assert.ok(JSON.stringify(saved.data.content).includes('together'))
  assert.ok(JSON.stringify(saved.data.content).includes('Editors:'))
  console.log('Collaboration, persistence, and viewer authorization passed.')
} finally {
  providers.forEach(provider => provider.destroy())
  docs.forEach(doc => doc.destroy())
  if (documentId) await admin.from('documents').delete().eq('id', documentId)
  for (const id of ids) await admin.auth.admin.deleteUser(id)
}
