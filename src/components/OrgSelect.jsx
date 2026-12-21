import { useApp } from '../App.jsx'

// In "All organisations" a form needs to ask which organisation a new thing belongs to.
// When one organisation is chosen, it's used and nothing is shown.
export default function OrgSelect({ value, onChange, className = 'field' }) {
  const { org, orgs } = useApp()
  if (org) return null
  return (
    <label className={className}><span>Organisation</span>
      <select className="input" value={value || ''} onChange={(e) => onChange(e.target.value)} required>
        <option value="" disabled>Choose…</option>
        {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </label>
  )
}
