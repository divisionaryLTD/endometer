import { CHANGELOG } from './changelog.js'
import { dayOf, monthEnd, monthStart, shiftDay, today, weekStart, weekday } from './dates.js'
import { paidOn, pounds } from './money.js'

export const PERIODS = [{ id: 'day', label: 'day' }, { id: 'week', label: 'week' }, { id: 'month', label: 'month' }]
export const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7]
// The ones marked auto count themselves from what's already in Endometer, for the tracker's organisation.
export const KINDS = [
  { id: 'check', label: 'Yes or no', yes: true },
  { id: 'count', label: 'A number I log' },
  { id: 'inbox', label: 'Inbox things finished', auto: true, unit: 'finished' },
  { id: 'inbox_zero', label: 'Inbox zero reached', auto: true, yes: true },
  { id: 'schedule', label: 'Schedule 75% complete or more', auto: true, yes: true },
  { id: 'items', label: 'Items finished', auto: true, unit: 'finished' },
  { id: 'launches', label: 'Launches gone live', auto: true, unit: 'live' },
  { id: 'money_in', label: 'Money received', auto: true },
  { id: 'changelog', label: 'Changelog entries added', auto: true, unit: 'entries' },
]
export const kindOf = (t) => KINDS.find((k) => k.id === t.kind) || KINDS[1]
export const isYes = (t) => !!kindOf(t).yes // either it happened that day or it didn't
export const timeOf = (stamp) => new Date(stamp).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

const num = (n) => Number(n).toLocaleString('en-GB', { maximumFractionDigits: 2 })
export const amountText = (t, n) => (t.kind === 'money_in' ? pounds(n) : num(n))
export const unitOf = (t) => (isYes(t) ? (t.period === 'day' ? '' : 'days') : t.unit || kindOf(t).unit || '')
const sum = (list) => Math.round(list.reduce((n, x) => n + x, 0) * 100) / 100

// A good day hits three quarters or more of its targets, and an okay one at least half.
export const VERDICTS = {
  good: { label: 'Good day', short: 'Good', rule: '75% or more of targets hit' },
  okay: { label: 'Okay day', short: 'Okay', rule: '50% or more' },
  off: { label: 'Off day', short: 'Off', rule: 'under 50%' },
}
export const SCHEDULE_SHARE = 0.75 // how much of a day's Schedule has to be ticked off to hit its target
const verdictOf = (share) => (share >= 0.75 ? 'good' : share >= 0.5 ? 'okay' : 'off')

// The changelog's dates are written out, like '30 December 2026'. It belongs to Endometer rather than an
// organisation, so its entries have no org_id and count wherever the tracker is.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const logDay = (s) => { const [d, m, y] = s.split(' '); return `${y}-${String(MONTHS.indexOf(m) + 1).padStart(2, '0')}-${d.padStart(2, '0')}` }
const CHANGES = CHANGELOG.map((x) => ({ day: logDay(x.date), n: x.items.length }))

// Each day the inbox was empty at some point, with when. If it's still clear the next day, that day counts too.
function clearDays(zeros) {
  const out = []
  for (const z of zeros || []) {
    const from = dayOf(z.at), to = z.until ? dayOf(z.until) : today()
    for (let d = from; d <= to; d = shiftDay(d, 1)) out.push({ id: z.id + d, org_id: z.org_id, day: d, at: d === from ? z.at : null, title: d === from ? `Cleared at ${timeOf(z.at)}` : 'Already clear from the day before', n: 1 })
  }
  return out.sort((a, b) => (a.at || '').localeCompare(b.at || ''))
}

// What's happened in Endometer, by the day it happened.
export function activity({ inbox, zeros, schedule, items, launches, money }) {
  return {
    inbox: (inbox || []).filter((r) => r.done).map((r) => ({ id: r.id, org_id: r.org_id, title: r.title, day: dayOf(r.updated_at), n: 1 })),
    inbox_zero: clearDays(zeros),
    // The Schedule is already the one you're looking at, so there's no org_id to match.
    schedule: (schedule || []).filter((x) => x.done / x.total >= SCHEDULE_SHARE).map((x) => ({ id: x.day, day: x.day, n: 1 })),
    schedule_days: new Map((schedule || []).map((x) => [x.day, x])),
    items: (items || []).filter((r) => r.status === 'done').map((r) => ({ id: r.id, org_id: r.org_id, title: r.title, day: dayOf(r.updated_at), n: 1 })),
    launches: (launches || []).filter((r) => r.live && r.live_on).map((r) => ({ id: r.id, org_id: r.org_id, title: r.title, day: r.live_on, n: 1 })),
    money_in: (money || []).filter((r) => r.kind === 'owed' && r.done).map((r) => ({ id: r.id, org_id: r.org_id, title: r.title, day: paidOn(r), n: Number(r.amount) })),
    changelog: CHANGES,
  }
}

// Inbox zero and the Schedule follow what you're looking at. In All organisations that's all of them together, so
// there's one target for each there, however many organisations have their own.
const FOLLOWS = ['inbox_zero', 'schedule']
export function inView(trackers, org) {
  if (org) return trackers
  const seen = new Set()
  return [...trackers].sort((a, b) => a.created_at.localeCompare(b.created_at)).flatMap((t) => {
    const key = `${t.kind} ${t.period}`
    if (!FOLLOWS.includes(t.kind) || t.ended_on) return [t]
    if (seen.has(key)) return []
    seen.add(key)
    return [{ ...t, org_id: null }]
  })
}
export const orgName = (t, o) => o?.name || (FOLLOWS.includes(t.kind) ? 'All organisations' : '')

// Everything Tracking and Performance need to know, worked out from the rows.
export function buildTracking(trackers, logs, done) {
  const now = today()
  const totals = new Map() // tracker id → day → amount
  const put = (id, day, n) => {
    if (!totals.has(id)) totals.set(id, new Map())
    const m = totals.get(id)
    m.set(day, (m.get(day) || 0) + n)
  }
  const manual = new Map(trackers.filter((t) => !kindOf(t).auto).map((t) => [t.id, t]))
  for (const l of logs) if (manual.has(l.tracker_id)) put(l.tracker_id, l.day, Number(l.amount))
  for (const t of trackers) if (kindOf(t).auto) for (const x of done[t.kind] || []) if (!x.org_id || x.org_id === t.org_id) put(t.id, x.day, x.n)
  // Yes or no counts once a day, however many times it was pressed or happened.
  for (const t of trackers) if (isYes(t)) for (const d of totals.get(t.id)?.keys() || []) totals.get(t.id).set(d, 1)

  // Logging an earlier day brings the start back to it.
  const starts = new Map(trackers.map((t) => {
    const first = manual.has(t.id) ? [...(totals.get(t.id)?.keys() || [])].sort()[0] : null
    return [t.id, first && first < t.start_on ? first : t.start_on]
  }))
  const list = [...trackers].sort((a, b) => a.created_at.localeCompare(b.created_at))
  const active = (t, day) => day >= starts.get(t.id) && (!t.ended_on || day < t.ended_on)
  // How much of the Schedule was ticked off that day. With nothing on it, there's nothing to hit.
  const plan = (day) => done.schedule_days?.get(day)
  const due = (t, day) => (t.kind !== 'schedule' || !!plan(day)) && t.period === 'day' && active(t, day) && (t.days?.length ? t.days : EVERY_DAY).includes(weekday(day))
  // Past days are judged by the target you had then.
  const targetOn = (t, day) => Number([...(t.history || [])].sort((a, b) => a.before.localeCompare(b.before)).find((h) => day < h.before)?.target ?? t.target)
  const amount = (t, from, to = from) => sum([...(totals.get(t.id) || [])].filter(([d]) => d >= from && d <= to).map(([, n]) => n))

  const result = (t, from, to) => {
    const target = targetOn(t, to < now ? to : now), n = amount(t, from, to)
    return { t, n, target, hit: n >= target }
  }

  // One day: which daily targets were due, which were hit, and what kind of day that makes it.
  const days = new Map()
  function day(d) {
    if (days.has(d)) return days.get(d)
    const targets = d > now ? [] : list.filter((t) => due(t, d)).map((t) => result(t, d, d))
    const hits = targets.filter((x) => x.hit).length
    let verdict = targets.length ? verdictOf(hits / targets.length) : null
    if (d === now && verdict !== 'good') verdict = null // today isn't over yet
    const out = { d, targets, hits, verdict, today: d === now, future: d > now }
    days.set(d, out)
    return out
  }

  // The week or month a day is in, for the targets that run over one.
  const spanOf = (period, d) => (period === 'week' ? [weekStart(d), shiftDay(weekStart(d), 6)] : [monthStart(d), monthEnd(d)])
  const inSpan = (t, d) => { const [from, to] = spanOf(t.period, d); return result(t, from, to) }

  // Weekly and monthly targets whose week or month ended in these dates (or is still going).
  function longer(from, to, periods) {
    const out = []
    for (const t of list.filter((x) => periods.includes(x.period))) {
      for (let d = from; d <= to;) {
        const [a, b] = spanOf(t.period, d)
        d = shiftDay(b, 1)
        if (a > now || b > to) continue
        const full = starts.get(t.id) <= a && (!t.ended_on || t.ended_on > b), r = result(t, a, b)
        const open = b >= now && !t.ended_on
        if (!(t.ended_on && t.ended_on <= a) && b >= starts.get(t.id) && (full || open || r.hit)) out.push({ ...r, from: a, to: b, open: open && !r.hit })
      }
    }
    return out
  }

  // Totals across a run of days. Today's misses don't count until it's over.
  function range(from, to, periods = ['week', 'month']) {
    const all = []
    for (let d = from; d <= to && d <= now; d = shiftDay(d, 1)) all.push(day(d))
    const count = { good: 0, okay: 0, off: 0 }
    let best = 0, run = 0
    for (const x of all) {
      if (x.verdict) count[x.verdict]++
      if (x.verdict === 'good') best = Math.max(best, ++run)
      else if (x.verdict) run = 0
    }
    const long = longer(from, to, periods)
    const hits = all.reduce((n, x) => n + x.hits, 0) + long.filter((x) => x.hit).length
    const outOf = all.reduce((n, x) => n + (x.today ? x.hits : x.targets.length), 0) + long.filter((x) => !x.open).length
    return { count, rated: count.good + count.okay + count.off, best, hits, outOf, long }
  }

  // Due days in a row that a daily target was hit, up to a day. Today only adds to it.
  function streak(t, d) {
    let n = 0
    for (let x = d; x >= starts.get(t.id); x = shiftDay(x, -1)) {
      if (!due(t, x)) continue
      if (result(t, x, x).hit) n++
      else if (x !== now) break
    }
    return n
  }

  return { list, active, due, plan, amount, day, inSpan, range, streak, targetOn }
}
