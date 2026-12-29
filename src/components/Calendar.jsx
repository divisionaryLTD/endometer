import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useApp } from '../App.jsx'
import { ORG_COLORS } from '../lib/constants.js'
import { fmtDate, monthEnd, monthStart, shiftDay, today as todayIs, weekday } from '../lib/dates.js'
import { useNow } from '../lib/useCountdown.js'
import { clock, countdown, daysBetween, EVENT_REPEATS, isPast, occurrences, timesOf } from '../lib/events.js'
import { useEventTicks } from '../lib/useTicks.js'
import { IconLeft, IconRight, IconTick } from './Icons.jsx'
import { OrgDot } from './OrgTile.jsx'
import OrgSelect from './OrgSelect.jsx'
import { useKept } from '../lib/useKept.js'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const LANES = 3 // events shown on a day before "more"
const long = (d) => new Date(`${d}T12:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
const isBar = (x) => !x.event.start_time || x.from !== x.to

// Gives each event in a week its own row, the same one on every day it covers.
function layWeek(all, start) {
  const end = shiftDay(start, 6), taken = [], hidden = Array(7).fill(0), shown = []
  for (const x of all.filter((o) => o.from <= end && o.to >= start)) {
    const a = Math.max(0, daysBetween(start, x.from)), b = Math.min(6, daysBetween(start, x.to))
    let lane = 0
    while (taken[lane]?.slice(a, b + 1).some(Boolean)) lane++
    taken[lane] ||= Array(7).fill(false)
    for (let i = a; i <= b; i++) { taken[lane][i] = true; if (lane >= LANES) hidden[i]++ }
    if (lane < LANES) shown.push({ x, a, b, lane, before: x.from < start, after: x.to > end })
  }
  return { shown, hidden }
}

// The Schedule panel's Calendar: a month of events. Press a day to add one, or an event to change it.
export default function Calendar({ events, inbox, routine, counting }) {
  const { orgById } = useApp()
  const { day: now, time } = useNow()
  const countOf = (x) => (counting && !doneOf(x) ? countdown(x, now, time) : null)
  const stateOf = (x) => (x.missed ? ' missed' : doneOf(x) ? ' ticked' : isPast(x, now, time) ? ' past' : '')
  const [month, setMonth] = useKept('calendar-month', () => monthStart(now))
  const [edit, setEdit] = useState(null) // { day } for a new event, or { x } for one that's there
  const [day, setDay] = useState(null) // the day listed in full
  const first = shiftDay(month, -(weekday(month) % 7)) // weeks start on Sunday
  const weeks = Math.ceil((daysBetween(first, monthEnd(month)) + 1) / 7)
  const all = useMemo(() => occurrences(events.rows || [], first, shiftDay(first, weeks * 7 - 1)), [events.rows, first, weeks])
  const ticked = useEventTicks(first, shiftDay(first, weeks * 7 - 1), !!routine.rows && !routine.error)
  const doneOf = (x) => !x.missed && x.from === x.to && ticked(x.event.id, x.from) // ticked off in Schedule
  const saysOf = (x) => (x.missed ? ', didn\'t happen' : doneOf(x) ? ', done' : '')
  if (events.error) return <p className="notice" style={{ margin: 0 }}>{events.error}</p>

  const move = (n) => setMonth(monthStart(n > 0 ? shiftDay(monthEnd(month), 1) : shiftDay(month, -1)))
  const onDay = (d) => all.filter((x) => x.from <= d && x.to >= d)
  const colorOf = (e) => e.color || orgById(e.org_id)?.color || '#3a3a40'
  // On a phone the days are narrow, so pressing one with events lists them first.
  const press = (d) => (window.innerWidth <= 760 && onDay(d).length ? setDay(d) : setEdit({ day: d }))

  return (
    <section className="card cal" aria-label="Calendar">
      <div className="cal-top">
        <button type="button" className="btn ghost" onClick={() => setMonth(monthStart(now))}>Today</button>
        <button type="button" className="arr" aria-label="Previous month" onClick={() => move(-1)}><IconLeft /></button>
        <button type="button" className="arr" aria-label="Next month" onClick={() => move(1)}><IconRight /></button>
        <h2 aria-live="polite">{new Date(`${month}T12:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h2>
        <button type="button" className="btn primary" onClick={() => setEdit({ day: now.startsWith(month.slice(0, 7)) ? now : month })}>+ Add event</button>
      </div>
      <div className="cal-days" aria-hidden="true">{DAYS.map((d) => <span key={d}>{d}</span>)}</div>
      {Array.from({ length: weeks }, (_, w) => {
        const start = shiftDay(first, w * 7), { shown, hidden } = layWeek(all, start)
        return (
          <div key={start} className="cal-week">
            {DAYS.map((_d, i) => {
              const d = shiftDay(start, i), n = +d.slice(8), out = d.slice(0, 7) !== month.slice(0, 7)
              return (
                <button key={d} type="button" className={`cal-day${out ? ' out' : ''}${d === now ? ' now' : ''}`} style={{ gridColumn: i + 1 }} aria-label={`${long(d)}${d === now ? ', today' : ''}. Add an event`} onClick={() => press(d)}>
                  <span>{n}{n === 1 && <i> {new Date(`${d}T12:00`).toLocaleDateString('en-GB', { month: 'short' })}</i>}</span>
                </button>
              )
            })}
            {shown.map(({ x, a, b, lane, before, after }) => {
              // An event over several weeks shows it once: on its first week, or this one if it's on now.
              const count = countOf(x), here = count && (count.now ? start <= now && now <= shiftDay(start, 6) : !before)
              return (
              <button key={x.key} type="button" className={`cal-ev${isBar(x) ? ' bar' : ''}${before ? ' before' : ''}${after ? ' after' : ''}${b > a ? ' wide' : ''}${stateOf(x)}`} style={{ gridColumn: `${a + 1} / ${b + 2}`, gridRow: lane + 2, '--ev': colorOf(x.event) }}
                title={`${x.event.title}, ${timesOf(x.event)}${saysOf(x)}${count ? `, ${count.long}` : ''}`} aria-label={`${x.event.title}, ${long(x.from)}${x.to !== x.from ? ` to ${long(x.to)}` : ''}, ${timesOf(x.event)}${saysOf(x)}${count ? `, ${count.long}` : ''}`} onClick={() => setEdit({ x })}>
                {doneOf(x) && <IconTick />}{x.event.start_time && <em>{clock(x.event.start_time)}</em>}<span>{x.event.title}</span>{here && <i className="cal-count">{b > a ? count.long : count.short}</i>}
              </button>
              )
            })}
            {hidden.map((n, i) => n > 0 && <button key={i} type="button" className="cal-more" style={{ gridColumn: i + 1 }} aria-label={`${n} more on ${long(shiftDay(start, i))}`} onClick={() => setDay(shiftDay(start, i))}>{n}<span> more</span></button>)}
          </div>
        )
      })}
      {day && !edit && (
        <Popup title={long(day)} onClose={() => setDay(null)}>
          <div className="list">
            {onDay(day).map((x) => (
              <button key={x.key} type="button" className={`cal-li${stateOf(x)}`} onClick={() => setEdit({ x })}>
                <span className="cal-dot" style={{ background: colorOf(x.event) }} />
                <span><b>{doneOf(x) && <IconTick />}{x.event.title}</b><small>{x.missed ? 'Didn\'t happen · ' : doneOf(x) && 'Done · '}{timesOf(x.event)} · {orgById(x.event.org_id)?.name}</small></span>
                {countOf(x) && <i className={`count${countOf(x).now ? ' on' : ''}`}>{countOf(x).long}</i>}
              </button>
            ))}
            {!onDay(day).length && <p className="empty">Nothing on this day.</p>}
          </div>
          <button type="button" className="btn primary" onClick={() => setEdit({ day })}>+ Add event</button>
        </Popup>
      )}
      {edit && <EventForm key={edit.x?.key || edit.day} x={edit.x} day={edit.day} events={events} inbox={inbox} onClose={() => setEdit(null)} />}
    </section>
  )
}

// Drawn on the page itself, so the swiping panels can't clip or move it.
export function Popup({ title, onClose, children }) {
  const box = useRef(null), close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const from = document.activeElement
    if (!box.current.contains(from)) box.current.focus()
    const key = (e) => { if (e.key === 'Escape') close.current() }
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('keydown', key); if (from?.isConnected) from.focus({ preventScroll: true }) }
  }, [])
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal cal-pop" ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}>
        <div className="row between"><h2>{title}</h2><button type="button" className="x" aria-label="Close" onClick={onClose}>×</button></div>
        {children}
      </div>
    </div>, document.body)
}

export function EventForm({ x, day, events, inbox, onClose }) {
  const { org, orgById, notify } = useApp()
  const e = x?.event, series = e && e.repeat !== 'once'
  const [f, setF] = useState({
    title: e?.title || '', start_on: e?.start_on || day, end_on: e?.end_on || day, start_time: e?.start_time?.slice(0, 5) || '', end_time: e?.end_time?.slice(0, 5) || '',
    repeat: e?.repeat || 'once', repeat_until: e?.repeat_until || '', color: e?.color || '', notes: e?.notes || '',
  })
  const [allDay, setAllDay] = useState(!e?.start_time)
  const [orgId, setOrgId] = useState(e?.org_id || '')
  const [busy, setBusy] = useState(false)
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v.target ? v.target.value : v }))
  // Moving the start keeps the event the same length.
  const setStart = (v) => { const d = v.target.value; if (d) setF((o) => ({ ...o, start_on: d, end_on: shiftDay(d, Math.max(0, daysBetween(o.start_on, o.end_on))) })) }

  async function submit(ev) {
    ev.preventDefault()
    if (busy) return
    if (!allDay && f.start_on === f.end_on && f.end_time && f.end_time < f.start_time) return notify('The end time is before the start.')
    const row = { ...f, start_time: allDay ? null : f.start_time, end_time: allDay ? null : f.end_time, repeat_until: f.repeat === 'once' ? null : f.repeat_until, org_id: org || orgId }
    if (e) row.org_id = orgId
    // Days taken out belong to the old pattern, so a new one starts afresh.
    if (series && (row.start_on !== e.start_on || row.repeat !== e.repeat)) row.skips = []
    if (e?.missed?.length && (row.start_on !== e.start_on || row.repeat !== e.repeat)) row.missed = []
    setBusy(true)
    const ok = e ? await events.update(e.id, row) : await events.add(row).catch(() => null) // failures are shown as a toast
    setBusy(false)
    if (ok) { notify(e ? 'Saved' : `Added for ${fmtDate(f.start_on)}`); onClose() }
  }
  async function remove() {
    onClose()
    if (await events.remove(e.id)) notify(series ? 'Every one deleted' : 'Event deleted', () => events.add(e).catch(() => {}))
  }
  async function skip() {
    onClose()
    if (await events.update(e.id, { skips: [...(e.skips || []), x.from] })) notify(`Deleted for ${fmtDate(x.from)} only`, () => events.update(e.id, { skips: e.skips || [] }))
  }

  // Makes a task from the event, so it can be rearranged or followed up.
  async function toInbox() {
    onClose()
    const task = await inbox.add({ title: e.title, org_id: e.org_id, note: `from the calendar, ${fmtDate(x.from)}`, bucket: 'attention' }).catch(() => null)
    if (task) notify('Added to your inbox', () => inbox.remove(task.id))
  }
  // Only this date is marked. The rest of a repeating event carries on.
  async function mark(missed) {
    onClose()
    const before = e.missed || []
    if (!(await events.update(e.id, { missed: missed ? [...before, x.from] : before.filter((d) => d !== x.from) }))) return
    notify(missed ? `Marked as didn't happen` : 'Mark taken off', () => events.update(e.id, { missed: before }), missed ? { label: 'Add to inbox', run: toInbox } : null)
  }

  return (
    <Popup title={e ? 'Edit event' : 'New event'} onClose={onClose}>
      {e && <div className="cal-mark">
        <span className="small">{long(x.from)}{x.missed && <b>Didn't happen</b>}</span>
        <div className="row wrap">
          {(x.missed || x.from <= todayIs()) && <button type="button" className="btn ghost sm" onClick={() => mark(!x.missed)}>{x.missed ? 'It did happen' : 'Didn\'t happen'}</button>}
          <button type="button" className="btn ghost sm" onClick={toInbox}>Add to inbox</button>
        </div>
      </div>}
      <form className="cal-form" onSubmit={submit}>
        {series && <p className="notice" style={{ margin: 0 }}>This repeats, so saving changes every one. The dates are for the first.</p>}
        <label className="field"><span>Title</span><input className="input" autoFocus={!e} required value={f.title} onChange={set('title')} placeholder="What's happening?" /></label>
        {e ? <span className="tagname"><OrgDot org={orgById(e.org_id)} />{orgById(e.org_id)?.name}</span> : <OrgSelect value={orgId} onChange={setOrgId} />}
        <label className="q-check"><input type="checkbox" checked={allDay} onChange={(v) => setAllDay(v.target.checked)} />All day</label>
        <div className="cal-two">
          <label className="field"><span>Starts</span><input className="input" type="date" required value={f.start_on} onChange={setStart} /></label>
          <label className="field"><span>Ends</span><input className="input" type="date" required min={f.start_on} value={f.end_on} onChange={set('end_on')} /></label>
          {!allDay && <>
            <label className="field"><span>Start time</span><input className="input" type="time" required value={f.start_time} onChange={set('start_time')} /></label>
            <label className="field"><span>End time (optional)</span><input className="input" type="time" value={f.end_time} onChange={set('end_time')} /></label>
          </>}
          <label className="field"><span>Repeats</span><select className="input" value={f.repeat} onChange={set('repeat')}>{EVENT_REPEATS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
          {f.repeat !== 'once' && <label className="field"><span>Until (optional)</span><input className="input" type="date" min={f.start_on} value={f.repeat_until} onChange={set('repeat_until')} /></label>}
        </div>
        <fieldset className="colors">
          <legend>Colour</legend>
          <button type="button" className="btn ghost sm" aria-pressed={!f.color} onClick={() => set('color')('')}>Organisation's</button>
          {ORG_COLORS.map((c) => <button key={c} type="button" className="swatch" style={{ background: c }} aria-label={`Colour ${c}`} aria-pressed={c === f.color} onClick={() => set('color')(c)} />)}
        </fieldset>
        <label className="field"><span>Notes</span><textarea className="input" rows={2} value={f.notes} onChange={set('notes')} /></label>
        <div className="row wrap">
          <button className="btn primary" disabled={busy || !f.title.trim()}>{e ? 'Save' : 'Add event'}</button>
          {series && <button type="button" className="btn ghost" onClick={skip}>Delete this one</button>}
          {e && <button type="button" className="btn ghost" onClick={remove}>{series ? 'Delete all' : 'Delete'}</button>}
        </div>
      </form>
    </Popup>
  )
}
