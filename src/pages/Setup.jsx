import { useState } from 'react'
import { api } from '../lib/api.js'
import { useApp } from '../App.jsx'
import { ORG_COLORS, SUGGESTED_ORGS } from '../lib/constants.js'
import OrgTile from '../components/OrgTile.jsx'

// First sign-in: choose the organisations to start with.
export default function Setup() {
  const { createOrg, switchOrg } = useApp()
  const [picked, setPicked] = useState(SUGGESTED_ORGS.map((o) => o.name))
  const [extra, setExtra] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const toggle = (n) => setPicked((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n]))

  async function submit(e) {
    e.preventDefault()
    const list = [...SUGGESTED_ORGS.filter((o) => picked.includes(o.name)),
      ...(extra.trim() ? [{ name: extra.trim(), color: ORG_COLORS[5] }] : [])]
    if (!list.length) { setError('Pick at least one.'); return }
    setBusy(true); setError('')
    try {
      for (const o of list) await createOrg(o.name, o.color)
      switchOrg(null)
    } catch (err) { setError(err.message); setBusy(false) }
  }

  return (
    <div className="auth">
      <form className="auth-card" onSubmit={submit}>
        <img className="auth-logo" src="/logo.png" alt="Endometer" />
        <div>
          <h1 className="h2">Set up your organisations</h1>
          <p className="small muted">One for each business or part of life. Each keeps its own inbox, items and links, and you can see them all together. You can add more later.</p>
        </div>
        <div className="pick-list">
          {SUGGESTED_ORGS.map((o) => (
            <label key={o.name} className="pick">
              <input type="checkbox" checked={picked.includes(o.name)} onChange={() => toggle(o.name)} />
              <OrgTile org={o} />{o.name}
            </label>
          ))}
        </div>
        <label className="field"><span>Another one (optional)</span>
          <input className="input" value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="e.g. Side project" />
        </label>
        {error && <div className="error">{error}</div>}
        <button className="btn primary block" disabled={busy}>Create and continue</button>
        <button type="button" className="btn ghost block" onClick={() => api.signOut()}>Sign out</button>
      </form>
    </div>
  )
}
