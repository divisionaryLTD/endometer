import { useEffect, useRef, useState } from 'react'
import { useApp } from '../App.jsx'
import { ORG_COLORS } from '../lib/constants.js'
import { IconChevron } from './Icons.jsx'
import OrgTile from './OrgTile.jsx'

const ALL = { id: null, name: 'All organisations', color: '#2e2e34' }

// Picks one organisation to focus on, or All organisations to see everything together.
export default function OrgSwitcher() {
  const { orgs, org, switchOrg, createOrg } = useApp()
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
  const choose = (id) => { setOpen(false); if (id !== org) switchOrg(id) }

  return (
    <div className="org" ref={ref}>
      <button type="button" className="org-btn" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open}>
        <OrgTile org={current} /><span className="org-name">{current.name}</span><IconChevron />
      </button>
      {open && (
        <div className="menu" role="menu">
          {[ALL, ...orgs].map((o) => (
            <button key={o.id || 'all'} type="button" role="menuitemradio" aria-checked={o.id === org} onClick={() => choose(o.id)}>
              <OrgTile org={o} />{o.name}{o.id === org && <span className="menu-check" aria-hidden="true">✓</span>}
            </button>
          ))}
          <div className="menu-sep" />
          <button type="button" role="menuitem" onClick={() => { setOpen(false); setAdding(true) }}>+ New organisation</button>
        </div>
      )}
      {adding && <NewOrgModal onCancel={() => setAdding(false)} onCreate={async (name, color) => { await createOrg(name, color); setAdding(false) }} />}
    </div>
  )
}

export function NewOrgModal({ onCancel, onCreate }) {
  const { orgs } = useApp()
  const [name, setName] = useState('')
  const [color, setColor] = useState(ORG_COLORS[(orgs?.length || 0) % ORG_COLORS.length])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try { await onCreate(name, color) } catch (err) { setError(err.message); setBusy(false) }
  }
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <form className="modal" onSubmit={submit}>
        <div>
          <h2>New organisation</h2>
          <p className="muted small">A business or part of life, like Easy Repair or Personal. Each keeps its own inbox, items and links.</p>
        </div>
        <label className="field"><span>Name</span><input className="input" autoFocus required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Easy Repair" /></label>
        <ColorPicker value={color} onChange={setColor} />
        {error && <div className="error">{error}</div>}
        <div className="row end">
          <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
          <button className="btn primary" disabled={busy || !name.trim()}>Create</button>
        </div>
      </form>
    </div>
  )
}

export function ColorPicker({ value, onChange }) {
  return (
    <fieldset className="colors">
      <legend>Colour</legend>
      {ORG_COLORS.map((c) => (
        <button key={c} type="button" className="swatch" style={{ background: c }} aria-label={`Colour ${c}`} aria-pressed={c === value} onClick={() => onChange(c)} />
      ))}
    </fieldset>
  )
}
