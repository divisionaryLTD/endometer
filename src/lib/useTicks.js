import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { useApp } from '../App.jsx'

const keyOf = (t) => t.routine_id || t.event_id

// What's been ticked off on one day, loaded a day at a time. `ready` is false until the routine SQL has been run.
export function useTicks(day, ready) {
  const { notify } = useApp()
  const [state, setState] = useState({ day: null, ids: [] })
  const wanted = useRef(day)
  wanted.current = day
  const load = useCallback(() => {
    if (ready) api.listTicks(day).then((rows) => { if (wanted.current === day) setState({ day, ids: rows.map(keyOf) }) }).catch((e) => notify(e.message))
  }, [day, ready, notify])
  useEffect(() => {
    load()
    const back = () => { if (!document.hidden) load() } // may have been ticked on another device
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [load])

  // `row` is { org_id } with either a routine_id or an event_id.
  async function set(row, on) {
    const id = keyOf(row)
    setState((s) => (s.day === day ? { day, ids: on ? [...s.ids.filter((x) => x !== id), id] : s.ids.filter((x) => x !== id) } : s))
    try { await api.setTick({ ...row, day }, on) } catch (e) { notify(e.message); load() }
  }
  return { loaded: state.day === day, has: (id) => state.day === day && state.ids.includes(id), set }
}
