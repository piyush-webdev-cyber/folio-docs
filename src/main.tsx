import { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate, RouterProvider, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { ToastProvider } from './components/ui'
import './styles.css'

const AuthPage = lazy(() => import('./pages/AuthPage').then(module => ({ default: module.AuthPage })))
const Dashboard = lazy(() => import('./pages/Dashboard').then(module => ({ default: module.Dashboard })))
const EditorPage = lazy(() => import('./pages/EditorPage').then(module => ({ default: module.EditorPage })))
function PageLoading() {
  return <div className="app-loading"><div className="skeleton"/></div>
}
function Application() {
  const { session, loading } = useAuth()
  const [dark, setDark] = useState(() => localStorage.getItem('folio-theme') === 'dark')
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    localStorage.setItem('folio-theme', dark ? 'dark' : 'light')
  }, [dark])
  if (loading) return <div className="app-loading"><div className="skeleton"/></div>
  if (!session) return <Navigate to="/login" replace />
  return <Dashboard session={session} dark={dark} toggleDark={() => setDark(v => !v)} />
}
function DocumentRoute() {
  const { session, loading } = useAuth()
  const location = useLocation()
  const [dark, setDark] = useState(() => localStorage.getItem('folio-theme') === 'dark')
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    localStorage.setItem('folio-theme', dark ? 'dark' : 'light')
  }, [dark])
  if (loading) return <div className="app-loading"><div className="skeleton"/></div>
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname + location.search + location.hash }} />
  return <Suspense fallback={<div className="editor-loading"><div className="skeleton"/></div>}>
    <EditorPage session={session} dark={dark} toggleDark={() => setDark(v => !v)} />
  </Suspense>
}
function AuthRoute({ mode }: { mode: 'login' | 'signup' }) {
  const { session, loading } = useAuth()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from
  if (loading) return <PageLoading />
  if (session) return <Navigate to={from?.startsWith('/document/') ? from : '/'} replace />
  return <Suspense fallback={<PageLoading/>}><AuthPage key={mode} mode={mode} returnTo={from?.startsWith('/document/') ? from : '/'} /></Suspense>
}
const router = createBrowserRouter([
  { path: '/', element: <Suspense fallback={<PageLoading/>}><Application /></Suspense> },
  { path: '/login', element: <AuthRoute mode="login" /> },
  { path: '/signup', element: <AuthRoute mode="signup" /> },
  { path: '/document/:id', element: <Suspense fallback={<PageLoading/>}><DocumentRoute /></Suspense> },
  { path: '*', element: <Navigate to="/" replace /> },
])
createRoot(document.getElementById('root')!).render(<AuthProvider><ToastProvider><RouterProvider router={router}/></ToastProvider></AuthProvider>)
