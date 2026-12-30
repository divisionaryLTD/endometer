import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from './api.js'
import { useList } from './useList.js'
import { needsYou } from './agentModes.js'
import { useApp } from '../App.jsx'

const CHANGED = 'endometer-agents', GO = 'endometer-agents-go'
const tell = (name) => window.dispatchEvent(new Event(name))
// Call this after anything that might have given an agent something to do.
// Something has changed that the lists on the page should catch up with.
export const somethingChanged = () => tell(CHANGED)
// A card may be waiting: see cards.js.
export const cardsMayHaveChanged = Object.assign(() => tell(cardsMayHaveChanged.event), { event: 'endometer-cards' })
export const nudgeAgents = () => { tell(CHANGED); tell(GO) }
export function useAgentNews(fn) {
  useEffect(() => { const go = () => fn(); window.addEventListener(CHANGED, go); return () => window.removeEventListener(CHANGED, go) }, [fn])
}

// Whether agents are set up in Vercel, asked once for each visit. Null if it couldn't be checked, so it's asked again next time.
let asked = null
const setup = () => (asked ||= api.agentSetup().catch(() => { asked = null; return null }))

// Runs in App while Endometer is open: starts what's due, then does each waiting run, one at a time. While it's closed the
// database does the same, a minute behind: see supabase/migrations/20261230190000_agents_background.sql.
export function useAgentRunner(on) {
  useEffect(() => {
    if (!on) return
    let busy = false, again = false, off = false, pulse = null
    async function go() {
      if (off || document.hidden) return
      if (busy) { again = true; return }
      busy = true
      try {
        if ((await setup())?.ready) {
          if (await api.fireAutomations()) tell(CHANGED)
          const tried = new Set()
          for (;;) {
            const next = (await api.queuedAgents()).find((r) => !tried.has(r.id))
            if (!next || off) break
            tried.add(next.id)
            setTimeout(cardsMayHaveChanged, 1200) // by now it has started, so its card is there
            await api.workAgent(next.id).catch(() => {}) // it stays in line, and is tried again next time
            tell(CHANGED)
          }
          const now = await api.agentPulse()
          if (pulse !== null && now !== pulse) tell(CHANGED) // the background, or another device, has done something
          pulse = now
        }
      } catch { off = true } // the agents SQL hasn't been run yet, or the connection has gone: try again on the next visit
      busy = false
      if (again) { again = false; go() }
    }
    go()
    const t = setInterval(go, 60000), seen = () => { off = false; go() }
    window.addEventListener(GO, seen); document.addEventListener('visibilitychange', seen)
    return () => { off = true; clearInterval(t); window.removeEventListener(GO, seen); document.removeEventListener('visibilitychange', seen) }
  }, [on])
}

// Agents, their modes and what they've been doing. `error` is set until the agents SQL has been run.
export function useAgents() {
  const { notify } = useApp()
  const agents = useList('agents'), modes = useList('agent_modes')
  const [runs, setRuns] = useState(null)
  const [state, setState] = useState(undefined) // undefined = still asking, null = couldn't ask

  const reload = useCallback(() => api.listAgentRuns().then(setRuns).catch(() => setRuns((r) => r || [])), [])
  useEffect(() => { reload(); setup().then(setState) }, [reload])
  useAgentNews(reload)

  const all = useMemo(() => [...(agents.rows || [])].sort((a, b) => a.title.localeCompare(b.title)), [agents.rows])
  const byId = (id) => all.find((a) => a.id === id)
  const modesOf = (id) => (modes.rows || []).filter((m) => m.agent_id === id).sort((a, b) => a.position - b.position)
  const modeById = (id) => (modes.rows || []).find((m) => m.id === id)
  const modeName = (id) => { const m = modeById(id), a = m && byId(m.agent_id); return a ? `${a.title} in ${m.title}` : null }
  // The newest run for an inbox row. Runs come newest first.
  const latest = useMemo(() => { const map = new Map(); for (const r of runs || []) if (r.inbox_id && !map.has(r.inbox_id)) map.set(r.inbox_id, r); return map }, [runs])
  const runFor = (row) => latest.get(row?.id) || null
  const busyOn = (row) => { const r = runFor(row); return r && ['queued', 'running'].includes(r.status) ? r : null }

  const attempt = async (job, msg) => {
    try { const r = await job(); if (msg) notify(msg); nudgeAgents(); return r || true }
    catch (e) { notify(e.message); tell(CHANGED); return null }
  }
  return {
    ready: !!agents.rows && !!modes.rows, error: agents.error || modes.error, setup: state, agents, modes, all, byId, modesOf, modeById, modeName, runs, reload, runFor,
    // An agent is dealing with this row, so it stays out of your way. It shows if agents aren't set up, as nothing will come for it.
    working: (row) => !!state?.ready && !row.done && !!busyOn(row), busyOn,
    waiting: (row) => { const r = !row.done && runFor(row); return r && needsYou(r) ? r : null },
    start: (mode, name) => attempt(() => api.runAgent(mode.id), `${name} started in ${mode.title}`),
    accept: (run, picks, msg) => attempt(() => api.acceptAgent(run.id, picks), msg),
    close: (run, msg) => attempt(() => api.closeAgent(run.id), msg),
    again: (run, note, change) => attempt(() => api.againAgent(run.id, note, change), change ? `${run.agent_name} is carrying on in ${run.mode.next}` : `${run.agent_name} is having another go`),
  }
}
