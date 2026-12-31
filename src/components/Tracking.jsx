import { useRef, useState } from 'react'
import { useApp } from '../App.jsx'
import { fmtDate, shiftDay, today } from '../lib/dates.js'
import { EVERY_DAY, KINDS, PERIODS, amountText, isYes, orgName, kindOf, timeOf, unitOf } from '../lib/tracking.js'
import { IconLeft, IconRight } from './Icons.jsx'
import { OrgDot } from './OrgTile.jsx'
import OrgSelect from './OrgSelect.jsx'

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const PICKS = [
  { title: 'Exercise', kind: 'check' },
  { title: 'Reading', kind: 'count', unit: 'minutes', target: 20 },
  { title: 'Calls made', kind: 'count', unit: 'calls', target: 5 },
  { title: 'Inbox zero', kind: 'inbox_zero' },
  { title: 'Schedule done', kind: 'schedule' },
  { title: 'Inbox things done', kind: 'inbox', target: 5 },
]
const dayName = (d) => (d === today() ? 'Today' : d === shiftDay(today(), -1) ? 'Yesterday' : new Date(`${d}T12:00`).toLocaleDateString('en-GB', { weekday: 'long' }))
const targetText = (t, target) => (isYes(t) && t.period === 'day' ? 'Every time it\'s due' : [amountText(t, target), unitOf(t), `a ${t.period}`].filter(Boolean).join(' '))
const daysText = (t) => {
  const d = [...(t.days || [])].sort()
  if (t.period !== 'day' || !d.length || d.length === 7) return ''
  return d.join() === '1,2,3,4,5' ? 'Weekdays' : d.map((n) => DAY_NAMES[n - 1].slice(0, 3)).join(', ')
}

export const Bar = ({ n, target }) => <div className={`t-bar${n >= target ? ' hit' : ''}`} aria-hidden="true"><span style={{ width: `${Math.min(100, (n / target) * 100)}%` }} /></div>

// The dashboard's Tracking section: tick off habits and log numbers against your targets, for any day.
export default function Tracking({ tracking, trackers, logs, done, day, onDay }) {
  const { orgById, notify } = useApp()
  const busy = useRef(new Set()) // so a double tap doesn't log something twice
  const error = trackers.error || logs.error
  if (error) return <p className="notice" style={{ margin: 0 }}>{error}</p>
  const ready = trackers.rows && logs.rows
  if (!ready) return <div className="card"><p className="empty">Loading…</p></div>

  const { list, active, due, amount } = tracking
  const now = today()
  const current = list.filter((t) => active(t, day) || (!t.ended_on && day < t.start_on))
  const groups = [
    ['Daily', current.filter((t) => t.period === 'day' && (due(t, day) || day < t.start_on))],
    ['This week', current.filter((t) => t.period === 'week')],
    ['This month', current.filter((t) => t.period === 'month')],
    ['Not due on this day', current.filter((t) => t.period === 'day' && !due(t, day) && day >= t.start_on)],
  ].filter(([, l]) => l.length)
  const d = tracking.day(day)
  const entries = logs.rows.filter((l) => l.day === day).map((l) => ({ ...l, t: list.find((t) => t.id === l.tracker_id) })).filter((l) => l.t)
  const zeros = current.some((t) => t.kind === 'inbox_zero') ? done.inbox_zero.filter((z) => z.day === day) : []

  const once = async (id, job) => {
    if (busy.current.has(id)) return
    busy.current.add(id)
    try { await job() } catch { /* shown as a toast */ }
    busy.current.delete(id)
  }
  const log = (t, n) => once(t.id, async () => {
    const r = await logs.add({ tracker_id: t.id, org_id: t.org_id, day, amount: n })
    if (t.kind !== 'check') notify(`Logged ${amountText(t, n)}${t.unit ? ` ${t.unit}` : ''}`, () => logs.remove(r.id))
  })
  const untick = (t) => once(t.id, () => Promise.all(entries.filter((l) => l.tracker_id === t.id).map((l) => logs.remove(l.id))))
  const removeEntry = (l) => { logs.remove(l.id); notify('Removed', () => logs.add(l).catch(() => {})) }

  const row = (t) => {
    const o = orgById(t.org_id), k = kindOf(t), r = t.period === 'day' ? { n: amount(t, day), target: tracking.targetOn(t, day) } : tracking.inSpan(t, day)
    const hit = r.n >= r.target, ticked = t.kind === 'check' && amount(t, day) > 0, streak = t.period === 'day' ? tracking.streak(t, day) : 0
    const plan = t.kind === 'schedule' && tracking.plan(day)
    const simple = isYes(t) && t.period === 'day'
    return (
      <div key={t.id} className="t-row">
        {t.kind === 'check' && <button type="button" className="q-tick" aria-pressed={ticked} aria-label={`${ticked ? 'Untick' : 'Tick'} ${t.title}`} onClick={() => (ticked ? untick(t) : log(t, 1))}><span className="tick" aria-hidden="true">{ticked && '✓'}</span></button>}
        <div className="t">
          <b>{t.title}</b>
          <small><OrgDot org={o} /><span>{[orgName(t, o), !simple && targetText(t, r.target), daysText(t), streak > 1 && `${streak} in a row`].filter(Boolean).join(' · ')}</span></small>
        </div>
        {!simple && <span className="t-n"><b className={hit ? 'm-in' : ''}>{amountText(t, r.n)}</b> / {amountText(t, r.target)}{hit && <span className="m-in"> ✓<span className="sr"> target hit</span></span>}</span>}
        {simple && t.kind === 'schedule' ? <span className={hit ? 'm-in small' : 'muted small'}>{plan ? `${hit ? '✓ ' : ''}${plan.done} of ${plan.total} ticked off` : 'Nothing on the Schedule'}</span>
          : simple && k.auto ? <span className={hit ? 'm-in small' : 'muted small'}>{hit ? `✓ ${lastClear(zeros)}` : day < now ? 'Not cleared' : 'Not yet'}</span> : k.auto && <span className="muted small">Counts itself</span>}
        {t.kind === 'count' && <LogForm t={t} onLog={(n) => log(t, n)} />}
        {!simple && <Bar n={r.n} target={r.target} />}
      </div>
    )
  }

  return (
    <div className="stack">
      <div className="row between wrap">
        <div className="pager">
          <button type="button" className="arr" aria-label="Previous day" onClick={() => onDay(shiftDay(day, -1))}><IconLeft /></button>
          <h2 className="m-month" aria-live="polite">{dayName(day)}, {fmtDate(day)}</h2>
          <button type="button" className="arr" aria-label="Next day" disabled={day >= now} onClick={() => onDay(shiftDay(day, 1))}><IconRight /></button>
          {day !== now && <button type="button" className="btn ghost sm" onClick={() => onDay(now)}>Today</button>}
        </div>
        {d.targets.length > 0 && <p className="t-sum"><b>{d.hits} of {d.targets.length}</b> daily targets hit</p>}
      </div>

      {groups.map(([name, l]) => <section key={name} className="card"><h2>{name === 'This week' && day < now ? 'That week' : name === 'This month' && day < now ? 'That month' : name}</h2><div className="list">{l.map(row)}</div></section>)}
      {!list.some((t) => !t.ended_on) && <div className="card"><p className="empty">Nothing tracked yet. Add your first one below, like exercise or calls made.</p></div>}

      {entries.length + zeros.length > 0 && (
        <section className="card"><h2>Logged {day === now ? 'today' : 'on this day'}</h2><div className="list">
          {zeros.map((z) => <div key={z.id} className="li"><div className="t"><b>Inbox zero</b><small>{z.at ? `Cleared ${fmtDate(z.day)}, ${timeOf(z.at)}` : z.title}</small></div><span className="muted small">Counts itself</span></div>)}
          {entries.map((l) => (
            <div key={l.id} className="li">
              <div className="t"><b>{l.t.title}</b><small>{l.created_at && `Logged ${new Date(l.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`}</small></div>
              <span className="m-amount">{l.t.kind === 'check' ? 'Done' : `${amountText(l.t, l.amount)} ${unitOf(l.t)}`}</span>
              <button type="button" className="x" aria-label={`Remove this log of ${l.t.title}`} onClick={() => removeEntry(l)}>×</button>
            </div>
          ))}
        </div></section>
      )}

      <AddTracker onAdd={trackers.add} />
      <Manage trackers={trackers} logs={logs} />
    </div>
  )
}

const lastClear = (zeros) => { const z = zeros[zeros.length - 1]; return z?.at ? `Cleared ${timeOf(z.at)}` : 'Clear' }

function LogForm({ t, onLog }) {
  const [n, setN] = useState('1')
  return (
    <form className="t-log" onSubmit={(e) => { e.preventDefault(); onLog(Number(n)); setN('1') }}>
      <input className="input sm" type="number" inputMode="decimal" step="0.01" min="0.01" required value={n} onChange={(e) => setN(e.target.value)} onFocus={(e) => e.target.select()} aria-label={`How many to log for ${t.title}`} />
      <button className="btn primary sm" aria-label={`Log ${t.title}`}>Log</button>
    </form>
  )
}

function AddTracker({ onAdd }) {
  const { org } = useApp()
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState('check')
  const [unit, setUnit] = useState('')
  const [target, setTarget] = useState('1')
  const [period, setPeriod] = useState('day')
  const [days, setDays] = useState(EVERY_DAY)
  const [orgId, setOrgId] = useState('')
  const busy = useRef(false)
  const yes = isYes({ kind }), plain = yes && period === 'day' // yes or no each day: nothing to count

  const pick = (p) => { setTitle(p.title); setKind(p.kind); setUnit(p.unit || ''); setTarget(String(p.target || 1)); setPeriod('day') }
  async function add(e) {
    e.preventDefault()
    if (busy.current) return
    busy.current = true
    try {
      await onAdd({ title, kind, unit: kind === 'count' ? unit : '', target: plain ? 1 : Number(target), period, days: period === 'day' ? days : EVERY_DAY, start_on: today(), org_id: org || orgId })
      setTitle(''); setUnit(''); setTarget('1'); setDays(EVERY_DAY)
    } catch { /* shown as a toast */ }
    busy.current = false
  }
  return (
    <form className="card stack" onSubmit={add}>
      <h2 style={{ margin: 0 }}>Track something new</h2>
      <div className="form-row">
        <label className="field grow"><span>Name</span><input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Exercise" /></label>
        <label className="field"><span>How it's counted</span>
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value)}>
            <optgroup label="I log it">{KINDS.filter((k) => !k.auto).map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</optgroup>
            <optgroup label="Endometer counts it">{KINDS.filter((k) => k.auto).map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</optgroup>
          </select></label>
        {!plain && <label className="field m-num"><span>{kind === 'money_in' ? 'Target (£)' : yes ? 'Target (days)' : 'Target'}</span><input className="input" type="number" inputMode="decimal" step={kind === 'count' || kind === 'money_in' ? '0.01' : '1'} min={kind === 'count' || kind === 'money_in' ? '0.01' : '1'} max={yes ? (period === 'week' ? 7 : 28) : undefined} required value={target} onChange={(e) => setTarget(e.target.value)} /></label>}
        {kind === 'count' && <label className="field m-num"><span>Unit (optional)</span><input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="e.g. minutes" /></label>}
        <label className="field m-num"><span>Every</span><select className="input" value={period} onChange={(e) => setPeriod(e.target.value)}>{PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
        <OrgSelect value={orgId} onChange={setOrgId} />
        <button className="btn primary">Add</button>
      </div>
      {period === 'day' && (
        <div className="t-days" role="group" aria-label="Days it's due"><span>Due on</span>
          {DAY_NAMES.map((n, i) => {
            const on = days.includes(i + 1)
            return <button key={n} type="button" aria-pressed={on} aria-label={n} disabled={on && days.length === 1} onClick={() => setDays(on ? days.filter((x) => x !== i + 1) : [...days, i + 1].sort())}>{n[0]}</button>
          })}
        </div>
      )}
      {KINDS.find((k) => k.id === kind).auto && <p className="note" style={{ margin: 0 }}>{kind === 'schedule' ? 'Ticks itself once 75% or more of the day\'s Schedule is ticked off, from today. It follows the Schedule you\'re looking at: one organisation\'s, or all of them in All organisations. Days with nothing on it don\'t count.' : kind === 'inbox_zero' ? 'Ticks itself once your Inbox is empty at any point in the day, and keeps the time. Finishing, moving to a queue and deleting all count. It looks at the organisation\'s own inbox, or all of them together in All organisations.' : kind === 'changelog' ? 'Counts the lines added to Endometer\'s changelog, from today. Reload to pick up new ones.' : 'Counts what\'s finished in the organisation you choose, from today.'}</p>}
      <div className="chips" role="group" aria-label="Quick picks">{PICKS.map((p) => <button key={p.title} type="button" onClick={() => pick(p)}>{p.title}</button>)}</div>
    </form>
  )
}

// Change a target or stop tracking something. Either way, past days keep the result they had.
function Manage({ trackers, logs }) {
  const { orgById, notify } = useApp()
  const all = [...trackers.rows].sort((a, b) => a.created_at.localeCompare(b.created_at)) // each organisation's own
  const on = all.filter((t) => !t.ended_on), off = all.filter((t) => t.ended_on)
  if (!all.length) return null

  const saveTarget = (t) => (e) => {
    const v = Number(e.target.value), old = Number(t.target), now = today()
    if (!(v > 0)) { e.target.value = old; return }
    if (v === old) return
    // The first change of the day is the one that counts: what the target was before today.
    const history = t.start_on >= now || (t.history || []).some((h) => h.before === now) ? t.history || [] : [...(t.history || []), { before: now, target: old }]
    trackers.update(t.id, { target: v, history })
    notify('Target changed from today', () => trackers.update(t.id, { target: old, history: t.history || [] }))
  }
  async function stop(t) {
    const unused = t.start_on >= today() && !logs.rows.some((l) => l.tracker_id === t.id)
    if (unused) { trackers.remove(t.id); notify('Removed', () => trackers.add(t).catch(() => {})); return }
    if (await trackers.update(t.id, { ended_on: today() })) notify('Stopped. Past days are kept.', () => trackers.update(t.id, { ended_on: null }))
  }
  async function forget(t) {
    if (!window.confirm(`Delete "${t.title}" and everything logged for it? This can't be undone.`)) return
    await trackers.remove(t.id); logs.reload()
  }
  return (
    <section className="card"><h2>Your targets</h2><div className="list">
      {on.map((t) => (
        <div key={t.id} className="li">
          <div className="t"><b>{t.title}</b><small><OrgDot org={orgById(t.org_id)} />{[orgById(t.org_id)?.name, kindOf(t).label, daysText(t)].filter(Boolean).join(' · ')}</small></div>
          {isYes(t) && t.period === 'day' ? <span className="muted small">Daily</span>
            : <label className="m-balance t-target">{t.kind === 'money_in' && '£'}<input key={t.target} className="input" type="number" inputMode="decimal" step={isYes(t) ? 1 : 'any'} min="0" defaultValue={Number(t.target)} aria-label={`Target for ${t.title}`} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} onBlur={saveTarget(t)} /><small>a {t.period}</small></label>}
          <button type="button" className="btn ghost sm" aria-label={`Stop tracking ${t.title}`} onClick={() => stop(t)}>Stop</button>
        </div>
      ))}
      {!on.length && <p className="empty">Nothing being tracked right now.</p>}
    </div>
    {off.length > 0 && <details className="t-off"><summary>Stopped · {off.length}</summary><div className="list">
      {off.map((t) => <div key={t.id} className="li"><div className="t"><b>{t.title}</b><small>Stopped {fmtDate(t.ended_on)}. Past days still show in Performance.</small></div><button type="button" className="btn ghost sm" aria-label={`Delete ${t.title}`} onClick={() => forget(t)}>Delete</button></div>)}
    </div></details>}
    </section>
  )
}
