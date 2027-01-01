import { useState } from 'react'
import { useApp } from '../../App.jsx'
import { api, DEMO } from '../../lib/api.js'
import OrgTile from '../../components/OrgTile.jsx'
import OrgModal from '../../components/OrgModal.jsx'
import InboxOptions from '../../components/InboxOptions.jsx'
import PageHead from '../../components/Insights.jsx'

export default function Settings() {
  const { session, orgs, allOrgs, hideOrg, theme, setTheme, notify } = useApp()
  const [editing, setEditing] = useState(null)
  const [adding, setAdding] = useState(false)
  const [moving, setMoving] = useState(null) // the one being hidden or shown
  const hiddenOrgs = allOrgs.filter((o) => o.hidden)

  async function hide(o, hidden) {
    setMoving(o.id)
    try { await hideOrg(o.id, hidden); notify(hidden ? `${o.name} hidden` : `${o.name} is showing again`) } catch (err) { notify(err.message) }
    setMoving(null)
  }
  const orgRow = (o) => (
    <div key={o.id} className="kv">
      <span className="row"><OrgTile org={o} /><span>{o.name}</span></span>
      <span className="row org-acts">
        <button type="button" className="btn ghost sm" aria-label={`Edit ${o.name}`} onClick={() => setEditing(o)}>Edit</button>
        <button type="button" className="btn ghost sm" aria-label={`${o.hidden ? 'Show' : 'Hide'} ${o.name}`}
          disabled={moving !== null || (!o.hidden && orgs.length === 1)} onClick={() => hide(o, !o.hidden)}>{o.hidden ? 'Show' : 'Hide'}</button>
      </span>
    </div>
  )

  return (
    <div className="page">
      <PageHead id="settings" title="Settings" sub="Organisations, the inbox, display, your account and data" />
      <div className="cols">
        <section className="card">
          <h2>Organisations</h2>
          {orgs.map(orgRow)}
          {hiddenOrgs.length > 0 && (
            <>
              <h3 className="org-hidden">Hidden</h3>
              {hiddenOrgs.map(orgRow)}
            </>
          )}
          <p className="note">Hiding takes an organisation out of the picker, your lists and the dashboard. Nothing is deleted, and you can show it again here. At least one has to stay showing.</p>
          <button type="button" className="btn ghost" style={{ marginTop: 10 }} onClick={() => setAdding(true)}>+ New organisation</button>
        </section>

        <section className="card io">
          <h2>Inbox</h2>
          <InboxOptions />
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

      {editing && <OrgModal org={editing} onClose={() => setEditing(null)} />}
      {adding && <OrgModal onClose={() => setAdding(false)} />}
    </div>
  )
}
