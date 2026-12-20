import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Files, UsersRound, Trash2, Search, MoreHorizontal, Pencil, FileText, Upload, Menu, RotateCcw, ArrowUpRight, LayoutGrid } from 'lucide-react'
import type { Session } from '@supabase/supabase-js'
import { AccountMenu } from '../components/AccountMenu'
import { PaperArtwork } from '../components/Artwork'
import { Avatar, Button, Dropdown, Logo, Modal, useToast } from '../components/ui'
import { userName } from '../lib/auth'
import { createDocument, documentText, formatDate, listDocuments, permanentlyDeleteDocument, renameDocument, setDeleted, titleSchema, type DocumentSummary } from '../lib/documents'
import { errorMessage } from '../lib/supabase'

type Section = 'mine' | 'shared' | 'trash'
const sections = [
  { id: 'mine' as const, label: 'My documents', icon: Files },
  { id: 'shared' as const, label: 'Shared with me', icon: UsersRound },
  { id: 'trash' as const, label: 'Trash', icon: Trash2 },
]
export function Dashboard({ session, dark, toggleDark }: { session: Session; dark: boolean; toggleDark: () => void }) {
  const navigate = useNavigate()
  const notify = useToast()
  const [section, setSection] = useState<Section>('mine')
  const [documents, setDocuments] = useState<DocumentSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [action, setAction] = useState<{ type: 'rename' | 'delete' | 'permanent'; doc: DocumentSummary } | null>(null)
  const [title, setTitle] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const reload = useCallback(async () => {
    setLoading(true)
    try { setDocuments(await listDocuments()); setError('') } catch (e) { setError(errorMessage(e)) } finally { setLoading(false) }
  }, [])
  useEffect(() => { void reload() }, [reload])
  const visible = documents.filter(d =>
    (section === 'trash' ? d.is_deleted && d.owner_id === session.user.id :
      !d.is_deleted && (section === 'mine' ? d.owner_id === session.user.id : d.owner_id !== session.user.id)) &&
    d.title.toLowerCase().includes(query.toLowerCase().trim()))
  async function create() {
    setBusy(true)
    try { const doc = await createDocument(session.user.id); navigate('/document/' + doc.id) }
    catch (e) { notify(errorMessage(e), true) } finally { setBusy(false) }
  }
  async function importFile(file?: File) {
    if (!file) return
    setBusy(true)
    try { const { importDocument } = await import('../lib/importDocument'); const { document, originalStored } = await importDocument(file, session.user.id)
      notify(originalStored ? 'Document imported' : 'Document imported. The original Word file could not be stored.')
      navigate('/document/' + document.id) }
    catch (e) { notify(errorMessage(e), true) } finally { setBusy(false); if (fileRef.current) fileRef.current.value = '' }
  }
  async function confirm(event?: FormEvent) {
    event?.preventDefault()
    if (!action) return
    setBusy(true)
    try {
      if (action.type === 'rename') await renameDocument(action.doc.id, title)
      else if (action.type === 'permanent') await permanentlyDeleteDocument(action.doc.id)
      else await setDeleted(action.doc.id, true)
      notify(action.type === 'rename' ? 'Document renamed' : action.type === 'permanent' ? 'Document permanently deleted' : 'Moved to trash')
      setAction(null); await reload()
    } catch (e) { notify(errorMessage(e), true) } finally { setBusy(false) }
  }
  async function restore(doc: DocumentSummary) {
    try { await setDeleted(doc.id, false); notify('Document restored'); await reload() } catch (e) { notify(errorMessage(e), true) }
  }
  const label = sections.find(s => s.id === section)?.label
  return <div className="app-layout">
    <aside className={'sidebar ' + (menuOpen ? 'sidebar-open' : '')}>
      <div className="sidebar-brand"><Logo /></div>
      <Button className="new-button" onClick={() => void create()} disabled={busy}><Plus size={20} /> New document</Button>
      <div className="nav-label">WORKSPACE</div>
      <nav className="side-nav" aria-label="Workspace">{sections.map(({ id, label: name, icon: Icon }) =>
        <button key={id} className={section === id ? 'selected' : ''} onClick={() => { setSection(id); setQuery(''); setMenuOpen(false) }}><Icon size={19} />{name}</button>)}</nav>
      <div className="sidebar-bottom"><span className="workspace-icon"><LayoutGrid size={18} /></span><div><strong>Personal workspace</strong><small>Folio Documents</small></div></div>
    </aside>
    {menuOpen && <button className="sidebar-scrim" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
    <main className="workspace-main">
      <header className="workspace-header"><div className="header-location"><button className="icon-button mobile-menu" onClick={() => setMenuOpen(true)} aria-label="Open navigation"><Menu size={20}/></button><span>Workspace</span><span className="crumb-slash">/</span><strong>{label}</strong></div>
        <AccountMenu session={session} dark={dark} toggleDark={toggleDark} /></header>
      <div className="dashboard-content">
        {section === 'mine' && <section className="welcome-banner">
          <div className="banner-copy"><div className="eyebrow"><span className="eyebrow-line"/> YOUR WORKSPACE</div>
            <h1>Document workspace</h1><p>Write, organize, and share your documents in one place.</p>
            <Button onClick={() => void create()} disabled={busy}><Plus size={18}/> Create document</Button>
          </div><PaperArtwork />
        </section>}
        <div className="section-heading"><div><div className="eyebrow section-eyebrow">DOCUMENT LIBRARY</div><h2>{section === 'mine' ? 'Recent documents' : label}</h2><p className="muted">{section === 'mine' ? 'Your documents, ordered by last modified.' : section === 'shared' ? 'Documents others have shared with you.' : 'Restore documents or permanently delete them.'}</p></div>
          {section === 'mine' && <div className="import-control"><Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={busy} aria-describedby="import-formats"><Upload size={16}/> {busy ? 'Importing…' : 'Import'}</Button>
            <small id="import-formats">Only .docx, .txt and .md · up to 2 MB</small></div>}
          <input ref={fileRef} type="file" accept=".docx,.txt,.md" hidden onChange={e => void importFile(e.target.files?.[0])} />
        </div>
        <div className="library-toolbar"><label className="search-box"><Search size={18}/><input aria-label="Search documents" placeholder="Search documents..." value={query} onChange={e => setQuery(e.target.value)} /></label><span className="result-count">{visible.length} {visible.length === 1 ? 'document' : 'documents'}</span></div>
        {error ? <div className="empty-state"><p className="error-text">{error}</p><Button variant="secondary" onClick={() => void reload()}>Try again</Button></div> :
          loading ? <div className="document-grid">{[0,1,2].map(i => <div className="skeleton" key={i}/>)}</div> :
          visible.length === 0 ? <div className="empty-state"><span className="empty-icon"><FileText size={25}/></span>
            <h3>{query ? 'No matching documents' : section === 'trash' ? 'Trash is empty' : section === 'shared' ? 'Nothing shared yet' : 'Your library is ready'}</h3>
            <p>{query ? 'Try a different search term.' : section === 'mine' ? 'Create your first document to get started.' : section === 'shared' ? 'Documents shared with your account will appear here.' : 'Deleted documents will appear here.'}</p>
            {section === 'mine' && !query && <Button onClick={() => void create()} disabled={busy}><Plus size={17}/> New document</Button>}
          </div> : <div className="document-grid">{visible.map(doc => <article className="document-card" key={doc.id}>
            <button className="card-preview" onClick={() => section !== 'trash' && navigate('/document/' + doc.id)} disabled={section === 'trash'} aria-label={'Open ' + doc.title}>
              <div className="preview-sheet"><strong>{doc.title}</strong><p>{doc.preview ? documentText(doc.preview).slice(0, 380) || ' ' : ' '}</p></div>
            </button>
            <div className="card-info"><div className="card-title-row"><button className="card-title" onClick={() => section !== 'trash' && navigate('/document/' + doc.id)} disabled={section === 'trash'}>{doc.title}</button>
              <Dropdown.Root><Dropdown.Trigger className="icon-button" aria-label={'Actions for ' + doc.title}><MoreHorizontal size={20}/></Dropdown.Trigger>
                <Dropdown.Portal><Dropdown.Content className="dropdown" align="end" sideOffset={5}>
                  {section === 'trash' ? <><Dropdown.Item className="dropdown-item" onSelect={() => void restore(doc)}><RotateCcw size={16}/> Restore</Dropdown.Item>
                    <Dropdown.Item className="dropdown-item danger" onSelect={() => setAction({ type: 'permanent', doc })}><Trash2 size={16}/> Delete permanently</Dropdown.Item></> : <>
                    <Dropdown.Item className="dropdown-item" onSelect={() => navigate('/document/' + doc.id)}><ArrowUpRight size={16}/> Open</Dropdown.Item>
                    {doc.owner_id === session.user.id && <><Dropdown.Item className="dropdown-item" onSelect={() => { setTitle(doc.title); setAction({ type: 'rename', doc }) }}><Pencil size={16}/> Rename</Dropdown.Item>
                    <Dropdown.Item className="dropdown-item danger" onSelect={() => setAction({ type: 'delete', doc })}><Trash2 size={16}/> Move to trash</Dropdown.Item></>}
                  </>}
                </Dropdown.Content></Dropdown.Portal></Dropdown.Root></div>
              <div className="card-meta"><Avatar size="small" name={doc.owner_id === session.user.id ? userName(session) : doc.owner_name ?? 'Owner'}/><span>{doc.owner_id === session.user.id ? 'You' : doc.owner_name ?? 'Owner'}</span><span className="meta-dot">·</span><span>{formatDate(doc.updated_at)}</span></div>
            </div>
          </article>)}</div>}
      </div>
    </main>
    <Modal open={!!action} onOpenChange={open => { if (!open && !busy) setAction(null) }} title={action?.type === 'rename' ? 'Rename document' : action?.type === 'permanent' ? 'Delete permanently?' : 'Move to trash?'} description={action?.type === 'rename' ? 'Update the document title.' : action?.type === 'permanent' ? '“' + action.doc.title + '” and its sharing access will be permanently removed. This cannot be undone.' : 'You can restore this document from Trash.'}>
      <form onSubmit={confirm} className="form-stack">
        {action?.type === 'rename' && <label>Document title<input value={title} onChange={e => setTitle(e.target.value)} maxLength={200} required /></label>}
        <div className="modal-actions"><Button type="button" variant="secondary" disabled={busy} onClick={() => setAction(null)}>Cancel</Button><Button type="submit" variant={action?.type === 'rename' ? 'primary' : 'danger'} disabled={busy || (action?.type === 'rename' && !titleSchema.safeParse(title).success)}>{busy ? 'Working…' : action?.type === 'rename' ? 'Save title' : action?.type === 'permanent' ? 'Delete permanently' : 'Move to trash'}</Button></div>
      </form>
    </Modal>
  </div>
}
