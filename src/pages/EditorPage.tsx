import { useEffect, useMemo, useRef, useState } from 'react'
import { Link as RouterLink, useParams } from 'react-router-dom'
import { useEditor, EditorContent, type Editor } from '@tiptap/react'
import Collaboration from '@tiptap/extension-collaboration'
import CollaborationCaret from '@tiptap/extension-collaboration-caret'
import { HocuspocusProvider } from '@hocuspocus/provider'
import * as Y from 'yjs'
import type { Awareness } from 'y-protocols/awareness'
import { ArrowLeft, Bold, Italic, Underline, Strikethrough, List, ListOrdered, AlignLeft, AlignCenter, AlignRight, AlignJustify, Link2, Quote, Undo2, Redo2, RemoveFormatting, Share2, Check, CloudUpload, AlertCircle, ChevronDown, Baseline, Download, FileText } from 'lucide-react'
import type { Session } from '@supabase/supabase-js'
import type { JSONContent } from '@tiptap/core'
import { AccountMenu } from '../components/AccountMenu'
import { ShareModal } from '../components/ShareModal'
import { Avatar, Button, Dropdown, Logo, useToast } from '../components/ui'
import { userName } from '../lib/auth'
import { formatDate, getDocument, renameDocument, titleSchema, wordCount, type DocumentRecord, type Role } from '../lib/documents'
import { baseExtensions } from '../lib/editorExtensions'
import { errorMessage, getSupabase } from '../lib/supabase'
import { useUnsavedGuard, type SaveStatus } from '../lib/useAutosave'
import { useRealtimeCollaboration } from '../lib/useRealtimeCollaboration'
import { collaboratorColor, renderCollaboratorCaret, renderCollaboratorSelection } from '../lib/collaboratorCaret'
import { RemoteChangeHighlight } from '../lib/remoteChangeHighlight'
import { downloadMarkdown, printDocument } from '../lib/exportDocument'

const collabUrl = import.meta.env.VITE_COLLAB_URL as string | undefined
type Presence = { name: string; color: string; id: number }
type CollaborationSession = { provider: HocuspocusProvider | { awareness: Awareness }; ydoc: Y.Doc }
async function stateDigest(doc: Y.Doc) {
  const state = Y.encodeStateAsUpdate(doc)
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(state))
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('')
}
export function EditorPage({ session, dark, toggleDark }: { session: Session; dark: boolean; toggleDark: () => void }) {
  const { id = '' } = useParams()
  const [loaded, setLoaded] = useState<{ document: DocumentRecord; role: Role } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    setLoaded(null); setError('')
    void getDocument(id).then(value => { if (active) setLoaded(value) }).catch(e => { if (active) setError(errorMessage(e)) })
    return () => { active = false }
  }, [id])
  if (error) return <div className="route-message"><AlertCircle/><h2>Unable to open document</h2><p>{error}</p><RouterLink to="/">Back to workspace</RouterLink></div>
  if (!loaded) return <div className="editor-loading"><div className="skeleton"/></div>
  return <EditorWorkspace key={id} initial={loaded.document} role={loaded.role} session={session} dark={dark} toggleDark={toggleDark}/>
}
function EditorWorkspace({ initial, role, session, dark, toggleDark }: { initial: DocumentRecord; role: Role; session: Session; dark: boolean; toggleDark: () => void }) {
  const [collab, setCollab] = useState<CollaborationSession | null>(null)
  const [synced, setSynced] = useState(false)
  const [connectionError, setConnectionError] = useState('')
  const [collabStatus, setCollabStatus] = useState<SaveStatus>('saved')
  const collabDirty = useRef(false)
  const collabRevision = useRef(0)
  const [people, setPeople] = useState<Presence[]>([])
  const [shareOpen, setShareOpen] = useState(false)
  const [exportEditor, setExportEditor] = useState<Editor | null>(null)
  const [title, setTitle] = useState(initial.title)
  const [savedTitle, setSavedTitle] = useState(initial.title)
  const [titleSaving, setTitleSaving] = useState(false)
  const [modified, setModified] = useState(initial.updated_at)
  const notify = useToast()
  const editable = role !== 'viewer'
  const realtimeEnabled = !collabUrl && !initial.collaboration_enabled
  const realtime = useRealtimeCollaboration(initial, role, realtimeEnabled)
  useEffect(() => {
    if (!collabUrl) return
    const ydoc = new Y.Doc()
    let active = true
    const provider = new HocuspocusProvider({
      url: collabUrl, name: initial.id, document: ydoc,
      token: async () => {
        const { data } = await getSupabase().auth.getSession()
        return data.session?.access_token ?? ''
      },
      onSynced: ({ state }) => { if (active && state) { setSynced(true); setConnectionError(''); if (!collabDirty.current) setCollabStatus('saved') } },
      onDisconnect: () => { if (active) { setConnectionError('Connection lost. Reconnecting…'); setCollabStatus('error') } },
      onAuthenticationFailed: () => { if (active) { setConnectionError('Access denied or session expired. Reload to sign in again.'); setCollabStatus('error') } },
      onAwarenessChange: ({ states }) => {
        if (active) setPeople(states.flatMap(s => {
          const user: unknown = s.user
          if (typeof user === 'object' && user && 'name' in user && 'color' in user && typeof user.name === 'string' && typeof user.color === 'string')
            return [{ name: user.name, color: user.color, id: s.clientId }]
          return []
        }))
      },
      onStateless: ({ payload }) => {
        try {
          const ack = JSON.parse(payload) as { type?: string; digest?: string; updatedAt?: string }
          if (active && ack.type === 'persisted') {
            const revision = collabRevision.current
            void stateDigest(ydoc).then(digest => {
              if (active && revision === collabRevision.current && ack.digest === digest) {
                collabDirty.current = false
                setCollabStatus('saved'); if (ack.updatedAt) setModified(ack.updatedAt)
              }
            }).catch(() => { if (active) setCollabStatus('error') })
          }
          if (active && ack.type === 'save-error') setCollabStatus('error')
        } catch { /* Ignore unrelated stateless messages. */ }
      },
    })
    setCollab({ provider, ydoc })
    return () => { active = false; provider.destroy(); ydoc.destroy() }
  }, [initial.id])
  const status = titleSaving ? 'saving' : collabUrl ? collabStatus : realtime.status
  useUnsavedGuard(status !== 'saved')
  async function saveTitle() {
    if (!editable || title === savedTitle) return
    const parsed = titleSchema.safeParse(title)
    if (!parsed.success) { setTitle(savedTitle); notify('Title must be 1–200 characters.', true); return }
    setTitleSaving(true)
    try { await renameDocument(initial.id, parsed.data); setSavedTitle(parsed.data); setTitle(parsed.data); setModified(new Date().toISOString()) }
    catch (e) { notify(errorMessage(e), true); setTitle(savedTitle) } finally { setTitleSaving(false) }
  }
  const ready = collabUrl ? synced && !!collab : true
  function exportFile(format: 'pdf' | 'markdown') {
    if (!exportEditor) return
    try {
      if (format === 'pdf') printDocument(exportEditor.state.doc, title)
      else downloadMarkdown(exportEditor.getJSON(), title)
    } catch (e) { notify(errorMessage(e), true) }
  }
  return <div className="editor-layout">
    <header className="editor-header">
      <RouterLink to="/" className="back-link" aria-label="Back to workspace"><ArrowLeft size={19}/></RouterLink>
      <Logo compact />
      <div className="editor-title-wrap"><input aria-label="Document title" value={title} maxLength={200} readOnly={!editable}
        onChange={e => setTitle(e.target.value)} onBlur={() => void saveTitle()} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
        <div className="save-indicator" role="status">{status === 'saved' ? <Check size={14}/> : status === 'saving' ? <CloudUpload size={14}/> : <AlertCircle size={14}/>}
          {status === 'saved' ? 'Saved' : status === 'saving' ? 'Saving...' : 'Save error'}
          {realtimeEnabled && <span className={'live-indicator ' + (realtime.connected && realtime.session ? 'live-connected' : '')}>
            {realtime.connected && realtime.session ? 'Live' : realtime.error ? 'Offline' : 'Connecting'}
          </span>}
        </div></div>
      <div className="editor-header-actions">
        <div className="presence">{(realtimeEnabled ? realtime.people : people).slice(0, 5).map(p => <span key={p.id} style={{ borderColor: p.color, backgroundColor: p.color }}><Avatar name={p.name} size="small"/></span>)}</div>
        <Dropdown.Root><Dropdown.Trigger asChild><Button variant="secondary" disabled={!exportEditor || !ready || (realtimeEnabled && !realtime.session)}><Download size={16}/> <span>Export</span><ChevronDown size={14}/></Button></Dropdown.Trigger>
          <Dropdown.Portal><Dropdown.Content className="dropdown" align="end" sideOffset={6}>
            <Dropdown.Item className="dropdown-item" onSelect={() => exportFile('pdf')}><FileText size={16}/> PDF (print / save)</Dropdown.Item>
            <Dropdown.Item className="dropdown-item" onSelect={() => exportFile('markdown')}><FileText size={16}/> Markdown (.md)</Dropdown.Item>
          </Dropdown.Content></Dropdown.Portal></Dropdown.Root>
        <Button onClick={() => setShareOpen(true)}><Share2 size={16}/> Share</Button>
        <AccountMenu session={session} dark={dark} toggleDark={toggleDark}/>
      </div>
    </header>
    {connectionError && <div className="editor-alert">{connectionError}</div>}
    {!collabUrl && initial.collaboration_enabled && <div className="editor-alert">This document requires the collaboration server to edit.</div>}
    {realtimeEnabled && realtime.error && <div className="editor-alert">{realtime.error}</div>}
    {collabUrl && collabStatus === 'error' && !connectionError && <div className="editor-alert">Saving failed. Check the collaboration server and reconnect.</div>}
    {ready ? <EditorSurface initial={initial.content} editable={editable && (Boolean(collabUrl) ? !connectionError : realtime.connected && !!realtime.session)}
      collaboration={realtimeEnabled ? realtime.session : collab} name={userName(session)} color={collaboratorColor(session.user.id)} onChange={() => {
        if (collabUrl) { collabDirty.current = true; collabRevision.current++; setCollabStatus('saving') }
      }} onEditor={setExportEditor} modified={realtimeEnabled ? realtime.modified : modified} status={status} /> : <div className="editor-loading"><div className="skeleton"/></div>}
    <ShareModal id={initial.id} role={role} open={shareOpen} onOpenChange={setShareOpen}/>
  </div>
}
function EditorSurface({ initial, editable, collaboration, name, color, onChange, onEditor, modified, status }: {
  initial: JSONContent; editable: boolean; collaboration: CollaborationSession | null; name: string; color: string
  onChange: () => void; onEditor: (editor: Editor | null) => void; modified: string; status: SaveStatus
}) {
  const [, refresh] = useState(0)
  const [counts, setCounts] = useState({ words: 0, characters: 0 })
  const extensions = useMemo(() => {
    const base = baseExtensions()
    if (!collaboration) return base
    return [...baseExtensions().map(ext => ext.name === 'starterKit' ? ext.configure({ undoRedo: false }) : ext),
      Collaboration.configure({ document: collaboration.ydoc }),
      RemoteChangeHighlight.configure({ document: collaboration.ydoc, awareness: collaboration.provider.awareness }),
      CollaborationCaret.configure({
        provider: collaboration.provider, user: { name, color },
        render: renderCollaboratorCaret, selectionRender: renderCollaboratorSelection,
      })]
  }, [collaboration, name, color])
  const editor = useEditor({
    extensions, editable, content: collaboration ? undefined : initial,
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    onUpdate: () => onChange(),
    onTransaction: ({ transaction }) => {
      if (transaction.docChanged || transaction.selectionSet || transaction.storedMarksSet) refresh(n => n + 1)
    },
  }, [extensions])
  useEffect(() => { editor?.setEditable(editable) }, [editor, editable])
  useEffect(() => { onEditor(editor); return () => onEditor(null) }, [editor, onEditor])
  useEffect(() => {
    if (!editor) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const recount = () => {
      const text = editor.getText({ blockSeparator: '\n' })
      setCounts({ words: wordCount(text), characters: text.length })
    }
    const schedule = () => { clearTimeout(timer); timer = setTimeout(recount, 250) }
    recount()
    editor.on('update', schedule)
    return () => { clearTimeout(timer); editor.off('update', schedule) }
  }, [editor])
  return <>
    <div className="toolbar-wrap"><Toolbar editor={editor} editable={editable}/>
      <div className="editor-footer" aria-label="Document statistics"><span><strong>Word count</strong> {counts.words.toLocaleString()} <span className="meta-dot">·</span> Characters {counts.characters.toLocaleString()}</span>
        <span>Last edited {formatDate(modified)} {status === 'saving' && '· Saving'}</span></div>
    </div>
    <div className="canvas-scroll"><div className="document-paper"><EditorContent editor={editor}/></div></div>
  </>
}
const fontFamilies = ['Arial', 'Calibri', 'Georgia', 'Inter', 'Times New Roman', 'Verdana', 'Courier New', 'Trebuchet MS']
const fontSizes = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 48, 72].map(size => size + 'pt')
function Toolbar({ editor, editable }: { editor: Editor | null; editable: boolean }) {
  if (!editor) return <div className="toolbar"/>
  const button = (label: string, Icon: typeof Bold, active: boolean, action: () => void, disabled = false) =>
    <button key={label} className={'tool-button ' + (active ? 'tool-active' : '')} title={label} aria-label={label} aria-pressed={active}
      disabled={!editable || disabled} onMouseDown={e => e.preventDefault()} onClick={action}><Icon size={18}/></button>
  const link = () => {
    const value = window.prompt('Enter a URL, or leave empty to remove the link', editor.getAttributes('link').href ?? 'https://')
    if (value === null) return
    if (!value.trim()) { editor.chain().focus().unsetLink().run(); return }
    try {
      const url = new URL(value)
      if (!['https:', 'http:', 'mailto:'].includes(url.protocol)) throw new Error()
      editor.chain().focus().extendMarkRange('link').setLink({ href: url.href }).run()
    } catch { window.alert('Enter a valid HTTP, HTTPS, or email URL.') }
  }
  const level = [1, 2, 3].find(n => editor.isActive('heading', { level: n })) ?? 0
  const textStyle = editor.getAttributes('textStyle')
  const family = typeof textStyle.fontFamily === 'string' ? textStyle.fontFamily : ''
  const size = typeof textStyle.fontSize === 'string' ? textStyle.fontSize : ''
  const color = typeof textStyle.color === 'string' && /^#[0-9a-f]{6}$/i.test(textStyle.color) ? textStyle.color : '#202439'
  return <div className="toolbar" role="toolbar" aria-label="Text formatting">
    {button('Undo', Undo2, false, () => editor.chain().focus().undo().run(), !editor.can().undo())}
    {button('Redo', Redo2, false, () => editor.chain().focus().redo().run(), !editor.can().redo())}
    <span className="tool-divider"/>
    <div className="style-select"><select aria-label="Text style" value={level} disabled={!editable} onChange={e => {
      const n = Number(e.target.value)
      if (n === 0) editor.chain().focus().setParagraph().run()
      else editor.chain().focus().setHeading({ level: n as 1 | 2 | 3 }).run()
    }}><option value={0}>Normal text</option><option value={1}>Heading 1</option><option value={2}>Heading 2</option><option value={3}>Heading 3</option></select><ChevronDown size={14}/></div>
    <span className="tool-divider"/>
    <div className="style-select font-family-select"><select aria-label="Font family" title="Font family" disabled={!editable} value={family} onChange={e => {
      if (e.target.value) editor.chain().focus().setFontFamily(e.target.value).run()
      else editor.chain().focus().unsetFontFamily().run()
    }}>
      <option value="">Default font</option>
      {family && !fontFamilies.includes(family) && <option value={family}>{family}</option>}
      {fontFamilies.map(font => <option key={font} value={font}>{font}</option>)}
    </select><ChevronDown size={14}/></div>
    <div className="style-select font-size-select"><select aria-label="Font size" title="Font size" disabled={!editable} value={size} onChange={e => {
      if (e.target.value) editor.chain().focus().setFontSize(e.target.value).run()
      else editor.chain().focus().unsetFontSize().run()
    }}>
      <option value="">Size</option>
      {size && !fontSizes.includes(size) && <option value={size}>{size}</option>}
      {fontSizes.map(value => <option key={value} value={value}>{value.replace('pt', '')}</option>)}
    </select><ChevronDown size={14}/></div>
    <label className={'font-color ' + (!editable ? 'font-color-disabled' : '')} title="Text color" style={{ color }}>
      <Baseline size={18}/><input type="color" aria-label="Text color" value={color} disabled={!editable}
        onChange={e => editor.chain().focus().setColor(e.target.value).run()} />
    </label>
    <span className="tool-divider"/>
    {button('Bold', Bold, editor.isActive('bold'), () => editor.chain().focus().toggleBold().run())}
    {button('Italic', Italic, editor.isActive('italic'), () => editor.chain().focus().toggleItalic().run())}
    {button('Underline', Underline, editor.isActive('underline'), () => editor.chain().focus().toggleUnderline().run())}
    {button('Strikethrough', Strikethrough, editor.isActive('strike'), () => editor.chain().focus().toggleStrike().run())}
    <span className="tool-divider"/>
    {button('Link', Link2, editor.isActive('link'), link)}
    {button('Blockquote', Quote, editor.isActive('blockquote'), () => editor.chain().focus().toggleBlockquote().run())}
    {button('Bullet list', List, editor.isActive('bulletList'), () => editor.chain().focus().toggleBulletList().run())}
    {button('Numbered list', ListOrdered, editor.isActive('orderedList'), () => editor.chain().focus().toggleOrderedList().run())}
    <span className="tool-divider"/>
    {([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight], ['justify', AlignJustify]] as const).map(([align, Icon]) =>
      button('Align ' + align, Icon, editor.isActive({ textAlign: align }), () => editor.chain().focus().setTextAlign(align).run()))}
    <span className="tool-divider"/>
    {button('Clear formatting', RemoveFormatting, false, () => editor.chain().focus().unsetAllMarks().clearNodes().run())}
  </div>
}
