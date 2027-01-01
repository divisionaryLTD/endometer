import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { pounds } from '../lib/money.js'
import { cashAccounts, everydayBy, monthNow, nextMonth, settingFor } from '../lib/paymentRun.js'
import { forecast, incomeBy, num, usual } from '../lib/scenarios.js'
import { useKept } from '../lib/useKept.js'
import { Num } from './PaymentRun.jsx'

const nth = (d) => `${d}${d > 10 && d < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][d % 10] || 'th'}`
const say = (month, opts) => new Date(`${month}-01T12:00`).toLocaleDateString('en-GB', opts)
const long = (m) => say(m, { month: 'long' }), short = (m) => say(m, { month: 'short' }).slice(0, 3)
const whole = (n) => `${Math.round(n) < 0 ? '−' : ''}£${Math.abs(Math.round(n)).toLocaleString('en-GB')}`
const exact = (n) => (Number.isInteger(n) ? whole(Math.abs(n)) : pounds(Math.abs(n)))
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}${Math.random()}`)
const LOOK = { ok: 'Clears', tight: 'Tight', short: 'Short' }
const BASE = { id: 'base', name: 'As things are', color: 0, changes: [] }
const MOST = 3 // more lines than this are hard to tell apart
const NONE = []

const Segment = ({ label, options, value, onChange }) => (
  <div className="seg sc-seg" role="group" aria-label={label}>{options.map(([id, name]) => <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>{name}</button>)}</div>
)

// Money → Scenarios: the months ahead if nothing changes, next to versions where something does.
export default function Scenarios({ list, subs }) {
  const { notify } = useApp()
  const [span, setSpan] = useKept('sc-span', 6)
  const [view, setView] = useKept('sc-view', 'low')
  const [account, setAccount] = useKept('sc-account', '')
  const [pick, setPick] = useKept('sc-pick', 'base')
  const [hidden, setHidden] = useKept('sc-hidden', NONE)
  const [saved, setSaved] = useState(null) // { ready, plans }
  const [mine, setMine] = useState(NONE) // your scenarios
  const [error, setError] = useState('')
  const latest = useRef(NONE), timer = useRef(0), queue = useRef(Promise.resolve()), plans = useRef({})

  useEffect(() => {
    let on = true
    api.listPlans().then((x) => { if (on) { plans.current = x.plans; latest.current = x.plans.settings?.scenarios || NONE; setMine(latest.current); setSaved(x) } }).catch((e) => on && setError(e.message))
    return () => { on = false }
  }, [])

  // Saved a moment after you stop typing, or straight away if you leave.
  const store = useCallback(() => {
    if (!timer.current) return
    clearTimeout(timer.current); timer.current = 0
    const next = latest.current
    queue.current = queue.current.then(() => api.saveScenarios(next)).catch((e) => notify(e.message))
  }, [notify])
  useEffect(() => { window.addEventListener('pagehide', store); return () => { window.removeEventListener('pagehide', store); store() } }, [store])
  const change = (next) => { latest.current = next; setMine(next); clearTimeout(timer.current); timer.current = setTimeout(store, 600) }

  const rows = list.rows, { found, from, picks, ready } = subs
  const { cash, cards } = useMemo(() => (rows && from ? cashAccounts(rows, from) : { cash: [], cards: [] }), [rows, from])
  const at = cash.some((a) => a.id === account) ? account : ''
  const ctx = useMemo(() => (rows && ready && saved?.ready ? {
    rows, found, picks, of: from.of, accounts: cash, cards, settings: saved.plans.settings || {}, plans: saved.plans,
    auto: everydayBy(rows, found, from.of, cash), autoIn: incomeBy(rows, from.of, cash),
  } : null), [rows, ready, saved, found, picks, from, cash, cards])
  const things = useMemo(() => (ctx ? usual(ctx, at) : NONE), [ctx, at])
  const runs = useMemo(() => (ctx ? [BASE, ...mine].map((s) => ({ ...s, months: forecast(s.changes, ctx, at, span) })) : NONE), [ctx, mine, at, span])

  if (error) return <p className="notice" style={{ margin: 0 }}>{error}</p>
  if (!rows || !ready || !saved) return <div className="card"><p className="empty">Loading…</p></div>
  if (!saved.ready) return <p className="notice" style={{ margin: 0 }}>Scenarios isn't switched on yet. Run supabase/migrations/20261231170000_payment_runs.sql in Endometer's Supabase project, then reload this page.</p>
  if (!cash.length) return <div className="card"><p className="empty">Add an account in Overview first, so there's a balance to work from.</p></div>

  const settings = ctx.settings, start = cash.filter((a) => !at || a.id === at).reduce((n, a) => n + a.balance, 0)
  const set = (field, value) => {
    const next = { ...plans.current.settings, [field]: value }
    plans.current = { ...plans.current, settings: next }
    setSaved((s) => ({ ...s, plans: plans.current }))
    queue.current = queue.current.then(() => api.savePlan('settings', next)).catch((e) => notify(e.message))
  }
  const setAt = (field) => (v) => set(field, { ...settings[field], [at]: v })

  const base = runs[0], floor = base.months[0].floor, spare = base.months[0].spare, last = base.months.at(-1).month
  const look = (n) => (n < floor ? 'short' : n < floor + spare ? 'tight' : 'ok')
  const endOf = (s) => s.months.at(-1).end
  const judge = (s) => { const m = s.months.find((x) => x.state === 'short') || s.months.find((x) => x.state === 'tight'); return { state: m?.state || 'ok', month: m?.month } }
  const diff = (s) => { const d = Math.round(endOf(s) - endOf(base)); return d === 0 ? 'the same' : `${whole(Math.abs(d))} ${d > 0 ? 'better' : 'worse'}` }
  const sel = mine.find((s) => s.id === pick) || BASE
  const shown = runs.filter((s) => !hidden.includes(s.id))
  const free = [1, 2, 3].find((c) => !mine.some((s) => s.color === c))
  const canAdd = mine.length < MOST && !!free

  const add = (name, changes) => {
    const s = { id: newKey(), name, color: free, changes: changes.map((c) => ({ ...c, key: newKey() })) }
    change([...mine, s]); setPick(s.id)
  }
  const edit = (patch) => change(mine.map((s) => (s.id === sel.id ? { ...s, ...patch } : s)))
  const remove = () => { const was = mine, id = sel.id; change(mine.filter((s) => s.id !== id)); setPick('base'); notify(`${sel.name || 'Scenario'} deleted`, () => { change(was); setPick(id) }) }

  const b = judge(base), gap = Math.round(endOf(base) - start)
  return (
    <>
      <div className="row between wrap">
        <div className="row wrap"><span className="sc-ahead">Look ahead</span><Segment label="How far to look ahead" options={[[3, '3 months'], [6, '6 months'], [12, '12 months']]} value={span} onChange={setSpan} /></div>
        {cash.length > 1 && <div className="chips" role="group" aria-label="Account">{[{ id: '', name: 'All accounts' }, ...cash].map((a) => <button key={a.id} type="button" aria-pressed={a.id === at} onClick={() => setAccount(a.id)}>{a.name}</button>)}</div>}
      </div>

      <section className={`card pr-verdict ${b.state}`} aria-live="polite"><div>
        <strong>{b.state === 'ok' ? 'If nothing changes, everything clears' : b.state === 'short' ? `If nothing changes, you run short in ${long(b.month)}` : `If nothing changes, it gets tight in ${long(b.month)}`}</strong>
        <p>{gap === 0 ? 'About the same comes in as goes out.' : `Over the next ${span} months, ${whole(Math.abs(gap))} more ${gap < 0 ? 'goes out than comes in' : 'comes in than goes out'}.`} By the end of {long(last)} you'd {endOf(base) < 0 ? `be ${whole(-endOf(base))} overdrawn` : `have ${whole(endOf(base))}`}.</p>
      </div></section>

      <section className="card pr-set" aria-label="What it works from">
        <div className="pr-start"><span>In your accounts now</span><b>{whole(start)}</b></div>
        <Num label="Usual money in a month" value={settingFor(settings.income, ctx.autoIn, at, cash)} onSave={setAt('income')} />
        <Num label="Everyday spending a week" value={settingFor(settings.everyday, ctx.auto, at, cash)} onSave={setAt('everyday')} />
        <Num label="Overdraft" value={-floor || 0} onSave={setAt('overdraft')} />
        <Num label="Keep spare" value={spare} onSave={(v) => set('spare', v)} />
      </section>

      <div className="sc-cards">
        {runs.map((s) => {
          const j = judge(s), on = s.id === sel.id
          return (
            <div key={s.id} className={`card sc-card${on ? ' on' : ''}`}>
              <button type="button" aria-pressed={on} onClick={() => setPick(s.id)}>
                <span className="sc-name"><i className={`sc-dot c${s.color}`} aria-hidden="true" /><span>{s.name || 'Untitled'}</span></span>
                <span className={`sc-pill ${j.state}`}>{j.state === 'ok' ? 'Clears every month' : `${LOOK[j.state]} in ${long(j.month)}`}</span>
                <span><strong>{whole(endOf(s))}</strong><small>at the end of {long(last)}{s.id !== 'base' && ` · ${diff(s)}`}</small></span>
              </button>
              <label><input type="checkbox" checked={!hidden.includes(s.id)} onChange={(e) => setHidden(e.target.checked ? hidden.filter((x) => x !== s.id) : [...hidden, s.id])} />Show in comparison</label>
            </div>
          )
        })}
        {canAdd && <button type="button" className="sc-new" onClick={() => add('New scenario', [])}><b>+ New scenario</b><small>Starts as a copy of how things are</small></button>}
      </div>

      <div className="sc-work">
        <Chart shown={shown} base={base} sel={sel.id} view={view} setView={setView} span={span} endOf={endOf} last={last} floor={floor} />
        {sel.id === 'base' ? <Included things={things} canAdd={canAdd} onTry={() => add('New scenario', [])} />
          : <Editor key={sel.id} s={sel} things={things} edit={edit} remove={remove} copy={canAdd ? () => add(`${sel.name} copy`, sel.changes) : null} at={at} cash={cash} />}
      </div>

      <section className="card">
        <div className="row between wrap pr-head"><h2>Side by side</h2><span className="muted small">{view === 'low' ? 'Lowest balance each month' : 'Balance at the end of each month'}</span></div>
        {!shown.length ? <p className="empty">Nothing to compare. Tick Show in comparison on a scenario above.</p> : (
          <div className="sc-scroll" tabIndex={0} role="region" aria-label="Scenarios side by side">
            <table className="sc-table" style={{ minWidth: 300 + span * 72 }}>
              <thead><tr><th scope="col">Scenario</th>{base.months.map((m) => <th key={m.month} scope="col">{short(m.month)}</th>)}<th scope="col">By end of {short(last)}</th></tr></thead>
              <tbody>{shown.map((s) => (
                <tr key={s.id}>
                  <th scope="row"><div><i className={`sc-key c${s.color}`} aria-hidden="true" /><span>{s.name || 'Untitled'}</span></div></th>
                  {s.months.map((m) => { const k = look(m[view]); return <td key={m.month}><div className={`sc-cell ${k}`}>{whole(m[view])}<span className="sr">, {LOOK[k].toLowerCase()}</span></div></td> })}
                  <td><b>{s.id === 'base' ? '–' : diff(s)}</b></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
      <div className="p-legend"><span><i className="p-key good" aria-hidden="true" /><b>Clears</b></span><span><i className="p-key okay" aria-hidden="true" /><b>Tight</b> into the money you want to keep spare</span><span><i className="p-key off" aria-hidden="true" /><b>Short</b> past your limit</span>
        <span>These are estimates. Trying a scenario doesn't change your real bills.</span></div>
    </>
  )
}

// Each scenario as a line, all on one scale with £0 marked.
function Chart({ shown, base, sel, view, setView, span, endOf, last, floor }) {
  const [hover, setHover] = useState(null)
  const all = shown.flatMap((s) => s.months.map((m) => m[view])).concat(0), lo = Math.min(...all), hi = Math.max(...all)
  const rough = Math.max(hi - lo, 100) / 5, mag = 10 ** Math.floor(Math.log10(rough)), step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= rough)
  const bottom = Math.floor(lo / step) * step, top = Math.max(Math.ceil(hi / step) * step, bottom + step)
  const X = (i) => ((i + 0.5) / span) * 100, Y = (n) => ((top - n) / (top - bottom)) * 100
  const ticks = Array.from({ length: Math.round((top - bottom) / step) + 1 }, (_, i) => bottom + i * step)
  const best = shown.filter((s) => s.id !== 'base').sort((a, b) => endOf(b) - endOf(a))[0], lead = best ? Math.round(endOf(best) - endOf(base)) : 0
  const ends = shown.map((s) => ({ s, y: Y(s.months.at(-1)[view]) })).sort((a, b) => a.y - b.y)
  ends.forEach((e, i) => { if (i) e.y = Math.max(e.y, ends[i - 1].y + 5) }) // so close ones can still be read
  const over = ends.length ? Math.max(0, ends.at(-1).y - 100) : 0
  const tip = hover !== null && hover < span && shown.length > 0
  return (
    <section className="card sc-chart">
      <div className="row between wrap">
        <div><h2>{lead > 0 ? `${best.name || 'Untitled'} leaves you ${whole(lead)} better off by the end of ${long(last)}` : `Your balance over the next ${span} months`}</h2>
          <p className="muted small">{view === 'low' ? 'The lowest your balance gets each month' : 'What\'s left at the end of each month'}</p></div>
        <Segment label="Which balance to show" options={[['low', 'Lowest point'], ['end', 'Month end']]} value={view} onChange={setView} />
      </div>
      <div className="sc-lines">{shown.map((s) => <span key={s.id}><i className={`sc-key c${s.color}`} aria-hidden="true" />{s.name || 'Untitled'}</span>)}</div>
      <div className="sc-plot" onPointerLeave={() => setHover(null)}>
        <i className="sc-under" style={{ top: `${Y(0)}%` }} />
        {ticks.map((t) => <div key={t} className={`sc-tick${Math.abs(t) < 0.01 ? ' zero' : ''}`} style={{ top: `${Y(t)}%` }}><span>{whole(t)}</span></div>)}
        {floor < 0 && floor > bottom && <i className="sc-limit" style={{ top: `${Y(floor)}%` }} title={`Overdraft limit, ${whole(floor)}`} />}
        {tip && <i className="sc-hair" style={{ left: `${X(hover)}%` }} />}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Balance by month for each scenario. The same figures are in the table below.">
          {shown.map((s) => <polyline key={s.id} className={`c${s.color}${s.id === sel ? ' on' : ''}`} points={s.months.map((m, i) => `${X(i)},${Y(m[view])}`).join(' ')} vectorEffect="non-scaling-stroke" />)}
        </svg>
        {shown.flatMap((s) => s.months.map((m, i) => <i key={`${s.id}${m.month}`} className={`sc-dot sc-at c${s.color}`} style={{ left: `${X(i)}%`, top: `${Y(m[view])}%` }} />))}
        {ends.map((e) => <b key={e.s.id} style={{ left: `${X(span - 1)}%`, top: `${e.y - over}%` }}>{whole(e.s.months.at(-1)[view])}</b>)}
        {base.months.map((m, i) => <div key={m.month} className="sc-col" style={{ left: `${(i / span) * 100}%`, width: `${100 / span}%` }} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}><span>{short(m.month)}</span></div>)}
        {tip && (
          <div className="sc-tip" style={hover < span / 2 ? { left: `calc(${X(hover)}% + 12px)` } : { right: `calc(${100 - X(hover)}% + 12px)` }}>
            <b>{say(base.months[hover].month, { month: 'long', year: 'numeric' })}</b>
            {shown.map((s) => <div key={s.id}><i className={`sc-key c${s.color}`} aria-hidden="true" /><span>{s.name || 'Untitled'}</span><b>{whole(s.months[hover][view])}</b></div>)}
          </div>
        )}
      </div>
    </section>
  )
}

// What the first scenario counts, so you can see where its figures come from.
function Included({ things, canAdd, onTry }) {
  return (
    <section className="card sc-side">
      <h2>What "As things are" includes</h2>
      <p className="muted small">Your regular payments, and money expected in, carried on at today's amounts.</p>
      <div className="sc-inc">{things.map((x) => (
        <div key={x.ref}><span>{x.name}</span><small>{x.per === 'once' ? `once, ${nth(x.day)} ${short(x.month)}` : x.per === 'a month' && x.day ? nth(x.day) : x.per}</small><b>{x.amt > 0 ? '+' : x.amt < 0 ? '−' : ''}{exact(x.amt)}</b></div>
      ))}</div>
      {canAdd && <button type="button" className="btn primary block" onClick={onTry}>Try changing something</button>}
    </section>
  )
}

// The changes in one scenario.
function Editor({ s, things, edit, remove, copy, at, cash }) {
  const months = Array.from({ length: 12 }, (_, i) => nextMonth(monthNow(), i)), next = months[1]
  const put = (key, patch) => edit({ changes: s.changes.map((c) => (c.key === key ? { ...c, ...patch } : c)) })
  const addOld = (ref) => { const x = things.find((t) => t.ref === ref); if (x) edit({ changes: [...s.changes, { key: newKey(), ref, name: x.name, amt: Math.abs(x.amt), from: next }] }) }
  const addNew = () => edit({ changes: [...s.changes, { key: newKey(), name: 'New money in', dir: 1, amt: 100, day: 1, from: next, often: 'monthly', account: at || (cash.length === 1 ? cash[0].id : '') }] })
  const left = things.filter((t) => !s.changes.some((c) => c.ref === t.ref))
  return (
    <section className="card sc-side" aria-label={`Change ${s.name}`}>
      <div className="sc-title">
        <label className="field grow"><span>Scenario name</span><input className="input" maxLength={60} value={s.name} onChange={(e) => edit({ name: e.target.value })} /></label>
        {copy && <button type="button" className="btn ghost" onClick={copy}>Copy</button>}
        <button type="button" className="btn ghost" onClick={remove}>Delete</button>
      </div>
      <h3>What's different</h3>
      {!s.changes.length && <p className="empty">Nothing yet, so this matches how things are. Pick something below to change it.</p>}
      {s.changes.map((c) => {
        const x = c.ref && things.find((t) => t.ref === c.ref), amt = Math.abs(num(c.amt))
        const d = Math.round((x ? Math.sign(x.amt || (c.ref === 'everyday' ? -1 : 1)) * amt - x.amt : c.ref ? 0 : num(c.dir) * amt) * 100) / 100, per = x ? x.per : c.often === 'once' ? 'once' : 'a month'
        const name = x ? x.name : c.name, moved = x && num(c.day) && num(c.day) !== x.day
        return (
          <div key={c.key} className="sc-change">
            <div className="row">
              {c.ref ? <div className="t"><b>{name}</b><small>{x ? `Now ${exact(x.amt)} ${x.per === 'once' ? '' : x.per}${x.day && x.fixedDay ? `, on the ${nth(x.day)}` : ''}` : at ? 'Not paid from this account' : 'No longer in your payments'}</small></div>
                : <input className="input" aria-label="What it is" maxLength={60} value={c.name} onChange={(e) => put(c.key, { name: e.target.value })} />}
              <span className={`sc-effect${d > 0 ? ' m-in' : d < 0 ? ' m-late' : ''}`}>{d ? `${d > 0 ? '+' : '−'}${exact(d)} ${per}` : moved ? 'New date' : 'No change'}</span>
              <button type="button" className="x" aria-label={`Undo the change to ${name}`} onClick={() => edit({ changes: s.changes.filter((y) => y.key !== c.key) })}>×</button>
            </div>
            <div className="sc-fields">
              {!c.ref && <label className="field"><span>Type</span><select className="input" value={c.dir} onChange={(e) => put(c.key, { dir: +e.target.value })}><option value={1}>Money in</option><option value={-1}>Money out</option></select></label>}
              <label className="field sc-amt"><span>Amount £</span><input className="input" type="number" inputMode="decimal" min="0" step="any" value={c.amt} onChange={(e) => put(c.key, { amt: e.target.value })} /></label>
              {(!c.ref || (x?.fixedDay && x.day)) && <label className="field sc-day"><span>On day</span><input className="input" type="number" inputMode="numeric" min="1" max="31" value={c.day ?? x.day} onChange={(e) => put(c.key, { day: e.target.value })} /></label>}
              <label className="field"><span>{c.often === 'once' ? 'In' : 'From'}</span><select className="input" value={c.from < months[0] ? months[0] : c.from} onChange={(e) => put(c.key, { from: e.target.value })}>{months.map((m) => <option key={m} value={m}>{short(m)}</option>)}</select></label>
              {!c.ref && <label className="field"><span>How often</span><select className="input" value={c.often} onChange={(e) => put(c.key, { often: e.target.value })}><option value="monthly">Monthly</option><option value="once">Just once</option></select></label>}
              {!c.ref && cash.length > 1 && <label className="field"><span>Account</span><select className="input" value={c.account || ''} onChange={(e) => put(c.key, { account: e.target.value })}><option value="">Any</option>{cash.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
              {c.ref && amt > 0 && !['income', 'everyday'].includes(c.ref) && <button type="button" className="btn ghost" aria-label={`Stop ${name}`} onClick={() => put(c.key, { amt: 0 })}>Stop it</button>}
            </div>
          </div>
        )
      })}
      <div className="sc-add">
        <select className="input" aria-label="Change something you already have" value="" disabled={!left.length || s.changes.length >= 40} onChange={(e) => addOld(e.target.value)}><option value="">Change a payment…</option>{left.map((t) => <option key={t.ref} value={t.ref}>{t.name}, {exact(t.amt)}</option>)}</select>
        <button type="button" className="btn primary" disabled={s.changes.length >= 40} onClick={addNew}>+ Add something new</button>
      </div>
    </section>
  )
}
