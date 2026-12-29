import { useState } from 'react'
import { useApp } from '../App.jsx'
import { fmtDate } from '../lib/dates.js'
import { INBOX, rowsIn } from '../lib/useQueues.js'
import { STATUSES } from '../lib/constants.js'
import { IconLeft, IconTrash } from './Icons.jsx'
import { OrgDot } from './OrgTile.jsx'
import OrgSelect from './OrgSelect.jsx'
import { AddForm, DoneList } from './InboxQueues.jsx'

const statusOf = (id) => STATUSES.find((s) => s.id === id) || STATUSES[0]
const count = (tasks) => {
  const done = tasks.filter((t) => t.done).length
  return { done, total: tasks.length, pct: tasks.length ? Math.round((done / tasks.length) * 100) : 0 }
}
const NotReady = () => <p className="notice" style={{ margin: 0 }}>Adding tasks to projects isn't switched on yet. Run <b>supabase/migrations/20261229100000_project_tasks.sql</b> in Endometer's Supabase project, then reload this page.</p>

export function Bar({ title, n }) {
  return <div className="s-bar pj-bar" role="progressbar" aria-label={`${title} progress`} aria-valuenow={n.pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${n.pct}%` }} /></div>
}

// The dashboard's Projects section: every project, and how many of its tasks are done. Open one to see inside.
export default function Projects({ projects, items, inbox, queues, openId, onOpen }) {
  const { org, orgById } = useApp()
  const [title, setTitle] = useState('')
  const [orgId, setOrgId] = useState('')
  const [showDone, setShowDone] = useState(false)
  if (items.error || inbox.error) return <p className="notice" style={{ margin: 0 }}>{items.error || inbox.error}</p>
  if (!items.rows || !inbox.rows || !projects.checked) return <div className="card"><p className="empty">Loading…</p></div>

  const current = projects.byId(openId)
  if (current) return <ProjectView key={current.id} p={current} projects={projects} items={items} inbox={inbox} queues={queues} onBack={() => onOpen(null)} />

  const finished = projects.all.filter((p) => p.status === 'done')
  async function add(e) {
    e.preventDefault()
    const p = await projects.create(title, org || orgId)
    if (p) { setTitle(''); onOpen(p.id) }
  }
  const row = (p) => {
    const o = orgById(p.org_id), s = statusOf(p.status), n = count(projects.tasksOf(p.id))
    return (
      <button key={p.id} type="button" className="pj-row" onClick={() => onOpen(p.id)}>
        <span className="pj-name"><b>{p.title}</b><small><OrgDot org={o} />{o?.name}</small></span>
        <span className="pj-status"><span className="sdot" style={{ background: s.color }} />{s.label}</span>
        {projects.ready && <span className="pj-prog"><Bar title={p.title} n={n} /><small>{n.total ? `${n.done} of ${n.total} done` : 'No tasks yet'}</small></span>}
      </button>
    )
  }
  return (
    <div className="stack">
      {!projects.ready && <NotReady />}
      <section className="card stack" aria-label="Projects">
        <form className="addrow q-add" onSubmit={add}>
          <input className="input grow" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New project" aria-label="New project" />
          <OrgSelect value={orgId} onChange={setOrgId} className="field inline" />
          <button className="btn primary">Add project</button>
        </form>
        <div>
          {projects.open.map(row)}
          {!projects.open.length && <p className="empty">{finished.length ? 'No open projects.' : 'No projects yet. Add one, then link tasks to it from any queue.'}</p>}
        </div>
        {finished.length > 0 && <div>
          <button type="button" className="q-done" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>{showDone ? 'Hide done' : 'Show done'} ({finished.length})</button>
          {showDone && finished.map(row)}
        </div>}
      </section>
    </div>
  )
}

// One project: its progress and its tasks, whichever queue each is waiting in.
export function ProjectView({ p, projects, items, inbox, queues, onBack }) {
  const { orgById, notify } = useApp()
  const [to, setTo] = useState('inbox')
  const o = orgById(p.org_id), tasks = projects.tasksOf(p.id), n = count(tasks)
  const all = [INBOX, ...queues.queues]
  const waiting = all.flatMap((q) => rowsIn(tasks, queues, q.id).map((t) => ({ t, q })))
  const finished = tasks.filter((t) => t.done).sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  const choices = all.filter((q) => !q.hidden && (!q.org_id || q.org_id === p.org_id))
  const q = choices.find((x) => x.id === to) || INBOX
  // Saved on leaving the box, not while a date is half typed.
  const setDate = (k) => (e) => {
    const v = e.target.value || null
    if (v === (p[k] || null)) return
    const patch = { [k]: v }
    if (k === 'start_on' && v && p.end_on && p.end_on < v) patch.end_on = v
    if (k === 'end_on' && v && p.start_on && v < p.start_on) { e.target.value = p.end_on || ''; return notify(`That's before it starts, on ${fmtDate(p.start_on)}.`) }
    items.update(p.id, patch)
  }
  const removeTask = (r) => projects.link(r, null)

  return (
    <div className="stack">
      <div><button type="button" className="btn ghost" onClick={onBack}><IconLeft /> Projects</button></div>
      {!projects.ready && <NotReady />}
      <section className="card stack" aria-label={p.title}>
        <div className="pj-head">
          <input key={p.title} className="input pj-title" aria-label="Project name" defaultValue={p.title}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
            onBlur={(e) => { const title = e.target.value.trim(); if (!title) e.target.value = p.title; else if (title !== p.title) items.update(p.id, { title }) }} />
          <select className="input pj-pick" aria-label="Project status" value={p.status} onChange={(e) => projects.setStatus(p.id, e.target.value)}>
            {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
          <button type="button" className="s-ico" aria-label={`Delete ${p.title}`} title="Delete project. Its tasks are kept." onClick={async () => { if (await projects.remove(p)) onBack() }}><IconTrash /></button>
        </div>
        <span className="tagname"><OrgDot org={o} />{o?.name}</span>
        <div className="pj-dates">
          <label className="field"><span>Starts</span><input key={`s${p.start_on}`} className="input" type="date" defaultValue={p.start_on || ''} onBlur={setDate('start_on')} /></label>
          <label className="field"><span>Finishes</span><input key={`e${p.end_on}`} className="input" type="date" defaultValue={p.end_on || ''} onBlur={setDate('end_on')} /></label>
        </div>
        {projects.ready && <div className="pj-prog wide"><Bar title={p.title} n={n} /><small>{n.total ? `${n.done} of ${n.total} done` : 'No tasks yet'}</small></div>}
        {n.total > 0 && n.done === n.total && p.status !== 'done' && (
          <div className="notice row between wrap"><span>Every task is done.</span><button type="button" className="btn primary sm" onClick={() => projects.setStatus(p.id, 'done')}>Mark project done</button></div>
        )}
      </section>
      {projects.ready && (
        <section className="card stack" aria-label="Tasks">
          <AddForm q={q} list={inbox} queues={queues} order={rowsIn(inbox.rows || [], queues, q.id)} project={p}>
            <label className="field inline"><span>Queue</span>
              <select className="input" value={q.id} onChange={(e) => setTo(e.target.value)}>{choices.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            </label>
          </AddForm>
          <div>
            {waiting.map(({ t, q: at }) => (
              <div key={t.id} className="q-row">
                <button type="button" className="q-tick" aria-label={`Mark done: ${t.title}`} onClick={() => projects.finish(t)}><span className="tick" /></button>
                <div className="q-t"><b>{t.title}</b><small>In {at.name}{t.note ? ` · ${t.note}` : ''}</small></div>
                {t.due && <span className="due">{t.due}</span>}
                <button type="button" className="x" aria-label={`Remove ${t.title} from this project`} title="Remove from this project. The task is kept." onClick={() => removeTask(t)}>×</button>
              </div>
            ))}
            {!waiting.length && <p className="empty">{n.total ? 'Nothing left to do.' : 'Nothing here yet. Add a task above, or use Move on any task and choose Add to project.'}</p>}
          </div>
          <DoneList rows={finished} onBack={(r) => inbox.update(r.id, { done: false })} onRemove={removeTask} removeLabel={(r) => `Remove ${r.title} from this project`} />
        </section>
      )}
    </div>
  )
}
