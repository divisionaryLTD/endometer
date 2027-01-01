import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { somethingChanged, useAgentNews, useAgents } from '../lib/agents.js'
import { clock } from '../lib/events.js'
import { pounds } from '../lib/money.js'
import { scheduleRows } from '../lib/schedule.js'
import { useNow } from '../lib/useCountdown.js'
import { useList } from '../lib/useList.js'
import { nowPos, rowsIn, useQueues } from '../lib/useQueues.js'
import { useTicks } from '../lib/useTicks.js'
import { OrgDot } from './OrgTile.jsx'

const KINDS = [['task', 'Task', 'Add a task for today'], ['note', 'Note', 'Write a note'], ['inbox', 'To inbox', 'Send something to']]
const WIDGETS = [['needs', 'Alerts'], ['inbox', 'Inbox'], ['timer', 'Focus timer'], ['money', 'Money today']]
const FOCUS = 25 * 60 * 1000

// Small choices remembered on this device.
const read = (k, or) => { try { return JSON.parse(localStorage.getItem(`endometer-today-${k}`)) ?? or } catch { return or } }
function useSaved(k, or) {
  const [v, setV] = useState(() => read(k, or))
  return [v, (next) => { setV(next); try { localStorage.setItem(`endometer-today-${k}`, JSON.stringify(next)) } catch { /* storage off */ } }]
}

// The Today tab in the panel behind the logo: capture something, see the day, and a few widgets.
export default function Today({ cards, open }) {
  const { org, orgs, orgById, notify } = useApp()
  const { day, time } = useNow()
  const events = useList('events'), routine = useList('routine'), items = useList('items'), inbox = useList('inbox'), money = useList('money')
  const queues = useQueues()
  const agents = useAgents()
  const [kind, setKind] = useSaved('kind', 'task')
  const [queueId, setQueueId] = useSaved('queue', 'waiting')
  const [toQueue, setToQueue] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  // Catch up with anything changed elsewhere each time the panel is opened, or the page behind changes something.
  const reloadAll = useCallback(() => { for (const l of [events, routine, items, inbox, money]) l.reload(); queues.reload() },
    [events.reload, routine.reload, items.reload, inbox.reload, money.reload, queues.reload]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) reloadAll() }, [open, reloadAll])
  useAgentNews(reloadAll)

  const mine = orgById(org)?.id || orgs.find((o) => o.name === 'Personal')?.id || orgs[0]?.id
  const shown = queues.queues.filter((q) => !q.hidden && (!org || !q.org_id || q.org_id === org))
  const queue = shown.find((q) => q.id === queueId || q.bucket === queueId) || shown[0]
  const dest = toQueue && queue ? queue : { id: 'inbox', name: 'Inbox' }
  const rows = (inbox.rows || []).filter((r) => !agents.working(r))
  const inboxRows = rowsIn(rows, queues, 'inbox')
  const queueRows = queue ? rowsIn(rows, queues, queue.id) : []

  // Your todos: the open ones, and what you've ticked off today.
  const todos = (items.rows || []).filter((i) => i.type === 'todo')
  const quick = todos.filter((i) => i.status !== 'done' || new Date(i.updated_at).toDateString() === new Date().toDateString())
    .sort((a, b) => (a.status === 'done') - (b.status === 'done') || b.created_at.localeCompare(a.created_at))

  const notes = useNotes(day, notify)

  async function capture(e) {
    e.preventDefault()
    const title = text.trim()
    if (!title || busy) return
    setBusy(true)
    try {
      if (kind === 'note') await notes.add(title)
      else if (kind === 'task') await items.add({ title, type: 'todo', status: 'backlog', org_id: mine })
      else {
        const row = { title, org_id: org || dest.org_id || mine, ...queues.fieldsFor(dest) }
        if (queues.ready) {
          const list = dest.id === 'inbox' ? inboxRows : queueRows
          const end = (dest.id === 'inbox' ? list[0] : list[list.length - 1])?.position ?? 0
          row.position = Math.max(nowPos(), end + 0.01)
        }
        await inbox.add(row)
      }
      setText(''); somethingChanged()
    } catch { /* shown as a toast */ }
    setBusy(false)
  }

  async function finish(row) {
    await inbox.update(row.id, { done: true }); somethingChanged()
    notify('Done', async () => { await inbox.update(row.id, { done: false }); somethingChanged() })
  }

  const line = (r, onClick, n) => (
    <button key={r.id} type="button" className={`td-row${n === 0 ? ' next' : ''}`} aria-label={`Mark done: ${r.title}`} onClick={onClick}>
      {n != null && <b>{n + 1}</b>}<i aria-hidden="true" /><span>{r.title}</span><OrgDot org={orgById(r.org_id)} />
    </button>
  )

  return (
    <div className="td">
      <h3 className="td-date">{new Date(`${day}T12:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</h3>

      <form className="td-capture" onSubmit={capture}>
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} aria-label="Quick capture"
          placeholder={kind === 'inbox' ? `Send something to ${dest.name}` : KINDS.find((k) => k[0] === kind)?.[2]} />
        <button className="btn primary" disabled={busy || !text.trim()}>Add</button>
      </form>
      <div className="chips" role="group" aria-label="What to capture">
        {KINDS.map(([id, label]) => <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)}>{label}</button>)}
      </div>

      <DayCard events={events} routine={routine} day={day} time={time} />

      {kind === 'note' && (
        <section className="td-box" aria-label="Notes">
          <h4>Today's notes</h4>
          {!notes.ready ? <p className="notice">Notes aren't switched on yet. Run <b>supabase/migrations/20270101190000_day_notes.sql</b> in Endometer's Supabase project, then reload this page.</p> : (
            <>
              {notes.today.map((n) => <Note key={n.id} n={n} at={clock(new Date(n.created_at).toTimeString().slice(0, 5))} onRemove={notes.remove} />)}
              {!notes.today.length && <p className="empty">Nothing noted yet today.</p>}
              {notes.earlier.length > 0 && (
                <details><summary>Earlier notes</summary>
                  {notes.earlier.map((n) => <Note key={n.id} n={n} at={new Date(`${n.day}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} onRemove={notes.remove} />)}
                </details>
              )}
            </>
          )}
        </section>
      )}

      {kind === 'inbox' && (
        <>
          <div className="chips" role="group" aria-label="Send to">
            <button type="button" aria-pressed={dest.id === 'inbox'} onClick={() => setToQueue(false)}>Inbox</button>
            {queue && <button type="button" aria-pressed={dest.id !== 'inbox'} onClick={() => setToQueue(true)}>{queue.name}</button>}
          </div>
          <section className="td-box" aria-label="Inbox">
            <h4>Inbox · {inboxRows.length}</h4>
            {inboxRows.slice(0, 8).map((r) => line(r, () => finish(r)))}
            {inbox.rows && !inboxRows.length && <p className="empty">Inbox zero.</p>}
          </section>
          {queue && (
            <section className="td-box" aria-label="Queue">
              <label className="td-pick"><h4>Queue</h4>
                <select className="input" value={queue.id} onChange={(e) => setQueueId(e.target.value)}>{shown.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select>
              </label>
              {queueRows.slice(0, 8).map((r, n) => line(r, () => finish(r), n))}
              {inbox.rows && !queueRows.length && <p className="empty">Nothing waiting.</p>}
            </section>
          )}
          <Link className="btn ghost" to="/inbox">Open full inbox</Link>
        </>
      )}

      <Widgets cards={cards} inboxCount={inboxRows.length} money={money.rows} day={day} />

      {kind === 'task' && (
        <section className="td-box" aria-label="Quick list">
          <h4>Quick list · {quick.filter((t) => t.status !== 'done').length} left</h4>
          {quick.map((t) => (
            <button key={t.id} type="button" className={`td-row${t.status === 'done' ? ' done' : ''}`} aria-pressed={t.status === 'done'}
              onClick={async () => { await items.update(t.id, { status: t.status === 'done' ? 'backlog' : 'done' }); somethingChanged() }}>
              <i aria-hidden="true" /><span>{t.title}</span><OrgDot org={orgById(t.org_id)} />
            </button>
          ))}
          {items.rows && !quick.length && <p className="empty">Nothing on the list.</p>}
        </section>
      )}
    </div>
  )
}

const Note = ({ n, at, onRemove }) => (
  <div className="td-note"><small>{at}</small><span>{n.body}</span><button type="button" className="x" aria-label={`Remove note: ${n.body}`} onClick={() => onRemove(n)}>×</button></div>
)

function useNotes(day, notify) {
  const [rows, setRows] = useState([]) // null = the notes SQL hasn't been run
  const load = useCallback(() => api.listNotes().then(setRows).catch((e) => notify(e.message)), [notify])
  useEffect(() => { load() }, [load, day])
  return {
    ready: rows !== null,
    today: (rows || []).filter((n) => n.day === day).reverse(),
    earlier: (rows || []).filter((n) => n.day < day),
    add: async (body) => {
      try { const n = await api.addNote(day, body); setRows((l) => [n, ...(l || [])]) } catch (e) { notify(e.message); throw e }
    },
    remove: async (n) => {
      setRows((l) => l.filter((x) => x.id !== n.id))
      try { await api.removeNote(n.id); notify('Note removed', () => api.addNote(n.day, n.body).then(load).catch((e) => notify(e.message))) } catch (e) { notify(e.message); load() }
    },
  }
}

// What's on now. Point at it to peek at the whole day, or press it to keep the day open.
function DayCard({ events, routine, day, time }) {
  const ready = !!routine.rows && !routine.error
  const ticks = useTicks(day, ready)
  const [pinned, setPinned] = useSaved('day-open', false)
  const [peek, setPeek] = useState(false)
  const rows = scheduleRows(events.rows, routine.rows, day).filter((a) => !a.x?.missed)
  const timed = rows.filter((a) => a.at)
  const now = [...timed].reverse().find((a) => a.at <= time), next = timed.find((a) => a.at > time)
  const main = now || next
  const open = pinned || peek
  const mouse = (v) => (e) => { if (e.pointerType === 'mouse') setPeek(v) }
  return (
    <div className="td-day" onPointerEnter={mouse(true)} onPointerLeave={mouse(false)}>
      <button type="button" className="td-now" aria-expanded={open} onClick={() => { setPinned(!pinned); setPeek(false) }}>
        <span>
          <small>{now ? `Now · ${clock(now.at)}` : next ? `Next up · ${clock(next.at)}` : 'Schedule'}</small>
          <b>{main?.title || (rows.length ? `${rows.length} for any time today` : 'Nothing scheduled')}</b>
          {now && next && <small>Then {next.title} at {clock(next.at)}</small>}
        </span>
        <em>{pinned ? 'Close' : 'Full day'}</em>
      </button>
      {open && (
        <div className="td-box" aria-label="Full schedule">
          {rows.map((a) => {
            const on = ticks.has(a.id)
            return (
              <label key={a.id} className={`td-slot${on ? ' done' : ''}${a === now ? ' on' : ''}`}>
                <small>{a.at ? clock(a.at) : a.x ? 'All day' : 'Any time'}</small><span>{a.title}</span>
                {!a.plain && ready && <input type="checkbox" checked={on} disabled={!ticks.loaded} aria-label={a.title} onChange={() => ticks.set({ ...a.ref, org_id: a.org_id }, !on)} />}
              </label>
            )
          })}
          {!rows.length && <p className="empty">Nothing on today.</p>}
          <Link className="btn ghost" to="/">Open Schedule</Link>
        </div>
      )}
    </div>
  )
}

function Widgets({ cards, inboxCount, money, day }) {
  const [on, setOn] = useSaved('widgets', WIDGETS.map((w) => w[0]))
  const [choosing, setChoosing] = useState(false)
  const needs = cards.current.filter((c) => c.kind === 'warn' || c.kind === 'bad')
  const due = (kind) => (money || []).filter((r) => r.kind === kind && !r.done && r.due && r.due <= day).reduce((n, r) => n + Number(r.amount || 0), 0)
  const box = {
    needs: <><b>{needs.length}</b><small>{needs.length ? needs.slice(0, 2).map((c) => c.title).join(', ') : 'Nothing right now'}</small></>,
    inbox: <><b>{inboxCount}</b><small>to sort</small></>,
    timer: <Timer />,
    money: <><b>{money ? pounds(due('bill')) : '–'}</b><small>to pay{money && due('owed') > 0 ? ` · ${pounds(due('owed'))} due in` : ''}</small></>,
  }
  return (
    <>
      <div className="td-grid">
        {WIDGETS.filter(([id]) => on.includes(id)).map(([id, label]) => <section key={id} className="td-box" aria-label={label}><h4>{label}</h4>{box[id]}</section>)}
      </div>
      <button type="button" className="td-add" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>{choosing ? 'Done' : '+ Add widget'}</button>
      {choosing && (
        <div className="chips" role="group" aria-label="Widgets shown">
          {WIDGETS.map(([id, label]) => <button key={id} type="button" aria-pressed={on.includes(id)} onClick={() => setOn(on.includes(id) ? on.filter((x) => x !== id) : [...on, id])}>{label}</button>)}
        </div>
      )}
    </>
  )
}

// A 25 minute timer. The end time is kept, so it carries on if the page reloads.
function Timer() {
  const [end, setEnd] = useSaved('timer', null)
  const [, setBeat] = useState(0)
  useEffect(() => {
    if (!end) return
    const t = setInterval(() => setBeat((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [end])
  const left = end ? Math.max(0, end - Date.now()) : FOCUS
  const s = Math.ceil(left / 1000)
  return (
    <>
      <b>{end && !left ? 'Time!' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`}</b>
      <button type="button" className="btn ghost sm" onClick={() => setEnd(end ? null : Date.now() + FOCUS)}>{end ? 'Reset' : 'Start'}</button>
    </>
  )
}
