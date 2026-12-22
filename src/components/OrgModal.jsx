import { useRef, useState } from 'react'
import { useApp } from '../App.jsx'
import { ORG_COLORS } from '../lib/constants.js'
import { makeIcon } from '../lib/icon.js'
import OrgTile from './OrgTile.jsx'

// Adds an organisation, or edits one when given `org`.
export default function OrgModal({ org, onClose }) {
  const { allOrgs, createOrg, updateOrg, notify } = useApp()
  const [name, setName] = useState(org?.name || '')
  const [color, setColor] = useState(org?.color || ORG_COLORS[(allOrgs?.length || 0) % ORG_COLORS.length])
  const [icon, setIcon] = useState(org?.icon || null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const file = useRef(null)

  async function choose(e) {
    const f = e.target.files?.[0]
    e.target.value = '' // so the same file can be chosen again
    if (!f) return
    setBusy(true); setError('')
    try { setIcon(await makeIcon(f)) } catch (err) { setError(err.message) }
    setBusy(false)
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      if (org) {
        const patch = {}
        if (name.trim() !== org.name) patch.name = name.trim()
        if (color !== org.color) patch.color = color
        if (icon !== (org.icon || null)) patch.icon = icon
        if (Object.keys(patch).length) await updateOrg(org.id, patch)
        notify('Saved')
      } else {
        const o = await createOrg(name, color)
        let msg = 'Organisation added'
        // The organisation exists by now, so a failed icon mustn't look like nothing was added.
        if (icon) try { await updateOrg(o.id, { icon }) } catch (err) { msg = `Added, but without its icon. ${err.message}` }
        notify(msg)
      }
      onClose()
    } catch (err) { setError(err.message); setBusy(false) }
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="org-modal-title">
        <div>
          <h2 id="org-modal-title">{org ? 'Edit organisation' : 'New organisation'}</h2>
          {!org && <p className="muted small">A business or part of life, like Easy Repair or Personal. Each keeps its own inbox, items and links.</p>}
        </div>
        <label className="field"><span>Name</span><input className="input" autoFocus required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Easy Repair" /></label>
        <div className="field"><span>Icon</span>
          <div className="row wrap">
            <OrgTile large org={{ name: name || org?.name || '?', color, icon }} />
            <button type="button" className="btn ghost sm" disabled={busy} onClick={() => file.current.click()}>{icon ? 'Change icon' : 'Upload icon'}</button>
            {icon && <button type="button" className="btn ghost sm" disabled={busy} onClick={() => setIcon(null)}>Remove</button>}
            <input ref={file} type="file" accept="image/*" hidden onChange={choose} aria-label="Icon file" />
          </div>
          <span>PNG, JPG, SVG or WebP. It's resized to fit the box.</span>
        </div>
        <ColorPicker value={color} onChange={setColor} />
        {error && <div className="error" role="alert">{error}</div>}
        <div className="row end">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy || !name.trim()}>{org ? 'Save' : 'Create'}</button>
        </div>
      </form>
    </div>
  )
}

function ColorPicker({ value, onChange }) {
  return (
    <fieldset className="colors">
      <legend>Colour</legend>
      {ORG_COLORS.map((c) => (
        <button key={c} type="button" className="swatch" style={{ background: c }} aria-label={`Colour ${c}`} aria-pressed={c === value} onClick={() => onChange(c)} />
      ))}
    </fieldset>
  )
}
