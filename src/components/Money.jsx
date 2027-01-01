import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../App.jsx'
import { MONEY_REPEATS as REPEATS, dayOf, fmtDate, nextDate, today } from '../lib/dates.js'
import { billsAhead, settledNow } from '../lib/paymentRun.js'
import { budgets, flow, paidOn, pounds, summary, thisMonth, transactions } from '../lib/money.js'
import { IconLeft, IconRight } from './Icons.jsx'
import { OrgDot } from './OrgTile.jsx'
import OrgSelect from './OrgSelect.jsx'
import PaymentRun from './PaymentRun.jsx'
import Scenarios from './Scenarios.jsx'
import Subscriptions, { useSubscriptions } from './Subscriptions.jsx'
import { useKept } from '../lib/useKept.js'

const KINDS = [
  { id: 'bill', label: 'Bill', ph: 'e.g. Van insurance', done: 'Paid' },
  { id: 'sub', label: 'Subscription', ph: 'e.g. Phone', done: 'Paid' },
  { id: 'owed', label: 'Owed to me', ph: 'e.g. Invoice for website', done: 'Received' },
  { id: 'account', label: 'Account', ph: 'e.g. Current account' },
]

// The dashboard's Money section. Overview is always first.
export default function Money(props) {
  const [tab, setTab] = useKept('money-tab', 'Overview')
  const subs = useSubscriptions(props.list)
  if (props.list.error) return <p className="notice" style={{ margin: 0 }}>{props.list.error}</p>
  return (
    <div className="stack">
      <div className="tabs-line" role="group" aria-label="Money">
        {['Overview', 'Transactions', 'Subscriptions', 'Payment Run', 'Budget', 'Scenarios'].map((t) => <button key={t} type="button" aria-pressed={t === tab} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      <BankCheck bank={props.bank} />
      {tab === 'Overview' ? <Overview {...props} subs={subs} onTransactions={() => setTab('Transactions')} onSubscriptions={() => setTab('Subscriptions')} />
        : tab === 'Transactions' ? <Transactions list={props.list} bank={props.bank} subs={subs} />
        : tab === 'Subscriptions' ? <Subscriptions subs={subs} />
        : tab === 'Payment Run' ? <PaymentRun list={props.list} subs={subs} />
        : tab === 'Scenarios' ? <Scenarios list={props.list} subs={subs} /> : <Budget list={props.list} />}
    </div>
  )
}

// Bank transactions that look like something already entered. They aren't counted until you say, so nothing counts twice.
function BankCheck({ bank }) {
  const { org, orgById } = useApp()
  const list = bank.waiting.filter((t) => !org || t.org_id === org || t.might_be.some((m) => m.org_id === org))
  if (!list.length) return null
  return (
    <section className="card" aria-label="Check these">
      <h2>Already entered?</h2>
      <p className="muted small" style={{ margin: 0 }}>These came from your bank and look like something in Money. They aren't counted until you choose.</p>
      <div className="list">
        {list.map((t) => (
          <div key={t.id} className="li b-check">
            <span className="m-date">{fmtDate(t.day)}</span>
            <div className="t"><b>{t.title}</b><small>{t.account}</small></div>
            <span className={`m-amount${t.amount > 0 ? ' m-in' : ''}`}>{t.amount > 0 ? '+' : '−'}{pounds(Math.abs(t.amount))}</span>
            <div className="row wrap">
              {t.might_be.slice(0, 3).map((m) => (
                <button key={m.id} type="button" className="btn ghost sm" disabled={bank.busy} onClick={() => bank.match(t.id, m.id)}>
                  <OrgDot org={orgById(m.org_id)} />It's {m.title}{m.day ? `, ${m.done ? '' : 'due '}${fmtDate(m.day)}` : ''}</button>
              ))}
              <button type="button" className="btn ghost sm" disabled={bank.busy} onClick={() => bank.keep(t.id)}>Something else</button>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

const netLabel = (n) => (n < 0 ? 'Shortfall' : n > 0 ? 'Surplus' : 'Even')
const Net = ({ n }) => <span className={n < 0 ? 'm-late' : n > 0 ? 'm-in' : ''}>{pounds(Math.abs(n))}{n !== 0 && <small>{netLabel(n).toLowerCase()}</small>}</span>

const DUE_KEY = 'endometer-money-due'

// What's still due this month, one by one, under In or Out.
const DueRows = ({ name, list, total, todo, none }) => (
  <>
    <tr className="m-due"><th scope="row">{name}</th><td /><td>{pounds(total)}</td><td>{list.length ? `${list.length} ${todo}` : none}</td></tr>
    {list.map((b) => (
      <tr key={b.id} className="m-due m-bill"><th scope="row" colSpan={2}>{b.title}{b.times > 1 ? ` × ${b.times}` : ''}</th><td>{pounds(b.sum)}</td>
        <td>{b.due && b.due < today() ? <span className="m-late">Overdue</span> : b.due ? fmtDate(b.due) : 'No date'}</td></tr>
    ))}
  </>
)

// This month's money in and out, and whether it leaves you up or short.
function MonthFlow({ rows, onMore }) {
  const { now, due, all, dueIn, dueOut } = thisMonth(rows)
  const [showDue, setShowDue] = useState(() => { try { return localStorage.getItem(DUE_KEY) !== 'off' } catch { return true } })
  const flip = () => { setShowDue(!showDue); try { localStorage.setItem(DUE_KEY, showDue ? 'off' : 'on') } catch { /* storage off */ } }
  const month = new Date().toLocaleDateString('en-GB', { month: 'long' })
  return (
    <section className="card m-flow" aria-label={`${month} in and out`}>
      <div className="row between wrap">
        <div><h2 style={{ margin: 0 }}>{month}: in and out</h2>
          <p className="m-verdict">{all.net === 0 ? 'On course to break even this month' : <>On course for a <b className={all.net < 0 ? 'm-late' : 'm-in'}>{pounds(Math.abs(all.net))} {netLabel(all.net).toLowerCase()}</b> this month</>}</p></div>
        <div className="row wrap">
          <button type="button" className="switch" role="switch" aria-checked={showDue} onClick={flip}><span aria-hidden="true" />Show due</button>
          <button type="button" className="btn ghost sm" onClick={onMore}>See transactions</button>
        </div>
      </div>
      <table>
        <thead><tr><td /><th scope="col">So far</th><th scope="col">Still to come</th><th scope="col">Whole month</th></tr></thead>
        <tbody>
          <tr><th scope="row">In</th>{[now, due, all].map((x, i) => <td key={i}>{pounds(x.cashIn)}</td>)}</tr>
          {showDue && <DueRows name="Due in" list={dueIn} total={due.cashIn} todo="to come" none="All received" />}
          <tr><th scope="row">Out</th>{[now, due, all].map((x, i) => <td key={i}>{pounds(x.cashOut)}</td>)}</tr>
          {showDue && <DueRows name="Due out" list={dueOut} total={due.cashOut} todo="to pay" none="All paid" />}
          <tr className="m-net"><th scope="row">Left over</th>{[now, due, all].map((x, i) => <td key={i}><Net n={x.net} /></td>)}</tr>
        </tbody>
      </table>
    </section>
  )
}

// Everything paid or received, a month at a time: settled bills, subscriptions and invoices, plus any added by hand.
const FILTERS = [['All', () => true], ['In', (r) => r.kind === 'owed'], ['Out', (r) => r.kind === 'bill']]
const shift = (month, n) => { const d = new Date(+month.slice(0, 4), +month.slice(5) - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }

// Goes back and forth through the months, up to this one.
function MonthPager({ month, onChange }) {
  return (
    <div className="pager">
      <button type="button" className="arr" aria-label="Previous month" onClick={() => onChange(shift(month, -1))}><IconLeft /></button>
      <h2 className="m-month" aria-live="polite">{new Date(`${month}-01T12:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h2>
      <button type="button" className="arr" aria-label="Next month" disabled={month >= today().slice(0, 7)} onClick={() => onChange(shift(month, 1))}><IconRight /></button>
    </div>
  )
}

// Picks a budget for money going out. Only budgets in the same organisation are offered.
function BudgetSelect({ rows, orgId, value, onChange, label }) {
  const list = rows.filter((r) => r.kind === 'budget' && (!orgId || r.org_id === orgId)).sort((a, b) => a.title.localeCompare(b.title))
  const select = (
    <select className="input" aria-label={label} value={list.some((b) => b.id === value) ? value : ''} onChange={(e) => onChange(e.target.value)}>
      <option value="">No budget</option>{list.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
    </select>
  )
  return label ? select : <label className="field"><span>Budget</span>{select}</label>
}
const hasBudgets = (rows, orgId) => rows.some((r) => r.kind === 'budget' && (!orgId || r.org_id === orgId))

// Monthly limits, and how much of each is spent or already spoken for.
const BUDGET_PICKS = ['Food', 'Fuel and travel', 'Subscriptions', 'Tools and parts', 'Household']

function Budget({ list }) {
  const { org, orgById, notify } = useApp()
  const [month, setMonth] = useState(() => today().slice(0, 7))
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [orgId, setOrgId] = useState('')
  const busy = useRef(false)
  const rows = list.rows || []
  const b = budgets(rows, month)

  async function add(e) {
    e.preventDefault()
    if (busy.current) return
    busy.current = true
    try { await list.add({ kind: 'budget', title, amount: Number(amount), org_id: org || orgId }); setTitle(''); setAmount('') } catch { /* shown as a toast */ }
    busy.current = false
  }
  const saveLimit = (x) => (e) => {
    const v = Number(e.target.value)
    if (e.target.value === '' || !(v > 0)) e.target.value = x.limit.toFixed(2)
    else if (v !== x.limit) list.update(x.id, { amount: v })
  }
  async function remove(x) {
    const was = rows.filter((r) => r.budget_id === x.id).map((r) => r.id)
    await list.remove(x.id)
    notify('Budget removed. What was in it is kept.', async () => {
      try { const n = await list.add({ kind: 'budget', title: x.title, amount: x.limit, org_id: x.org_id }); await Promise.all(was.map((id) => list.update(id, { budget_id: n.id }))) } catch { /* toast */ }
    })
  }

  return (
    <>
      <MonthPager month={month} onChange={setMonth} />
      <div className="m-top">
        <section className="card stat"><span>Budgeted</span><strong>{pounds(b.limit)}</strong><small>a month</small></section>
        <section className="card stat"><span>Spent</span><strong>{pounds(b.spent)}</strong><small>{b.due ? `and ${pounds(b.due)} still due` : 'from your budgets'}</small></section>
        <section className="card stat"><span>{b.left < 0 ? 'Over budget' : 'Left'}</span><strong className={b.left < 0 ? 'm-late' : b.left > 0 ? 'm-in' : ''}>{pounds(Math.abs(b.left))}</strong><small>after what's due</small></section>
        <section className="card stat"><span>Not in a budget</span><strong>{pounds(b.looseTotal)}</strong><small>spent elsewhere</small></section>
      </div>
      <section className="card"><h2>Budgets</h2><div className="list">
        {b.list.map((x) => {
          const o = orgById(x.org_id), over = x.left < 0, full = Math.max(x.limit, x.spent + x.due)
          return (
            <div key={x.id} className="m-budget">
              <div className="t"><b>{x.title}</b><small><OrgDot org={o} />{o?.name}</small></div>
              <label className="m-balance">£<input key={x.limit} className="input" type="number" inputMode="decimal" step="0.01" min="0.01" defaultValue={x.limit.toFixed(2)} aria-label={`Monthly limit for ${x.title}`}
                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} onBlur={saveLimit(x)} /></label>
              <button type="button" className="x" aria-label={`Remove ${x.title}`} onClick={() => remove(x)}>×</button>
              <div className={`m-bar${over ? ' over' : ''}`} aria-hidden="true"><span style={{ width: `${(x.spent / full) * 100}%` }} /><span className="due-part" style={{ width: `${(x.due / full) * 100}%` }} /></div>
              <p>{pounds(x.spent)} spent{x.due > 0 && ` · ${pounds(x.due)} still due`}<b className={over ? 'm-late' : 'm-in'}>{x.left === 0 ? 'All used' : `${pounds(Math.abs(x.left))} ${over ? 'over' : 'left'}`}</b></p>
            </div>
          )
        })}
        {!b.list.length && <p className="empty">{list.rows ? 'No budgets yet. Add one below, like Food or Fuel.' : 'Loading…'}</p>}
      </div></section>
      <form className="card stack" onSubmit={add}>
        <div className="form-row">
          <label className="field grow"><span>New budget</span><input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Fuel and travel" /></label>
          <label className="field m-num"><span>Monthly limit (£)</span><input className="input" type="number" inputMode="decimal" step="0.01" min="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" /></label>
          <OrgSelect value={orgId} onChange={setOrgId} />
          <button className="btn primary">Add budget</button>
        </div>
        <div className="chips" role="group" aria-label="Quick picks">{BUDGET_PICKS.map((p) => <button key={p} type="button" onClick={() => setTitle(p)}>{p}</button>)}</div>
      </form>
      {b.loose.length > 0 && b.list.length > 0 && (
        <section className="card"><h2>Not in a budget</h2><div className="list">
          {b.loose.map((r) => (
            <div key={r.id} className="li m-loose">
              <div className="t"><b>{r.title}</b><small><OrgDot org={orgById(r.org_id)} />{orgById(r.org_id)?.name} · {fmtDate(paidOn(r))}</small></div>
              <span className="m-amount">{pounds(r.amount)}</span>
              {hasBudgets(rows, r.org_id) ? <BudgetSelect rows={rows} orgId={r.org_id} value="" label={`Budget for ${r.title}`} onChange={(id) => list.update(r.id, { budget_id: id || null })} /> : <span className="muted small">No {orgById(r.org_id)?.name} budgets</span>}
            </div>
          ))}
        </div></section>
      )}
    </>
  )
}

function Transactions({ list, bank, subs }) {
  const { org, orgById, notify } = useApp()
  const [month, setMonth] = useState(() => today().slice(0, 7))
  const [budgetId, setBudgetId] = useState('')
  const [filter, setFilter] = useState('All')
  const [type, setType] = useState('out')
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(today)
  const [orgId, setOrgId] = useState('')
  const [accId, setAccId] = useState(null) // null = not chosen yet
  const busy = useRef(false)
  const rows = list.rows || []
  const { bills, owed, accounts: every } = summary(rows)
  const accounts = every.filter((a) => !a.from_bank) // the bank keeps connected ones right
  const matchTo = (r, id) => {
    const x = rows.find((y) => y.id === id)
    if (window.confirm(`Is ${r.title} (${pounds(r.amount)}) the payment for ${x.title}? ${x.title} will be marked ${x.kind === 'bill' ? 'paid' : 'received'}.`)) bank.matchRow(r.id, id)
  }
  const all = transactions(rows, month), f = flow(all)
  const shown = all.filter(FILTERS.find(([n]) => n === filter)[1])
  const inOrg = (id) => rows.some((r) => r.id === id && r.kind === 'budget' && r.org_id === (org || orgId))
  const acc = accounts.find((a) => a.id === (accId ?? (accounts.length === 1 ? accounts[0].id : '')))

  async function add(e) {
    e.preventDefault()
    if (busy.current) return
    busy.current = true
    try {
      const n = Number(amount), isIn = type === 'in'
      await list.add({ kind: isIn ? 'owed' : 'bill', subscription: type === 'sub', title, amount: n, done: true, done_on: date, org_id: org || orgId, ...(!isIn && inOrg(budgetId) ? { budget_id: budgetId } : {}) })
      if (acc) await list.update(acc.id, { amount: Math.round((Number(acc.amount) + (isIn ? n : -n)) * 100) / 100 })
      setTitle(''); setAmount(''); setMonth(date.slice(0, 7)); setFilter('All')
      notify(acc ? `Added · ${acc.title} updated` : 'Added')
    } catch { /* shown as a toast */ }
    busy.current = false
  }

  return (
    <>
      <div className="row between wrap">
        <MonthPager month={month} onChange={setMonth} />
        <div className="chips" role="group" aria-label="Show">{FILTERS.map(([n, test]) => <button key={n} type="button" aria-pressed={n === filter} onClick={() => setFilter(n)}>{n} · {all.filter(test).length}</button>)}</div>
      </div>
      <div className="m-top">
        <section className="card stat"><span>Money in</span><strong>{pounds(f.cashIn)}</strong></section>
        <section className="card stat"><span>Money out</span><strong>{pounds(f.cashOut)}</strong></section>
        <section className="card stat"><span>{f.net === 0 ? 'Left over' : netLabel(f.net)}</span><strong className={f.net < 0 ? 'm-late' : f.net > 0 ? 'm-in' : ''}>{pounds(Math.abs(f.net))}</strong></section>
        <section className="card stat"><span>Subscriptions paid</span><strong>{subs.ready ? pounds(subs.paidIn(month)) : '–'}</strong></section>
      </div>
      <section className="card">
        <div className="list">
          {shown.map((r) => {
            const o = orgById(r.org_id), isIn = r.kind === 'owed'
            return (
              <div key={r.id} className="li">
                <span className="m-date">{fmtDate(paidOn(r))}</span>
                <div className="t"><b>{r.title}</b><small><OrgDot org={o} />{o?.name}{rows.find((x) => x.id === r.budget_id) && ` · ${rows.find((x) => x.id === r.budget_id).title}`}{r.subscription && <span className="rep">Subscription</span>}{r.from_bank && <span className="rep">Bank</span>}</small></div>
                {r.from_bank === 'added' && (isIn ? owed : bills).length > 0 && (
                  <select className="input sm b-match" aria-label={`Match ${r.title} to something you entered`} disabled={bank.busy} value="" onChange={(e) => matchTo(r, e.target.value)}>
                    <option value="">{isIn ? 'Match to money owed…' : 'Match to a bill…'}</option>{(isIn ? owed : bills).map((x) => <option key={x.id} value={x.id}>{x.title}, {pounds(x.amount)}</option>)}
                  </select>
                )}
                <span className={`m-amount${isIn ? ' m-in' : ''}`}>{isIn ? '+' : '−'}{pounds(r.amount)}</span>
                <button type="button" className="x" aria-label={`Remove ${r.title}`} onClick={() => { list.remove(r.id); notify('Removed', () => list.add(r).catch(() => {})) }}>×</button>
              </div>
            )
          })}
          {!shown.length && <p className="empty">{!list.rows ? 'Loading…' : filter === 'All' ? 'Nothing this month. Things you mark Paid or Received appear here.' : 'None this month.'}</p>}
        </div>
      </section>
      <form className="card form-row" onSubmit={add}>
        <label className="field"><span>Add a transaction</span><select className="input" value={type} onChange={(e) => setType(e.target.value)}><option value="out">Money out</option><option value="in">Money in</option><option value="sub">Subscription</option></select></label>
        <label className="field grow"><span>Name</span><input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Fuel" /></label>
        <label className="field m-num"><span>Amount (£)</span><input className="input" type="number" inputMode="decimal" step="0.01" min="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" /></label>
        <label className="field"><span>Date</span><input className="input" type="date" required max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <OrgSelect value={orgId} onChange={setOrgId} />
        {type !== 'in' && (org || orgId) && hasBudgets(rows, org || orgId) && <BudgetSelect rows={rows} orgId={org || orgId} value={budgetId} onChange={setBudgetId} />}
        {accounts.length > 0 && <label className="field"><span>Update balance</span><select className="input" value={acc?.id || ''} onChange={(e) => setAccId(e.target.value)}><option value="">Leave as it is</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}</select></label>}
        <button className="btn primary">Add</button>
      </form>
    </>
  )
}

// Money at a glance: what's free to spend, how the month is going, and what's due.
function Overview({ list, bank, subs, toSort, onOpenQueue, onTransactions, onSubscriptions }) {
  const { org, orgById, notify } = useApp()
  const [kind, setKind] = useState('bill')
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [due, setDue] = useState('')
  const [repeat, setRepeat] = useState('once')
  const [budgetId, setBudgetId] = useState('')
  const [orgId, setOrgId] = useState('')
  const busy = useRef(false) // so a double tap doesn't add or pay something twice

  const m = summary(list.rows || []), ready = list.rows && subs.ready
  const ahead = ready ? billsAhead(subs.shown) : 0, settled = ready ? settledNow(subs.shown) : { of: 0 }
  const k = KINDS.find((x) => x.id === kind)
  const none = !m.accounts.length

  async function add(e) {
    e.preventDefault()
    if (busy.current) return
    busy.current = true
    const isBill = kind === 'bill' || kind === 'sub', where = org || orgId
    const dated = kind === 'account' ? {} : { due, repeat, ...(isBill && (list.rows || []).some((r) => r.id === budgetId && r.org_id === where) ? { budget_id: budgetId } : {}) }
    try { await list.add({ kind: kind === 'sub' ? 'bill' : kind, subscription: kind === 'sub', title, amount: Number(amount), org_id: org || orgId, ...dated }); setTitle(''); setAmount(''); setDue(''); setRepeat(kind === 'sub' ? 'monthly' : 'once') } catch { /* shown as a toast */ }
    busy.current = false
  }

  // Paid or received. A repeating one books the next in, and with a single account its balance is kept in step.
  async function settle(r) {
    if (!(await list.update(r.id, { done: true, done_on: today() }))) return
    const acc = m.accounts.length === 1 && !m.accounts[0].from_bank ? m.accounts[0] : null
    let next = null
    if (r.repeat !== 'once') try { next = await list.add({ org_id: r.org_id, kind: r.kind, title: r.title, amount: r.amount, subscription: !!r.subscription, ...(r.budget_id ? { budget_id: r.budget_id } : {}), repeat: r.repeat, due: nextDate(r.due, r.repeat) }) } catch { /* toast */ }
    if (acc) await list.update(acc.id, { amount: Math.round((Number(acc.amount) + (r.kind === 'bill' ? -r.amount : Number(r.amount))) * 100) / 100 })
    notify(`${r.kind === 'bill' ? 'Paid' : 'Received'}${acc ? ` · ${acc.title} updated` : none || m.accounts.every((a) => a.from_bank) ? '' : ' · update your balance to match'}`, async () => {
      await list.update(r.id, { done: false, done_on: null })
      if (next) await list.remove(next.id)
      if (acc) await list.update(acc.id, { amount: acc.amount })
    })
  }
  const remove = (r) => { list.remove(r.id); notify('Removed', () => list.add(r).catch(() => {})) }
  const saveBalance = (a) => (e) => {
    const v = Number(e.target.value)
    if (e.target.value === '' || !Number.isFinite(v)) e.target.value = a.amount
    else if (v !== Number(a.amount)) list.update(a.id, { amount: v })
  }

  const row = (r, action) => {
    const o = orgById(r.org_id), late = r.due && r.due < today()
    return (
      <div key={r.id} className="li">
        <div className="t"><b>{r.title}</b><small><OrgDot org={o} /><span>{o?.name}{r.subscription ? ' · Subscription' : ''}{r.repeat !== 'once' ? ` · ${REPEATS.find((x) => x.id === r.repeat)?.label}` : ''}{r.due ? <> · <span className={late ? 'm-late' : ''}>{late ? 'Overdue, ' : ''}{fmtDate(r.due)}</span></> : ''}</span></small></div>
        <span className="m-amount">{pounds(r.amount)}</span>
        <button type="button" className="btn ghost sm" aria-label={`${action}: ${r.title}`} onClick={() => settle(r)}>{action}</button>
        <button type="button" className="x" aria-label={`Remove ${r.title}`} onClick={() => remove(r)}>×</button>
      </div>
    )
  }

  return (
    <>
      <div className="m-top">
        <section className="card m-free" aria-label="Free to spend">
          <span>Free to spend</span>
          <strong>{!ready || none ? '–' : pounds(m.free - ahead)}</strong>
          <small>{none ? 'Add an account below to see this.' : `${pounds(m.balance)} in accounts, less bills due in the next 30 days`}</small>
        </section>
        <button type="button" className="card stat m-ahead" onClick={onSubscriptions}>
          <span>Bills, next 30 days</span><strong>{ready ? pounds(m.billsTotal + ahead) : '–'}</strong>
          {settled.of > 0 ? <><small>{settled.paid} of {settled.of} settled in {new Date().toLocaleDateString('en-GB', { month: 'long' })}</small><i aria-hidden="true"><i style={{ width: `${(settled.paid / settled.of) * 100}%` }} /></i></> : <small>going out</small>}
        </button>
        <section className="card stat"><span>Owed to you</span><strong>{list.rows ? pounds(m.owedTotal) : '–'}</strong><small>not counted until it arrives</small></section>
      </div>

      {list.rows && <MonthFlow rows={list.rows} onMore={onTransactions} />}

      <form className="card form-row" onSubmit={add}>
        <label className="field"><span>Add</span><select className="input" value={kind} onChange={(e) => { setKind(e.target.value); setRepeat(e.target.value === 'sub' ? 'monthly' : 'once') }}>{KINDS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
        <label className="field grow"><span>Name</span><input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder={k.ph} /></label>
        <label className="field m-num"><span>{kind === 'account' ? 'Balance (£)' : 'Amount (£)'}</span><input className="input" type="number" inputMode="decimal" step="0.01" min={kind === 'account' ? undefined : '0.01'} required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" /></label>
        {kind !== 'account' && <>
          <label className="field"><span>{kind === 'owed' ? 'Expected' : 'Due'}</span><input className="input" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
          <label className="field"><span>Repeat</span><select className="input" value={repeat} onChange={(e) => setRepeat(e.target.value)}>{REPEATS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
        </>}
        <OrgSelect value={orgId} onChange={setOrgId} />
        {(kind === 'bill' || kind === 'sub') && (org || orgId) && hasBudgets(list.rows || [], org || orgId) && <BudgetSelect rows={list.rows} orgId={org || orgId} value={budgetId} onChange={setBudgetId} />}
        <button className="btn primary">Add</button>
      </form>

      <div className="cols m-cards">
        <section className="card"><h2>Bills and subscriptions</h2><div className="list">
          {m.bills.map((r) => row(r, 'Paid'))}
          {!m.bills.length && <p className="empty">{list.rows ? 'No bills to pay.' : 'Loading…'}</p>}
        </div></section>
        <section className="card"><h2>Owed to you</h2><div className="list">
          {m.owed.map((r) => row(r, 'Received'))}
          {!m.owed.length && <p className="empty">{list.rows ? 'Nothing owed to you.' : 'Loading…'}</p>}
        </div></section>
        <section className="card"><div className="row between"><h2>Accounts</h2>{bank.accounts.length > 0 && <button type="button" className="btn ghost sm" disabled={bank.busy} onClick={bank.update}>{bank.busy ? 'Updating…' : 'Update'}</button>}</div><div className="list">
          {m.accounts.map((a) => {
            const o = orgById(a.org_id), feed = bank.accounts.find((b) => b.money_id === a.id)
            if (feed) return (
              <div key={a.id} className="li">
                <div className="t"><b>{a.title}</b><small><OrgDot org={o} />{o?.name}<span className="rep">Bank</span>{feed.synced_at ? `updated ${fmtDate(dayOf(feed.synced_at))}, ${new Date(feed.synced_at).toTimeString().slice(0, 5)}` : 'not updated yet'}</small>
                  {feed.problem && <small className="m-late">{feed.problem}</small>}</div>
                <span className="m-amount">{pounds(a.amount)}</span>
                <Link className="chip-link" to="/more/integrations" aria-label={`Manage ${a.title}`}>Manage</Link>
              </div>
            )
            return (
              <div key={a.id} className="li">
                <div className="t"><b>{a.title}</b><small><OrgDot org={o} />{o?.name} · updated {fmtDate(a.updated_at?.slice(0, 10))}</small></div>
                <label className="m-balance">£<input key={a.amount} className="input" type="number" inputMode="decimal" step="0.01" defaultValue={Number(a.amount).toFixed(2)} aria-label={`Balance of ${a.title}`}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} onBlur={saveBalance(a)} /></label>
                <button type="button" className="x" aria-label={`Remove ${a.title}`} onClick={() => remove(a)}>×</button>
              </div>
            )
          })}
          {none && <p className="empty">{list.rows ? 'No accounts yet.' : 'Loading…'}</p>}
        </div></section>
        <section className="card"><h2>To sort</h2><div className="list">
          {toSort.slice(0, 4).map((r) => <div key={r.id} className="li"><div className="t"><b>{r.title}</b><small><OrgDot org={orgById(r.org_id)} />{orgById(r.org_id)?.name}</small></div>{r.due && <span className="due">{r.due}</span>}</div>)}
          {!toSort.length && <p className="empty">Nothing in your Money queue.</p>}
        </div>{onOpenQueue && <button type="button" className="btn ghost sm" style={{ marginTop: 10 }} onClick={onOpenQueue}>Open Money queue</button>}</section>
      </div>
    </>
  )
}
