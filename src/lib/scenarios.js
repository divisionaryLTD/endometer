// Works out Money → Scenarios: the months ahead if nothing changes, and with the changes you try out.
// Each month is worked out by Payment Run, so the two agree. Nothing here changes a real bill.
import { shiftDay, today } from './dates.js'
import { codeOf } from './recurring.js'
import { isOwn, itemsIn, monthNow, monthRun, nextMonth, settingFor } from './paymentRun.js'

export const num = (v) => Number(v) || 0
const paidOn = (r) => r.done_on || r.updated_at?.slice(0, 10) || ''
const isBack = (title) => /\b(reversal|refund|unpaid dd)\b/i.test(title)
// Which cash account something arrived in. With only one account there's no need to be told.
const into = (r, of, accounts) => of[r.id] || (accounts.length === 1 ? accounts[0].id : '')
const earned = (rows, of, accounts, test) => rows.filter((r) => r.kind === 'owed' && r.done && test(paidOn(r)) && !isOwn({ name: r.title }) && !isBack(r.title) && accounts.some((a) => a.id === into(r, of, accounts)))

// What usually comes in each month: the last three full months, or fewer if that's all there is, by account.
export function incomeBy(rows, of, accounts) {
  const now = monthNow(), list = earned(rows, of, accounts, (d) => d && d.slice(0, 7) < now && d.slice(0, 7) >= nextMonth(now, -3))
  const first = list.reduce((m, r) => (paidOn(r) < m ? paidOn(r) : m), now).slice(0, 7), months = [1, 2, 3].filter((n) => nextMonth(now, -n) >= first).length || 1, sum = {}
  for (const r of list) { const a = into(r, of, accounts); sum[a] = (sum[a] || 0) + Number(r.amount) }
  return Object.fromEntries(accounts.map((a) => [a.id, Math.round((sum[a.id] || 0) / months)]))
}

// The same bill has a new id each time it's booked in, so a change is kept against something that lasts.
function refOf(x, ctx) {
  const [from, id] = x.id.split(':')
  if (from === 's') return id
  return ctx.found.find((f) => f.entered?.id === id)?.code || `${x.amt > 0 ? 'in' : 'one'}:${codeOf(x.name.toUpperCase())}`
}

// The account it's paid from, or into: the one you chose, or where the bank saw it.
const whereOf = (x, ctx) => ctx.settings.account?.[x.id.split(':').slice(0, 2).join(':')] || x.account || ''

// How often, in the words used after an amount.
const PER = { Weekly: 'a week', Fortnightly: 'a fortnight', Monthly: 'a month', 'On and off': 'a month', Quarterly: 'a quarter', Yearly: 'a year' }
const PER_REPEAT = { weekly: 'a week', monthly: 'a month', yearly: 'a year', once: 'once' }

// Everything that's counted in the next year, once each, for the list of things to change.
export function usual(ctx, at) {
  const out = new Map()
  for (let i = 0; i < 12; i++) {
    const month = nextMonth(monthNow(), i)
    for (const x of itemsIn(month, ctx)) {
      const ref = refOf(x, ctx), account = whereOf(x, ctx), chosen = ctx.plans[month]?.in?.[x.id]
      if (out.has(ref) || (chosen === undefined ? x.why : !chosen) || (at && account !== at) || ctx.cards.some((c) => c.id === account)) continue
      const row = ctx.rows.find((r) => r.id === x.id.split(':')[1]), per = row ? PER_REPEAT[row.repeat] : PER[ctx.found.find((f) => f.code === ref)?.often] || 'each time'
      out.set(ref, { ref, name: x.name, amt: x.amt, day: x.usual, per, month, fixedDay: !['a week', 'a fortnight'].includes(per) })
    }
  }
  const everyday = settingFor(ctx.settings.everyday, ctx.auto, at, ctx.accounts), income = settingFor(ctx.settings.income, ctx.autoIn, at, ctx.accounts)
  return [
    { ref: 'income', name: 'Usual money in', amt: income, per: 'a month' }, { ref: 'everyday', name: 'Everyday spending', amt: -everyday, per: 'a week' },
    ...[...out.values()].sort((a, b) => (b.amt > 0) - (a.amt > 0) || a.name.localeCompare(b.name)),
  ]
}

// The next `span` months of a scenario: the lowest the balance gets in each one, and where it ends.
export function forecast(changes, ctx, at, span) {
  const now = monthNow(), on = (c, month) => month >= c.from, find = (ref, month) => changes.find((c) => c.ref === ref && on(c, month))
  const plans = Object.fromEntries(Object.entries(ctx.plans).map(([m, p]) => [m, { in: p.in }])) // what you've left out counts, but not money you only plan to get in
  const inBase = (x, month) => { const chosen = ctx.plans[month]?.in?.[x.id]; return x.amt > 0 && (chosen === undefined ? !x.why : chosen) && (!at || whereOf(x, ctx) === at) }

  const tweak = (month, items) => [
    ...items.flatMap((x) => {
      const c = find(refOf(x, ctx), month)
      if (!c) return [x]
      const amt = Math.sign(x.amt) * Math.abs(num(c.amt)), day = num(c.day)
      return amt ? [{ ...x, amt, ...(day ? { day, usual: day } : {}) }] : []
    }),
    ...changes.filter((c) => !c.ref && num(c.amt) && (c.often === 'once' ? month === c.from : on(c, month)))
      .map((c) => ({ id: `n:${c.key}`, name: c.name, amt: num(c.dir) * Math.abs(num(c.amt)), day: num(c.day) || 1, usual: num(c.day) || 1, account: c.account || (ctx.accounts.length === 1 ? ctx.accounts[0].id : ''), why: null })),
  ]
  // Everyday spending goes out a little each day. Usual money in arrives the same way, less anything already in or expected on a date.
  const daily = (month) => {
    const e = find('everyday', month), i = find('income', month)
    const out = e ? num(e.amt) : settingFor(ctx.settings.everyday, ctx.auto, at, ctx.accounts)
    const most = i ? num(i.amt) : settingFor(ctx.settings.income, ctx.autoIn, at, ctx.accounts)
    const dated = itemsIn(month, ctx).filter((x) => inBase(x, month)).reduce((n, x) => n + x.amt, 0)
    const had = month === now ? earned(ctx.rows, ctx.of, ctx.accounts, (d) => d.startsWith(now)).filter((r) => !at || into(r, ctx.of, ctx.accounts) === at).reduce((n, r) => n + Number(r.amount), 0) : 0
    const days = month === now ? daysLeft() : +shiftDay(`${nextMonth(month)}-01`, -1).slice(8)
    return out / 7 - (days ? Math.max(0, most - dated - had) / days : 0)
  }

  let bal = ctx.accounts.filter((a) => !at || a.id === at).reduce((n, a) => n + a.balance, 0)
  return Array.from({ length: span }, (_, i) => {
    const month = nextMonth(now, i), run = monthRun(month, bal, { ...ctx, plans, tweak, daily }, at)
    bal = run.end
    return { month, low: Math.round(run.low.bal * 100) / 100, end: run.end, state: run.state, floor: run.floor, spare: run.spare }
  })
}
const daysLeft = () => +shiftDay(`${nextMonth(monthNow())}-01`, -1).slice(8) - +today().slice(8)
