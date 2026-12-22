import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { api, DEMO } from './lib/api.js'
import { Hex, IconAdmin, IconHome, IconMore } from './components/Icons.jsx'
import OrgSwitcher from './components/OrgSwitcher.jsx'
import ThemeButton from './components/ThemeButton.jsx'
import Login from './pages/Login.jsx'
import Setup from './pages/Setup.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Admin from './pages/Admin.jsx'
import More from './pages/More.jsx'
import MoreSection from './pages/more/MoreSection.jsx'
import Launch from './pages/more/Launch.jsx'

const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)
const ORG_KEY = 'endometer-org'
const THEME_KEY = 'endometer-theme'
const store = {
  get: (k) => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch { /* storage off */ } },
}

export default function App() {
  const [session, setSession] = useState(undefined)
  const [orgs, setOrgs] = useState(null)
  const [org, setOrg] = useState(null) // null = All organisations
  const [theme, setThemeState] = useState(() => store.get(THEME_KEY) || 'day')
  const [toast, setToast] = useState('')
  const [error, setError] = useState('')
  const path = useLocation().pathname

  useEffect(() => {
    api.session().then(setSession)
    return api.onAuth(setSession)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'night' ? '#0c0c0d' : '#fcfcfc')
  }, [theme])
  const setTheme = useCallback((t) => { setThemeState(t); store.set(THEME_KEY, t) }, [])

  // After sign-in: load organisations and go back to the last one used.
  useEffect(() => {
    if (!session) { setOrgs(null); setOrg(null); return }
    api.listOrgs().then((list) => {
      setOrgs(list)
      const saved = store.get(ORG_KEY)
      const pick = list.find((o) => o.id === saved)?.id || null
      api.setOrg(pick); setOrg(pick)
    }).catch((e) => setError(e.message))
  }, [session])

  const switchOrg = useCallback((id) => { api.setOrg(id); setOrg(id); store.set(ORG_KEY, id) }, [])

  const createOrg = useCallback(async (name, color) => {
    const o = await api.createOrg(name, color)
    setOrgs((list) => [...(list || []), { id: o.id, name: o.name, color: o.color }].sort((a, b) => a.name.localeCompare(b.name)))
    return o
  }, [])

  const updateOrg = useCallback(async (id, patch) => {
    await api.updateOrg(id, patch)
    setOrgs((list) => list.map((o) => (o.id === id ? { ...o, ...patch } : o)).sort((a, b) => a.name.localeCompare(b.name)))
  }, [])

  const notify = useCallback((msg) => {
    setToast(msg)
    clearTimeout(window.__emToast)
    window.__emToast = setTimeout(() => setToast(''), 2600)
  }, [])

  if (session === undefined) return <div className="loading">Loading…</div>
  if (!session) return <Login />
  if (error) return <div className="page"><div className="error">{error}</div></div>
  if (!orgs) return <div className="loading">Loading…</div>

  const orgById = (id) => orgs.find((o) => o.id === id)
  const ctx = { session, orgs, org, orgById, switchOrg, createOrg, updateOrg, theme, setTheme, notify }
  if (!orgs.length) return <Ctx.Provider value={ctx}><Setup /></Ctx.Provider>

  const nav = [
    { to: '/', label: 'Dashboard', icon: <IconHome />, match: (p) => p === '/' },
    { to: '/admin', label: 'Admin', icon: <IconAdmin />, match: (p) => p.startsWith('/admin') },
    { to: '/more', label: 'More', icon: <IconMore />, match: (p) => p.startsWith('/more') },
  ]

  return (
    <Ctx.Provider value={ctx}>
      <div className="shell">
        <aside className="side">
          <div className="logo"><img src="/logo.png" alt="Endometer" /></div>
          <OrgSwitcher />
          <nav className="nav" aria-label="Main">
            {nav.map((n) => (
              <Link key={n.to} to={n.to} aria-current={n.match(path) ? 'page' : undefined}>{n.icon}{n.label}</Link>
            ))}
          </nav>
          <div className="side-foot">
            <ThemeButton />
            <span className="caption" title={session.user?.email}>{session.user?.email}</span>
          </div>
        </aside>
        <div className="main">
          <header className="topbar"><OrgSwitcher /><ThemeButton /></header>
          {DEMO && <div className="demo-banner">Demo mode: data stays in this browser. Add your Supabase keys to go live.</div>}
          {/* key remounts every page when the organisation changes, so nothing from the last one lingers */}
          <Routes key={org || 'all'}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="/more" element={<More />} />
            <Route path="/more/apps/launch" element={<Launch />} />
            <Route path="/more/:section" element={<MoreSection />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
        <nav className="tabbar" aria-label="Main">
          <span className="tab-hex"><Hex /></span>
          {nav.map((n) => (
            <Link key={n.to} to={n.to} aria-current={n.match(path) ? 'page' : undefined}>{n.icon}{n.label}</Link>
          ))}
        </nav>
      </div>
      {toast && <div className="toast" role="status">{toast}</div>}
    </Ctx.Provider>
  )
}
