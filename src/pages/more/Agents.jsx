import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useApp } from '../../App.jsx'
import { useList } from '../../lib/useList.js'
import { useAgents } from '../../lib/agents.js'
import { needsYou, TEMPLATES } from '../../lib/agentModes.js'
import { DEMO } from '../../lib/api.js'
import { AgentIcon, NotReady, RunPill } from '../../components/AgentParts.jsx'
import AgentReview from '../../components/AgentReview.jsx'
import AgentView from '../../components/AgentView.jsx'
import { IconRepeat } from '../../components/Icons.jsx'
import { OrgDot } from '../../components/OrgTile.jsx'
import OrgSelect from '../../components/OrgSelect.jsx'
import PageHead from '../../components/Insights.jsx'

const TABS = [['', 'Agents'], ['automations', 'Automations'], ['activity', 'Activity']]
const pence = (n) => (n >= 100 ? `£${(n / 100).toFixed(2).replace(/\.00$/, '')}` : `${Math.ceil(n)}p`)
const when = (stamp) => {
  const d = new Date(stamp), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(stamp).setHours(0, 0, 0, 0)) / 864e5)
  return `${days === 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
}

export default function Agents() {
  const agents = useAgents()
  const [params, setParams] = useSearchParams() // ?agent= opens one, ?view= is the tab
  const [review, setReview] = useState(null)
  const wanted = params.get('run') // from a notification
  useEffect(() => { if (wanted) setReview(wanted) }, [wanted])
  const view = params.get('view') || '', current = agents.byId(params.get('agent')), shown = review && agents.runs?.find((r) => r.id === review)
  const modal = shown && <AgentReview key={shown.id} run={shown} agents={agents} onClose={() => { setReview(null); if (wanted) setParams({ view }, { replace: true }) }} />

  if (current) return <div className="page"><AgentView key={current.id} agent={current} agents={agents} onBack={() => setParams({})} onReview={(r) => setReview(r.id)} />{modal}</div>
  return (
    <div className="page">
      <PageHead id="agents" title="Agents & automations" sub="Assistants that work in the background, each in the mode you choose" />
      <nav className="tabs-line" aria-label="Agents sections">
        {TABS.map(([id, label]) => <Link key={id} to={id ? `/more/agents?view=${id}` : '/more/agents'} replace className={view === id ? 'active' : ''} aria-current={view === id ? 'page' : undefined}>{label}</Link>)}
      </nav>
      <NotReady agents={agents} />
      {!agents.error && (!agents.ready || !agents.runs ? <div className="card"><p className="empty">Loading…</p></div>
        : view === 'automations' ? <Automations agents={agents} /> : view === 'activity' ? <Activity agents={agents} onOpen={(r) => setReview(r.id)} />
          : <List agents={agents} onOpen={(id) => setParams({ agent: id })} onReview={(r) => setReview(r.id)} />)}
      {modal}
    </div>
  )
}

function List({ agents, onOpen, onReview }) {
  const { org, orgById } = useApp()
  const [from, setFrom] = useState(TEMPLATES[0].title)
  const [title, setTitle] = useState('')
  const [orgId, setOrgId] = useState('')
  const [busy, setBusy] = useState(false)
  const week = agents.runs.filter((r) => Date.now() - new Date(r.created_at) < 7 * 864e5)
  const going = agents.runs.filter((r) => ['queued', 'running'].includes(r.status)), waiting = agents.runs.filter(needsYou), failed = week.filter((r) => r.status === 'failed').length
  const stats = [
    ['Needs you', waiting.length, 'in your inbox'], ['Running now', going.length, going[0]?.agent_name || 'nothing right now'],
    ['Runs this week', week.length, failed ? `${failed} failed` : 'last 7 days'], ['Cost this week', pence(week.reduce((n, r) => n + Number(r.pence), 0)), agents.setup?.limit ? `about, of your ${pence(agents.setup.limit)} limit` : 'about'],
  ]

  async function add(e) {
    e.preventDefault()
    setBusy(true)
    const t = TEMPLATES.find((x) => x.title === from), org_id = org || orgId
    try {
      const a = await agents.agents.add({ org_id, title: title.trim() || t.title, about: t?.about })
      // One after another, so the ones they can ask to change to are there to point at.
      const made = []
      for (const [i, m] of (t?.modes || []).entries()) { const { next, ...fields } = m; made.push(await agents.modes.add({ ...fields, org_id, agent_id: a.id, position: i + 1 })) }
      await Promise.all(made.map((m, i) => t.modes[i].next != null && agents.modes.update(m.id, { next_id: made[t.modes[i].next].id })))
      onOpen(a.id)
    } catch { setBusy(false) } // shown as a toast
  }
  return (
    <>
      <div className="stats">{stats.map(([l, n, s]) => <div key={l} className="card stat"><span>{l}</span><strong>{n}</strong><small>{s}</small></div>)}</div>
      <section className="card stack" aria-label="Agents">
        <form className="addrow q-add" onSubmit={add}>
          <label className="field inline"><span>Start from</span><select className="input" value={from} onChange={(e) => setFrom(e.target.value)}>{TEMPLATES.map((t) => <option key={t.title} value={t.title}>{t.title}, ready made</option>)}<option value="">Blank agent</option></select></label>
          <input className="input grow" required={!from} maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={from ? `Name (${from})` : 'New agent'} aria-label="Name" />
          <OrgSelect value={orgId} onChange={setOrgId} className="field inline" />
          <button className="btn primary" disabled={busy}>Add agent</button>
        </form>
        <div>
          {agents.all.map((a) => {
            const o = orgById(a.org_id), n = agents.modesOf(a.id).length, mine = agents.runs.filter((r) => r.agent_id === a.id), run = mine.find(needsYou) || mine[0]
            return (
              <div key={a.id} className="pr-row">
                <button type="button" className="pr-open" onClick={() => onOpen(a.id)}>
                  <span className="row" style={{ gap: 12 }}><span className="ic"><AgentIcon /></span><span className="pj-name"><b>{a.title}</b><small><OrgDot org={o} />{o?.name} · {n} {n === 1 ? 'mode' : 'modes'}</small></span></span>
                  <small>{run ? `In ${run.mode.title}` : 'Not run yet'}</small>
                </button>
                {a.paused ? <span className="s-pill ag-pill hold">Paused</span> : run && <button type="button" className="ag-open" aria-label={`Open the last run of ${a.title}`} onClick={() => onReview(run)}><RunPill run={run} /></button>}
              </div>
            )
          })}
          {!agents.all.length && <p className="empty">No agents yet. Start with Finance: it watches your money, sorts spending into budgets and drafts reminders for what you're owed.</p>}
        </div>
      </section>
    </>
  )
}

const KINDS = [['transaction', 'A new bank transaction arrives'], ['inbox', 'Something lands in the inbox'], ['daily', 'Every day'], ['weekly', 'Every week'], ['monthly', 'Every month']]
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const nth = (n) => `${n}${[11, 12, 13].includes(n) ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`
const says = (a) => {
  const at = a.at_time?.slice(0, 5)
  return a.kind === 'daily' ? `Every day at ${at}` : a.kind === 'weekly' ? `Every ${DAYS[a.day - 1]} at ${at}` : a.kind === 'monthly' ? `On the ${nth(a.day)} of each month at ${at}` : `When ${a.kind === 'inbox' ? 'something lands in the inbox' : 'a new bank transaction arrives'}`
}

function Automations({ agents }) {
  const { orgById } = useApp()
  const list = useList('agent_automations'), items = useList('items')
  const [kind, setKind] = useState('weekly'), [day, setDay] = useState(1), [at, setAt] = useState('08:00'), [what, setWhat] = useState('')
  const processes = (items.rows || []).filter((i) => i.type === 'process'), timed = ['daily', 'weekly', 'monthly'].includes(kind)
  const does = (a) => (a.process_id ? `${processes.find((p) => p.id === a.process_id)?.title || 'Process'} starts` : agents.modeName(a.mode_id)?.replace(' in ', ' runs in ') || 'Deleted')

  async function add(e) {
    e.preventDefault()
    const [type, id] = what.split(':'), mode = type === 'mode' && agents.modeById(id), process = type === 'process' && processes.find((p) => p.id === id)
    if (!mode && !process) return
    await list.add({ org_id: (mode || process).org_id, title: mode ? agents.modeName(id) : process.title, kind, day: Number(day), at_time: at, mode_id: mode?.id || null, process_id: process?.id || null }).then(() => setWhat(''), () => {})
  }
  return (
    <>
      <section className="card" aria-label="New automation">
        <h2>New automation</h2>
        <form className="form-row" onSubmit={add}>
          <label className="field"><span>When</span><select className="input" value={kind} onChange={(e) => { setKind(e.target.value); setDay(1) }}>{KINDS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select></label>
          {kind === 'weekly' && <label className="field"><span>On</span><select className="input" value={day} onChange={(e) => setDay(e.target.value)}>{DAYS.map((d, i) => <option key={d} value={i + 1}>{d}</option>)}</select></label>}
          {kind === 'monthly' && <label className="field"><span>On the</span><select className="input" value={day} onChange={(e) => setDay(e.target.value)}>{Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{nth(i + 1)}</option>)}</select></label>}
          {timed && <label className="field"><span>At</span><input className="input" type="time" required value={at} onChange={(e) => setAt(e.target.value)} /></label>}
          <label className="field"><span>Do this</span><select className="input" required value={what} onChange={(e) => setWhat(e.target.value)}>
            <option value="" disabled>Choose…</option>
            {agents.all.map((a) => <optgroup key={a.id} label={a.title}>{agents.modesOf(a.id).map((m) => <option key={m.id} value={`mode:${m.id}`}>{a.title} in {m.title}</option>)}</optgroup>)}
            {processes.length > 0 && <optgroup label="Start a process">{processes.map((p) => <option key={p.id} value={`process:${p.id}`}>{p.title}</option>)}</optgroup>}
          </select></label>
          <button className="btn primary">Add automation</button>
        </form>
        <p className="note">{DEMO ? 'In demo mode automations don\'t run.' : 'Automations run even while Endometer is closed. If one needs you, it lands in your inbox, and on your phone if notifications are on.'}</p>
      </section>
      <section className="card s-card" aria-label="Your automations">
        <div className="s-tools ag-between"><h2>Your automations</h2><span className="muted small">{(list.rows || []).filter((a) => a.enabled).length} on</span></div>
        {(list.rows || []).map((a) => (
          <div key={a.id} className="ag-auto">
            <span className="ag-does">{a.process_id ? <IconRepeat /> : <AgentIcon />}<b>{does(a)}</b></span>
            <span className="ag-when">{says(a)}<small><OrgDot org={orgById(a.org_id)} />{orgById(a.org_id)?.name}</small></span>
            <button type="button" className="switch" role="switch" aria-checked={a.enabled} aria-label={`${does(a)}, ${says(a)}`} onClick={() => list.update(a.id, { enabled: !a.enabled })}>{a.enabled ? 'On' : 'Off'}<span /></button>
            <button type="button" className="x" aria-label={`Delete: ${does(a)}`} onClick={() => list.remove(a.id)}>×</button>
          </div>
        ))}
        {list.rows && !list.rows.length && <p className="empty s-none">No automations yet.</p>}
      </section>
    </>
  )
}

function Activity({ agents, onOpen }) {
  const [only, setOnly] = useState('')
  const names = [...new Set(agents.runs.map((r) => r.agent_name))].sort(), rows = agents.runs.filter((r) => !only || r.agent_name === only)
  if (!agents.runs.length) return <div className="card"><p className="empty">Nothing yet. Every run shows here, with what it did and what it cost.</p></div>
  return (
    <>
      <div className="chips" role="group" aria-label="Filter by agent">
        <button type="button" aria-pressed={!only} onClick={() => setOnly('')}>All {agents.runs.length}</button>
        {names.map((n) => <button key={n} type="button" aria-pressed={only === n} onClick={() => setOnly(n)}>{n} {agents.runs.filter((r) => r.agent_name === n).length}</button>)}
      </div>
      <div className="features">
        <table>
          <thead><tr><th>Run</th><th>Result</th><th className="hide-mobile ag-num">Steps</th><th className="hide-mobile ag-num">Cost</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} onClick={() => onOpen(r)}>
              <td><button type="button" className="feature-name" aria-haspopup="dialog">{r.agent_name} in {r.mode.title}</button><div className="small muted">{when(r.created_at)}</div></td>
              <td><RunPill run={r} />{r.summary && <div className="small muted feature-note ag-note">{r.summary}</div>}</td>
              <td className="small hide-mobile ag-num">{r.steps}</td><td className="small hide-mobile ag-num">{pence(Number(r.pence))}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </>
  )
}
