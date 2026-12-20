import { createContext, useContext, useState, useCallback, type ReactNode, type ButtonHTMLAttributes } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import * as Dropdown from '@radix-ui/react-dropdown-menu'
import { CheckCircle2, X, AlertCircle } from 'lucide-react'
import { Link } from 'react-router-dom'
import { clsx } from 'clsx'
import { initials } from '../lib/documents'

export function Button({ className, variant = 'primary', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' }) {
  return <button className={clsx('button', 'button-' + variant, className)} {...props} />
}
export function Logo({ compact = false }: { compact?: boolean }) {
  return <Link to="/" className="brand" aria-label="Folio home">
    <span className="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 32 32" width="27" height="27" fill="none">
        <path d="M7 6.5h18l-4.2 5.2H12v4.1h10l-4.2 5.1H12v5.6H7z" fill="currentColor"/>
        <path d="m22 14.2 3-3.7v7.1l-3 3.6z" fill="currentColor" opacity=".55"/>
      </svg>
    </span>
    {!compact && <span>Folio<span className="brand-dot">.</span></span>}
  </Link>
}
export function Avatar({ name, size = 'normal' }: { name: string; size?: 'normal' | 'small' }) {
  return <span className={clsx('avatar', size === 'small' && 'avatar-small')} title={name}>{initials(name)}</span>
}
export function Modal({ title, description, children, open, onOpenChange }: { title: string; description?: string; children: ReactNode; open: boolean; onOpenChange: (v: boolean) => void }) {
  return <Dialog.Root open={open} onOpenChange={onOpenChange}><Dialog.Portal><Dialog.Overlay className="overlay" /><Dialog.Content className="modal">
    <div className="modal-heading"><div><Dialog.Title className="modal-title">{title}</Dialog.Title><Dialog.Description className="muted">{description ?? ' '}</Dialog.Description></div>
    <Dialog.Close className="icon-button" aria-label="Close"><X size={19} /></Dialog.Close></div>{children}
  </Dialog.Content></Dialog.Portal></Dialog.Root>
}
export { Dropdown }
type Toast = { id: number; message: string; error: boolean }
const ToastContext = createContext<(message: string, error?: boolean) => void>(() => {})
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const notify = useCallback((message: string, error = false) => {
    const id = Date.now() + Math.random()
    setToasts(items => [...items, { id, message, error }])
    window.setTimeout(() => setToasts(items => items.filter(t => t.id !== id)), 4500)
  }, [])
  return <ToastContext.Provider value={notify}>{children}<div className="toast-stack" aria-live="polite">{toasts.map(t =>
    <div key={t.id} className="toast">{t.error ? <AlertCircle size={18} className="error-text" /> : <CheckCircle2 size={18} className="success-text" />}{t.message}</div>
  )}</div></ToastContext.Provider>
}
export const useToast = () => useContext(ToastContext)
