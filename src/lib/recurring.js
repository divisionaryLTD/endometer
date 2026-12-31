// Finds the subscriptions and bills in your payments, for Money → Subscriptions.
// Banks don't say what's a subscription, so it's worked out: three or more payments to the same place, on a steady pattern.
import { today } from './dates.js'

const median = (l) => { const s = [...l].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2 }
const pence = (n) => Math.round(n * 100) / 100
const monthNo = (d) => +d.slice(0, 4) * 12 + +d.slice(5, 7) - 1 // months counted in a row, so December and January are next to each other
export const monthOf = (n) => `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`
const daysApart = (a, b) => Math.round((new Date(`${b}T12:00`) - new Date(`${a}T12:00`)) / 864e5)
// How far two days of the month are apart, going round the end: the 30th and the 2nd are close.
const round30 = (a, b) => { const n = Math.abs(a - b); return Math.min(n, 30.4 - n) }

// Card payments can arrive as a long reference number with no name.
const nameless = (t) => /^\d{10,}$/.test(t)

// The same place can be spelt differently each time. Banks put an "INT'L" number in front, and the town, or the rate, after 18 letters.
export function payee(title, fromBank) {
  let t = title.trim()
  if (fromBank) t = t.replace(/^INT'?L\s+\d+\s+/i, '').slice(0, 18).replace(/\b(LTD|PLC)(?=[A-Z])/, '$1 ')
  return t.replace(/#?\d{4,}.*$/, '').replace(/^DNH\*/i, '').replace(/[\s*#-]+$/, '').replace(/\s+/g, ' ').trim() || title.trim()
}
const keyOf = (name) => name.toUpperCase().replace(/[^A-Z&]+/g, ' ').trim() || name.toUpperCase()
const pretty = (name) => (name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[\s*/&-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(Ltd|Plc|Dvla|Tv|Uk)\b/g, (w) => (w === 'Ltd' ? 'Ltd' : w.toUpperCase())) : name).replace(/\s*\*\s*/g, ' ')

// Moving your own money, paying off a card and bank charges repeat like bills, but would count spending twice. Hidden unless you choose them.
const NOT_BILLS = /\b(internal transfer|transfer|savings?|credit card|interest|transaction fee|f\/d gold|first direct visa|barclaycard|capital one|zable|amex|american express|mbna)\b/i
const IGNORE = /\b(reversal|unpaid dd|refund)\b/i

// A short code for a row, so the choices saved on your account stay small and don't hold names.
export const codeOf = (key) => { let h = 5381; for (const c of key) h = (h * 33 + c.charCodeAt(0)) >>> 0; return h.toString(36) }

const steady = (l) => { const m = median(l.map((p) => p.amount)); return l.every((p) => Math.abs(p.amount - m) <= m * 0.15) }
const BANDS = [['Weekly', 6, 8, 4], ['Fortnightly', 13, 15, 4], ['Quarterly', 80, 100, 3], ['Yearly', 350, 380, 3]]

// Whether a list of payments looks ongoing, and how often. Null if it doesn't.
function pattern(l, { loose = false, perMonth = 1.2 } = {}) {
  if (l.length < 3) return null
  const months = [...new Set(l.map((p) => monthNo(p.day)))].sort((a, b) => a - b)
  const span = months.at(-1) - months[0] + 1, days = l.map((p) => +p.day.slice(8))
  if (steady(l)) {
    const gaps = l.slice(1).map((p, i) => daysApart(l[i].day, p.day))
    const band = BANDS.find(([, from, to, least]) => l.length >= least && gaps.filter((g) => g >= from && g <= to).length >= gaps.length * 0.7)
    if (band) return { often: band[0] }
  }
  // Always the same amount, and only ever that: three payments is enough, even over two months.
  if (loose && months.length >= 2 && span === months.length && l.length <= months.length * 1.5 && l.every((p) => p.amount === l[0].amount)) return { often: 'Monthly' }
  if (months.length < 3 || l.length > months.length * perMonth) return null
  const off = Math.min(...days.map((d) => median(days.map((x) => round30(x, d))))) // how far from its usual day it tends to be
  const cover = months.length / span
  if (off > 5 || cover < 0.4) return null
  // Only a few payments, of wildly different amounts, is more likely shopping.
  const sizes = l.map((p) => p.amount)
  if (l.length < 5 && Math.max(...sizes) > Math.min(...sizes) * 5) return null
  return { often: cover >= 0.7 ? 'Monthly' : 'On and off' }
}

// Payments of nearly the same amount, so two subscriptions to one place are told apart.
function byAmount(l) {
  const out = []
  for (const p of [...l].sort((a, b) => a.amount - b.amount)) {
    const g = out.at(-1)
    if (g && p.amount <= g[0].amount * 1.12) g.push(p); else out.push([p])
  }
  return out.map((g) => g.sort((a, b) => a.day.localeCompare(b.day)))
}

const ONE_OFF = 50 // smaller ones are everyday spending
// Every subscription and bill in your Money rows, and the bigger one-offs. accountOf gives the bank account each row was paid
// from, by row id. often is how often you've said something is paid, by code: { code: 'Yearly' }.
export function recurring(rows, accountOf = {}, said = {}) {
  const groups = new Map(), open = new Map()
  for (const r of rows) {
    if (r.kind !== 'bill' || IGNORE.test(r.title)) continue
    const numbered = nameless(r.title), amount = Number(r.amount)
    const name = numbered ? `£${amount.toFixed(2)} card payment` : payee(r.title, r.from_bank === 'added')
    const key = numbered ? `CARD ${amount.toFixed(2)}` : keyOf(name)
    if (!r.done) { if (r.subscription || r.repeat !== 'once') { open.set(key, { r }); if (!groups.has(key)) groups.set(key, { name, numbered, list: [] }) } continue }
    if (!groups.has(key)) groups.set(key, { name, numbered, list: [] })
    groups.get(key).list.push({ id: r.id, day: r.done_on || r.updated_at.slice(0, 10), amount, org_id: r.org_id, title: r.title, account: accountOf[r.id], said: r.subscription || (r.repeat && r.repeat !== 'once') })
  }
  const found = []
  for (const [key, { name, numbered, list }] of groups) {
    list.sort((a, b) => a.day.localeCompare(b.day))
    const entered = open.get(key)?.r
    const add = (l, often, k = key, n = name) => found.push(describe({ key: k, name: pretty(n), often: (!entered && said[codeOf(k)]) || often, auto: often, list: l, entered, numbered }))
    // One you've marked as a subscription, or set to repeat, always counts.
    if (entered || list.some((p) => p.said)) { add(list, { weekly: 'Weekly', yearly: 'Yearly' }[entered?.repeat] || pattern(list)?.often || 'Monthly'); continue }
    const whole = !numbered && pattern(list, { loose: true })
    if (whole) { add(list, whole.often); continue }
    const parts = numbered ? [list] : byAmount(list)
    const good = parts.map((l) => [l, pattern(l, numbered ? { perMonth: 2 } : {})]).filter(([, p]) => p && p.often !== 'On and off')
    // Somewhere you shop all the time will have some amounts in common. Real ones make up a fair share of what goes there.
    for (const [l, p] of good) if (numbered || l.length >= list.length * 0.4) add(l, p.often, good.length > 1 ? `${key} ${Math.round(l.at(-1).amount)}` : key)
    // Paid once or twice. A yearly bill looks like this until it's been going for years, so you can say that it is one.
    if (!good.length && (said[codeOf(key)] || (list.length <= 2 && list.some((p) => p.amount >= ONE_OFF)))) add(list, 'One-off')
  }
  return found.sort((a, b) => a.name.localeCompare(b.name))
}

const EVERY = { Weekly: 1, Fortnightly: 1, Monthly: 1, 'On and off': 0, Quarterly: 3, Yearly: 12, 'One-off': 0 }

function describe({ key, name, often, auto, list, entered, numbered }) {
  const last = list.at(-1), days = list.map((p) => +p.day.slice(8)), step = EVERY[often]
  const jumps = list.slice(1).map((p, i) => Math.abs(p.amount / list[i].amount - 1))
  const oneOff = often === 'One-off', ended = !entered && !oneOff && !!last && daysApart(last.day, today()) > (step || 2) * 31 + 31
  return {
    key, code: codeOf(key), name, often, auto, oneOff, step, numbered, ended, entered, list,
    org_id: entered?.org_id || last.org_id, account: last?.account, amount: last ? last.amount : Number(entered.amount),
    day: entered?.due ? +entered.due.slice(8) : days.length ? Math.round(median(days)) : null,
    next: step > 1 && !ended && last ? monthOf(monthNo(last.day) + step) : null,
    varies: jumps.length > 2 && median(jumps) >= 0.1, // a usage bill is different every time, so a change isn't news
    bill: !NOT_BILLS.test(list.map((p) => p.title).join(' ') || name),
  }
}

// One tile: what happened with an item in a month ('YYYY-MM').
export function tile(x, month) {
  const n = monthNo(`${month}-01`), now = monthNo(today())
  const paid = x.list.filter((p) => p.day.startsWith(month)), sum = pence(paid.reduce((t, p) => t + p.amount, 0))
  if (paid.length) {
    const before = x.list.filter((p) => p.day < `${month}-01`).at(-1), latest = paid.at(-1)
    const changed = !x.varies && !x.oneOff && before && Math.abs(latest.amount / before.amount - 1) >= 0.1
    return { state: changed ? 'changed' : 'paid', sum, was: before?.amount, times: paid.length }
  }
  if (x.entered?.due?.startsWith(month)) return { state: n < now ? 'missed' : n > now ? 'next' : 'due', sum: Number(x.entered.amount) }
  const first = x.list[0], last = x.list.at(-1)
  if (!first || !x.step || n < monthNo(first.day)) return { state: 'none' }
  const at = monthNo(last.day)
  // Quarterly and yearly ones show what's coming. Monthly ones would only fill the page.
  if (n > now) return x.step > 1 && !x.ended && !x.entered && (n - at) % x.step === 0 ? { state: 'next', sum: x.amount } : { state: 'none' }
  if (x.ended && n > at) return { state: 'none' }
  if (x.step > 1) { // quarterly and yearly: only their own months count
    const from = monthNo(x.list.filter((p) => monthNo(p.day) < n).at(-1).day)
    if (n - from !== x.step) return { state: 'none' }
    if (n < now && x.list.some((p) => monthNo(p.day) === n + 1)) return { state: 'none' } // a little late
  } else if ([n - 1, n + 1].some((m) => x.list.filter((p) => monthNo(p.day) === m).length > 1) && !['Weekly', 'Fortnightly'].includes(x.often)) return { state: 'none', near: true } // paid just before or after
  if (x.entered && n > at) return { state: 'none' }
  return n === now ? { state: 'due', sum: x.amount } : { state: 'missed' }
}
