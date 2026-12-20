import 'dotenv/config'
import { Server } from '@hocuspocus/server'
import { createClient } from '@supabase/supabase-js'
import { getSchema } from '@tiptap/core'
import { prosemirrorJSONToYDoc, yDocToProsemirrorJSON } from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { baseExtensions } from '../src/lib/editorExtensions'

const config = z.object({
  SUPABASE_URL: z.url(), SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  PORT: z.coerce.number().int().positive().default(1234),
}).parse(process.env)
const admin = createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const schema = getSchema(baseExtensions())
const uuid = z.uuid()
type Context = { token: string; role: 'owner' | 'editor' | 'viewer' }
async function access(id: string, token: string): Promise<Context['role']> {
  if (!uuid.safeParse(id).success || !token) throw new Error('Unauthorized')
  const client = createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: 'Bearer ' + token } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: role, error } = await client.rpc('active_document_role', { doc_id: id })
  if (error || !['owner', 'editor', 'viewer'].includes(role)) throw new Error('Access denied')
  return role as Context['role']
}

const server = new Server<Context>({
  port: config.PORT,
  debounce: 1000,
  maxDebounce: 3000,
  async onAuthenticate({ documentName, token, connectionConfig }) {
    const role = await access(documentName, token)
    connectionConfig.readOnly = role === 'viewer'
    return { token, role }
  },
  async connected({ documentName, context, connection }) {
    let checking = false
    const timer = setInterval(() => {
      if (checking) return
      checking = true
      void access(documentName, context.token).then(role => {
        if (role !== context.role) connection.close()
      }).catch(() => connection.close()).finally(() => { checking = false })
    }, 5000)
    timer.unref()
    connection.onClose(() => clearInterval(timer))
  },
  async beforeHandleMessage({ documentName, context }) {
    // Recheck access for active connections when sharing changes or tokens expire.
    if (await access(documentName, context.token) !== context.role) throw new Error('Access changed. Reconnect.')
  },
  async onLoadDocument({ documentName, document }) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const { data, error } = await admin.from('documents').select('content,y_state,version,is_deleted').eq('id', documentName).single()
      if (error || data.is_deleted) throw new Error('Document unavailable')
      if (data.y_state) { Y.applyUpdate(document, Buffer.from(data.y_state, 'base64')); return }
      const seed = prosemirrorJSONToYDoc(schema, data.content, 'default')
      const state = Buffer.from(Y.encodeStateAsUpdate(seed)).toString('base64')
      seed.destroy()
      // Claim the document atomically so standalone saves cannot race initialization.
      const claim = await admin.from('documents').update({ y_state: state }).eq('id', documentName)
        .eq('version', data.version).is('y_state', null).eq('is_deleted', false).select('id').maybeSingle()
      if (claim.error) throw claim.error
      if (claim.data) { Y.applyUpdate(document, Buffer.from(state, 'base64')); return }
    }
    throw new Error('Document changed during initialization. Retry.')
  },
  async onStoreDocument({ documentName, document }) {
    try {
      const state = Y.encodeStateAsUpdate(document)
      const content = yDocToProsemirrorJSON(document, 'default')
      schema.nodeFromJSON(content).check()
      if (Buffer.byteLength(JSON.stringify(content)) > 5000000) throw new Error('Document too large')
      const digest = createHash('sha256').update(state).digest('hex')
      const { data, error } = await admin.rpc('store_collaborative_document', {
        doc_id: documentName, body: content, state: Buffer.from(state).toString('base64'),
      })
      if (error) throw error
      document.broadcastStateless(JSON.stringify({ type: 'persisted', digest, updatedAt: data }))
    } catch (error) {
      document.broadcastStateless(JSON.stringify({ type: 'save-error' }))
      throw error
    }
  },
})
void server.listen()
