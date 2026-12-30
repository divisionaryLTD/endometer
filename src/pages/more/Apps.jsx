import { Link } from 'react-router-dom'
import { useApp } from '../../App.jsx'
import { APPS } from '../../lib/apps.js'
import { SectionIcons } from '../../components/Icons.jsx'
import PageHead from '../../components/Insights.jsx'

export default function Apps() {
  const { pins, togglePin } = useApp()
  return (
    <div className="page">
      <PageHead id="apps" title="Apps" sub="Open an app, or pin it to your menu or dashboard" />
      <div className="grid">
        {APPS.map((a) => {
          const Icon = SectionIcons[a.icon]
          const nav = pins.nav.includes(a.id), dash = pins.dash.includes(a.id)
          return (
            <div key={a.id} className="card item">
              <Link className="app-open" to={a.to}>
                <span className="api" style={{ background: a.color }}><Icon /></span>
                <span className="app-t"><b>{a.name}</b><small>{a.text}</small></span>
              </Link>
              <div className="acts pins" role="group" aria-label={`Pin ${a.name}`}>
                <button type="button" className={`btn ghost sm${nav ? ' on' : ''}`} aria-pressed={nav} onClick={() => togglePin('nav', a.id)}>{nav ? '✓ In menu' : 'Pin to menu'}</button>
                <button type="button" className={`btn ghost sm${dash ? ' on' : ''}`} aria-pressed={dash} onClick={() => togglePin('dash', a.id)}>{dash ? '✓ On dashboard' : 'Pin to dashboard'}</button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
