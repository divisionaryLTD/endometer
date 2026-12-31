import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../App.jsx'
import { IconLeft, IconRight } from './Icons.jsx'
import OrgModal from './OrgModal.jsx'
import OrgTile from './OrgTile.jsx'

const ALL = { id: null, name: 'All organisations', color: '#2e2e34' }

// Picks one organisation to focus on, or All organisations to see everything together.
export default function OrgSwitcher() {
  const { orgs, org, switchOrg } = useApp()
  const go = useNavigate()
  const [open, setOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') { setOpen(false); ref.current?.querySelector('.org-btn')?.focus() } }
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open])

  const current = orgs.find((o) => o.id === org) || ALL
  // The arrows go round the organisations only. All organisations is just in the menu, and from there
  // the next arrow starts at the first organisation and the previous one at the last.
  const at = orgs.findIndex((o) => o.id === current.id)
  const near = (by) => orgs[at < 0 ? (by > 0 ? 0 : orgs.length - 1) : (at + by + orgs.length) % orgs.length]
  const choose = (id) => { setOpen(false); if (id !== org) switchOrg(id) }

  return (
    <div className="org" ref={ref}>
      <div className="org-field">
        <button type="button" className="org-btn" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open}>
          <OrgTile org={current} /><span className="org-name" aria-live="polite">{current.name}</span>
        </button>
        {orgs.some((o) => o.id !== current.id) && <>
          <button type="button" className="org-step" aria-label={`Previous organisation: ${near(-1).name}`} title={near(-1).name} onClick={() => choose(near(-1).id)}><IconLeft /></button>
          <button type="button" className="org-step" aria-label={`Next organisation: ${near(1).name}`} title={near(1).name} onClick={() => choose(near(1).id)}><IconRight /></button>
        </>}
      </div>
      {open && (
        <div className="menu" role="menu">
          {[ALL, ...orgs].map((o) => (
            <button key={o.id || 'all'} type="button" role="menuitemradio" aria-checked={o.id === org} onClick={() => choose(o.id)}>
              <OrgTile org={o} /><span className="org-name">{o.name}</span>{o.id === org && <span className="menu-check" aria-hidden="true">✓</span>}
            </button>
          ))}
          <div className="menu-sep" />
          <button type="button" role="menuitem" onClick={() => { setOpen(false); setAdding(true) }}>+ New organisation</button>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); go('/more/settings') }}>Manage organisations</button>
        </div>
      )}
      {adding && <OrgModal onClose={() => setAdding(false)} />}
    </div>
  )
}
