// Works out Money → Payment Run: what's due in a month, in what order, and the balance after each one.
// It only plans. Nothing here can move money or change when a company takes a payment.
import { nextDate, plusDays, shiftDay, today } from './dates.js'
import { monthOf, tile } from './recurring.js'

const pence = (n) => Math.round(n * 100) / 100
export const monthNow = () => today().slice(0, 7)
export const nextMonth = (month, n = 1) => monthOf(+month.slice(0, 4) * 12 + +month.slice(5) - 1 + n)
export const daysIn = (month) => new Date(+month.slice(0, 4), +month.slice(5), 0).getDate()
const dayOn = (month, d) => `${month}-${String(Math.min(Math.max(1, d), daysIn(month))).padStart(2, '0')}`

// A credit card isn't money you have, so it's left out. Paying one off is a bill like any other.
const isCard = (name) => /\b(card|credit|amex|visa|mastercard)\b/i.test(name)
// Moving money between your own accounts, and the bank's own charges, aren't bills to line up.
export const isOwn = (x) => /\b(internal transfer|transfer|savings?|interest|transaction fee)\b/i.test(x.name)

// The accounts to pay from, with their balances. One from the bank goes by its id there, as that's what payments are filed under.
export function cashAccounts(rows, from) {
  const all = rows.filter((r) => r.kind === 'account').sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
    .map((r) => ({ id: from.accounts.find((a) => a.money_id === r.id)?.id || r.id, name: r.title, balance: Number(r.amount), card: isCard(r.title) }))
  const cards = all.filter((a) => a.card), cash = all.filter((a) => !a.card)
  return { cards, cash: cash.map((a, i) => { const n = cash.slice(0, i).filter((b) => b.name === a.name).length; return { ...a, name: n ? `${a.name} (${n + 1})` : a.name } }) }
}

// What usually goes each week on everything that isn't a regular bill: the last eight weeks, by account.
export function everydayBy(rows, found, of, accounts) {
  const regular = new Set(found.filter((x) => !x.oneOff).flatMap((x) => x.list.map((p) => p.id))), since = shiftDay(today(), -56), sum = {}
  for (const r of rows) {
    const day = r.done_on || r.updated_at?.slice(0, 10), acc = of[r.id]
    if (r.kind !== 'bill' || !r.done || day <= since || regular.has(r.id) || !accounts.some((a) => a.id === acc) || isOwn({ name: r.title }) || Number(r.amount) >= 200) continue
    sum[acc] = (sum[acc] || 0) + Number(r.amount)
  }
  return Object.fromEntries(accounts.map((a) => [a.id, Math.round((sum[a.id] || 0) / 8)]))
}

// Everything that could go out or come in during a month. `why` says why one starts off left out.
export function itemsIn(month, { rows, found, picks, of }) {
  const now = month === monthNow(), first = now ? today() : `${month}-01`, last = dayOn(month, 31), out = []
  const add = (x) => out.push({ ...x, usual: +x.date.slice(8), day: +(x.date < first ? first : x.date).slice(8) })
  for (const r of rows) {
    if (r.done || !['bill', 'owed'].includes(r.kind)) continue
    const isIn = r.kind === 'owed', base = { name: r.title, amt: isIn ? Number(r.amount) : -r.amount, account: of[r.id] }
    if (!r.due) { if (now) add({ ...base, id: `m:${r.id}`, date: first, why: 'No date' }); continue }
    let n = 0
    for (let d = r.due; d <= last; d = nextDate(d, r.repeat)) {
      const late = d < today()
      if (d >= first || (now && late)) add({ ...base, id: `m:${r.id}${n ? `:${n}` : ''}`, date: d, late, why: late && isIn ? 'Expected before now' : null })
      n++
      if (r.repeat === 'once') break
    }
  }
  for (const x of found) {
    if (x.entered || x.oneOff || x.ended || isOwn(x) || !x.list.length) continue
    const base = { name: x.name, amt: -x.amount, account: x.account, varies: x.varies }, every = { Weekly: 7, Fortnightly: 14 }[x.often]
    if (every) {
      let n = 0
      for (let d = shiftDay(x.list.at(-1).day, every); d <= last; d = shiftDay(d, every)) if (d >= first) add({ ...base, id: `s:${x.code}:${n++}`, date: d, why: picks[x.code] === false ? 'Hidden in Subscriptions' : null })
      continue
    }
    const state = tile(x, month).state
    if (now ? x.list.some((p) => p.day.startsWith(month)) : x.step > 1 && state !== 'next') continue
    if (now && x.step > 1 && state !== 'due') continue
    const quiet = !x.step && (now || x.list.at(-1).day < shiftDay(today(), -45))
    add({ ...base, id: `s:${x.code}`, date: dayOn(month, x.day), why: picks[x.code] === false ? 'Hidden in Subscriptions' : quiet ? (now ? 'Not paid every month' : 'Not paid lately') : null })
  }
  return out
}

// Subscriptions and bills found in your payments that should go out in the next 30 days. Ones entered by hand are in summary().
export function billsAhead(shown) {
  const end = plusDays(30), out = []
  for (let m = monthNow(); m <= end.slice(0, 7); m = nextMonth(m)) out.push(...itemsIn(m, { rows: [], found: shown, picks: {}, of: {} }).filter((x) => !x.why && x.date <= end))
  return pence(out.reduce((n, x) => n - x.amt, 0))
}

// How many of this month's subscriptions and bills have been paid. Only ones expected this month are counted.
export function settledNow(shown) {
  const states = shown.map((x) => tile(x, monthNow()).state), paid = states.filter((s) => s === 'paid' || s === 'changed').length
  return { paid, of: paid + states.filter((s) => s === 'due').length }
}

export const settingFor = (map, auto, at, accounts) => map?.[at] ?? (at ? auto?.[at] || 0 : accounts.reduce((n, a) => n + (map?.[a.id] ?? auto?.[a.id] ?? 0), 0))

// One month in order. at is an account's id, or '' for all of them together.
// Scenarios uses it too: ctx.tweak changes what's due, and ctx.daily gives what goes out each day on top.
export function monthRun(month, start, ctx, at) {
  const plan = ctx.plans[month] || {}, now = month === monthNow(), from = now ? +today().slice(8) : 1, end = daysIn(month)
  const where = (x) => ctx.settings.account?.[x.id.split(':').slice(0, 2).join(':')] || x.account || ''
  const planned = (plan.planned || []).map((p) => ({ id: p.id, name: p.name, amt: Number(p.amt) || 0, usual: p.day, day: p.day, planned: true }))
  const due = itemsIn(month, ctx), every = [...(ctx.tweak ? ctx.tweak(month, due) : due), ...planned].map((x) => {
    const account = where(x), chosen = plan.in?.[x.id]
    return { ...x, account, isIn: x.amt > 0 || !!x.planned, card: ctx.cards.some((c) => c.id === account), day: Math.min(end, Math.max(from, plan.days?.[x.id] ?? x.day)), left: chosen === undefined ? !!x.why : !chosen }
  }).filter((x) => !x.card) // paid by credit card, so it doesn't leave your accounts until you pay the card
  const mine = every.filter((x) => !at || x.account === at)
  const place = new Map((plan.order || []).map((id, i) => [id, i]))
  // The same day: in the order you've put them, otherwise money out first, to be on the safe side.
  const sort = (a, b) => a.day - b.day || (place.has(a.id) && place.has(b.id) ? place.get(a.id) - place.get(b.id) : 0) || (a.isIn - b.isIn) || a.amt - b.amt
  const list = mine.filter((x) => !x.left).sort(sort)
  const daily = ctx.daily ? ctx.daily(month) : settingFor(ctx.settings.everyday, ctx.auto, at, ctx.accounts) / 7
  const floor = -settingFor(ctx.settings.overdraft, {}, at, ctx.accounts), spare = ctx.settings.spare ?? 50
  const kind = (b) => (b < floor ? 'short' : b < floor + spare ? 'tight' : 'ok')
  let bal = start
  const points = [], days = [], done = []
  for (let d = from; d <= end; d++) {
    if (!now || d > from) { bal -= daily; if (daily) points.push({ d, bal }) }
    let worst = Infinity
    for (const x of list.filter((y) => y.day === d)) {
      bal += x.amt
      const row = { ...x, bal: pence(bal), look: kind(pence(bal)) }
      done.push(row); points.push({ d, bal, row }); worst = Math.min(worst, bal)
    }
    if (worst === Infinity) worst = bal
    days.push({ d, bal: pence(bal), worst: pence(worst), look: kind(pence(worst)), on: done.filter((x) => x.day === d) })
  }
  const low = points.reduce((a, p) => (!a || p.bal < a.bal ? p : a), null) || { d: from, bal: start }
  const state = kind(pence(low.bal)), first = points.find((p) => kind(pence(p.bal)) === state) || low
  const left = mine.filter((x) => x.left).map((x) => ({ ...x, why: x.why || 'You left it out' }))
  return { month, start: pence(start), end: pence(bal), from, rows: done, days, low, first, state, floor, spare, daily, left, lost: at ? every.filter((x) => !x.account) : [], need: Math.max(5, Math.ceil((floor + spare - low.bal) / 5) * 5) }
}

// The month you're looking at. Each one starts with what the month before is expected to leave.
export function paymentRun(month, ctx, at) {
  let start = ctx.accounts.filter((a) => !at || a.id === at).reduce((n, a) => n + a.balance, 0), run
  for (let m = monthNow(); ; m = nextMonth(m)) { run = monthRun(m, start, ctx, at); if (m >= month) return run; start = run.end }
}

const orderWith = (ids, plan) => [...ids, ...(plan.order || []).filter((id) => !ids.includes(id))]
// Puts a payment on a day, after anything already there.
export function toDay(plan, rows, id, day) {
  const rest = rows.filter((x) => x.id !== id), n = rest.filter((x) => x.day <= day).length, ids = rest.map((x) => x.id)
  return { ...plan, days: { ...plan.days, [id]: day }, order: orderWith([...ids.slice(0, n), id, ...ids.slice(n)], plan) }
}
// Puts a payment at a place in the list. It keeps its day if that still fits, otherwise it takes the day of what's above it.
export function toPlace(plan, rows, id, i, from) {
  const x = rows.find((r) => r.id === id), rest = rows.filter((r) => r.id !== id), before = rest[i - 1], after = rest[i]
  const day = before && x.day < before.day ? before.day : after && x.day > after.day ? before?.day ?? from : x.day
  const ids = rest.map((r) => r.id)
  return { ...plan, days: { ...plan.days, [id]: day }, order: orderWith([...ids.slice(0, i), id, ...ids.slice(i)], plan) }
}
