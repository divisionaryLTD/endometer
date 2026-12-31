import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../../App.jsx'
import { useList } from '../../lib/useList.js'
import { pounds, summary } from '../../lib/money.js'
import OrgTile, { OrgDot } from '../../components/OrgTile.jsx'
import OrgSelect from '../../components/OrgSelect.jsx'
import { InsightPanel, InsightTitle } from '../../components/Insights.jsx'
import { useSubscriptions } from '../../components/Subscriptions.jsx'
import { billsAhead } from '../../lib/paymentRun.js'

export default function Admin() {
  const { org, orgs, orgById } = useApp()
  const items = useList('items')
  const money = useList('money')
  const m = summary(money.rows || []), subs = useSubscriptions(money), ready = money.rows && subs.ready
  const ahead = ready ? billsAhead(subs.shown) : 0
  const monthly = ready ? subs.shown.filter((x) => x.often === 'Monthly' && !x.ended && !x.entered).reduce((n, x) => n + x.amount, 0) : 0
  const [title, setTitle] = useState('')
  const [orgId, setOrgId] = useState('')
  const [showWhy, setShowWhy] = useState(false)
  const todos = (items.rows || []).filter((i) => i.type === 'todo')
  const openTodos = todos.filter((i) => i.status !== 'done')
  const doneTodos = todos.filter((i) => i.status === 'done').slice(0, 3)

  async function add(e) {
    e.preventDefault()
    try { await items.add({ title, type: 'todo', status: 'backlog', org_id: org || orgId }); setTitle('') } catch { /* toast */ }
  }

  return (
    <div className="page">
      <div className="top">
        <div><Link className="back" to="/more">← More</Link><InsightTitle id="admin" open={showWhy} onToggle={() => setShowWhy(!showWhy)}>Admin</InsightTitle><p className="sub">The running of things: tasks, money, plans and paperwork</p></div>
        <Link className="btn primary" to="/more/items">All items</Link>
      </div>
      {showWhy && <InsightPanel id="admin" title="Admin" onClose={() => setShowWhy(false)} />}
      <div className="cols">
        <section className="card">
          <h2>Todos</h2>
          <div className="list">
            {[...openTodos, ...doneTodos].map((t) => {
              const done = t.status === 'done'
              return (
                <div key={t.id} className={`li${done ? ' done' : ''}`}>
                  <button type="button" className="tick" aria-pressed={done} aria-label={`${done ? 'Mark not done' : 'Mark done'}: ${t.title}`}
                    onClick={() => items.update(t.id, { status: done ? 'backlog' : 'done' })}>{done ? '✓' : ''}</button>
                  <div className="t"><b>{t.title}</b><small><OrgDot org={orgById(t.org_id)} />{orgById(t.org_id)?.name}</small></div>
                  <button type="button" className="x" aria-label={`Remove ${t.title}`} onClick={() => items.remove(t.id)}>×</button>
                </div>
              )
            })}
            {items.rows && !todos.length && <p className="empty">No todos.</p>}
          </div>
          <form className="addrow" onSubmit={add}>
            <input className="input grow" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New todo" aria-label="New todo" />
            <OrgSelect value={orgId} onChange={setOrgId} className="field inline" />
            <button className="btn primary">Add</button>
          </form>
        </section>

        <section className="card">
          <h2>Money</h2>
          {[['Bills, next 30 days', m.billsTotal + ahead], ['Owed to you', m.owedTotal], ['Monthly bills', m.monthly + monthly]].map(([l, n]) => (
            <div key={l} className="kv"><span>{l}</span><span>{ready ? pounds(n) : '–'}</span></div>
          ))}
          <p className="note">Add and pay these on the Dashboard, in the last panel.</p>
        </section>

        <section className="card">
          <h2>Plans &amp; travel</h2>
          <div className="kv"><span>Next trip: Chichester → Saltburn</span><span>Not set</span></div>
          <div className="kv"><span>Time with the kids this month</span><span>Not set</span></div>
          <div className="kv"><span>Twins due</span><span>By end of April</span></div>
        </section>

        <section className="card">
          <h2>Organisations</h2>
          {orgs.map((o) => <div key={o.id} className="kv"><span className="row"><OrgTile org={o} />{o.name}</span><span /></div>)}
          <p className="note"><Link to="/more/settings">Manage organisations in Settings</Link></p>
        </section>
      </div>
    </div>
  )
}
