import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../../App.jsx'
import { api, DEMO } from '../../lib/api.js'
import OrgTile from '../../components/OrgTile.jsx'
import { ColorPicker, NewOrgModal } from '../../components/OrgSwitcher.jsx'

export default function Settings() {
  const { session, orgs, updateOrg, createOrg, theme, setTheme, notify } = useApp()
  const [editing, setEditing] = useState(null)
  const [adding, setAdding] = useState(false)

  return (
    <div className="page">
      <div><Link className="back" to="/more">← More</Link><h1>Settings</h1><p className="sub">Organisations, display, your account and data</p></div>
      <div className="cols">
        <section className="card">
          <h2>Organisations</h2>
          {orgs.map((o) => (
            <div key={o.id} className="kv">
              <span className="row"><OrgTile org={o} />{o.name}</span>
              <button type="button" className="btn ghost sm" onClick={() => setEditing({ ...o })}>Edit</button>
            </div>
          ))}
          <button type="button" className="btn ghost" style={{ marginTop: 10 }} onClick={() => setAdding(true)}>+ New organisation</button>
        </section>

        <section className="card">
          <h2>Display</h2>
          <div className="seg" role="group" aria-label="Display mode">
            <button type="button" aria-pressed={theme === 'day'} onClick={() => setTheme('day')}>Day</button>
            <button type="button" aria-pressed={theme === 'night'} onClick={() => setTheme('night')}>Night</button>
          </div>
          <p className="note">Saved on this device.</p>
        </section>

        <section className="card">
          <h2>Account</h2>
          <div className="kv"><span>Signed in as</span><span>{session.user?.email}</span></div>
          <button type="button" className="btn ghost" style={{ marginTop: 10 }} onClick={() => api.signOut()}>Sign out</button>
        </section>

        {DEMO && (
          <section className="card">
            <h2>Demo data</h2>
            <p className="muted small">Demo mode keeps everything in this browser. Reset puts the sample data back.</p>
            <button type="button" className="btn ghost" onClick={async () => { await api.resetDemo(); notify('Demo data reset'); setTimeout(() => window.location.reload(), 600) }}>Reset demo data</button>
          </section>
        )}
      </div>

      {editing && (
        <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && setEditing(null)}>
          <form className="modal" onSubmit={async (e) => { e.preventDefault(); try { await updateOrg(editing.id, { name: editing.name, color: editing.color }); setEditing(null); notify('Saved') } catch (err) { notify(err.message) } }}>
            <h2>Edit organisation</h2>
            <label className="field"><span>Name</span><input className="input" autoFocus required value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></label>
            <ColorPicker value={editing.color} onChange={(c) => setEditing({ ...editing, color: c })} />
            <div className="row end">
              <button type="button" className="btn ghost" onClick={() => setEditing(null)}>Cancel</button>
              <button className="btn primary" disabled={!editing.name.trim()}>Save</button>
            </div>
          </form>
        </div>
      )}
      {adding && <NewOrgModal onCancel={() => setAdding(false)} onCreate={async (name, color) => { await createOrg(name, color); setAdding(false); notify('Organisation added') }} />}
    </div>
  )
}
