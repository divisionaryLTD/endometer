import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { today } from '../lib/dates.js'
import { pounds } from '../lib/money.js'
import { cashAccounts, everydayBy, monthNow, nextMonth, paymentRun, settingFor, toDay, toPlace } from '../lib/paymentRun.js'
import { useKept } from '../lib/useKept.js'
import { IconLeft, IconRight } from './Icons.jsx'

const nth = (d) => `${d}${d > 10 && d < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][d % 10] || 'th'}`
const money = (n) => (n < 0 ? `−${pounds(-n)}` : pounds(n))
const whole = (n) => `£${Math.ceil(Math.abs(n)).toLocaleString('en-GB')}`
const say = (month, opts) => new Date(`${month}-01T12:00`).toLocaleDateString('en-GB', opts)
const uid = () => `p:${crypto.randomUUID ? crypto.randomUUID() : Date.now()}`
const NO_PLAN = {}

// A number you can type into, saved when you leave it.
export const Num = ({ label, value, onSave, min = 0 }) => (
  <label className="pr-num">{label} £<input key={value} className="input" type="number" inputMode="decimal" min={min} step="1" defaultValue={value}
    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
    onBlur={(e) => { const v = Number(e.target.value); if (e.target.value === '' || !(v >= min)) e.target.value = value; else if (v !== value) onSave(v) }} /></label>
)

// Money → Payment Run: the order to pay things in, and whether there'll be enough at each point.
export default function PaymentRun({ list, subs }) {
  const { notify } = useApp()
  const [month, setMonth] = useKept('run-month', () => (+today().slice(8) > 24 ? nextMonth(monthNow()) : monthNow()))
  const [account, setAccount] = useKept('run-account', '')
  const [saved, setSaved] = useState(null) // { ready, plans }
  const [error, setError] = useState('')
  const latest = useRef({})
  const queue = useRef(Promise.resolve()) // one save at a time, so the last one wins
  const [drag, setDrag] = useState(null)
  const [draft, setDraft] = useState(null) // the plan while you're dragging
  const held = useRef(null)

  useEffect(() => {
    let on = true
    api.listPlans().then((x) => { if (on) { latest.current = x.plans; setSaved(x) } }).catch((e) => on && setError(e.message))
    return () => { on = false }
  }, [])

  const rows = list.rows
  const { found, from, picks, ready } = subs
  const { cash, cards } = useMemo(() => (rows && from ? cashAccounts(rows, from) : { cash: [], cards: [] }), [rows, from])
  const auto = useMemo(() => (rows && from ? everydayBy(rows, found, from.of, cash) : {}), [rows, from, found, cash])

  const save = useCallback((key, plan) => {
    const was = latest.current
    latest.current = { ...was, [key]: plan }
    setSaved((s) => ({ ...s, plans: latest.current }))
    queue.current = queue.current.then(() => api.savePlan(key, plan)).catch((e) => {
      notify(e.message)
      return api.listPlans().then((x) => { latest.current = x.plans; setSaved(x) }).catch(() => {})
    })
  }, [notify])

  if (error) return <p className="notice" style={{ margin: 0 }}>{error}</p>
  if (!rows || !ready || !saved) return <div className="card"><p className="empty">Loading…</p></div>
  if (!saved.ready) return <p className="notice" style={{ margin: 0 }}>Payment Run isn't switched on yet. Run supabase/migrations/20261231170000_payment_runs.sql in Endometer's Supabase project, then reload this page.</p>
  if (!cash.length) return <div className="card"><p className="empty">Add an account in Overview first, so there's a balance to work from.</p></div>

  const at = cash.some((a) => a.id === account) ? account : ''
  const settings = saved.plans.settings || NO_PLAN, plan = draft || saved.plans[month] || NO_PLAN
  const ctx = { rows, found, picks, of: from.of, accounts: cash, cards, auto, settings, plans: { ...saved.plans, [month]: plan } }
  const run = paymentRun(month, ctx, at)
  const all = run.rows, name = say(month, { month: 'long' }), short = say(month, { month: 'short' })
  const set = (field, value) => save('settings', { ...settings, [field]: value })
  const setAt = (field) => (v) => set(field, { ...settings[field], [at]: v })
  const change = (next) => save(month, next)

  const { low, first, state, need } = run
  const cause = first.row ? first.row.name : 'everyday spending'
  const nextIn = all.find((x) => x.isIn && !x.planned && x.day >= first.d && all.indexOf(x) > (first.row ? all.indexOf(first.row) : -1))
  const addMoney = (amt, day) => {
    const p = { id: uid(), name: 'Money to get in', amt, day }
    let next = { ...plan, planned: [...(plan.planned || []), p] }
    if (at) set('account', { ...settings.account, [p.id]: at })
    // Ahead of anything else that day, so it's there in time.
    const ids = all.map((x) => x.id), i = all.findIndex((x) => x.day >= day)
    next = { ...next, order: [...ids.slice(0, i < 0 ? ids.length : i), p.id, ...(i < 0 ? [] : ids.slice(i)), ...(plan.order || []).filter((id) => !ids.includes(id))] }
    change(next)
  }
  const setPlanned = (id, patch) => change({ ...plan, planned: plan.planned.map((p) => (p.id === id ? { ...p, ...patch } : p)) })
  const drop = (x) => {
    const was = plan
    change(x.planned ? { ...plan, planned: plan.planned.filter((p) => p.id !== x.id) } : { ...plan, in: { ...plan.in, [x.id]: false } })
    notify(x.planned ? 'Removed' : `${x.name} left out of ${name}`, () => change(was))
  }
  const setFrom = (x, id) => set('account', { ...settings.account, [x.id.split(':').slice(0, 2).join(':')]: id })
  const moved = Object.keys(plan.days || {}).length > 0 || (plan.order || []).length > 0

  // Dragging. The mouse can take a block anywhere; a finger uses its handle, so the page still scrolls.
  const down = (e) => {
    const row = e.target.closest('[data-id]')
    if (!row || e.button > 0 || e.target.closest('input, select') || (e.target.closest('button') && !e.target.closest('[data-grip]')) || (e.pointerType !== 'mouse' && !e.target.closest('[data-grip]'))) return
    e.preventDefault()
    held.current = row.dataset.id
    e.currentTarget.setPointerCapture(e.pointerId)
    setDraft(plan); setDrag(held.current)
  }
  const move = (e) => {
    const id = held.current
    if (!id) return
    if (e.clientY > window.innerHeight - 90) window.scrollBy(0, 14); else if (e.clientY < 90) window.scrollBy(0, -14)
    const el = document.elementFromPoint(e.clientX, e.clientY), day = el?.closest('[data-day]'), over = el?.closest('[data-id]')
    if (day) {
      const d = +day.dataset.day
      if (d >= run.from && all.find((x) => x.id === id)?.day !== d) setDraft(toDay(plan, all, id, d))
      return
    }
    if (!over || over.dataset.id === id) return
    const a = all.findIndex((x) => x.id === id), b = all.findIndex((x) => x.id === over.dataset.id)
    if (a < 0 || b < 0) return
    const box = over.getBoundingClientRect(), low = e.clientY > box.top + box.height / 2
    if ((b > a && low) || (b < a && !low)) setDraft(toPlace(plan, all, id, b, run.from))
  }
  const up = (e) => {
    if (!held.current) return
    held.current = null; setDrag(null); setDraft(null)
    if (e.type === 'pointerup' && plan !== saved.plans[month] && plan !== NO_PLAN) change(plan)
  }
  const keys = (x) => (e) => {
    const by = { ArrowUp: -1, ArrowDown: 1 }[e.key]
    if (!by) return
    e.preventDefault()
    const i = all.findIndex((r) => r.id === x.id) + by
    if (i >= 0 && i < all.length) change(toPlace(plan, all, x.id, i, run.from))
  }

  // The chart, all on one scale with £0 as the line.
  const top = Math.max(...run.days.map((d) => d.bal), 1), bottom = Math.min(0, run.floor, ...run.days.map((d) => d.worst)), H = 150, y = (n) => ((top - n) / (top - bottom)) * H
  const sub = (x) => (x.planned ? 'Planned' : x.day !== x.usual ? `Moved from the ${nth(x.usual)}${x.isIn || x.late ? '' : ' · ask them to change the date'}` : x.isIn ? 'Expected in' : `Usually the ${nth(x.usual)}${x.varies ? ', amount varies' : ''}`)
  const PickAccount = ({ x }) => cash.length > 1 && (
    <select className="pr-from" aria-label={`Account for ${x.name}`} value={x.account || ''} onChange={(e) => setFrom(x, e.target.value)}>
      {!x.account && <option value="">Choose account</option>}{cash.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
    </select>
  )

  return (
    <>
      <div className="row between wrap">
        <div className="pager">
          <button type="button" className="arr" aria-label="Previous month" disabled={month <= monthNow()} onClick={() => setMonth(nextMonth(month, -1))}><IconLeft /></button>
          <h2 className="m-month" aria-live="polite">{say(month, { month: 'long', year: 'numeric' })}</h2>
          <button type="button" className="arr" aria-label="Next month" disabled={month >= nextMonth(monthNow(), 5)} onClick={() => setMonth(nextMonth(month))}><IconRight /></button>
        </div>
        {cash.length > 1 && <div className="chips" role="group" aria-label="Account">{[{ id: '', name: 'All accounts' }, ...cash].map((a) => <button key={a.id} type="button" aria-pressed={a.id === at} onClick={() => setAccount(a.id)}>{a.name}</button>)}</div>}
      </div>

      <section className={`card pr-verdict ${state}`} aria-live="polite">
        <div>
          <strong>{state === 'ok' ? 'Everything clears' : state === 'short' ? `${whole(low.bal - run.floor)} short by ${nth(low.d)} ${name}` : `Tight on ${nth(low.d)} ${name}`}</strong>
          <p>{state === 'ok' ? `The lowest you go is ${money(low.bal)}, on the ${nth(low.d)}.`
            : `${state === 'short' ? `${cause[0].toUpperCase()}${cause.slice(1)} on the ${nth(first.d)} is the first that won't be covered.` : `You'd be at ${money(low.bal)}, close to your limit.`} ${first.row && !first.row.isIn && nextIn ? `Drag ${first.row.name} below ${nextIn.name} on the ${nth(nextIn.day)}, or plan some money in.` : state === 'short' ? `You need ${whole(need)} more over the month, starting then.` : 'Move something later, or plan some money in.'}`}</p>
        </div>
        {state !== 'ok' && <button type="button" className="btn" onClick={() => addMoney(need, first.d)}>Plan {whole(need)} in</button>}
      </section>

      <section className="card pr-set" aria-label="What it works from">
        <div className="pr-start"><span>{month === monthNow() ? 'In your accounts now' : `Expected on 1 ${short}`}</span><b>{money(run.start)}</b></div>
        <Num label="Overdraft" value={-run.floor} onSave={setAt('overdraft')} />
        <Num label="Keep spare" value={run.spare} onSave={(v) => set('spare', v)} />
        <Num label="Everyday spending a week" value={settingFor(settings.everyday, auto, at, cash)} onSave={setAt('everyday')} />
      </section>

      <div className="stack" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <section className="card">
          <div className="row between wrap pr-head"><h2>Balance through {name}</h2><span className="muted small">Drop a payment on a day to move it there</span></div>
          <div className="pr-scroll"><div className="pr-chart" style={{ gridTemplateColumns: `repeat(${run.days.length}, minmax(0, 1fr))` }}>
            {run.floor < 0 && <i className="pr-limit" style={{ top: y(run.floor) }} title={`Overdraft limit, ${money(run.floor)}`} />}
            {run.days.map((d) => {
              const end = d.look === 'ok' ? d.bal : d.worst, a = y(Math.max(end, 0)), b = y(Math.min(end, 0))
              return (
                <div key={d.d} data-day={d.d} className={drag && all.find((x) => x.id === drag)?.day === d.d ? 'on' : ''} title={`${nth(d.d)} ${name}: ${money(d.bal)}`}>
                  <span style={{ height: H }}><i className={d.look} style={{ top: a, height: Math.max(2, b - a) }} /></span><b>{d.d}</b>
                  <em>{d.on.slice(0, 3).map((x) => <i key={x.id} className={x.isIn ? 'in' : ''} />)}</em>
                </div>
              )
            })}
          </div></div>
        </section>

        <section className="card">
          <div className="row between wrap pr-head">
            <div><h2>Order of payments</h2><p className="muted small">Drag a block to change when it's paid. This is your plan: it doesn't change the real date.</p></div>
            <div className="row wrap">{moved && <button type="button" className="btn ghost sm" onClick={() => { const was = plan; change({ ...plan, days: {}, order: [] }); notify('Back to usual dates', () => change(was)) }}>Back to usual dates</button>}
              <button type="button" className="btn primary sm" onClick={() => addMoney(100, state === 'ok' ? Math.max(run.from, 15) : first.d)}>+ Plan money in</button></div>
          </div>
          <div className="pr-list">
            {all.map((x) => (
              <div key={x.id} data-id={x.id} className={`pr-row${x.planned ? ' planned' : x.isIn ? ' in' : ''}${drag === x.id ? ' held' : ''}`}>
                <button type="button" className="pr-grip" data-grip aria-label={`Move ${x.name}, ${nth(x.day)} ${name}. Use the up and down arrow keys.`} onKeyDown={keys(x)}>
                  <svg width="16" height="20" viewBox="0 0 16 20" fill="currentColor" aria-hidden="true">{[4, 10, 16].flatMap((cy) => [5, 11].map((cx) => <circle key={`${cx}${cy}`} cx={cx} cy={cy} r="1.7" />))}</svg></button>
                <span className="pr-when">{x.day} {short}</span>
                <div className="t">{x.planned ? <input key={x.name} className="input sm" aria-label="What the money is" defaultValue={x.name} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== x.name) setPlanned(x.id, { name: v.slice(0, 80) }) }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /> : <b>{x.name}</b>}
                  <small><span>{sub(x)}</span><PickAccount x={x} /></small></div>
                {x.planned ? <label className="pr-num">+£<input key={x.amt} className="input" type="number" inputMode="decimal" min="0" aria-label={`Amount for ${x.name}`} defaultValue={x.amt} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} onBlur={(e) => { const v = Number(e.target.value); if (e.target.value === '' || !(v >= 0)) e.target.value = x.amt; else if (v !== x.amt) setPlanned(x.id, { amt: v }) }} /></label>
                  : <span className="m-amount pr-amt">{x.isIn ? '+' : ''}{money(x.amt)}</span>}
                <span className={`pr-bal ${x.look}`}><span className="sr">Balance after: </span>{money(x.bal)}</span>
                <button type="button" className="x" aria-label={x.planned ? `Remove ${x.name}` : `Leave ${x.name} out of ${name}`} onClick={() => drop(x)}>×</button>
              </div>
            ))}
            {!all.length && <p className="empty">Nothing to pay{month === monthNow() ? ' for the rest of this month' : ' this month'}.</p>}
          </div>
        </section>
      </div>

      {(run.left.length > 0 || run.lost.length > 0) && (
        <section className="card"><h2>Not counted</h2><div className="list">
          {run.lost.map((x) => <div key={x.id} className="li"><div className="t"><b>{x.name}</b><small>No account chosen, so it only counts in All accounts</small></div><span className="m-amount">{x.isIn ? '+' : ''}{money(x.amt)}</span><PickAccount x={x} /></div>)}
          {run.left.map((x) => <div key={x.id} className="li"><div className="t"><b>{x.name}</b><small>{x.why}</small></div><span className="m-amount">{x.isIn ? '+' : ''}{money(x.amt)}</span><button type="button" className="btn ghost sm" aria-label={`Add ${x.name}`} onClick={() => change({ ...plan, in: { ...plan.in, [x.id]: true } })}>Add</button></div>)}
        </div></section>
      )}
      <div className="p-legend"><span><i className="p-key good" aria-hidden="true" /><b>Clears</b></span><span><i className="p-key okay" aria-hidden="true" /><b>Tight</b> into the money you want to keep spare</span><span><i className="p-key off" aria-hidden="true" /><b>Short</b> past your limit</span>
        {cards.length > 0 && <span>{cards.map((c) => c.name).join(' and ')} isn't counted as money you have. Paying it off counts as a bill.</span>}</div>
    </>
  )
}
