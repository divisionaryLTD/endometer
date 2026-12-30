import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from './api.js'
import { useUpdate } from './update.js'
import { cardsMayHaveChanged, somethingChanged, useAgentNews } from './agents.js'

// Cards say that something happened. They're made in the database, wherever the change came from: see
// supabase/migrations/20261230210000_cards.sql. New ones show in the corner, and the panel behind the logo lists them all.
export const SHOW_FOR = 8000 // how long one stays in the corner
const MOST = 3 // in the corner at once
const version = (c) => `${c.id}:${c.kind}:${c.at}` // changes when a card has something new to say
const isAgent = (c) => c.ref?.startsWith('agent:')
// The one card that isn't in the database: this window is running an old version.
const UPDATE = 'update'
// These wait for you: a new version, a problem, something to decide, and an agent at work, which only takes a minute.
export const stays = (c) => c.id === UPDATE || ['bad', 'warn'].includes(c.kind) || (c.kind === 'busy' && isAgent(c))

// Until you choose otherwise. The same rules are in notify_corner() and notify_inbox().
export const inCorner = (prefs, what) => prefs?.corner?.[what] ?? what !== 'summary'
export const inInbox = (prefs, what) => prefs?.to_inbox?.[what] ?? what === 'owed'

// Kept on this device, so reloading doesn't bring back ones you've already seen in the corner.
const TUCKED_KEY = 'endometer-cards-seen'
const savedTucked = () => { try { return new Set(JSON.parse(localStorage.getItem(TUCKED_KEY)) || []) } catch { return new Set() } }

export function useCards(on, open) {
  const navigate = useNavigate()
  const [all, setAll] = useState(undefined) // undefined = loading, null = the cards SQL hasn't been run
  const [tucked, setTucked] = useState(savedTucked) // out of the corner, but still in the panel
  const last = useRef(null)
  const update = useUpdate(on), [later, setLater] = useState(null) // the version you've dismissed

  const load = useCallback(async (polled) => {
    let list
    try { list = await api.listCards() } catch { return } // the connection has gone: try again next time
    const seen = JSON.stringify(list)
    if (seen === last.current) return
    const first = last.current === null
    last.current = seen
    setAll(list)
    if (polled && !first) somethingChanged() // so the page behind catches up too
  }, [])

  const quick = !!all?.some((c) => !c.dismissed_at && c.kind === 'busy' && isAgent(c))
  useEffect(() => {
    if (!on) { last.current = null; setAll(undefined); return }
    const look = () => { if (!document.hidden) load(true) }
    look()
    const t = setInterval(look, quick ? 5000 : 15000)
    document.addEventListener('visibilitychange', look)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', look) }
  }, [on, quick, load])
  useAgentNews(load)
  useEffect(() => {
    const now = () => load()
    window.addEventListener(cardsMayHaveChanged.event, now)
    return () => window.removeEventListener(cardsMayHaveChanged.event, now)
  }, [load])

  const newest = update?.version
  const dismiss = useCallback((cards) => {
    if (cards.some((c) => c.id === UPDATE)) setLater(newest)
    const ids = cards.filter((c) => c.id !== UPDATE).map((c) => c.id), at = new Date().toISOString()
    if (!ids.length) return
    setAll((l) => l && l.map((c) => (ids.includes(c.id) ? { ...c, dismissed_at: at } : c)))
    last.current = '' // what's on screen is ahead of the database
    api.dismissCards(ids).catch(() => {}).then(() => load())
  }, [load, newest])
  const tuck = useCallback((cards) => setTucked((s) => new Set([...s, ...cards.map(version)].slice(-100))), [])
  useEffect(() => { try { localStorage.setItem(TUCKED_KEY, JSON.stringify([...tucked])) } catch { /* storage off */ } }, [tucked])

  const current = useMemo(() => [
    ...(update && update.version !== later ? [{ id: UPDATE, kind: 'plain', title: 'Endometer has been updated', body: 'Reload when you\'re ready to get the new version.', go: 'Reload', at: update.at }] : []),
    ...(all || []).filter((c) => !c.dismissed_at),
  ], [all, update, later])
  const waiting = useMemo(() => current.filter((c) => !tucked.has(version(c))), [current, tucked])
  // Any more than fit go straight to the panel, as do ones that arrive while it's open.
  useEffect(() => { const extra = open ? waiting : waiting.slice(MOST); if (extra.length) tuck(extra) }, [open, waiting, tuck])

  return {
    ready: all !== null, loading: all === undefined, current,
    past: (all || []).filter((c) => c.dismissed_at),
    corner: open ? [] : waiting.slice(0, MOST).reverse(), // the newest is nearest the corner
    dismiss,
    // Its time is up. One that's still going stays in the panel until it's finished, and an insight until you've seen it.
    expire: useCallback((c) => (c.kind === 'busy' || (c.kind === 'plain' && isAgent(c)) ? tuck([c]) : dismiss([c])), [tuck, dismiss]),
    follow: (c) => { if (c.id === UPDATE) { window.location.reload(); return } if (c.kind === 'busy') tuck([c]); else dismiss([c]); navigate(c.url) },
  }
}
