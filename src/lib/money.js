import { nextDate, plusDays, today } from './dates.js'

export const pounds = (n) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(n)
const round = (n) => Math.round(n * 100) / 100
const total = (list, f = (r) => Number(r.amount)) => list.reduce((n, r) => n + Math.round(f(r) * 100), 0) / 100 // added in pence

// Every time something falls due up to `end`. Overdue ones and ones with no date count once; repeats count each time.
function timesDue(b, end) {
  if (!b.due) return 1
  let n = 0
  for (let d = b.due; d <= end; d = nextDate(d, b.repeat)) { n++; if (b.repeat === 'once') break }
  return n
}
const falling = (list, end) => total(list, (b) => b.amount * timesDue(b, end))

export function summary(rows) {
  const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999')
  const accounts = rows.filter((r) => r.kind === 'account').sort((a, b) => a.created_at.localeCompare(b.created_at))
  const bills = rows.filter((r) => r.kind === 'bill' && !r.done).sort(byDue)
  const owed = rows.filter((r) => r.kind === 'owed' && !r.done).sort(byDue)
  const balance = total(accounts), billsTotal = falling(bills, plusDays(30)), owedTotal = total(owed)
  return { accounts, bills, owed, balance, billsTotal, owedTotal, monthly: total(bills.filter((b) => b.repeat === 'monthly')), free: round(balance - billsTotal) }
}

// Anything paid or received is a transaction, whether it came from a bill or was added by hand.
export const paidOn = (r) => r.done_on || r.updated_at.slice(0, 10)
export const transactions = (rows, month) => rows
  .filter((r) => ['bill', 'owed'].includes(r.kind) && r.done && paidOn(r).startsWith(month))
  .sort((a, b) => paidOn(b).localeCompare(paidOn(a)) || b.created_at.localeCompare(a.created_at))
export function flow(list) {
  const cashIn = total(list.filter((r) => r.kind === 'owed')), cashOut = total(list.filter((r) => r.kind === 'bill'))
  return { cashIn, cashOut, net: round(cashIn - cashOut), subs: total(list.filter((r) => r.subscription)) }
}

const endOf = (month) => `${month}-${String(new Date(+month.slice(0, 4), +month.slice(5), 0).getDate()).padStart(2, '0')}`

// How each budget is doing in a month. Bills still due only count in the current one.
export function budgets(rows, month) {
  const now = month === today().slice(0, 7), end = endOf(month)
  const spent = transactions(rows, month).filter((r) => r.kind === 'bill')
  const open = now ? rows.filter((r) => r.kind === 'bill' && !r.done) : []
  const list = rows.filter((r) => r.kind === 'budget').sort((a, b) => a.title.localeCompare(b.title)).map((b) => {
    const mine = (r) => r.budget_id === b.id, limit = Number(b.amount)
    const s = total(spent.filter(mine)), due = falling(open.filter(mine), end)
    return { ...b, limit, spent: s, due, left: round(limit - s - due) }
  })
  const ids = new Set(list.map((b) => b.id))
  const loose = spent.filter((r) => !ids.has(r.budget_id))
  return { list, loose, limit: total(list), spent: total(list, (b) => b.spent), due: total(list, (b) => b.due), left: total(list, (b) => b.left), looseTotal: total(loose) }
}

// This month: what's happened so far, what's still to come, and where that leaves you.
export function thisMonth(rows) {
  const month = today().slice(0, 7)
  const end = endOf(month)
  const m = summary(rows), now = flow(transactions(rows, month))
  const inDue = falling(m.owed.filter((r) => r.due), end), outDue = falling(m.bills, end) // money with no date isn't counted on
  const falls = (list) => list.map((b) => ({ ...b, times: timesDue(b, end) })).filter((b) => b.times).map((b) => ({ ...b, sum: round(b.amount * b.times) }))
  const dueIn = falls(m.owed.filter((r) => r.due)), dueOut = falls(m.bills)
  return { now, dueIn, dueOut, due: { cashIn: inDue, cashOut: outDue, net: round(inDue - outDue) }, all: { cashIn: round(now.cashIn + inDue), cashOut: round(now.cashOut + outDue), net: round(now.net + inDue - outDue) } }
}
