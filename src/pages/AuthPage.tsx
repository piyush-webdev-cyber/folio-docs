import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, FileCheck2, LockKeyhole, MailCheck, UsersRound } from 'lucide-react'
import { Button, Logo, Modal } from '../components/ui'
import { PaperArtwork } from '../components/Artwork'
import { getSupabase, supabase, errorMessage } from '../lib/supabase'
import { z } from 'zod'

const credentials = z.object({ email: z.email(), password: z.string().min(8, 'Use at least 8 characters for your password.') })
export function AuthPage({ mode, returnTo }: { mode: 'login' | 'signup'; returnTo: string }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmationOpen, setConfirmationOpen] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    const parsed = credentials.safeParse({ email: email.trim(), password })
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Check your details.'); return }
    setBusy(true)
    try {
      const auth = getSupabase().auth
      if (mode === 'signup') {
        const { data, error } = await auth.signUp({ ...parsed.data, options: { emailRedirectTo: window.location.origin + returnTo } })
        if (error) throw error
        if (!data.session) { setPassword(''); setConfirmationOpen(true) }
      } else {
        const { error } = await auth.signInWithPassword(parsed.data)
        if (error) throw error
      }
    } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }
  async function google() {
    setError(''); setBusy(true)
    try {
      const { error } = await getSupabase().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin + returnTo } })
      if (error) throw error
    } catch (e) { setError(errorMessage(e)); setBusy(false) }
  }
  return <main className="auth-shell">
    <section className="auth-story">
      <Logo />
      <div className="auth-story-content">
        <div className="auth-art"><PaperArtwork /></div>
        <div className="eyebrow"><span className="eyebrow-line" /> YOUR DOCUMENT WORKSPACE</div>
        <h1>Ideas come together<br />in Folio.</h1>
        <p>Write, organize, and collaborate on documents in one focused workspace.</p>
        <div className="auth-features"><span><FileCheck2 size={17} /> Rich editing</span><span><UsersRound size={17} /> Shared workspaces</span></div>
      </div>
      <div className="auth-foot"><LockKeyhole size={15} /> Your workspace, securely connected</div>
    </section>
    <section className="auth-form-wrap">
      <div className="auth-form">
        <div className="eyebrow">WORKSPACE ACCESS</div>
        <h2>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
        <p className="muted">{mode === 'login' ? 'Sign in to continue to your documents.' : 'Create your Folio workspace with email or Google.'}</p>
        {!supabase && <div className="notice">Connect Supabase in <strong>.env.local</strong> to enable account access. See the README for setup.</div>}
        <div className="google-auth">
          <Button variant="secondary" className="full-width" onClick={() => void google()} disabled={!supabase || busy}>
            <svg width="19" height="19" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#4285F4" d="M43.6 24.5c0-1.5-.1-3-.4-4.5H24v8.5h11a9.5 9.5 0 0 1-4.1 6.2v5.2h6.6c3.9-3.6 6.1-8.8 6.1-15.4z"/>
              <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-5.1l-6.6-5.2c-1.8 1.2-4.1 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.5H5.8v5.3A20 20 0 0 0 24 44z"/>
              <path fill="#FBBC05" d="M12.6 27.1a12 12 0 0 1 0-7.7v-5.3H5.8a20 20 0 0 0 0 18.3z"/>
              <path fill="#EA4335" d="M24 10.9c3 0 5.6 1 7.7 3l5.8-5.8A19.4 19.4 0 0 0 24 2 20 20 0 0 0 5.8 14.1l6.8 5.3c1.6-4.9 6.1-8.5 11.4-8.5z"/>
            </svg>
            {busy ? 'Please wait…' : 'Continue with Google'}
          </Button>
        </div>
        <div className="divider-label">{mode === 'login' ? 'or sign in with email' : 'or sign up with email'}</div>
        <form onSubmit={submit} className="form-stack">
          <label>Email address<input type="email" autoComplete="email" placeholder="you@company.com" value={email} onChange={e => setEmail(e.target.value)} required /></label>
          <label>Password<input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder="At least 8 characters" value={password} onChange={e => setPassword(e.target.value)} required minLength={8} /></label>
          {error && <p className="error-text" role="alert">{error}</p>}
          <Button disabled={busy || !supabase} type="submit">{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'} <ArrowRight size={17} /></Button>
        </form>
        <div className="auth-switch">{mode === 'login' ? 'New to Folio?' : 'Already have an account?'} <Link to={mode === 'login' ? '/signup' : '/login'} state={{ from: returnTo }}>{mode === 'login' ? 'Create an account' : 'Sign in'}</Link></div>
      </div>
    </section>
    <Modal title="Check your mail for the confirmation link" description={'We sent a confirmation link to ' + email.trim() + '. Open it to confirm your account.'}
      open={confirmationOpen} onOpenChange={setConfirmationOpen}>
      <div className="confirmation-icon" aria-hidden="true"><MailCheck size={26}/></div>
      <div className="modal-actions"><Button variant="secondary" onClick={() => setConfirmationOpen(false)}>Close</Button>
        <Link className="button button-primary" to="/login" state={{ from: returnTo }}>Go to login</Link></div>
    </Modal>
  </main>
}
