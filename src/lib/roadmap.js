import { monthEnd, monthStart, shiftDay } from './dates.js'
import { daysBetween, occurrences } from './events.js'

// What can be shown. Its own goals and milestones are on to begin with, the rest are switched on in the filter.
export const SOURCES = [
  { id: 'roadmap', label: 'Goals and milestones', text: 'Added here' },
  { id: 'project', label: 'Projects', text: 'By their start and finish dates' },
  { id: 'launch', label: 'Launches', text: 'Go-live dates from Launch' },
  { id: 'event', label: 'Long events', text: 'Calendar events over several days' },
]
export const LANES = [{ id: 'now', label: 'Now', text: 'By the end of this month' }, { id: 'next', label: 'Next', text: 'The 3 months after' }, { id: 'later', label: 'Later', text: 'After that, or no date yet' }]
export const addMonths = (d, n) => { let m = monthStart(d); for (let i = 0; i < Math.abs(n); i++) m = n > 0 ? shiftDay(monthEnd(m), 1) : monthStart(shiftDay(m, -1)); return m }

// Everything as one kind of thing: { key, source, kind, ref, title, org_id, color, start, end, done, over, late, lane }.
// Events are found between `from` and `to`, as repeating ones never end.
export function buildRoadmap({ roadmap, projects, launches, events, on, today, from, to }) {
  const out = []
  const put = (source, kind, ref, start, end, more) => {
    const a = start || end || null, b = end || start || null
    const x = { key: `${source}:${ref.id}`, source, kind, ref, title: ref.title, org_id: ref.org_id, color: ref.color, start: a, end: b, done: false, lane: null, ...more }
    x.over = !!b && b < today
    x.late = x.over && !x.done && source !== 'event'
    // What's late still needs doing, so it counts as now.
    const at = a && (a < today ? today : a)
    x.lane ||= !at ? 'later' : at <= monthEnd(today) ? 'now' : at < addMonths(today, 4) ? 'next' : 'later'
    out.push(x)
  }
  if (on.roadmap) for (const r of roadmap) put('roadmap', r.start_on && r.end_on && r.end_on !== r.start_on ? 'Goal' : r.start_on || r.end_on ? 'Milestone' : 'Goal', r, r.start_on, r.end_on, { done: !!r.done, lane: r.lane })
  // A project with no dates goes by its status.
  if (on.project) for (const p of projects) put('project', 'Project', p, p.start_on, p.end_on, { done: p.status === 'done', lane: p.start_on || p.end_on ? null : { progress: 'now', backlog: 'next' }[p.status] })
  if (on.launch) for (const l of launches) put('launch', 'Launch', l, l.live ? l.live_on || l.go_live : l.go_live, null, { done: !!l.live })
  if (on.event) for (const o of occurrences(events, from, to)) if (o.from !== o.to && !o.missed) put('event', 'Event', o.event, o.from, o.to, { key: `event:${o.key}`, x: o })
  return out.sort((a, b) => (a.start || '9').localeCompare(b.start || '9') || (a.end || '9').localeCompare(b.end || '9') || a.title.localeCompare(b.title))
}

// Where a bar sits between two dates, as percentages, or null if it's outside them.
export function placeBar(x, from, to) {
  if (!x.start || x.end < from || x.start > to) return null
  const total = daysBetween(from, to) + 1, a = Math.max(0, daysBetween(from, x.start)), b = Math.min(total, daysBetween(from, x.end) + 1)
  return { left: (a / total) * 100, width: ((b - a) / total) * 100, before: x.start < from, after: x.end > to }
}
