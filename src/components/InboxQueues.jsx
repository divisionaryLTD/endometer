import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useApp } from '../App.jsx'
import { INBOX, nowPos, rowsIn } from '../lib/useQueues.js'
import { IconChevron, IconGrip, IconInbox } from './Icons.jsx'
import { OrgDot } from './OrgTile.jsx'
import OrgSelect from './OrgSelect.jsx'
import ProcessTag from './ProcessTag.jsx'
import AgentReview from './AgentReview.jsx'
import { AgentIcon } from './AgentParts.jsx'
import { headline, nameOf } from '../lib/agentModes.js'
import ProjectSelect from './ProjectSelect.jsx'
import { useKept } from '../lib/useKept.js'

const VIEW_KEY = 'endometer-inbox-view'
const PICKS = ['Calls to return', 'Quotes to send', 'Errands', 'Things to buy']
const isQueue = (q) => q.id !== 'inbox'
const saved = () => { try { return localStorage.getItem(VIEW_KEY) === 'side' ? 'side' : 'tabs' } catch { return 'tabs' } }

// The Dashboard's Inbox panel: the main inbox, plus as many queues as you like.
// Two views of the same thing: Tabs (one list at a time) and Side by side (a column each).
export default function InboxQueues({ list, queues, projects, processes, agents, focusAdd, show, onOpenProject, onOpenProcess }) {
  const { org, orgs, notify } = useApp()
  const [view, setViewState] = useState(saved)
  const [sel, setSel] = useKept('inbox-queue', 'inbox')
  const [panel, setPanel] = useState('') // '', 'new' or 'manage'
  const [drag, setDrag] = useState(null) // id of the row being dragged
  const [over, setOver] = useState(null) // what it's over: a row id, or q: and a queue id
  const [menu, setMenu] = useState(null) // { id, el } of the open Move menu. With projects: true it's choosing a project
  const [review, setReview] = useState(null) // id of the row whose agent you're answering
  const [only, setOnly] = useState('') // show one project's tasks: '' for everything, 'none' for no project, 'steps' for steps of processes, or a project id
  const inboxInput = useRef(null)

  const setView = (v) => { setViewState(v); setMenu(null); try { localStorage.setItem(VIEW_KEY, v) } catch { /* storage off */ } }

  // + Add to inbox at the top of the page
  useEffect(() => {
    if (!focusAdd) return
    setSel('inbox'); setPanel('')
    const t = setTimeout(() => inboxInput.current?.focus({ preventScroll: true }), 350)
    return () => clearTimeout(t)
  }, [focusAdd])

  // Opened at a particular queue, e.g. from Money
  useEffect(() => { if (show) { setSel(show.id); setPanel('') } }, [show])

  const rows = list.rows || []
  const all = [INBOX, ...queues.queues]
  const inQueue = (id) => rowsIn(rows, queues, id)
  // What's in view: the same, less anything the project filter leaves out.
  const filter = only === 'none' || only === 'steps' || only === 'agents' || projects.byId(only) ? only : ''
  const inView = (r) => !filter || (filter === 'steps' ? !!processes.stepInfo(r) : filter === 'agents' ? !!agents.waiting(r) : filter === 'none' ? !projects.byId(r.project_id) : r.project_id === filter)
  const visible = (id) => inQueue(id).filter(inView)
  const visibleDone = (id) => rowsIn(rows, queues, id, true).filter(inView)
  // A queue for another organisation still shows if something in view is waiting in it, so nothing goes missing.
  const fits = (q) => !isQueue(q) || (!q.hidden && ((!org && (!q.org_id || orgs.some((o) => o.id === q.org_id))) || !q.org_id || q.org_id === org || inQueue(q.id).length > 0))
  const shown = all.filter(fits)
  const cur = shown.find((q) => q.id === sel) || INBOX
  const hidden = queues.queues.filter((q) => q.hidden).length

  // Puts a row into a queue: before or after another row, or at the end (the top, for the inbox).
  function place(row, q, target, after) {
    if (!row || target?.id === row.id) return
    const same = queues.find(row) === q.id && !row.done
    const others = inQueue(q.id).filter((r) => r.id !== row.id)
    const dir = isQueue(q) ? 1 : -1
    const at = target ? others.findIndex((r) => r.id === target.id) + (after ? 1 : 0) : isQueue(q) ? others.length : 0
    const patch = { done: false, ...queues.fieldsFor(q) }
    if (queues.ready) {
      const prev = others[at - 1]?.position, next = others[at]?.position
      if (prev == null) patch.position = next == null ? nowPos() : isQueue(q) || target ? next - dir : Math.max(next + 1, nowPos())
      else if (next == null) patch.position = target || !isQueue(q) ? prev + dir : Math.max(prev + 1, nowPos())
      else if (Math.abs(next - prev) > 0.001) patch.position = (prev + next) / 2
      else {
        // No room between the two, so number the whole queue again.
        const order = [...others]; order.splice(at, 0, row)
        order.forEach((r, k) => { const position = others[0].position + k * dir; if (r.id === row.id) patch.position = position; else if (r.position !== position) list.update(r.id, { position }) })
      }
    } else if (same) return
    const before = Object.fromEntries(Object.keys(patch).map((k) => [k, row[k] ?? null]))
    list.update(row.id, patch)
    if (!same) notify(`${row.done ? 'Put back in' : 'Moved to'} ${q.name}`, () => list.update(row.id, { ...before, done: !!row.done }))
  }
  const finish = (row) => (agents.waiting(row) ? setReview(row.id) : processes.stepInfo(row) ? processes.finish(row) : projects.finish(row))
  const putBack = (row) => (processes.stepInfo(row) ? processes.putBack(row) : list.update(row.id, { done: false }))
  const removeRow = (row) => { list.remove(row.id); notify('Removed', () => list.add(row).catch(() => {})) }

  const stop = () => { setDrag(null); setOver(null) }
  const hover = (key) => (e) => { if (!drag) return; e.preventDefault(); e.stopPropagation(); if (over !== key) setOver(key) }
  const dropOn = (q, target) => (e) => {
    e.preventDefault(); e.stopPropagation()
    const row = rows.find((r) => r.id === drag)
    stop()
    if (!row) return
    const order = inQueue(q.id), from = order.indexOf(row)
    place(row, q, target, target && from > -1 && from < order.indexOf(target)) // dragged down the same list: lands below
  }
  const rowProps = (row, q, k) => ({
    row, project: projects.byId(row.project_id), step: processes.stepInfo(row), run: agents.waiting(row), onReview: () => setReview(row.id), n: isQueue(q) ? k + 1 : 0, next: isQueue(q) && k === 0, fading: drag === row.id, over: over === row.id && drag !== row.id,
    menuOpen: menu?.id === row.id, onDone: () => finish(row), onMenu: (e) => setMenu(menu?.id === row.id ? null : { id: row.id, el: e.currentTarget }),
    drag: {
      draggable: true, onDragEnd: stop, onDragOver: hover(row.id), onDrop: dropOn(q, row),
      onDragStart: (e) => { e.dataTransfer.setData('text/plain', row.title); e.dataTransfer.effectAllowed = 'move'; setMenu(null); setDrag(row.id) },
    },
  })

  // The Move menu's second page: open projects in the same organisation as the task.
  function projectItems(row) {
    const pick = projects.open.filter((p) => p.org_id === row.org_id && p.id !== row.project_id).map((p) => ({ label: p.title, run: () => projects.link(row, p) }))
    const create = async () => {
      const title = window.prompt('Name the new project')?.trim()
      const p = title && (await projects.create(title, row.org_id))
      if (p) projects.link(row, p)
    }
    return [pick, [{ label: '+ New project…', run: create }]]
  }
  function menuItems() {
    const row = rows.find((r) => r.id === menu.id)
    if (!row) return []
    if (menu.projects) return projectItems(row)
    const q = all.find((x) => x.id === queues.find(row)), order = visible(q.id), k = order.indexOf(row)
    const items = shown.filter((x) => x.id !== q.id).map((x) => ({ label: x.name, run: () => place(row, x) }))
    const more = []
    if (queues.ready && k > 0) more.push({ label: 'Move to the front', run: () => place(row, q, order[0]) }, { label: 'Move up', run: () => place(row, q, order[k - 1]) })
    if (queues.ready && k < order.length - 1) more.push({ label: 'Move down', run: () => place(row, q, order[k + 1], true) })
    const step = processes.stepInfo(row)
    more.push(step ? { label: 'Stop this run', run: () => processes.stop(step.run) } : { label: 'Remove', run: () => removeRow(row) })
    const p = projects.byId(row.project_id), mine = []
    if (step) mine.push({ label: 'Open process', run: () => onOpenProcess(step.process.id) })
    else if (projects.ready) {
      if (p && onOpenProject) mine.push({ label: 'Open project', run: () => onOpenProject(p.id) })
      mine.push({ label: p ? 'Change project…' : 'Add to project…', run: () => setMenu({ ...menu, projects: true }) })
      if (p) mine.push({ label: 'Remove from project', run: () => projects.link(row, null) })
    }
    return [items, mine, more]
  }

  async function removeQueue(q) {
    const ids = rows.filter((r) => r.queue_id === q.id).map((r) => r.id)
    if (!(await queues.remove(q.id))) return
    list.reload()
    notify('Queue deleted. Anything in it is back in the inbox.', async () => {
      if (!(await queues.add(q))) return
      await Promise.all(ids.map((id) => list.update(id, { queue_id: q.id })))
    })
  }

  const asking = review && agents.waiting(rows.find((r) => r.id === review) || {})
  const newButton = <button type="button" className="q-new" onClick={() => setPanel('new')} disabled={!queues.ready}>+ New queue</button>
  const addForm = (q, extra) => <AddForm key={`add-${q.id}-${filter}`} projects={projects} startIn={projects.byId(filter)} q={q} list={list} queues={queues} order={inQueue(q.id)} inputRef={isQueue(q) ? null : inboxInput} {...extra} />

  return (
    <div className="stack">
      <div className="row between wrap q-bar">
        <div className="seg q-view" role="group" aria-label="View">
          <button type="button" aria-pressed={view === 'tabs'} onClick={() => setView('tabs')}>Tabs</button>
          <button type="button" aria-pressed={view === 'side'} onClick={() => setView('side')}>Side by side</button>
        </div>
        <div className="row wrap">
        {((projects.ready && projects.all.length > 0) || processes.all.length > 0 || agents.all.length > 0) && (
          <select className="input pj-filter" aria-label="Show tasks for" value={filter} onChange={(e) => { setOnly(e.target.value); setMenu(null) }}>
            <option value="">All tasks</option>
            {projects.ready && <option value="none">No project</option>}
            {processes.all.length > 0 && <option value="steps">Process steps</option>}
            {agents.all.length > 0 && <option value="agents">From agents</option>}
            {projects.ready && projects.all.filter((p) => p.status !== 'done' || p.id === filter).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        )}
        {queues.ready && <button type="button" className="btn ghost" aria-pressed={panel === 'manage'} onClick={() => setPanel(panel === 'manage' ? '' : 'manage')}>Manage<span className="q-word">queues</span>{hidden ? ` · ${hidden} hidden` : ''}</button>}
        </div>
      </div>

      {queues.loaded && !queues.ready && <p className="notice" style={{ margin: 0 }}>Adding your own queues isn't switched on yet. Run <b>supabase/migrations/20261224150000_queues.sql</b> in Endometer's Supabase project, then reload this page.</p>}

      {view === 'tabs' && (
        <Tabs current={panel === 'manage' ? null : cur.id}>
          {shown.map((q) => (
            <button key={q.id} type="button" className={over === `q:${q.id}` ? 'over' : undefined} aria-pressed={q.id === cur.id && panel !== 'manage'}
              onClick={() => { setSel(q.id); setPanel('') }} onDragOver={hover(`q:${q.id}`)} onDragLeave={() => setOver(null)} onDrop={dropOn(q)}>
              {!isQueue(q) && <IconInbox />}{q.name}<span className="n">{visible(q.id).length}</span>
            </button>
          ))}
          {newButton}
        </Tabs>
      )}

      {panel === 'new' && <NewQueue org={org} orgs={orgs} onClose={() => setPanel('')} onCreate={async (q) => { const r = await queues.add(q); if (r) { setSel(r.id); setPanel('') } }} />}
      {panel === 'manage' && <Manage queues={queues} orgs={orgs} count={(id) => inQueue(id).length} onNew={() => setPanel('new')} onRemove={removeQueue} onClose={() => setPanel('')} />}

      {panel !== 'manage' && view === 'tabs' && (
        <section className="card stack" aria-label={cur.name} onDragOver={hover(`q:${cur.id}`)} onDrop={dropOn(cur)}>
          {isQueue(cur) && visible(cur.id).length > 0 && <button type="button" className="btn primary q-serve" onClick={() => finish(visible(cur.id)[0])}>Done, next one</button>}
          {addForm(cur)}
          <div>
            {visible(cur.id).map((r, k) => <Row key={r.id} {...rowProps(r, cur, k)} />)}
            {!visible(cur.id).length && <p className="empty">{!list.rows ? 'Loading…' : filter ? 'Nothing here with this filter.' : isQueue(cur) ? 'Nothing waiting. Add something, or move it here from the inbox.' : 'Nothing here. Nice.'}</p>}
          </div>
          <DoneList key={`done-${cur.id}`} rows={visibleDone(cur.id)} onBack={putBack} stepInfo={processes.stepInfo} onRemove={removeRow} />
        </section>
      )}

      {panel !== 'manage' && view === 'side' && (
        <div className="q-cols">
          {shown.map((q) => {
            const order = visible(q.id)
            return (
              <section key={q.id} className={`q-col${isQueue(q) ? '' : ' main-inbox'}${over === `q:${q.id}` ? ' over' : ''}`} aria-label={q.name}
                onDragOver={hover(`q:${q.id}`)} onDrop={dropOn(q)}>
                <div className="q-col-head">
                  <h2>{q.name}</h2><span className="muted">{order.length}</span>
                  {isQueue(q) && order.length > 0 && <button type="button" className="btn ghost" onClick={() => finish(order[0])}>Done, next</button>}
                </div>
                {addForm(q, { compact: true })}
                {order.map((r, k) => <Row key={r.id} card {...rowProps(r, q, k)} />)}
                {!order.length && <p className="empty">{!list.rows ? 'Loading…' : 'Nothing waiting.'}</p>}
                <DoneList rows={visibleDone(q.id)} onBack={putBack} stepInfo={processes.stepInfo} onRemove={removeRow} />
              </section>
            )
          })}
          {newButton}
        </div>
      )}
      {asking && <AgentReview key={asking.id} run={asking} agents={agents} step={processes.stepInfo(rows.find((r) => r.id === review))} onClose={() => setReview(null)} />}
      {menu && <Menu key={menu.projects ? 'projects' : 'move'} el={menu.el} groups={menuItems()} onClose={() => setMenu(null)} />}
    </div>
  )
}

// Keeps the chosen tab in view when there are more than fit (phones).
function Tabs({ current, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current, on = el.querySelector('[aria-pressed="true"]')
    if (on) el.scrollLeft = on.offsetLeft - 16
  }, [current])
  return <div className="q-tabs" role="group" aria-label="Inbox and queues" ref={ref}>{children}</div>
}

function Row({ row, project, step, run, onReview, n, next, card, fading, over, menuOpen, onDone, onMenu, drag }) {
  const { orgById } = useApp()
  const o = orgById(row.org_id)
  return (
    <div className={`q-row${card ? ' q-card' : ''}${next ? ' next' : ''}${over ? ' over' : ''}${fading ? ' fading' : ''}`} {...drag}>
      {!card && <IconGrip />}
      {n > 0 && <span className="q-n">{n}</span>}
      {run ? <span className="q-tick ag-lead"><AgentIcon /></span> : <button type="button" className="q-tick" aria-label={`Mark done: ${row.title}`} onClick={onDone}><span className="tick" /></button>}
      <div className="q-t">
        <b>{run ? headline(run) : row.title}</b>
        {step && <ProcessTag step={step} />}
        <small><OrgDot org={o} />{next && !card ? 'Next up · ' : ''}{o?.name}{project && <> · <span className="pj-tag">{project.title}</span></>}{run ? ` · ${step ? row.title : nameOf(run)}` : row.note ? ` · ${row.note}` : ''}{row.due && <span className="q-due-in"> · <strong>{row.due}</strong></span>}</small>
      </div>
      {row.due && !card && <span className="due">{row.due}</span>}
      {run && <button type="button" className={`btn sm ${next ? 'soft' : 'primary'}`} onClick={onReview}>Review</button>}
      {row.about?.startsWith('bank:') && <Link className={`btn sm ${next ? 'soft' : 'primary'}`} to="/more/integrations">Fix it</Link>}
      <button type="button" className="btn ghost q-move" aria-haspopup="menu" aria-expanded={menuOpen} aria-label={`Move: ${row.title}`} onClick={onMenu}><span>Move</span><IconChevron /></button>
    </div>
  )
}

// Sits over the page, so the panel's edges never cut it off.
function Menu({ el, groups, onClose }) {
  const ref = useRef(null)
  const [pos, setPos] = useState({ visibility: 'hidden' })
  useLayoutEffect(() => {
    const b = el.getBoundingClientRect(), h = ref.current.scrollHeight + 2, below = innerHeight - b.bottom - 12, above = b.top - 12
    const up = h > below && above > below
    setPos({ left: Math.max(8, Math.min(b.right - 230, innerWidth - 238)), maxHeight: up ? above : below, ...(up ? { bottom: innerHeight - b.top + 4 } : { top: b.bottom + 4 }) })
    ref.current.querySelector('button')?.focus({ preventScroll: true })
  }, [el])
  const top = useRef(el.getBoundingClientRect().top)
  useEffect(() => {
    const moved = () => { if (Math.abs(el.getBoundingClientRect().top - top.current) > 24) onClose() } // the page was scrolled away
    const out = (e) => { if (!ref.current?.contains(e.target) && !el.contains(e.target)) onClose() }
    const key = (e) => {
      if (e.key === 'Escape') { onClose(); el.focus() }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const b = [...ref.current.querySelectorAll('button')]
        b[(b.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length]?.focus()
      }
    }
    document.addEventListener('mousedown', out); document.addEventListener('scroll', moved, true); document.addEventListener('keydown', key); addEventListener('resize', onClose)
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('scroll', moved, true); document.removeEventListener('keydown', key); removeEventListener('resize', onClose) }
  }) // eslint-disable-line react-hooks/exhaustive-deps
  return createPortal(
    <div className="menu q-menu" role="menu" ref={ref} style={pos}>
      {groups.map((g, i) => g.length > 0 && (
        <div key={i}>{groups.slice(0, i).some((x) => x.length > 0) && <div className="menu-sep" />}
          {g.map((x, k) => <button key={k} type="button" role="menuitem" onClick={() => { onClose(); x.run() }}>{x.label}</button>)}
        </div>
      ))}
    </div>, document.body)
}

// `project` adds everything to that one project. Otherwise `projects` offers a choice, beginning with `startIn`.
export function AddForm({ q, list, queues, order, inputRef, compact, project, projects, startIn, children }) {
  const { org } = useApp()
  const [open, setOpen] = useState(!compact)
  const [title, setTitle] = useState('')
  const [due, setDue] = useState('')
  const [orgId, setOrgId] = useState(startIn?.org_id || q.org_id || '')
  const [projectId, setProjectId] = useState(startIn?.id || '')
  const own = useRef(null)
  const input = inputRef || own

  async function add(front) {
    const row = { title, due, org_id: project?.org_id || org || orgId, ...queues.fieldsFor(q) }
    const p = project || projects?.byId(projectId)
    if (p) row.project_id = p.id
    if (queues.ready) {
      const last = order[order.length - 1]?.position ?? 0
      row.position = front && order.length ? order[0].position - 1 : Math.max(nowPos(), (isQueue(q) ? last : order[0]?.position ?? 0) + 0.01)
    }
    try { await list.add(row); setTitle(''); setDue(''); input.current?.focus({ preventScroll: true }) } catch { /* shown as a toast */ }
  }
  const pushFront = (e) => { if (e.currentTarget.form.reportValidity()) add(true) }

  if (compact && !open) {
    // The inbox keeps its box ready, so + Add to inbox has somewhere to go.
    return <input ref={input} className="input" placeholder="+ Add" aria-label={`Add to ${q.name}`} value="" readOnly onFocus={() => { setOpen(true); setTimeout(() => input.current?.focus({ preventScroll: true }), 0) }} />
  }
  return (
    <form className="addrow q-add" onSubmit={(e) => { e.preventDefault(); add(false) }}>
      <input ref={input} className="input grow" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder={isQueue(q) ? `Add to ${q.name}` : 'Something that needs doing'} aria-label={`Add to ${q.name}`} />
      {!project && <OrgSelect value={orgId} onChange={(id) => { setOrgId(id); if (projects?.byId(projectId)?.org_id !== id) setProjectId('') }} className="field inline" />}
      {projects?.ready && <ProjectSelect projects={projects} value={projectId} orgId={orgId} onPick={(p) => { setProjectId(p?.id || ''); if (p) setOrgId(p.org_id) }} />}
      {children}
      <input className="input" style={{ flex: '1 1 110px' }} value={due} onChange={(e) => setDue(e.target.value)} placeholder="When? e.g. Fri" aria-label="Due" />
      <button className="btn primary">{isQueue(q) ? 'Add to back' : 'Add'}</button>
      {isQueue(q) && queues.ready && <button type="button" className="btn ghost" onClick={pushFront}>Push to front</button>}
      {compact && <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Close</button>}
    </form>
  )
}

export function DoneList({ rows, onBack, onRemove, stepInfo, removeLabel = (r) => `Remove ${r.title}` }) {
  const [open, setOpen] = useState(false)
  if (!rows.length) return null
  return (
    <div>
      <button type="button" className="q-done" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide done' : 'Show done'} ({rows.length})</button>
      {open && <div className="list">{rows.map((r) => (
        <div key={r.id} className="li done"><div className="t"><b>{r.title}</b>{stepInfo?.(r) && <ProcessTag step={stepInfo(r)} />}</div>
          <button type="button" className="btn ghost sm" onClick={() => onBack(r)}>Put back</button>
          <button type="button" className="x" aria-label={removeLabel(r)} onClick={() => onRemove(r)}>×</button>
        </div>
      ))}</div>}
    </div>
  )
}

const OrgOptions = ({ orgs }) => <><option value="">All organisations</option>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</>

function NewQueue({ org, orgs, onCreate, onClose }) {
  const [name, setName] = useState('')
  const [orgId, setOrgId] = useState(org || '')
  const [busy, setBusy] = useState(false)
  return (
    <form className="card stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onCreate({ name, org_id: orgId || null }); setBusy(false) }}>
      <h2 style={{ margin: 0 }}>New queue</h2>
      <div className="form-row">
        <label className="field grow"><span>Name</span><input className="input" autoFocus required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Quotes to send" /></label>
        <label className="field"><span>Show for</span><select className="input" value={orgId} onChange={(e) => setOrgId(e.target.value)}><OrgOptions orgs={orgs} /></select></label>
        <button className="btn primary" disabled={busy || !name.trim()}>Create queue</button>
        <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
      </div>
      <div className="chips" role="group" aria-label="Quick picks">{PICKS.map((p) => <button key={p} type="button" onClick={() => setName(p)}>{p}</button>)}</div>
    </form>
  )
}

function Manage({ queues, orgs, count, onNew, onRemove, onClose }) {
  const list = queues.queues
  const swap = (a, b) => { queues.update(a.id, { position: b.position }); queues.update(b.id, { position: a.position }) }
  return (
    <section className="card" aria-label="Manage queues">
      <div className="row between wrap" style={{ marginBottom: 12 }}>
        <div><h2 style={{ margin: 0 }}>Manage queues</h2><p className="sub">Hidden queues keep what's in them. Inbox always stays first.</p></div>
        <div className="row"><button type="button" className="btn ghost" onClick={onNew}>+ New queue</button><button type="button" className="btn primary" onClick={onClose}>Done</button></div>
      </div>
      {list.map((q, k) => (
        <div className="q-manage" key={q.id}>
          <input key={q.name} className="input" aria-label="Queue name" maxLength={60} defaultValue={q.name}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
            onBlur={(e) => { const name = e.target.value.trim(); if (!name) e.target.value = q.name; else if (name !== q.name) queues.update(q.id, { name }) }} />
          <span className="muted small">{count(q.id)} waiting</span>
          <select className="input" aria-label={`Show ${q.name} for`} value={q.org_id || ''} onChange={(e) => queues.update(q.id, { org_id: e.target.value || null })}><OrgOptions orgs={orgs} /></select>
          <label className="q-check"><input type="checkbox" checked={!q.hidden} onChange={(e) => queues.update(q.id, { hidden: !e.target.checked })} />Shown</label>
          <div className="row" style={{ gap: 0 }}>
            <button type="button" className="x" aria-label={`Move ${q.name} earlier`} disabled={!k} onClick={() => swap(q, list[k - 1])}>↑</button>
            <button type="button" className="x" aria-label={`Move ${q.name} later`} disabled={k === list.length - 1} onClick={() => swap(q, list[k + 1])}>↓</button>
            {q.bucket ? <span className="q-built muted small">Built in</span> : <button type="button" className="x q-built small" onClick={() => onRemove(q)}>Delete</button>}
          </div>
        </div>
      ))}
    </section>
  )
}
