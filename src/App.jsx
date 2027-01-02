import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { api, DEMO } from './lib/api.js'
import { cleanPins, NO_PINS, pinnedApps } from './lib/apps.js'
import { Hex, IconHome, IconInbox, IconMore, SectionIcons } from './components/Icons.jsx'
import { useAgentRunner } from './lib/agents.js'
import { useCards } from './lib/cards.js'
import { clearKept } from './lib/useKept.js'
import { forgetMail } from './lib/mail.js'
import { CardPanel, CornerCards } from './components/Cards.jsx'
import Today from './components/Today.jsx'
import OrgSwitcher from './components/OrgSwitcher.jsx'
import ThemeButton from './components/ThemeButton.jsx'
import Login from './pages/Login.jsx'
import Setup from './pages/Setup.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Inbox from './pages/Inbox.jsx'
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
  const [allOrgs, setAllOrgs] = useState(null) // every organisation, hidden ones included
  const [org, setOrg] = useState(null) // null = All organisations
  const [theme, setThemeState] = useState(() => store.get(THEME_KEY) || 'day')
  const [toast, setToast] = useState(null) // { msg, undo }
  const [pins, setPins] = useState(NO_PINS)
  const pinsRef = useRef(NO_PINS) // the latest pins, so quick taps don't undo each other
  const [error, setError] = useState('')
  const path = useLocation().pathname
  useEffect(() => clearKept(), [path]) // a page you come back to later starts from the beginning
  const navigate = useNavigate()

  // Clicking a notification while the app is open goes to the page it's about.
  useEffect(() => {
    const sw = navigator.serviceWorker
    if (!sw) return
    const open = (e) => { if (e.data?.type === 'open') navigate(e.data.path) }
    sw.addEventListener('message', open)
    return () => sw.removeEventListener('message', open)
  }, [navigate])
  // The ones shown around the app. The api is told here too, so it knows before any page loads its lists.
  const orgs = useMemo(() => {
    api.setHidden((allOrgs || []).filter((o) => o.hidden).map((o) => o.id))
    return allOrgs?.filter((o) => !o.hidden)
  }, [allOrgs])

  useEffect(() => {
    api.session().then(setSession)
    return api.onAuth((s) => { if (!s) forgetMail(); setSession(s) }) // the next person to sign in here mustn't see this one's mail
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'night' ? '#0c0c0d' : '#fcfcfc')
  }, [theme])
  const setTheme = useCallback((t) => { setThemeState(t); store.set(THEME_KEY, t) }, [])

  // After sign-in: load organisations and go back to the last one used.
  useEffect(() => {
    if (!session) { setAllOrgs(null); setOrg(null); return }
    api.listOrgs().then((list) => {
      setAllOrgs(list)
      const saved = store.get(ORG_KEY)
      const pick = list.find((o) => o.id === saved && !o.hidden)?.id || null
      api.setOrg(pick); setOrg(pick)
    }).catch((e) => setError(e.message))
  }, [session])

  const switchOrg = useCallback((id) => { api.setOrg(id); setOrg(id); store.set(ORG_KEY, id) }, [])

  const createOrg = useCallback(async (name, color) => {
    const o = await api.createOrg(name, color)
    setAllOrgs((list) => [...(list || []), { id: o.id, name: o.name, color: o.color }].sort((a, b) => a.name.localeCompare(b.name)))
    return o
  }, [])

  const updateOrg = useCallback(async (id, patch) => {
    await api.updateOrg(id, patch)
    setAllOrgs((list) => list.map((o) => (o.id === id ? { ...o, ...patch } : o)).sort((a, b) => a.name.localeCompare(b.name)))
  }, [])

  // Hiding only takes an organisation out of view. Everything in it is kept.
  const hideOrg = useCallback(async (id, hidden) => {
    await updateOrg(id, { hidden })
    if (hidden && api.org === id) switchOrg(null)
  }, [updateOrg, switchOrg])

  useAgentRunner(!!session && !!allOrgs?.length)

  // The panel behind the logo.
  const [panel, setPanel] = useState(false)
  const cards = useCards(!!session && !!allOrgs?.length, panel)
  const { pathname, search } = useLocation()
  // Where it covers the page, going somewhere closes it.
  useEffect(() => { if (matchMedia('(max-width: 1100px)').matches) setPanel(false) }, [pathname, search])
  useEffect(() => {
    if (!panel) return
    const esc = (e) => { if (e.key === 'Escape' && !document.querySelector('.overlay, .menu')) setPanel(false) }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [panel])

  // Pass `undo` to offer an Undo button, which keeps the message up for longer.
  // `also` adds a second button: { label, run }.
  const notify = useCallback((msg, undo, also) => {
    setToast({ msg, undo, also })
    clearTimeout(window.__emToast)
    window.__emToast = setTimeout(() => setToast(null), also ? 10000 : undo ? 7000 : 2600)
  }, [])

  // Pinned apps belong to the person, not the organisation, so they load once per sign-in.
  const who = session?.user?.id || session?.user?.email
  useEffect(() => {
    const put = (p) => { pinsRef.current = p; setPins(p) }
    put(NO_PINS)
    if (!who) return
    let on = true
    api.getPins().then((p) => { if (on && pinsRef.current === NO_PINS) put(cleanPins(p)) }).catch(() => { if (on) notify("Couldn't load your pinned apps") })
    return () => { on = false }
  }, [who, notify])

  // place is 'nav' (menu) or 'dash' (dashboard).
  const togglePin = useCallback(async (place, id) => {
    const flip = (p) => ({ ...p, [place]: p[place].includes(id) ? p[place].filter((x) => x !== id) : [...p[place], id] })
    const put = (p) => { pinsRef.current = p; setPins(p) }
    put(flip(pinsRef.current))
    try { await api.savePins(pinsRef.current) } catch (e) { put(flip(pinsRef.current)); notify(e.message) }
  }, [notify])

  if (session === undefined) return <div className="loading">Loading…</div>
  if (!session) return <Login />
  if (error) return <div className="page"><div className="error">{error}</div></div>
  if (!allOrgs) return <div className="loading">Loading…</div>

  const orgById = (id) => allOrgs.find((o) => o.id === id)
  const ctx = { session, orgs, allOrgs, org, orgById, switchOrg, createOrg, updateOrg, hideOrg, theme, setTheme, notify, pins, togglePin }
  if (!allOrgs.length) return <Ctx.Provider value={ctx}><Setup /></Ctx.Provider>

  const appLinks = pinnedApps(pins.nav).map((a) => {
    const Icon = SectionIcons[a.icon]
    return { to: a.to, label: a.name, icon: <Icon />, match: (p) => p === a.to }
  })
  const inApp = appLinks.some((a) => a.match(path)) // light up the app itself, not More as well
  const nav = [
    { to: '/', label: 'Dashboard', icon: <IconHome />, match: (p) => p === '/' },
    { to: '/inbox', label: 'Inbox', icon: <IconInbox size={20} />, match: (p) => p === '/inbox' },
    { to: '/more', label: 'More', icon: <IconMore />, match: (p) => p.startsWith('/more') && !inApp },
  ]
  const navLink = (n) => (
    <Link key={n.to} to={n.to} aria-current={n.match(path) ? 'page' : undefined}>{n.icon}{n.label}</Link>
  )

  const logo = { type: 'button', 'aria-label': `Endometer: ${panel ? 'hide' : 'show'} Today and notifications`, 'aria-expanded': panel, 'aria-controls': 'notifications-panel', onClick: () => setPanel(!panel) }

  return (
    <Ctx.Provider value={ctx}>
      <div className="shell">
        <aside className="side">
          <button className="logo" {...logo}><img src="/logo.png" alt="" /></button>
          <OrgSwitcher />
          <nav className="nav" aria-label="Main">{nav.map(navLink)}</nav>
          {appLinks.length > 0 && (
            <nav className="nav" aria-labelledby="nav-pinned">
              <h2 className="nav-title" id="nav-pinned">Pinned</h2>
              {appLinks.map(navLink)}
            </nav>
          )}
          <div className="side-foot">
            <ThemeButton />
            <span className="caption" title={session.user?.email}>{session.user?.email}</span>
          </div>
        </aside>
        <div className="main">
          <header className="topbar"><OrgSwitcher /><ThemeButton /></header>
          {DEMO && <div className="demo-banner">Demo mode: data stays in this browser. Add your Supabase keys to go live.</div>}
          {/* key remounts every page when the organisation changes, so nothing from the last one lingers. useKept holds your place */}
          <Routes key={org || 'all'}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/inbox" element={<Inbox />} />
            <Route path="/admin" element={<Navigate to="/more/admin" replace />} />
            <Route path="/more" element={<More />} />
            <Route path="/more/apps/launch" element={<Launch />} />
            <Route path="/more/:section" element={<MoreSection />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
        <CardPanel cards={cards} open={panel} onClose={() => setPanel(false)} today={<Today key={org || 'all'} cards={cards} open={panel} />} />
        <nav className="tabbar" aria-label="Main">
          <button className="tab-hex" {...logo}><Hex /></button>
          {/* Always three sections on phones. Pinned apps aren't shown here, so More lights up for them instead. */}
          {nav.map((n) => navLink(n.to === '/more' ? { ...n, match: (p) => p.startsWith('/more') } : n))}
        </nav>
      </div>
      <CornerCards cards={cards} />
      {toast && (
        <div className={`toast${toast.undo ? ' has-undo' : ''}`} role="status">{toast.msg}
          {toast.undo && <button type="button" onClick={() => { setToast(null); toast.undo() }}>Undo</button>}
          {toast.also && <button type="button" onClick={() => { setToast(null); toast.also.run() }}>{toast.also.label}</button>}
        </div>
      )}
    </Ctx.Provider>
  )
}
