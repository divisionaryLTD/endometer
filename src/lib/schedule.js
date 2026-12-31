import { useEffect, useMemo, useState } from 'react'
import { api } from './api.js'
import { shiftDay, today, weekday } from './dates.js'
import { occurrences } from './events.js'

const onDay = (r, d) => r.start_on <= d && (!r.ended_on || d < r.ended_on) && r.days.includes(weekday(d))
export const TICKED = 'endometer-ticked' // sent when something on the Schedule is ticked or unticked, once it's saved

// Everything on one day's Schedule, in the order it's shown. `plain` rows can't be ticked off, so they aren't counted.
export function scheduleRows(events, routine, day) {
  const rows = [
    ...occurrences(events || [], day, day).map((x) => ({
      id: x.event.id, x, title: x.event.title, org_id: x.event.org_id, at: x.from === day ? x.event.start_time?.slice(0, 5) : null,
      ref: { event_id: x.event.id }, plain: x.missed || x.from !== x.to, // a trip over several days isn't something to tick off
    })),
    ...(routine || []).filter((r) => onDay(r, day)).map((r) => ({ id: r.id, r, title: r.title, org_id: r.org_id, at: r.at_time?.slice(0, 5), ref: { routine_id: r.id } })),
  ]
  // All-day events first, then by time, then routine for any time of day.
  const rank = (a) => (a.at ? 1 : a.x ? 0 : 2)
  return rows.sort((a, b) => rank(a) - rank(b) || (a.at || '').localeCompare(b.at || '') || (a.r && b.r ? a.r.created_at.localeCompare(b.r.created_at) : a.title.localeCompare(b.title)))
}

// How much of each day's Schedule was ticked off, for the Schedule target in Tracking: [{ day, done, total }], leaving
// out days with nothing on. Null until it's loaded, and nothing is loaded unless there's a target that needs it.
export function useScheduleDays(events, routine, trackers) {
  const [ticks, setTicks] = useState(null)
  const from = (trackers || []).filter((t) => t.kind === 'schedule').map((t) => t.start_on).sort()[0]
  const now = today()
  useEffect(() => {
    if (!from) return
    let off = false, turn = 0
    const load = () => {
      const mine = ++turn // a slow answer never replaces a newer one
      api.listTicksFrom(from).then((l) => { if (!off && mine === turn) setTicks(new Set(l.map((t) => `${t.routine_id || t.event_id}:${t.day}`))) }).catch(() => { /* no connection: try again next time */ })
    }
    const back = () => { if (!document.hidden) load() } // may have been ticked on another device
    load()
    window.addEventListener(TICKED, load)
    document.addEventListener('visibilitychange', back)
    return () => { off = true; window.removeEventListener(TICKED, load); document.removeEventListener('visibilitychange', back) }
  }, [from])
  return useMemo(() => {
    if (!from || !ticks || !events || !routine) return null
    const out = []
    for (let day = from; day <= now; day = shiftDay(day, 1)) {
      const list = scheduleRows(events, routine, day).filter((a) => !a.plain)
      if (list.length) out.push({ day, done: list.filter((a) => ticks.has(`${a.id}:${day}`)).length, total: list.length })
    }
    return out
  }, [from, ticks, events, routine, now])
}
