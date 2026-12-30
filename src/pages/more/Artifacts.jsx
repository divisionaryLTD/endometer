import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../../App.jsx'
import { useList } from '../../lib/useList.js'
import { hostOf, safeUrl, shortDate } from '../../lib/constants.js'
import { OrgDot } from '../../components/OrgTile.jsx'
import OrgSelect from '../../components/OrgSelect.jsx'
import { useKept } from '../../lib/useKept.js'
import PageHead from '../../components/Insights.jsx'

export default function Artifacts() {
  const { org, orgs, orgById } = useApp()
  const links = useList('links')
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [orgId, setOrgId] = useState('')
  const [filter, setFilter] = useKept('artifacts-filter', 'all')
  const rows = links.rows || []
  const shown = filter === 'all' ? rows : rows.filter((l) => l.org_id === filter)

  async function add(e) {
    e.preventDefault()
    try {
      await links.add({ url, title: title || url, org_id: org || orgId, status: 'experiment' })
      setUrl(''); setTitle(''); setFilter('all')
    } catch { /* toast */ }
  }

  return (
    <div className="page">
      <PageHead id="artifacts" title="Artifacts" sub={<>Saved links, experiments and hosted pages · {rows.length} saved</>} />
      <form className="card form-row" onSubmit={add}>
        <label className="field grow"><span>Link</span><input className="input" type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://claude.ai/artifact/…" /></label>
        <label className="field grow"><span>Title</span><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What is it?" /></label>
        <OrgSelect value={orgId} onChange={setOrgId} />
        <button className="btn primary">Save link</button>
      </form>
      {!org && (
        <div className="chips" role="group" aria-label="Filter by organisation">
          <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All</button>
          {orgs.map((o) => <button key={o.id} type="button" aria-pressed={filter === o.id} onClick={() => setFilter(o.id)}>{o.name}</button>)}
        </div>
      )}
      <div className="grid">
        {shown.map((l) => {
          const u = safeUrl(l.url), o = orgById(l.org_id)
          return (
            <div key={l.id} className="card item">
              <div className="row between"><span className="tagname"><OrgDot org={o} />{o?.name}</span>
                <button type="button" className="pill" onClick={() => links.update(l.id, { status: l.status === 'keep' ? 'experiment' : 'keep' })} title="Switch between Keep and Experiment">{l.status === 'keep' ? 'Keep' : 'Experiment'}</button>
              </div>
              <b>{l.title}</b>
              <span className="muted small">{hostOf(u)} · {shortDate(l.created_at)}</span>
              <div className="acts">
                {u ? <a className="btn soft grow" href={u} target="_blank" rel="noopener noreferrer">Open ↗</a> : <span className="btn soft grow disabled" aria-disabled="true">No link</span>}
                <button type="button" className={`btn ghost${l.pinned ? ' on' : ''}`} aria-pressed={l.pinned} onClick={() => links.update(l.id, { pinned: !l.pinned })}>{l.pinned ? 'Pinned' : 'Pin'}</button>
                <button type="button" className="btn ghost" onClick={() => links.remove(l.id)} aria-label={`Remove ${l.title}`}>Remove</button>
              </div>
            </div>
          )
        })}
      </div>
      {links.rows && !shown.length && <p className="empty">Nothing saved here yet.</p>}
    </div>
  )
}
