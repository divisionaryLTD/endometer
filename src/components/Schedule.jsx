import { useState } from 'react'
import { useApp } from '../App.jsx'
import { shiftDay, today as todayIs, weekday } from '../lib/dates.js'
import { clock, countdown, occurrences } from '../lib/events.js'
import { useNow } from '../lib/useCountdown.js'
import { useKept } from '../lib/useKept.js'
import { useTicks } from '../lib/useTicks.js'
import { EventForm, Popup } from './Calendar.jsx'
import { IconCalendar, IconLeft, IconRight } from './Icons.jsx'
import { OrgDot } from './OrgTile.jsx'
import OrgSelect from './OrgSelect.jsx'
import { Bar } from './Projects.jsx'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const EVERY = [1, 2, 3, 4, 5, 6, 7], WORK = [1, 2, 3, 4, 5]
const HOW = [['every', 'Every day'], ['work', 'Weekdays'], ['some', 'Choose days'], ['once', 'Just this day']]
const isOnce = (r) => r.ended_on === shiftDay(r.start_on, 1)
const howOf = (r) => (isOnce(r) ? 'once' : r.days.length === 7 ? 'every' : String(r.days) === String(WORK) ? 'work' : 'some')
const onDay = (r, d) => r.start_on <= d && (!r.ended_on || d < r.ended_on) && r.days.includes(weekday(d))

// The Schedule panel's first tab: one day as a list to tick off, with your routine and the calendar's events in time order.
export default function Schedule({ events, inbox, routine, counting }) {
  const { orgById } = useApp()
  const { day: now, time } = useNow()
  const [picked, setPicked] = useKept('schedule-day', null) // null = today, so it moves on by itself at midnight
  const day = picked || now
  const [edit, setEdit] = useState(null) // { r } for a routine item, { x } for an event
  const ready = !!routine.rows && !routine.error
  const ticks = useTicks(day, ready)
  const go = (d) => setPicked(d === now ? null : d)
  if (!events.rows && !events.error) return <div className="card"><p className="empty">Loading…</p></div>

  const rows = [
    ...occurrences(events.rows || [], day, day).map((x) => ({
      id: x.event.id, x, title: x.event.title, org_id: x.event.org_id, at: x.from === day ? x.event.start_time?.slice(0, 5) : null,
      ref: { event_id: x.event.id }, plain: x.missed || x.from !== x.to, // a trip over several days isn't something to tick off
    })),
    ...(routine.rows || []).filter((r) => onDay(r, day)).map((r) => ({ id: r.id, r, title: r.title, org_id: r.org_id, at: r.at_time?.slice(0, 5), ref: { routine_id: r.id } })),
  ]
  // All-day events first, then by time, then routine for any time of day.
  const rank = (a) => (a.at ? 1 : a.x ? 0 : 2)
  rows.sort((a, b) => rank(a) - rank(b) || (a.at || '').localeCompare(b.at || '') || (a.r && b.r ? a.r.created_at.localeCompare(b.r.created_at) : a.title.localeCompare(b.title)))
  const list = ready ? rows.filter((a) => !a.plain) : [], done = list.filter((a) => ticks.has(a.id)).length

  // Taking it out of the routine keeps the days it's already been on.
  async function removeItem(r) {
    setEdit(null)
    const t = todayIs()
    if (r.start_on >= t || (r.ended_on && r.ended_on <= t)) { if (await routine.remove(r.id)) routine.notify('Removed', () => routine.add(r).catch(() => {})) }
    else if (await routine.update(r.id, { ended_on: t })) routine.notify('Removed from today on', () => routine.update(r.id, { ended_on: r.ended_on }))
  }

  return (
    <div className="stack">
      {routine.error && <p className="notice" style={{ margin: 0 }}>{routine.error}</p>}
      <section className="card stack" aria-label="Schedule for the day">
        <div className="rt-top">
          <div className="rt-day"><h2 aria-live="polite">{new Date(`${day}T12:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
            {list.length > 0 && <div className="rt-prog"><Bar title="Schedule" n={{ pct: Math.round((done / list.length) * 100) }} /><span>{done} of {list.length}</span></div>}</div>
          <div className="row">
            <button type="button" className="arr" aria-label="Previous day" onClick={() => go(shiftDay(day, -1))}><IconLeft /></button>
            <button type="button" className="btn ghost" disabled={day === now} onClick={() => go(now)}>Today</button>
            <button type="button" className="arr" aria-label="Next day" onClick={() => go(shiftDay(day, 1))}><IconRight /></button>
          </div>
        </div>
        <div className="rt-list">
          {rows.map((a) => {
            const on = ticks.has(a.id), o = orgById(a.org_id), missed = a.x?.missed
            const count = counting && a.x && !on && countdown(a.x, now, time)
            return (
              <div key={a.id} className={`rt-row${on ? ' done' : ''}${missed ? ' missed' : ''}`}>
                <span className="rt-time">{a.at ? clock(a.at) : a.x ? 'All day' : 'Any time'}</span>
                {a.plain || !ready ? <span className="rt-box" />
                  : <label className="rt-box"><input type="checkbox" checked={on} disabled={!ticks.loaded} aria-label={a.title} onChange={() => ticks.set({ ...a.ref, org_id: a.org_id }, !on)} /></label>}
                <button type="button" className="rt-title" aria-label={`Edit ${a.title}`} onClick={() => setEdit(a)}>
                  <span className="rt-name">{a.x && <span className="rt-cal" title="From your calendar"><IconCalendar /></span>}<b>{a.title}</b></span>
                  {count && <i className={`count${count.now ? ' on' : ''}`}>{count.long}</i>}{missed && <i className="count">Didn't happen</i>}
                </button>
                <span className="rt-org" title={o?.name}><OrgDot org={o} /><span>{o?.name}</span></span>
              </div>
            )
          })}
          {!rows.length && <p className="empty">Nothing on this day yet. Add your routine below, or an event in the Calendar tab.</p>}
        </div>
        {ready && <ItemForm key={day} day={day} routine={routine} />}
      </section>
      {edit?.x && <EventForm key={edit.id} x={edit.x} events={events} inbox={inbox} onClose={() => setEdit(null)} />}
      {edit?.r && (
        <Popup title="Edit routine" onClose={() => setEdit(null)}>
          <ItemForm r={edit.r} day={day} routine={routine} onDone={() => setEdit(null)} onRemove={() => removeItem(edit.r)} />
        </Popup>
      )}
    </div>
  )
}

const LAST_ORG = 'endometer-routine-org'

// Adds to the routine, or edits an item when given `r`.
function ItemForm({ r, day, routine, onDone, onRemove }) {
  const { org, orgs } = useApp()
  const [title, setTitle] = useState(r?.title || '')
  const [at, setAt] = useState(r?.at_time?.slice(0, 5) || '')
  const [how, setHow] = useState(r ? howOf(r) : 'every')
  const [days, setDays] = useState(r && !isOnce(r) ? r.days : WORK)
  // Starts on the organisation used last time, or Personal, so a run of them is quick to add.
  const [orgId, setOrgId] = useState(() => {
    let last = null
    try { last = localStorage.getItem(LAST_ORG) } catch { /* storage off */ }
    return r?.org_id || (orgs.find((o) => o.id === last) || orgs.find((o) => o.name === 'Personal'))?.id || ''
  })
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    if (how === 'some' && !days.length) return routine.notify('Choose at least one day.')
    const row = { title, at_time: at, days: how === 'work' ? WORK : how === 'some' ? days : EVERY }
    if (!r) Object.assign(row, { org_id: org || orgId, start_on: day, ended_on: how === 'once' ? shiftDay(day, 1) : null })
    else if (how !== howOf(r)) {
      if (how === 'once') Object.assign(row, { start_on: day, ended_on: shiftDay(day, 1) })
      else if (isOnce(r)) row.ended_on = null
    }
    setBusy(true)
    const ok = r ? await routine.update(r.id, row) : await routine.add(row).catch(() => null) // failures are shown as a toast
    setBusy(false)
    if (!ok) return
    if (r) { routine.notify('Saved'); return onDone() }
    if (!org) try { localStorage.setItem(LAST_ORG, orgId) } catch { /* storage off */ }
    setTitle(''); setAt(''); e.target.querySelector('input').focus({ preventScroll: true })
  }
  const fields = <>
    <label className="field inline"><span>Time</span><input className="input" type="time" value={at} onChange={(e) => setAt(e.target.value)} aria-label="Time (optional)" title="Leave empty for any time" /></label>
    <label className="field inline"><span>How often</span><select className="input" value={how} onChange={(e) => setHow(e.target.value)}>{HOW.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
  </>
  const chips = how === 'some' && (
    <div className="chips" role="group" aria-label="Days">
      {DAYS.map((d, i) => <button key={d} type="button" aria-pressed={days.includes(i + 1)} onClick={() => setDays(days.includes(i + 1) ? days.filter((x) => x !== i + 1) : [...days, i + 1].sort())}>{d}</button>)}
    </div>
  )
  if (r) {
    return (
      <form className="cal-form" onSubmit={submit}>
        <label className="field"><span>Title</span><input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <div className="cal-two">{fields}</div>
        {chips}
        <div className="row wrap"><button className="btn primary" disabled={busy || !title.trim()}>Save</button><button type="button" className="btn ghost" onClick={onRemove}>Remove</button></div>
      </form>
    )
  }
  return (
    <form className="stack rt-add" onSubmit={submit}>
      <div className="addrow q-add">
        <input className="input grow" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add to your routine, e.g. Brush teeth" aria-label="Add to your routine" enterKeyHint="done" />
        {fields}
        <OrgSelect value={orgId} onChange={setOrgId} className="field inline" />
        <button className="btn primary" disabled={busy}>Add</button>
      </div>
      {chips}
    </form>
  )
}
