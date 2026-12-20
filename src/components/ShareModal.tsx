import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Copy, Trash2, UserPlus } from 'lucide-react'
import { Avatar, Button, Modal, useToast } from './ui'
import { listCollaborators, removeCollaborator, shareDocument, type Collaborator, type Permission, type Role } from '../lib/documents'
import { parseInviteEmails } from '../lib/inviteEmails'
import { errorMessage } from '../lib/supabase'

export function ShareModal({ id, role, open, onOpenChange }: { id: string; role: Role; open: boolean; onOpenChange: (v: boolean) => void }) {
  const [people, setPeople] = useState<Collaborator[]>([])
  const [emails, setEmails] = useState('')
  const [permission, setPermission] = useState<Permission>('editor')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [remove, setRemove] = useState<Collaborator | null>(null)
  const notify = useToast()
  const load = useCallback(async () => {
    try { setPeople(await listCollaborators(id)) } catch (e) { setError(errorMessage(e)) }
  }, [id])
  useEffect(() => { if (open) { setError(''); setPeople([]); void load() } }, [open, load])
  async function invite(event: FormEvent) {
    event.preventDefault()
    const parsed = parseInviteEmails(emails)
    if (!parsed.emails.length) { setError('Enter at least one email address.'); return }
    if (parsed.invalid.length) { setError('Check these email addresses: ' + parsed.invalid.join(', ')); return }
    setBusy(true); setError('')
    const failed: string[] = []
    const messages: string[] = []
    try {
      for (const address of parsed.emails) {
        try { await shareDocument(id, address, permission) }
        catch (e) { failed.push(address); messages.push(address + ' — ' + errorMessage(e)) }
      }
      setEmails(failed.join('\n'))
      await load()
      const invited = parsed.emails.length - failed.length
      if (invited) notify(invited === 1 ? 'Access updated' : 'Access updated for ' + invited + ' people')
      if (failed.length) setError(messages.join('\n'))
    } finally { setBusy(false) }
  }
  async function change(person: Collaborator, level: Permission) {
    try { await shareDocument(id, person.email, level); await load(); notify('Permission updated') }
    catch (e) { setError(errorMessage(e)) }
  }
  async function revoke() {
    if (!remove) return
    try { await removeCollaborator(id, remove.user_id); setRemove(null); await load(); notify('Access removed') }
    catch (e) { setError(errorMessage(e)) }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(window.location.href); notify('Document link copied') }
    catch { setError('Could not copy the link. Copy it from your address bar.') }
  }
  return <><Modal title="Share document" description="Manage access to this document." open={open} onOpenChange={onOpenChange}>
    {role === 'owner' && <form className="share-form" onSubmit={invite}>
      <label className="share-email-label">Email addresses
        <textarea aria-label="Email addresses" placeholder="alex@example.com, sam@example.com" value={emails}
          onChange={e => setEmails(e.target.value)} disabled={busy} required rows={2} />
        <small>Separate registered users’ emails with commas or new lines.</small>
      </label>
      <div className="share-form-actions">
        <select aria-label="Permission" value={permission} disabled={busy} onChange={e => setPermission(e.target.value as Permission)}><option value="editor">Editor</option><option value="viewer">Viewer</option></select>
        <Button type="submit" disabled={busy}><UserPlus size={16}/> {busy ? 'Inviting…' : 'Invite'}</Button>
      </div>
    </form>}
    <h3 className="share-heading">People with access</h3>
    <div className="people-list">{people.length === 0 && <p className="muted">No collaborators yet.</p>}{people.map(person =>
      <div className="person-row" key={person.user_id}><Avatar name={person.full_name || person.email}/><div className="person-details"><strong>{person.full_name || person.email}</strong>{person.full_name && <small>{person.email}</small>}</div>
        {role === 'owner' ? <><select aria-label={'Permission for ' + person.email} value={person.permission} onChange={e => void change(person, e.target.value as Permission)}><option value="editor">Editor</option><option value="viewer">Viewer</option></select><button className="icon-button" aria-label={'Remove ' + person.email} onClick={() => setRemove(person)}><Trash2 size={16}/></button></> : <span className="muted">{person.permission}</span>}
      </div>)}</div>
    {error && <p className="error-text" role="alert">{error}</p>}
    <div className="modal-actions">{people.some(person => person.permission === 'viewer' || person.permission === 'editor') &&
      <Button variant="secondary" onClick={() => void copy()}><Copy size={16}/> Copy link</Button>}
      <Button onClick={() => onOpenChange(false)}>Done</Button></div>
  </Modal>
  <Modal title="Remove access?" description={'Remove ' + (remove?.email ?? 'this collaborator') + ' from the document?'} open={!!remove} onOpenChange={v => { if (!v) setRemove(null) }}>
    <div className="modal-actions"><Button variant="secondary" onClick={() => setRemove(null)}>Cancel</Button><Button variant="danger" onClick={() => void revoke()}>Remove</Button></div>
  </Modal></>
}
