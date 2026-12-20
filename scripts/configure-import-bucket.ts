import 'dotenv/config'
import { createClient } from '@supabase/supabase-js'

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !serviceKey) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the server environment.')
if (process.env.VITE_SUPABASE_URL && new URL(url).origin !== new URL(process.env.VITE_SUPABASE_URL).origin)
  throw new Error('Server and frontend Supabase projects differ. Check the environment configuration.')

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
const bucketName = 'document-imports'
const docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const { data: bucket, error: readError } = await admin.storage.getBucket(bucketName)
if (readError || !bucket) throw readError ?? new Error('Import bucket not found.')
if (bucket.public) throw new Error('Import bucket must be private. No changes were made.')
if (!bucket.allowed_mime_types || bucket.allowed_mime_types.includes(docx)) {
  console.log('DOCX uploads are already allowed.')
} else {
  const { error } = await admin.storage.updateBucket(bucketName, {
    public: false,
    fileSizeLimit: bucket.file_size_limit ?? undefined,
    allowedMimeTypes: [...new Set([...bucket.allowed_mime_types, 'text/plain', 'text/markdown', docx])],
  })
  if (error) throw error
  const verified = await admin.storage.getBucket(bucketName)
  if (verified.error || !verified.data?.allowed_mime_types?.includes(docx)) throw new Error('Could not verify the updated MIME types.')
  console.log('DOCX MIME type added to the private import bucket and verified.')
}
