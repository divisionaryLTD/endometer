import { useState } from 'react'
import { useApp } from '../App.jsx'

// Picks the project a new task is for, or none. Projects marked done aren't offered.
// With an organisation chosen, only its projects show. Picking one fills in its organisation.
export default function ProjectSelect({ projects, value, orgId, onPick }) {
  const { org, orgById, notify } = useApp()
  const [name, setName] = useState(null) // null = not adding a new one
  const [busy, setBusy] = useState(false)
  const at = org || orgId
  const options = projects.open.filter((p) => !at || p.org_id === at)
  const picked = projects.byId(value)
  if (picked && !options.includes(picked)) options.unshift(picked)

  async function create() {
    if (busy || !name.trim()) return
    if (!at) return notify('Choose an organisation first.')
    setBusy(true)
    const p = await projects.create(name, at)
    setBusy(false)
    if (p) { setName(null); onPick(p) }
  }

  if (name !== null) {
    return (
      <div className="pj-new">
        <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="New project name" aria-label="New project name" enterKeyHint="done"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); create() } if (e.key === 'Escape') setName(null) }} />
        <button type="button" className="btn ghost" disabled={busy || !name.trim()} onClick={create}>Create</button>
        <button type="button" className="x" aria-label="Cancel new project" onClick={() => setName(null)}>×</button>
      </div>
    )
  }
  return (
    <label className="field inline"><span>Project</span>
      <select className="input" value={value || ''} onChange={(e) => (e.target.value === 'new' ? setName('') : onPick(projects.byId(e.target.value)))}>
        <option value="">No project</option>
        {options.map((p) => <option key={p.id} value={p.id}>{p.title}{at ? '' : ` (${orgById(p.org_id)?.name})`}</option>)}
        <option value="new">+ New project…</option>
      </select>
    </label>
  )
}
