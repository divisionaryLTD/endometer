import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../../App.jsx'
import { useList } from '../../lib/useList.js'
import { STATUSES, TYPES } from '../../lib/constants.js'
import { OrgDot } from '../../components/OrgTile.jsx'
import OrgSelect from '../../components/OrgSelect.jsx'

export default function Items() {
  const { org, orgById } = useApp()
  const items = useList('items')
  const [title, setTitle] = useState('')
  const [type, setType] = useState('todo')
  const [status, setStatus] = useState('backlog')
  const [orgId, setOrgId] = useState('')
  const [filter, setFilter] = useState('all')
  const rows = (items.rows || []).filter((i) => filter === 'all' || i.type === filter)
  const typeLabel = (id) => TYPES.find((t) => t.id === id)?.label || id

  async function add(e) {
    e.preventDefault()
    try { await items.add({ title, type, status, org_id: org || orgId }); setTitle('') } catch { /* toast */ }
  }

  return (
    <div className="page">
      <div><Link className="back" to="/more">← More</Link><h1>Items</h1><p className="sub">Todos, projects and processes · {rows.length} shown</p></div>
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
                      <button type="button" className="x push" aria-label={`Remove ${i.title}`} onClick={() => items.remove(i.id)}>×</button></div>
                    <b>{i.title}</b>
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
