import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../../App.jsx'
import { api, DEMO } from '../../lib/api.js'
import { linkBank, listLinked, loadFeed, unlinkBank, updateBank } from '../../lib/bank.js'
import { monthStart, today } from '../../lib/dates.js'

const when = (stamp) => new Date(stamp).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export default function Integrations() {
  return (
    <div className="page">
      <div><Link className="back" to="/more">← More</Link><h1>Integrations</h1><p className="sub">Other services that feed into Endometer</p></div>
      <section className="card">
        <h2>Bank feed</h2>
        <p className="muted small" style={{ margin: 0 }}>Your real balance and transactions in Money, through Lunch Flow. It can only read: nothing here can move money.</p>
        {DEMO ? <p className="notice">This needs the live site, so it isn't in demo mode.</p> : <Bank />}
      </section>
      <section className="card"><h2>Coming soon</h2><p className="muted" style={{ margin: 0 }}>Outlook mail and calendar, GitHub and website admin panels.</p></section>
    </div>
  )
}

function Bank() {
  const { notify } = useApp()
  const [feed, setFeed] = useState(null) // what Lunch Flow has
  const [linked, setLinked] = useState(undefined) // what's connected here; null = the SQL hasn't been run
  const [money, setMoney] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = async () => {
    const [l, m] = await Promise.all([listLinked(), api.list('money').catch(() => [])])
    setLinked(l); setMoney(m.filter((r) => r.kind === 'account'))
  }
  useEffect(() => {
    load().catch((e) => setError(e.message))
    loadFeed().then(setFeed).catch((e) => { setError(e.message); setFeed({ allowed: true, ready: true, accounts: [] }) })
  }, [])

  // Does something, then brings the page up to date.
  async function go(work, done) {
    setBusy(true); setError('')
    try { notify(await work() || done) } catch (e) { setError(e.message) }
    await load().catch((e) => setError(e.message))
    setBusy(false)
  }
  const update = async () => (await updateBank()).problems[0]
  const disconnect = (a) => {
    if (window.confirm(`Disconnect ${a.name}? Everything already in Money stays, and you'll type its balance in yourself again.`)) go(() => unlinkBank(a.id), 'Disconnected')
  }

  if (!feed || linked === undefined) return error ? <p className="error">{error}</p> : <p className="empty">Loading…</p>
  if (linked === null || !feed.ready) return <Setup sql={linked !== null} allowed={feed.allowed} />

  const isLinked = (id) => linked.some((a) => a.external_id === id)
  const fresh = feed.accounts.filter((a) => !isLinked(a.id))
  return (
    <>
      {error && <p className="error">{error}</p>}
      <div className="list" style={{ marginTop: 12 }}>
        {linked.map((a) => <Connected key={a.id} account={a} busy={busy} onDisconnect={() => disconnect(a)}
          onOrg={(org_id) => go(() => linkBank({ id: a.external_id, name: a.name, institution: a.institution }, { org_id, money_id: a.money_id, from: a.from_on }), 'Organisation changed')} />)}
        {fresh.map((a) => <Connect key={a.id} account={a} busy={busy} money={money.filter((m) => !m.from_bank)}
          onConnect={(choice) => go(async () => { await linkBank(a, choice); return update() }, `${a.name} connected`)} />)}
        {!linked.length && !fresh.length && !error && <p className="empty">Lunch Flow is set up, but no bank is connected there yet.</p>}
      </div>
      <div className="row wrap" style={{ marginTop: 12 }}>
        {linked.length > 0 && <button type="button" className="btn primary" disabled={busy} onClick={() => go(update, 'Up to date')}>{busy ? 'Updating…' : 'Update now'}</button>}
        <a className="btn ghost" href="https://www.lunchflow.app/dashboard" target="_blank" rel="noopener noreferrer">Open Lunch Flow ↗</a>
      </div>
      <p className="note">Add a bank or approve access again in Lunch Flow. Connected accounts update when you open the dashboard. Moving money between two connected accounts shows as out of one and into the other: remove both in Transactions if you don't want them counted.</p>
    </>
  )
}

function Setup({ sql, allowed }) {
  return (
    <div className="notice" style={{ marginTop: 12 }}>
      <b>Not set up yet</b>
      <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
        {!sql && <li>Run <code>supabase/migrations/20261229230000_bank_feed.sql</code> in Endometer's Supabase project.</li>}
        {!allowed && <li>Add your sign-in email to <code>BANK_ALLOWED_EMAILS</code> in Vercel.</li>}
        <li>Check <code>LUNCHFLOW_API_KEY</code> is in Vercel, then redeploy. Keep the key out of GitHub.</li>
      </ul>
    </div>
  )
}

function Connected({ account: a, busy, onOrg, onDisconnect }) {
  const { allOrgs } = useApp()
  return (
    <div className="li b-row">
      <div className="t"><b>{a.name}</b><small>{a.institution ? `${a.institution} · ` : ''}{a.synced_at ? `updated ${when(a.synced_at)}` : 'not updated yet'}</small>
        {a.problem && <small className="m-late">{a.problem}</small>}</div>
      <select className="input" aria-label={`Organisation for ${a.name}`} disabled={busy} value={a.org_id} onChange={(e) => onOrg(e.target.value)}>{allOrgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
      <button type="button" className="btn ghost sm" disabled={busy} aria-label={`Disconnect ${a.name}`} onClick={onDisconnect}>Disconnect</button>
    </div>
  )
}

function Connect({ account: a, busy, money, onConnect }) {
  const { org, orgs, orgById } = useApp()
  const [orgId, setOrgId] = useState(org || '')
  const [moneyId, setMoneyId] = useState('')
  const [from, setFrom] = useState(() => monthStart(today()))
  const pickMoney = (id) => { setMoneyId(id); const m = money.find((x) => x.id === id); if (m) setOrgId(m.org_id) }
  const pounds = !a.currency || a.currency === 'GBP'
  return (
    <form className="li b-row b-new" onSubmit={(e) => { e.preventDefault(); onConnect({ org_id: orgId, money_id: moneyId, from }) }}>
      <div className="t"><b>{a.name}</b><small>{a.institution ? `${a.institution} · ` : ''}{pounds ? 'not connected' : `in ${a.currency}, and Money only works in pounds`}</small></div>
      {pounds && <>
        {money.length > 0 && <label className="field"><span>In Money</span><select className="input" value={moneyId} onChange={(e) => pickMoney(e.target.value)}>
          <option value="">Add as a new account</option>{money.map((m) => <option key={m.id} value={m.id}>It's {m.title}{orgById(m.org_id) ? ` (${orgById(m.org_id).name})` : ''}</option>)}</select></label>}
        <label className="field"><span>Organisation</span><select className="input" required value={orgId} onChange={(e) => setOrgId(e.target.value)}><option value="" disabled>Choose…</option>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
        <label className="field"><span>Transactions from</span><input className="input" type="date" required max={today()} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <button className="btn primary" disabled={busy}>Connect</button>
      </>}
    </form>
  )
}
