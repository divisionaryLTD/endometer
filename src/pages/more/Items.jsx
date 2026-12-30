import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useApp } from '../../App.jsx'
import { useList } from '../../lib/useList.js'
import { useProcesses } from '../../lib/useProcesses.js'
import { useProjects } from '../../lib/useProjects.js'
import { useQueues } from '../../lib/useQueues.js'
import { STATUSES, TYPES } from '../../lib/constants.js'
import { OrgDot } from '../../components/OrgTile.jsx'
import { ProcessView } from '../../components/Processes.jsx'
import { ProjectView } from '../../components/Projects.jsx'
import OrgSelect from '../../components/OrgSelect.jsx'
import { useKept } from '../../lib/useKept.js'
import PageHead from '../../components/Insights.jsx'

export default function Items() {
  const { org, orgById } = useApp()
  const items = useList('items')
  const inbox = useList('inbox')
  const queues = useQueues()
  const projects = useProjects(items, inbox)
  const processes = useProcesses(items, inbox, queues)
  const [params, setParams] = useSearchParams() // ?project= or ?process= opens one
  const [title, setTitle] = useState('')
  const [type, setType] = useState('todo')
  const [status, setStatus] = useState('backlog')
  const [orgId, setOrgId] = useState('')
  const [filter, setFilter] = useKept('items-filter', 'all')
  const rows = (items.rows || []).filter((i) => filter === 'all' || i.type === filter)
  const typeLabel = (id) => TYPES.find((t) => t.id === id)?.label || id

  const taskCount = (id) => {
    const tasks = projects.tasksOf(id)
    return tasks.length ? `${tasks.filter((t) => t.done).length} of ${tasks.length} tasks done` : 'Open project'
  }

  const stepCount = (id) => { const n = processes.stepsOf(id).length; return n ? `${n} step${n === 1 ? '' : 's'}` : 'Open process' }

  async function add(e) {
    e.preventDefault()
    try { await items.add({ title, type, status, org_id: org || orgId }); setTitle('') } catch { /* toast */ }
  }

  const current = projects.byId(params.get('project'))
  if (current && inbox.rows && projects.checked) {
    return <div className="page"><ProjectView key={current.id} p={current} projects={projects} items={items} inbox={inbox} queues={queues} onBack={() => setParams({})} /></div>
  }

  const process = processes.byId(params.get('process'))
  if (process && inbox.rows && processes.loaded) {
    return <div className="page"><ProcessView key={process.id} p={process} processes={processes} items={items} queues={queues} onBack={() => setParams({})} /></div>
  }

  return (
    <div className="page">
      <PageHead id="items" title="Items" sub={<>Todos, projects and processes · {rows.length} shown</>} />
      <form className="card form-row" onSubmit={add}>
        <label className="field grow"><span>Title</span><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What is it?" /></label>
        <label className="field"><span>Type</span><select className="input" value={type} onChange={(e) => setType(e.target.value)}>{TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
        <OrgSelect value={orgId} onChange={setOrgId} />
        <label className="field"><span>Status</span><select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>{STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
        <button className="btn primary">Add item</button>
      </form>
      <div className="chips" role="group" aria-label="Filter by type">
        <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All</button>
        {TYPES.map((t) => <button key={t.id} type="button" aria-pressed={filter === t.id} onClick={() => setFilter(t.id)}>{t.plural}</button>)}
      </div>
      <div className="board">
        {STATUSES.map((s) => {
          const col = rows.filter((i) => i.status === s.id)
          return (
            <section key={s.id} className="col" aria-label={s.label}>
              <h2><span className="sdot" style={{ background: s.color }} />{s.label}<span className="n">{col.length}</span></h2>
              {col.map((i) => {
                const o = orgById(i.org_id)
                return (
                  <div key={i.id} className={`it${s.id === 'done' ? ' done' : ''}`}>
                    <div className="row"><span className="typ">{typeLabel(i.type)}</span><span className="tagname"><OrgDot org={o} />{o?.name}</span>
                      <button type="button" className="x push" aria-label={`Remove ${i.title}`} onClick={() => (i.type === 'project' ? projects.remove(i) : i.type === 'process' ? processes.remove(i) : items.remove(i.id))}>×</button></div>
                    {i.type === 'project' || (i.type === 'process' && processes.loaded) ? <Link className="pj-link" to={`?${i.type}=${i.id}`}><b>{i.title}</b><small>{i.type === 'project' ? taskCount(i.id) : stepCount(i.id)}</small></Link> : <b>{i.title}</b>}
                    <select className="input sm" value={i.status} aria-label={`Status of ${i.title}`} onChange={(e) => items.update(i.id, { status: e.target.value })}>
                      {STATUSES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                    </select>
                  </div>
                )
              })}
              {!col.length && <p className="colempty">Nothing here</p>}
            </section>
          )
        })}
      </div>
    </div>
  )
}
