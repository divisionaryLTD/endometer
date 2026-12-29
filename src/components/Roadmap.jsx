import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../App.jsx'
import { ORG_COLORS } from '../lib/constants.js'
import { fmtDate, monthEnd, monthStart, shiftDay } from '../lib/dates.js'
import { daysBetween } from '../lib/events.js'
import { addMonths, buildRoadmap, LANES, placeBar, SOURCES } from '../lib/roadmap.js'
import { useNow } from '../lib/useCountdown.js'
import { useKept } from '../lib/useKept.js'
import { EventForm, Popup } from './Calendar.jsx'
import { IconLeft, IconRight, IconSliders, IconTick } from './Icons.jsx'
import { OrgDot } from './OrgTile.jsx'
import OrgSelect from './OrgSelect.jsx'

const VIEWS = ['Timeline', 'Now, Next, Later', 'By month']
const KEY = 'endometer-roadmap-show'
const START = { roadmap: true, project: false, launch: false, event: false }
const monthName = (d, year = 'numeric') => new Date(`${d}T12:00`).toLocaleDateString('en-GB', { month: year ? 'long' : 'short', ...(year ? { year } : {}) })
const whenOf = (x) => (!x.start ? 'No date yet' : x.start === x.end ? fmtDate(x.start) : `${fmtDate(x.start)} to ${fmtDate(x.end)}`)

function useNarrow() {
  const q = '(max-width: 760px)'
  const [v, setV] = useState(() => matchMedia(q).matches)
  useEffect(() => { const m = matchMedia(q), f = () => setV(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [])
  return v
}

// The Schedule panel's Roadmap: what's planned over the coming months, as a timeline, three columns or a list.
export default function Roadmap({ roadmap, projects, launches, events, inbox, onOpenProject }) {
  const { orgById, notify } = useApp()
  const nav = useNavigate()
  const { day: today } = useNow()
  const narrow = useNarrow()
  const [view, setView] = useKept('roadmap-view', VIEWS[0])
  const [from, setFrom] = useKept('roadmap-from', () => monthStart(today))
  const [on, setOnState] = useState(() => { try { return { ...START, ...JSON.parse(localStorage.getItem(KEY)) } } catch { return START } })
  const [filter, setFilter] = useState(false)
  const [edit, setEdit] = useState(null) // { r } to change one, {} for a new one, or { x } for a calendar event
  if (roadmap.error) return <p className="notice" style={{ margin: 0 }}>{roadmap.error}</p>
  if (!roadmap.rows) return <div className="card"><p className="empty">Loading…</p></div>

  const toggle = (id) => { const next = { ...on, [id]: !on[id] }; setOnState(next); try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* storage off */ } }
  const count = narrow ? 3 : 6, to = monthEnd(addMonths(from, count - 1))
  // The timeline looks at the months on show. The other two look at the next 6 months of events.
  const span = view === VIEWS[0] ? { from, to } : { from: today, to: monthEnd(addMonths(today, 5)) }
  const all = buildRoadmap({ roadmap: roadmap.rows, projects: projects.all, launches: launches.rows || [], events: events.rows || [], on, today, ...span })
  const extra = SOURCES.filter((s) => s.id !== 'roadmap' && on[s.id]).length
  const open = (x) => {
    if (x.source === 'roadmap') setEdit({ r: x.ref })
    else if (x.source === 'project') onOpenProject(x.ref.id)
    else if (x.source === 'launch') nav('/more/apps/launch')
    else setEdit({ x: x.x })
  }
  const put = async (r, lane) => {
    const before = r.lane || null
    if (await roadmap.update(r.id, { lane })) notify(`Moved to ${LANES.find((l) => l.id === lane).label}`, () => roadmap.update(r.id, { lane: before }))
  }
  const props = { all, today, open, color: (x) => x.color || orgById(x.org_id)?.color || '#3a3a40', orgById }

  return (
    <div className="stack">
      <div className="row between wrap rm-bar">
        <div className="seg rm-views" role="group" aria-label="View">{VIEWS.map((v) => <button key={v} type="button" aria-pressed={v === view} onClick={() => setView(v)}>{v}</button>)}</div>
        <div className="row">
          <button type="button" className="btn ghost" aria-expanded={filter} onClick={() => setFilter(!filter)}><IconSliders /> Filter{extra > 0 && ` · ${extra}`}</button>
          <button type="button" className="btn primary" onClick={() => setEdit({})}>+ Add</button>
        </div>
      </div>
      <div className="rm-wrap">
        <div className="rm-main">
          {view === VIEWS[0] && <Timeline {...props} from={from} to={to} count={count} setFrom={setFrom} />}
          {view === VIEWS[1] && <Lanes {...props} put={put} />}
          {view === VIEWS[2] && <Months {...props} />}
        </div>
        {filter && <>
          <button type="button" className="rm-shade" aria-label="Close filter" onClick={() => setFilter(false)} />
          <aside className="card rm-filter" aria-label="Show on the roadmap">
            <div className="row between"><h2>Show</h2><button type="button" className="x" aria-label="Close filter" onClick={() => setFilter(false)}>×</button></div>
            {SOURCES.map((s) => (
              <div key={s.id} className="rm-opt"><div><b>{s.label}</b><small>{s.text}</small></div>
                <button type="button" className="switch" role="switch" aria-checked={!!on[s.id]} aria-label={s.label} onClick={() => toggle(s.id)}><span /></button></div>
            ))}
          </aside>
        </>}
      </div>
      {edit && (edit.x
        ? <EventForm x={edit.x} events={events} inbox={inbox} onClose={() => setEdit(null)} />
        : <ItemForm r={edit.r} today={today} roadmap={roadmap} onClose={() => setEdit(null)} />)}
    </div>
  )
}

function Name({ x, orgById }) {
  const o = orgById(x.org_id)
  return <span className="rm-name"><b>{x.done && <IconTick />}{x.title}</b><small><OrgDot org={o} />{x.kind}{x.late && <em>Late</em>}</small></span>
}

function Timeline({ all, today, open, color, orgById, from, to, count, setFrom }) {
  const total = daysBetween(from, to) + 1
  const months = Array.from({ length: count }, (_, i) => { const m = addMonths(from, i); return { m, left: (daysBetween(from, m) / total) * 100, width: ((daysBetween(m, monthEnd(m)) + 1) / total) * 100 } })
  const rows = all.map((x) => ({ x, at: placeBar(x, from, to) }))
  const shown = rows.filter((r) => r.at), undated = all.filter((x) => !x.start && !x.done), away = rows.filter((r) => r.x.start && !r.at)
  const earlier = away.filter((r) => r.x.end < from).length, later = away.length - earlier
  const now = today >= from && today <= to ? ((daysBetween(from, today) + 0.5) / total) * 100 : null
  return (
    <section className="card stack" aria-label="Timeline">
      <div className="rm-top">
        <button type="button" className="btn ghost" onClick={() => setFrom(monthStart(today))}>Today</button>
        <button type="button" className="arr" aria-label="Earlier months" onClick={() => setFrom(addMonths(from, -1))}><IconLeft /></button>
        <button type="button" className="arr" aria-label="Later months" onClick={() => setFrom(addMonths(from, 1))}><IconRight /></button>
        <h2 aria-live="polite">{from.slice(0, 4) === to.slice(0, 4) ? `${monthName(from, null)} to ${monthName(to, null)} ${to.slice(0, 4)}` : `${monthName(from, null)} ${from.slice(0, 4)} to ${monthName(to, null)} ${to.slice(0, 4)}`}</h2>
      </div>
      <div className="rm-grid">
        <div className="rm-row head" aria-hidden="true"><span /><div className="rm-track">{months.map((m) => <span key={m.m} className="rm-month" style={{ left: `${m.left}%`, width: `${m.width}%` }}>{monthName(m.m, null)}</span>)}</div></div>
        {shown.map(({ x, at }) => {
          const point = x.start === x.end
          // The dates go after the bar if there's room, or on it, or before it.
          const need = (count === 3 ? 48 : 30) * (point ? 0.6 : 1), side = 100 - at.left - at.width >= need ? 'right' : !point && at.width >= need ? 'on' : 'left', gap = point ? 10 : 4
          return (
            <button key={x.key} type="button" className={`rm-row${x.done || (x.over && !x.late) ? ' faded' : ''}`} aria-label={`${x.title}, ${x.kind}, ${whenOf(x)}${x.done ? ', done' : x.late ? ', late' : ''}`} onClick={() => open(x)}>
              <Name x={x} orgById={orgById} />
              <span className="rm-track">
                {months.map((m) => <i key={m.m} className="rm-line" style={{ left: `${m.left}%` }} />)}
                {now !== null && <i className="rm-now" style={{ left: `${now}%` }} />}
                {point
                  ? <span className="rm-point" style={{ left: `${at.left + at.width / 2}%`, background: color(x) }} />
                  : <span className={`rm-span${at.before ? ' before' : ''}${at.after ? ' after' : ''}`} style={{ left: `${at.left}%`, width: `${at.width}%`, background: color(x) }} />}
<span className={`rm-date ${side}`} style={side === 'right' ? { left: `calc(${at.left + at.width}% + ${gap}px)` } : side === 'left' ? { right: `calc(${100 - at.left}% + ${gap}px)` } : { left: `calc(${at.left}% + 6px)` }}>{whenOf(x)}</span>
              </span>
            </button>
          )
        })}
      </div>
      {!shown.length && <p className="empty">{all.length ? 'Nothing planned in these months.' : 'Nothing on the roadmap yet. Press + Add for a goal or milestone, or Filter to show your projects.'}</p>}
      {away.length > 0 && <p className="note">{[earlier && `${earlier} earlier`, later && `${later} later`].filter(Boolean).join(' and ')} than the months shown.</p>}
      {undated.length > 0 && <div><h3 className="rm-sub">No date yet</h3><div className="chips">{undated.map((x) => <button key={x.key} type="button" onClick={() => open(x)}>{x.title}</button>)}</div></div>}
    </section>
  )
}

function Card({ x, open, color, orgById, drag }) {
  return (
    // Not a <button>, as those can't be dragged in every browser.
    <div role="button" tabIndex={0} className={`rm-card${x.done || (x.over && !x.late) ? ' faded' : ''}`} style={{ '--ev': color(x) }} onClick={() => open(x)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(x) } }} {...drag}>
      <Name x={x} orgById={orgById} /><small className="rm-when">{whenOf(x)}</small>
    </div>
  )
}

function Lanes({ all, put, ...rest }) {
  const [drag, setDrag] = useState(null)
  const [over, setOver] = useState(null)
  // A repeating event only shows its next time, so it doesn't fill the columns.
  const seen = new Set()
  const left = all.filter((x) => !x.done && !(x.source === 'event' && (x.over || seen.has(x.ref.id) || !seen.add(x.ref.id))))
  const stop = () => { setDrag(null); setOver(null) }
  return (
    <div className="rm-lanes">
      {LANES.map((l) => {
        const list = left.filter((x) => x.lane === l.id)
        return (
          <section key={l.id} className={`s-lane${over === l.id && drag?.lane !== l.id ? ' over' : ''}`} aria-label={l.label}
            onDragOver={(e) => { if (!drag) return; e.preventDefault(); if (over !== l.id) setOver(l.id) }}
            onDrop={(e) => { if (!drag) return; e.preventDefault(); const d = drag; stop(); if (d.lane !== l.id) put(d.ref, l.id) }}>
            <h3>{l.label} <span>{list.length}</span></h3><p className="s-hint small">{l.text}</p>
            {list.map((x) => <Card key={x.key} x={x} {...rest} drag={x.source === 'roadmap' ? { draggable: true, onDragEnd: stop, onDragStart: (e) => { e.dataTransfer.setData('text/plain', x.title); e.dataTransfer.effectAllowed = 'move'; setDrag(x) } } : undefined} />)}
          </section>
        )
      })}
    </div>
  )
}

function Months({ all, today, ...rest }) {
  const [past, setPast] = useState(false)
  const groups = new Map(), old = [], undated = []
  for (const x of all) {
    if (!x.start) { if (x.done) old.push(x); else undated.push(x); continue }
    if (x.over && !x.late) { old.push(x); continue }
    const m = monthStart(x.start < today ? today : x.start) // under way or late: with this month
    groups.set(m, [...(groups.get(m) || []), x])
  }
  const months = [...groups].sort(([a], [b]) => a.localeCompare(b))
  const section = (title, list) => <section key={title} className="card" aria-label={title}><h2 className="rm-h">{title}</h2><div className="rm-cards">{list.map((x) => <Card key={x.key} x={x} {...rest} />)}</div></section>
  return (
    <div className="stack">
      {months.map(([m, list]) => section(monthName(m), list))}
      {undated.length > 0 && section('No date yet', undated)}
      {!months.length && !undated.length && <div className="card"><p className="empty">Nothing coming up. Press + Add for a goal or milestone, or Filter to show your projects.</p></div>}
      {old.length > 0 && <div><button type="button" className="q-done" aria-expanded={past} onClick={() => setPast(!past)}>{past ? 'Hide past' : 'Show past'} ({old.length})</button>{past && section('Past', [...old].reverse())}</div>}
    </div>
  )
}

function ItemForm({ r, today, roadmap, onClose }) {
  const { org, orgById, notify } = useApp()
  const [f, setF] = useState({ title: r?.title || '', start_on: r ? r.start_on || '' : today, end_on: r?.end_on || '', lane: r?.lane || '', color: r?.color || '', notes: r?.notes || '' })
  const [orgId, setOrgId] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v.target ? v.target.value : v }))

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    if (f.start_on && f.end_on && f.end_on < f.start_on) return notify('The end is before the start.')
    setBusy(true)
    const ok = r ? await roadmap.update(r.id, f) : await roadmap.add({ ...f, org_id: org || orgId }).catch(() => null) // failures are shown as a toast
    setBusy(false)
    if (ok) { notify(r ? 'Saved' : 'Added to the roadmap'); onClose() }
  }
  async function finish() {
    onClose()
    if (await roadmap.update(r.id, { done: !r.done })) notify(r.done ? 'Put back' : 'Marked as done', () => roadmap.update(r.id, { done: !!r.done }))
  }
  async function remove() {
    onClose()
    if (await roadmap.remove(r.id)) notify('Deleted', () => roadmap.add(r).catch(() => {}))
  }
  return (
    <Popup title={r ? 'Edit' : 'Add to the roadmap'} onClose={onClose}>
      <form className="cal-form" onSubmit={submit}>
        <label className="field"><span>Title</span><input className="input" autoFocus={!r} required value={f.title} onChange={set('title')} placeholder="e.g. Launch the new website" /></label>
        {r ? <span className="tagname"><OrgDot org={orgById(r.org_id)} />{orgById(r.org_id)?.name}</span> : <OrgSelect value={orgId} onChange={setOrgId} />}
        <div className="cal-two">
          <label className="field"><span>Starts</span><input className="input" type="date" value={f.start_on} onChange={set('start_on')} /></label>
          <label className="field"><span>Ends</span><input className="input" type="date" value={f.end_on} onChange={set('end_on')} /></label>
        </div>
        <p className="s-hint small">Leave the end empty for a milestone on one day, or both empty if you haven't decided when.</p>
        <label className="field"><span>Column in Now, Next, Later</span><select className="input" value={f.lane} onChange={set('lane')}><option value="">Go by its dates</option>{LANES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</select></label>
        <fieldset className="colors">
          <legend>Colour</legend>
          <button type="button" className="btn ghost sm" aria-pressed={!f.color} onClick={() => set('color')('')}>Organisation's</button>
          {ORG_COLORS.map((c) => <button key={c} type="button" className="swatch" style={{ background: c }} aria-label={`Colour ${c}`} aria-pressed={c === f.color} onClick={() => set('color')(c)} />)}
        </fieldset>
        <label className="field"><span>Notes</span><textarea className="input" rows={2} value={f.notes} onChange={set('notes')} /></label>
        <div className="row wrap">
          <button className="btn primary" disabled={busy || !f.title.trim()}>{r ? 'Save' : 'Add'}</button>
          {r && <button type="button" className="btn ghost" onClick={finish}>{r.done ? 'Not done' : 'Mark as done'}</button>}
          {r && <button type="button" className="btn ghost" onClick={remove}>Delete</button>}
        </div>
      </form>
    </Popup>
  )
}
