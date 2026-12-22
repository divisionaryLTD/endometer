import { Link } from 'react-router-dom'

// Apps that live inside Endometer. Add new ones here as they're built.
export const APPS = [
  { id: 'launch', name: 'Launch', to: '/more/apps/launch', color: '#c53e29', text: 'Publish sites, pages and content' },
  { id: 'items', name: 'Items', to: '/more/items', color: '#2e2e34', text: 'Todos, projects and processes' },
  { id: 'artifacts', name: 'Artifacts', to: '/more/artifacts', color: '#2f6fd6', text: 'Saved links and experiments' },
]

export default function Apps() {
  return (
    <div className="page">
      <div><Link className="back" to="/more">← More</Link><h1>Apps</h1><p className="sub">Apps within Endometer · {APPS.length} apps</p></div>
      <div className="apgrid">
        {APPS.map((a) => (
          <Link key={a.id} className="ap" to={a.to}>
            <span className="api" style={{ background: a.color }} aria-hidden="true">{a.name[0]}</span>
            {a.name}
            <small>{a.text}</small>
          </Link>
        ))}
      </div>
    </div>
  )
}
