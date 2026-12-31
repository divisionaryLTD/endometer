import { useState } from 'react'
import { useApp } from '../App.jsx'
import { monthEnd, monthStart, shiftDay, today, weekStart, weekday } from '../lib/dates.js'
import { VERDICTS, amountText, isYes, orgName, unitOf } from '../lib/tracking.js'
import { pounds } from '../lib/money.js'
import { IconLeft, IconRight } from './Icons.jsx'
import { OrgDot } from './OrgTile.jsx'
import { Bar } from './Tracking.jsx'
import { useKept } from '../lib/useKept.js'

const VIEWS = ['Day', 'Week', 'Month', 'Year']
const VIEW_KEY = 'endometer-performance'
const say = (d, opts) => new Date(`${d}T12:00`).toLocaleDateString('en-GB', opts)
const span = (from, to) => { const l = []; for (let d = from; d <= to; d = shiftDay(d, 1)) l.push(d); return l }
const months = (year) => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}-01`)

const PERIOD = {
  Day: { range: (d) => [d, d], move: shiftDay, name: (d) => say(d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) },
  Week: { range: (d) => [weekStart(d), shiftDay(weekStart(d), 6)], move: (d, n) => shiftDay(d, n * 7), name: (d) => `${say(weekStart(d), { day: 'numeric', month: 'short' })} – ${say(shiftDay(weekStart(d), 6), { day: 'numeric', month: 'short', year: 'numeric' })}` },
  Month: { range: (d) => [monthStart(d), monthEnd(d)], move: (d, n) => (n < 0 ? monthStart(shiftDay(monthStart(d), -1)) : shiftDay(monthEnd(d), 1)), name: (d) => say(d, { month: 'long', year: 'numeric' }) },
  Year: { range: (d) => [`${d.slice(0, 4)}-01-01`, `${d.slice(0, 4)}-12-31`], move: (d, n) => `${+d.slice(0, 4) + n}-01-01`, name: (d) => d.slice(0, 4) },
}
const status = (x) => (x.future ? 'To come' : x.verdict ? VERDICTS[x.verdict].label : x.targets.length ? 'In progress' : 'No daily targets')
// Today until it's decided: blue words and border, with no fill.
const look = (x) => x.verdict || (!x.future && x.targets.length ? 'busy' : '')

// The dashboard's Performance section: how each day, week, month and year went against your targets.
export default function Performance({ tracking, trackers, logs, done, onLog }) {
  const [view, setViewState] = useState(() => { try { const v = localStorage.getItem(VIEW_KEY); return VIEWS.includes(v) ? v : 'Month' } catch { return 'Month' } })
  const [at, setAt] = useKept('performance-at', today)
  const setView = (v) => { setViewState(v); try { localStorage.setItem(VIEW_KEY, v) } catch { /* storage off */ } }
  const error = trackers.error || logs.error
  if (error) return <p className="notice" style={{ margin: 0 }}>{error}</p>
  if (!trackers.rows || !logs.rows) return <div className="card"><p className="empty">Loading…</p></div>

  const p = PERIOD[view], [from, to] = p.range(at), now = today()
  const move = (n) => { const d = p.move(at, n); setAt(d > now ? now : d) }
  const open = (d, v = 'Day') => { setAt(d > now ? now : d); setView(v) }

  return (
    <div className="stack">
      <div className="row between wrap">
        <div className="pager">
          <button type="button" className="arr" aria-label={`Previous ${view.toLowerCase()}`} onClick={() => move(-1)}><IconLeft /></button>
          <h2 className="m-month p-name" aria-live="polite">{p.name(at)}</h2>
          <button type="button" className="arr" aria-label={`Next ${view.toLowerCase()}`} disabled={to >= now} onClick={() => move(1)}><IconRight /></button>
        </div>
        <div className="seg p-views" role="group" aria-label="Show by">{VIEWS.map((v) => <button key={v} type="button" aria-pressed={v === view} onClick={() => setView(v)}>{v}</button>)}</div>
      </div>
      {!tracking.list.length && <p className="notice" style={{ margin: 0 }}>Days are rated against your targets. Add some in Tracking and they'll show here. <button type="button" className="btn ghost sm" onClick={() => onLog(now)}>Open Tracking</button></p>}
      {view === 'Day' ? <Day tracking={tracking} logs={logs} done={done} d={at} onLog={onLog} /> : <>
        <Summary tracking={tracking} from={from} to={to} view={view} />
        {view === 'Week' && <Week tracking={tracking} from={from} to={to} onOpen={open} />}
        {view === 'Month' && <Month tracking={tracking} from={from} to={to} onOpen={open} />}
        {view === 'Year' && <Year tracking={tracking} from={from} onOpen={open} />}
        <Legend />
        <Longer tracking={tracking} from={from} to={to} view={view} />
      </>}
    </div>
  )
}

const periodsIn = (view) => (view === 'Week' ? ['week'] : ['week', 'month'])

function Summary({ tracking, from, to, view }) {
  const r = tracking.range(from, to, periodsIn(view))
  const share = r.outOf ? `${Math.round((r.hits / r.outOf) * 100)}%` : '–'
  return (
    <div className="m-top p-stats">
      <section className="card stat"><span>Good days</span><strong>{r.count.good}</strong><small>{r.rated ? `of ${r.rated} rated` : 'none rated yet'}</small></section>
      <section className="card stat"><span>Targets hit</span><strong>{share}</strong><small>{r.outOf ? `${r.hits} of ${r.outOf}` : 'nothing due yet'}</small></section>
      <section className="card stat"><span>Best run</span><strong>{r.best}</strong><small>good {r.best === 1 ? 'day' : 'days'} in a row</small></section>
    </div>
  )
}

function Legend() {
  return <div className="p-legend">{Object.entries(VERDICTS).map(([id, v]) => <span key={id}><i className={`p-key ${id}`} aria-hidden="true" /><b>{v.short}</b> {v.rule}</span>)}</div>
}

function DayCell({ x, onOpen, named }) {
  const label = `${say(x.d, { weekday: 'long', day: 'numeric', month: 'long' })}: ${status(x)}${x.targets.length ? `, ${x.hits} of ${x.targets.length} targets hit` : ''}`
  return (
    <button type="button" className={`p-day ${look(x)}${x.today ? ' now' : ''}`} disabled={x.future} aria-label={label} title={label} onClick={() => onOpen(x.d)}>
      <span className="p-date">{named && <em>{say(x.d, { weekday: 'short' })}</em>}{+x.d.slice(8)}</span>
      {x.targets.length > 0 && <><b>{x.verdict ? VERDICTS[x.verdict].short : 'So far'}</b><small>{x.hits}/{x.targets.length}</small></>}
    </button>
  )
}

function Month({ tracking, from, to, onOpen }) {
  return (
    <section className="card">
      <div className="p-grid p-heads" aria-hidden="true">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((n) => <span key={n}>{n}</span>)}</div>
      <div className="p-grid">
        {span(from, to).map((d, i) => <div key={d} style={i === 0 ? { gridColumnStart: weekday(d) } : undefined}><DayCell x={tracking.day(d)} onOpen={onOpen} /></div>)}
      </div>
    </section>
  )
}

function Week({ tracking, from, to, onOpen }) {
  const { orgById } = useApp()
  const days = span(from, to)
  const daily = tracking.list.filter((t) => t.period === 'day' && days.some((d) => tracking.due(t, d)))
  return (
    <>
      <section className="card"><div className="p-grid">{days.map((d) => <DayCell key={d} x={tracking.day(d)} onOpen={onOpen} named />)}</div></section>
      {daily.length > 0 && (
        <section className="card"><h2>Target by target</h2><div className="list">
          {daily.map((t) => (
            <div key={t.id} className="p-track">
              <div className="t"><b>{t.title}</b><small><OrgDot org={orgById(t.org_id)} />{orgName(t, orgById(t.org_id))}</small></div>
              <ul className="p-marks">
                {days.map((d) => {
                  const r = tracking.day(d).targets.find((x) => x.t.id === t.id), n = tracking.amount(t, d)
                  const word = !r ? (d > today() ? 'to come' : 'not due') : r.hit ? 'hit' : d === today() ? 'not yet' : 'missed'
                  return <li key={d} className={!r ? 'none' : r.hit ? 'hit' : d === today() ? 'open' : 'miss'}><span className="sr">{say(d, { weekday: 'long' })}: {word}{r && !isYes(t) ? `, ${amountText(t, n)} of ${amountText(t, r.target)}` : ''}</span><i aria-hidden="true">{say(d, { weekday: 'narrow' })}</i><b aria-hidden="true">{!r ? '·' : r.hit ? '✓' : isYes(t) ? (d === today() ? '' : '✕') : amountText(t, n)}</b></li>
                })}
              </ul>
            </div>
          ))}
        </div></section>
      )}
    </>
  )
}

function Year({ tracking, from, onOpen }) {
  return (
    <div className="p-year">
      {months(from.slice(0, 4)).map((m) => {
        const r = tracking.range(m, monthEnd(m)), name = say(m, { month: 'long' })
        return (
          <button key={m} type="button" className="card p-mini" disabled={m > today()} onClick={() => onOpen(m, 'Month')}
            aria-label={`${name}: ${r.rated ? `${r.count.good} good, ${r.count.okay} okay and ${r.count.off} off days` : 'no rated days'}`}>
            <span className="p-mini-h"><b>{name}</b>{r.rated > 0 && <small>{r.count.good} good</small>}</span>
            <span className="p-dots" aria-hidden="true">{span(m, monthEnd(m)).map((d, i) => <i key={d} className={`${look(tracking.day(d))}${d === today() ? ' now' : ''}`} style={i === 0 ? { gridColumnStart: weekday(d) } : undefined} />)}</span>
          </button>
        )
      })}
    </div>
  )
}

// Weekly and monthly targets. A year is totted up; shorter views show each one.
function Longer({ tracking, from, to, view }) {
  const { long } = tracking.range(from, to, periodsIn(view))
  if (!long.length) return null
  const ids = [...new Set(long.map((x) => x.t.id))]
  return (
    <section className="card"><h2>{view === 'Week' ? 'Weekly targets' : 'Weekly and monthly targets'}</h2><div className={view === 'Year' ? 'list' : 'list p-boxes'}>
      {view === 'Year'
        ? ids.map((id) => { const l = long.filter((x) => x.t.id === id), over = l.filter((x) => !x.open), hit = over.filter((x) => x.hit).length; return over.length > 0 && <div key={id} className="li"><div className="t"><b>{l[0].t.title}</b></div><span className="m-amount">{hit} of {over.length} {l[0].t.period}{over.length === 1 ? '' : 's'} hit</span></div> })
        : long.map((x) => <Result key={x.t.id + x.from} x={x} open={x.open} when={x.t.period === 'month' ? 'Whole month' : `${say(x.from, { day: 'numeric', month: 'short' })} – ${say(x.to, { day: 'numeric', month: 'short' })}`} />)}
    </div></section>
  )
}

function Result({ x, open, when, plan }) {
  const { orgById } = useApp()
  const { t, n, target, hit } = x, o = orgById(t.org_id), yes = isYes(t) && t.period === 'day'
  return (
    <div className={`t-row p-box ${hit ? 'hit' : open ? '' : 'miss'}`}>
      <div className="t"><b>{t.title}</b><small><OrgDot org={o} /><span>{[orgName(t, o), when].filter(Boolean).join(' · ')}</span></small></div>
      {!yes && <span className="t-n">{amountText(t, n)} / {amountText(t, target)} {unitOf(t)}</span>}
      {plan && <span className="t-n">{plan.done} of {plan.total} ticked off</span>}
      <span className={`p-tag ${hit ? 'hit' : open ? '' : 'miss'}`}>{hit ? '✓ Hit' : open ? 'Not yet' : '✕ Missed'}</span>
      {!yes && <Bar n={n} target={target} />}
      {plan && <Bar n={plan.done} target={plan.total} />}
    </div>
  )
}

function Day({ tracking, logs, done, d, onLog }) {
  const { orgById } = useApp()
  const x = tracking.day(d)
  const on = (kind) => done[kind].filter((r) => r.day === d)
  const groups = [['Inbox finished', on('inbox')], ['Inbox zero', on('inbox_zero')], ['Items finished', on('items')], ['Gone live', on('launches')], ['Money received', on('money_in')]]
  const extra = tracking.list.filter((t) => ['check', 'count'].includes(t.kind) && !x.targets.some((r) => r.t.id === t.id) && logs.rows.some((l) => l.day === d && l.tracker_id === t.id))
  const total = groups.reduce((n, [, l]) => n + l.length, 0)
  return (
    <>
      <section className={`card p-verdict ${look(x)}`}>
        <div><strong>{x.targets.length || x.future ? status(x) : 'Not rated'}</strong>
          <p>{x.targets.length ? `${x.hits} of ${x.targets.length} daily targets hit${x.today && x.hits < x.targets.length ? ' so far' : ''}` : 'No daily targets were due.'}</p></div>
        <button type="button" className="btn ghost sm" onClick={() => onLog(d)}>{x.today ? 'Log something' : 'Log or fix this day'}</button>
      </section>
      <div className="cols m-cards">
        <section className="card"><div className="p-top"><h2>Targets</h2>{x.targets.length > 0 && <span>{x.hits} of {x.targets.length} complete</span>}</div><div className="list p-boxes">
          {x.targets.map((r) => <Result key={r.t.id} x={r} open={x.today} plan={r.t.kind === 'schedule' && tracking.plan(d)} />)}
          {extra.map((t) => <div key={t.id} className="li"><div className="t"><b>{t.title}</b><small><OrgDot org={orgById(t.org_id)} />{t.period === 'day' ? 'Not due, but logged' : `Counts towards the ${t.period}`}</small></div><span className="m-amount">{t.kind === 'check' ? 'Done' : `${amountText(t, tracking.amount(t, d))} ${unitOf(t)}`}</span></div>)}
          {!x.targets.length && !extra.length && <p className="empty">Nothing was due or logged.</p>}
        </div></section>
        <section className="card"><h2>What got done in Endometer</h2><div className="list">
          {groups.filter(([, l]) => l.length).map(([name, l]) => (
            <div key={name} className="p-done"><h3>{name} · {name === 'Money received' ? pounds(l.reduce((n, r) => n + r.n, 0)) : l.length}</h3>
              <ul>{l.map((r) => <li key={r.id}><OrgDot org={orgById(r.org_id)} />{r.title}</li>)}</ul></div>
          ))}
          {!total && <p className="empty">Nothing finished {x.today ? 'yet today' : 'on this day'}.</p>}
        </div></section>
      </div>
    </>
  )
}
