import { shiftDay } from './dates.js'

export const EVENT_REPEATS = [
  { id: 'once', label: 'Doesn\'t repeat' }, { id: 'weekly', label: 'Every week' }, { id: 'fortnightly', label: 'Every 2 weeks' },
  { id: 'monthly', label: 'Every month' }, { id: 'yearly', label: 'Every year' },
]
const stamp = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10))
export const daysBetween = (a, b) => Math.round((stamp(b) - stamp(a)) / 864e5)

// The start of the nth repeat, always counted from the first so the 31st doesn't drift to the 28th.
function nth(start, repeat, n) {
  if (repeat === 'weekly' || repeat === 'fortnightly') return shiftDay(start, n * (repeat === 'weekly' ? 7 : 14))
  const months = +start.slice(5, 7) - 1 + n * (repeat === 'yearly' ? 12 : 1), y = +start.slice(0, 4) + Math.floor(months / 12), m = months % 12
  const day = Math.min(+start.slice(8, 10), new Date(Date.UTC(y, m + 1, 0)).getUTCDate())
  return new Date(Date.UTC(y, m, day)).toISOString().slice(0, 10)
}

// Every time an event happens between two dates, repeats included: { key, event, from, to, missed }, in the order to show them.
export function occurrences(events, from, to) {
  const out = []
  for (const event of events) {
    const length = daysBetween(event.start_on, event.end_on)
    const last = event.repeat_until && event.repeat_until < to ? event.repeat_until : to
    for (let n = 0; ; n++) {
      const start = n ? nth(event.start_on, event.repeat, n) : event.start_on
      if (start > (n ? last : to)) break
      const end = shiftDay(start, length)
      if (end >= from && !event.skips?.includes(start)) out.push({ key: `${event.id}:${start}`, event, from: start, to: end, missed: !!event.missed?.includes(start) })
      if (!event.repeat || event.repeat === 'once') break
    }
  }
  // Longest first, then all-day before timed, so bars sit at the top.
  return out.sort((a, b) => a.from.localeCompare(b.from) || daysBetween(b.from, b.to) - daysBetween(a.from, a.to)
    || (a.event.start_time || '').localeCompare(b.event.start_time || '') || a.event.title.localeCompare(b.event.title))
}

// '13:00:00' as 1pm, '09:45' as 9:45am
export const clock = (t) => { const h = +t.slice(0, 2), m = t.slice(3, 5); return `${h % 12 || 12}${m === '00' ? '' : `:${m}`}${h < 12 ? 'am' : 'pm'}` }
// Whether it's over: its last day has gone, or it ended earlier today.
export const isPast = (x, day, time) => x.to < day || (x.to === day && !!x.event.start_time && !!x.event.end_time && x.event.end_time.slice(0, 5) <= time)
export const timesOf = (e) => (e.start_time ? clock(e.start_time) + (e.end_time ? ` to ${clock(e.end_time)}` : '') : 'All day')

// How long until an event starts, or that it's on now: { short: '2h', long: 'in 2h 15m', now }. Null once it's over.
export function countdown(x, day, time) {
  if (x.missed || isPast(x, day, time)) return null
  const days = daysBetween(day, x.from), start = x.event.start_time?.slice(0, 5), end = x.event.end_time?.slice(0, 5)
  const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5)
  const text = (m) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`)
  const left = start ? days * 1440 + mins(start) - mins(time) : null
  if (start && left > 0 && left < 1440) return { short: left < 60 ? `${left}m` : `${Math.floor(left / 60)}h`, long: `in ${text(left)}` }
  if (days > 0) return { short: `${days}d`, long: days === 1 ? 'tomorrow' : `in ${days} days` }
  if (!start) return x.from === x.to ? { short: 'today', long: 'today', now: true } : { short: 'now', long: 'on now', now: true }
  // Started already. With no end time there's no telling whether it's still going.
  if (x.to > day) return { short: 'now', long: 'on now', now: true }
  return end ? { short: 'now', long: `on now, ${text(mins(end) - mins(time))} left`, now: true } : null
}
