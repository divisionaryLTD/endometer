import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useApp } from '../App.jsx'
import { useList } from '../lib/useList.js'
import { COMPONENT_STATUSES as STATUSES, LANES } from '../lib/constants.js'
import { IconChevron, IconEdit, IconLeft, IconRight, IconSide, IconTrash } from './Icons.jsx'
import { OrgDot } from './OrgTile.jsx'
import OrgSelect from './OrgSelect.jsx'

// Anything saved with a status that's since been taken off (Done) counts as the first one, Active.
const statusOf = (id) => STATUSES.find((s) => s.id === id) || STATUSES[0]
const rank = (c) => STATUSES.indexOf(statusOf(c.status))
const PER_PAGE = 10
const PROGRESS_HELP = 'How many of its cards are done, leaving out its backlog. Open a component to give the % yourself instead.'
// Progress is the share of a component's cards that are done, unless its % is given by hand. Cards waiting in its backlog don't count.
// A % given before that choice existed is kept when there are no cards to work it out from.
function progressOf(c, tasks) {
  const cards = tasks.filter((t) => t.component_id === c.id && (t.done || t.lane !== 'backlog')), done = cards.filter((t) => t.done).length
  const auto = cards.length ? Math.round((done / cards.length) * 100) : 0
  const manual = c.manual_progress ?? (c.progress > 0 && !cards.length)
  return { cards: cards.length, done, auto, manual, pct: manual ? c.progress : auto }
}
const quiet = () => {} // failures are already shown as a toast
const when = (s) => new Date(s).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// The dashboard's Status section: each organisation's components, how far along they are, and what's left to do.
export default function Status() {
  const { org, orgById } = useApp()
  const list = useList('components')
  const tasks = useList('component_tasks')
  const activity = useList('component_activity')
  const [sort, setSort] = useState(null) // null = numbered order, then 'down' or 'up' by status
  const [chosen, setChosen] = useState([])
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState(null) // { id, tab }; no id = adding a new one

  const error = list.error || tasks.error || activity.error
  if (error) return <p className="notice" style={{ margin: 0 }}>{error}</p>
  if (!list.rows || !tasks.rows || !activity.rows) return <div className="card"><p className="empty">Loading…</p></div>

  const rows = [...list.rows].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((c, i) => ({ ...c, n: i + 1, ...progressOf(c, tasks.rows) }))
  if (sort) rows.sort((a, b) => (sort === 'down' ? 1 : -1) * (rank(a) - rank(b)) || a.n - b.n)
  const picked = rows.filter((c) => chosen.includes(c.id))
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE)), at = Math.min(page, pages)
  const shown = rows.slice((at - 1) * PER_PAGE, at * PER_PAGE)
  const numbers = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - at) <= 1)
  const overall = rows.length ? Math.round(rows.reduce((n, c) => n + c.pct, 0) / rows.length) : 0

  const log = (c, title) => activity.add({ component_id: c.id, org_id: c.org_id, title }).catch(quiet)
  const save = async (c, patch) => {
    if (!(await list.update(c.id, patch))) return false
    if (patch.status && patch.status !== c.status) log(c, `Status changed to ${statusOf(patch.status).label}`)
    const manual = patch.manual_progress ?? c.manual
    if (manual !== c.manual) log(c, manual ? `Progress set by hand to ${patch.progress}%` : 'Progress now comes from the cards')
    else if (manual && 'progress' in patch && patch.progress !== c.progress) log(c, `Progress moved from ${c.progress}% to ${patch.progress}%`)
    return true
  }
  const remove = (cs) => {
    if (!window.confirm(`Delete ${cs.length === 1 ? cs[0].title : `${cs.length} components`}? The tasks and activity inside go too.`)) return
    cs.forEach((c) => list.remove(c.id))
    setChosen((l) => l.filter((id) => !cs.some((c) => c.id === id)))
  }
  const toggle = (id) => setChosen((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))
  const current = open?.id && rows.find((c) => c.id === open.id)
  // Moves the popup to another component. The page behind keeps up.
  const show = (i) => {
    setPage(Math.floor(i / PER_PAGE) + 1)
    setOpen({ ...open, id: rows[i].id })
  }

  return (
    <div className="stack">
      <h2 className="s-org">{org ? orgById(org)?.name : 'All organisations'}</h2>
      <div className="s-overall">
        <div className="s-bar overall" role="progressbar" aria-label="Overall progress" aria-valuenow={overall} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${overall}%` }} /></div>
        <span>{overall}% overall</span>
      </div>

      <section className="card s-card" aria-label="Components">
        <div className="s-tools">
          {picked.length > 0 && <>
            <span className="small">{picked.length} selected</span>
            <select className="input sm" aria-label="Set status of selected" value="" onChange={(e) => { const status = e.target.value; picked.forEach((c) => save(c, { status })); setChosen([]) }}>
              <option value="" disabled>Set status…</option>
              {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
            <button type="button" className="s-ico" aria-label="Delete selected" onClick={() => remove(picked)}><IconTrash /></button>
          </>}
          <button type="button" className="btn primary push" onClick={() => setOpen({ tab: 'component' })}>Add Component</button>
        </div>
        <div className="s-head">
          <label className="s-check"><input type="checkbox" aria-label="Select all components" disabled={!rows.length} checked={rows.length > 0 && picked.length === rows.length} onChange={() => setChosen(picked.length === rows.length ? [] : rows.map((c) => c.id))} /></label>
          <span>Name</span>
          <button type="button" aria-label={`Sort by status${sort ? `, sorted ${sort}` : ''}`} onClick={() => setSort(sort === 'down' ? 'up' : 'down')}>Status {sort === 'up' ? '↑' : '↓'}</button>
          <span className="s-ph">Progress <span className="s-help" role="img" aria-label={PROGRESS_HELP} title={PROGRESS_HELP}>?</span></span>
        </div>
        {shown.map((c) => {
          const o = orgById(c.org_id)
          return (
            <div key={c.id} className="s-row" onClick={(e) => { if (!e.target.closest('button, label, input')) setOpen({ id: c.id, tab: 'component' }) }}>
              <label className="s-check"><input type="checkbox" aria-label={`Select ${c.title}`} checked={chosen.includes(c.id)} onChange={() => toggle(c.id)} /></label>
              <div className="s-name">
                <button type="button" onClick={() => setOpen({ id: c.id, tab: 'component' })}>#{c.n} {c.title}</button>
                {!org && <small><OrgDot org={o} />{o?.name}</small>}
              </div>
              <span className={`s-pill ${statusOf(c.status).id}`}>{statusOf(c.status).label}</span>
              <div className={`s-bar ${statusOf(c.status).id}`} role="progressbar" aria-label={`${c.title} progress`} aria-valuenow={c.pct} aria-valuemin={0} aria-valuemax={100} title={c.manual ? `${c.pct}%, given by hand` : c.cards ? `${c.pct}%, ${c.done} of ${c.cards} cards done` : 'No cards yet'}><span style={{ width: `${c.pct}%` }} /></div>
              <div className="s-acts">
                <button type="button" className="s-ico" aria-label={`Delete ${c.title}`} onClick={() => remove([c])}><IconTrash /></button>
                <button type="button" className="s-ico" aria-label={`Edit ${c.title}`} onClick={() => setOpen({ id: c.id, tab: 'component' })}><IconEdit /></button>
              </div>
            </div>
          )
        })}
        {!rows.length && <p className="empty s-none">No components yet. Add the parts you want to keep track of, like a website or portal.</p>}
        {rows.length > 0 && (
          <nav className="s-pages" aria-label="Pages of components">
            <button type="button" className="btn ghost sm" disabled={at === 1} onClick={() => setPage(at - 1)}><IconLeft /> Previous</button>
            <div>{numbers.map((n, i) => (
              <span key={n}>{i > 0 && n - numbers[i - 1] > 1 && '…'}<button type="button" aria-label={`Page ${n}`} aria-current={n === at ? 'page' : undefined} onClick={() => setPage(n)}>{n}</button></span>
            ))}</div>
            <button type="button" className="btn ghost sm" disabled={at === pages} onClick={() => setPage(at + 1)}>Next <IconRight /></button>
          </nav>
        )}
      </section>

      {open && (!open.id || current) && (
        <Popup key={open.id ? 'edit' : 'new'} c={current || null} rows={rows} onShow={show} tab={open.tab} onTab={(tab) => setOpen({ ...open, tab })} onClose={() => setOpen(null)}
          onSave={async (f) => {
            if (current) return save(current, f)
            const c = await list.add(f)
            log(c, 'Component added')
            setOpen({ id: c.id, tab: 'component' })
            return true
          }}
          tasks={tasks} activity={activity} log={log} />
      )}
    </div>
  )
}

const SIDE_KEY = 'endometer-status-side'
// Left as you last had it. The first time, it starts open where there's room.
const sideSaved = () => { try { const v = localStorage.getItem(SIDE_KEY); if (v) return v === 'open' } catch { /* storage off */ } return window.innerWidth > 1000 }

function Popup({ c, rows, tab, onTab, onShow, onClose, onSave, tasks, activity, log }) {
  const [side, setSideState] = useState(sideSaved)
  const setSide = (v) => { setSideState(v); try { localStorage.setItem(SIDE_KEY, v ? 'open' : 'closed') } catch { /* storage off */ } }
  const box = useRef(null)
  const unsaved = useRef(false)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const from = document.activeElement
    if (!box.current.contains(from)) box.current.focus()
    const key = (e) => { if (e.key === 'Escape') close.current() }
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('keydown', key); if (from?.isConnected) from.focus() }
  }, [])
  const at = rows.findIndex((r) => r.id === c?.id)
  const go = (i) => { if (i !== at && (!unsaved.current || window.confirm(`Leave ${c.title} without saving your changes?`))) onShow(i) }
  const step = (by) => go((at + by + rows.length) % rows.length) // in the order shown, going round at the ends
  // Drawn on the page itself, so the swiping panels can't clip or move it.
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal s-modal${c ? ' wide' : ''}`} ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="s-title">
        {c && side && <Side rows={rows} at={at} onPick={go} />}
        <div className="s-main">
        <div className={`s-top${c ? ' has-bar' : ''}`}>
        <h2 id="s-title">{c
          ? <button type="button" aria-expanded={side} aria-label={c.title} title={side ? 'Hide the list of components' : 'Show the list of components'} onClick={() => setSide(!side)}><IconSide /><span>{c.title}</span></button>
          : 'New component'}</h2>
        <div className="s-tabs">
          {c && rows.length > 1 && <>
            <button type="button" className="s-x up" aria-label="Previous component" title="Previous component" onClick={() => step(-1)}><IconChevron /></button>
            <button type="button" className="s-x" aria-label="Next component" title="Next component" onClick={() => step(1)}><IconChevron /></button>
          </>}
          <button type="button" aria-pressed={tab === 'component'} onClick={() => onTab('component')}>Component</button>
          {c && <button type="button" aria-pressed={tab === 'nnl'} aria-label="NNL: Backlog, Now, Next, Later" onClick={() => onTab('nnl')}>NNL</button>}
          <button type="button" className="s-x" aria-label="Close" onClick={onClose}>×</button>
        </div>
        {c && <div className={`s-bar ${statusOf(c.status).id}`} role="progressbar" aria-label={`${c.title} progress`} aria-valuenow={c.pct} aria-valuemin={0} aria-valuemax={100} title={`${c.pct}%`}><span style={{ width: `${c.pct}%` }} /></div>}
        </div>
        {tab === 'nnl' && c
          ? <Lanes key={c.id} c={c} tasks={tasks} log={log} />
          : <div className="s-cols two"><Details key={c?.id} c={c} onSave={onSave} onClose={onClose} unsaved={unsaved} />{c && <Activity key={`log-${c.id}`} c={c} activity={activity} log={log} />}</div>}
        </div>
      </div>
    </div>, document.body)
}

// The list down the side of an open component: every component with its status and how much is done.
function Side({ rows, at, onPick }) {
  const list = useRef(null)
  useEffect(() => { list.current.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }) }, [at])
  return (
    <nav className="s-side" aria-label="Components" ref={list}>
      {rows.map((r, i) => (
        <button key={r.id} type="button" aria-current={i === at ? 'true' : undefined} onClick={() => onPick(i)}>
          <b>#{r.n} {r.title}</b><span className="s-pc">{r.pct}%</span>
          <span className={`s-st ${statusOf(r.status).id}`}>{statusOf(r.status).label}</span>
        </button>
      ))}
    </nav>
  )
}

// Done isn't a lane of its own: it's every ticked task, and each one remembers the lane it came from.
const COLUMNS = [...LANES, { id: 'done', label: 'Done' }]
const columnOf = (t) => (t.done ? 'done' : t.lane)

function Lanes({ c, tasks, log }) {
  const [drag, setDrag] = useState(null) // id of the task being dragged
  const [over, setOver] = useState(null) // id of the column it's over
  const mine = tasks.rows.filter((t) => t.component_id === c.id).sort((a, b) => a.created_at.localeCompare(b.created_at))
  const stop = () => { setDrag(null); setOver(null) }
  const move = async (t, to) => {
    if (!t || columnOf(t) === to) return
    const done = to === 'done'
    if ((await tasks.update(t.id, done ? { done } : { done, lane: to })) && done !== t.done) log(c, `${done ? 'Finished' : 'Reopened'}: ${t.title}`)
  }
  return (
    <div className="s-cols lanes">
      {COLUMNS.map((l) => (
        <Lane key={l.id} lane={l} c={c} tasks={tasks} rows={mine.filter((t) => columnOf(t) === l.id)} move={move} dragging={drag}
          over={over === l.id && columnOf(mine.find((t) => t.id === drag) || {}) !== l.id}
          onDrag={setDrag} onStop={stop}
          drop={{
            onDragOver: (e) => { if (!drag) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== l.id) setOver(l.id) },
            onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null) },
            onDrop: (e) => { if (!drag) return; e.preventDefault(); const t = mine.find((x) => x.id === drag); stop(); move(t, l.id) },
          }} />
      ))}
    </div>
  )
}

function Lane({ lane, c, tasks, rows, move, dragging, over, onDrag, onStop, drop }) {
  const [title, setTitle] = useState('')
  const busy = useRef(false)
  async function add(e) {
    e.preventDefault()
    if (busy.current || !title.trim()) return
    busy.current = true
    try { await tasks.add({ component_id: c.id, org_id: c.org_id, title, lane: lane.id }); setTitle('') } catch { /* shown as a toast */ }
    busy.current = false
  }
  return (
    <section className={`s-lane in-${lane.id}${over ? ' over' : ''}`} aria-label={lane.label} {...drop}>
      <h3>{lane.label} <span>{rows.length}</span></h3>
      {rows.map((t) => (
        <div key={t.id} className={`s-task${t.done ? ' done' : ''}${dragging === t.id ? ' fading' : ''}`} draggable onDragEnd={onStop}
          onDragStart={(e) => { e.dataTransfer.setData('text/plain', t.title); e.dataTransfer.effectAllowed = 'move'; onDrag(t.id) }}>
          <label><input type="checkbox" checked={t.done} onChange={() => move(t, t.done ? t.lane : 'done')} /><span>{t.title}</span></label>
          <div className="row between">
            <select className="input sm" aria-label={`Move ${t.title}`} value={lane.id} onChange={(e) => move(t, e.target.value)}>
              {COLUMNS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
            <button type="button" className="s-ico" aria-label={`Delete ${t.title}`} onClick={() => tasks.remove(t.id)}><IconTrash /></button>
          </div>
        </div>
      ))}
      {lane.id === 'done'
        ? !rows.length && <p className="s-hint">Tick a task or drag it here when it's finished.</p>
        : <form onSubmit={add}><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="+ Add a task" aria-label={`Add a task to ${lane.label}`} enterKeyHint="done" /></form>}
    </section>
  )
}

function Details({ c, onSave, onClose, unsaved }) {
  const { org, notify } = useApp()
  const [f, setF] = useState({ title: c?.title || '', status: statusOf(c?.status).id, progress: (c?.manual ? c.progress : c?.auto) || 0, details: c?.details || '' })
  const [manual, setManual] = useState(!!c?.manual)
  const [orgId, setOrgId] = useState('')
  const [busy, setBusy] = useState(false)
  const [first] = useState({ f, manual })
  useEffect(() => {
    unsaved.current = manual !== first.manual || Object.keys(f).some((k) => f[k] !== first.f[k])
    return () => { unsaved.current = false }
  }, [f, manual, first, unsaved])
  const set = (k) => (e) => setF({ ...f, [k]: k === 'progress' ? Number(e.target.value) : e.target.value })
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    const { progress, ...row } = f
    if (manual) row.progress = progress
    if (manual !== !!c?.manual) row.manual_progress = manual
    try { if (await onSave(c ? row : { ...row, org_id: org || orgId })) { notify(c ? 'Saved' : 'Component added'); if (c) return onClose() } } catch { /* shown as a toast */ }
    setBusy(false)
  }
  return (
    <form className="s-form" onSubmit={submit}>
      <label className="field"><span>Name</span><input className="input" autoFocus={!c} required value={f.title} onChange={set('title')} placeholder="e.g. Website" /></label>
      {!c && <OrgSelect value={orgId} onChange={setOrgId} />}
      <div className="field"><span id="s-status">Status</span>
        <div className="s-pick" role="group" aria-labelledby="s-status">
          {STATUSES.map((s) => <button key={s.id} type="button" className={`s-pill ${s.id}`} aria-pressed={f.status === s.id} onClick={() => setF({ ...f, status: s.id })}><span>{s.label}</span></button>)}
        </div>
      </div>
      <div className={`s-prog ${statusOf(c ? c.status : f.status).id}`}>
        {manual
          ? <label className="field"><span>Progress: {f.progress}%</span><input type="range" min="0" max="100" value={f.progress} onChange={set('progress')} /></label>
          : <div className="field"><span>Progress: {c?.auto || 0}%</span><div className="s-bar" aria-hidden="true"><span style={{ width: `${c?.auto || 0}%` }} /></div>
            <small>{c?.cards ? `${c.done} of ${c.cards} cards done` : 'Worked out from its cards once you add some to Now, Next or Later'}</small></div>}
        <label className="q-check"><input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} />Manually give %</label>
      </div>
      <label className="field"><span>Notes</span><textarea className="input" value={f.details} onChange={set('details')} placeholder="What it is and what finished looks like" /></label>
      <button className="btn primary" disabled={busy || !f.title.trim()}>{c ? 'Save and close' : 'Add Component'}</button>
    </form>
  )
}

function Activity({ c, activity, log }) {
  const [text, setText] = useState('')
  const mine = activity.rows.filter((a) => a.component_id === c.id).sort((a, b) => b.created_at.localeCompare(a.created_at))
  const add = async (e) => { e.preventDefault(); if (text.trim() && (await log(c, text))) setText('') }
  return (
    <section className="s-lane" aria-label="Activity">
      <h3>Activity</h3>
      <form onSubmit={add}><input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="+ Add an update, then Enter" aria-label="Add an update" enterKeyHint="done" /></form>
      {mine.map((a) => <div key={a.id} className="s-act"><span>{a.title}</span><small>{when(a.created_at)}</small></div>)}
    </section>
  )
}
