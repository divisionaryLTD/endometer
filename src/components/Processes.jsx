import { useState } from 'react'
import { useApp } from '../App.jsx'
import { INBOX, nowPos } from '../lib/useQueues.js'
import { useAgentNews, useAgents } from '../lib/agents.js'
import { AgentIcon } from './AgentParts.jsx'
import { IconLeft, IconTrash } from './Icons.jsx'
import { OrgDot } from './OrgTile.jsx'
import OrgSelect from './OrgSelect.jsx'
import { Bar } from './Projects.jsx'

const day = (s) => new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

// Runs a process. Off while it's starting, so a double tap doesn't start two.
function RunButton({ p, processes, className = 'btn primary' }) {
  const [busy, setBusy] = useState(false)
  const none = !processes.stepsOf(p.id).length
  return <button type="button" className={className} disabled={busy || none} title={none ? 'Add a step first' : undefined} aria-label={`Run ${p.title}`}
    onClick={async () => { setBusy(true); await processes.start(p); setBusy(false) }}>Run</button>
}

// The dashboard's Processes section: every blueprint, with a button to run it. Open one for its steps and runs.
export default function Processes({ processes, items, queues, openId, onOpen }) {
  const { org, orgById } = useApp()
  const [title, setTitle] = useState('')
  const [orgId, setOrgId] = useState('')
  if (items.error || processes.error) return <p className="notice" style={{ margin: 0 }}>{items.error || processes.error}</p>
  if (!items.rows || !processes.loaded) return <div className="card"><p className="empty">Loading…</p></div>

  const current = processes.byId(openId)
  if (current) return <ProcessView key={current.id} p={current} processes={processes} items={items} queues={queues} onBack={() => onOpen(null)} />

  async function add(e) {
    e.preventDefault()
    const p = await processes.create(title, org || orgId)
    if (p) { setTitle(''); onOpen(p.id) }
  }
  return (
    <section className="card stack" aria-label="Processes">
      <form className="addrow q-add" onSubmit={add}>
        <input className="input grow" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New process" aria-label="New process" />
        <OrgSelect value={orgId} onChange={setOrgId} className="field inline" />
        <button className="btn primary">Add process</button>
      </form>
      <div>
        {processes.all.map((p) => {
          const o = orgById(p.org_id), steps = processes.stepsOf(p.id).length, runs = processes.runsOf(p.id), going = runs.filter((r) => r.status === 'running').length
          return (
            <div key={p.id} className="pr-row">
              <button type="button" className="pr-open" onClick={() => onOpen(p.id)}>
                <span className="pj-name"><b>{p.title}</b><small><OrgDot org={o} />{o?.name}</small></span>
                <small>{steps ? plural(steps, 'step') : 'No steps yet'}{runs.length > 0 && ` · ${going ? `${going} running` : `last run ${day(runs[0].created_at)}`}`}</small>
              </button>
              <RunButton p={p} processes={processes} className="btn ghost" />
            </div>
          )
        })}
        {!processes.all.length && <p className="empty">No processes yet. Add one for anything you do the same way each time, then run it when you need it.</p>}
      </div>
    </section>
  )
}

// One process: its blueprint of steps, and every time it's been run.
export function ProcessView({ p, processes, items, queues, onBack }) {
  const { orgById } = useApp()
  const [showDone, setShowDone] = useState(false)
  const agents = useAgents()
  useAgentNews(processes.reload)
  const o = orgById(p.org_id), steps = processes.stepsOf(p.id), runs = processes.runsOf(p.id)
  const going = runs.filter((r) => r.status === 'running'), past = runs.filter((r) => r.status !== 'running')
  const list = processes.steps
  const swap = (a, b) => { list.update(a.id, { position: b.position }); list.update(b.id, { position: a.position }) }

  const run = (r) => {
    const waiting = processes.openStep(r), helper = waiting && (agents.busyOn(waiting) || agents.waiting(waiting)), total = r.steps.length, done = r.status === 'done' ? total : r.step - 1
    const n = { pct: Math.round((done / total) * 100) }
    return (
      <div key={r.id} className="pr-run">
        <div className="pr-run-t"><b>#{r.number}</b>
          <span>{r.status === 'done' ? `Finished ${day(r.updated_at)}` : `Step ${r.step} of ${total}: ${r.steps[r.step - 1].title}`}
            <small>{r.status === 'stopped' ? 'Stopped' : r.status === 'done' ? `${plural(total, 'step')} done` : helper ? (agents.waiting(waiting) ? `${helper.agent_name} in ${helper.mode.title} needs you, in ${processes.queueName(waiting)}` : `${helper.agent_name} in ${helper.mode.title} is on it`) : waiting ? `In ${processes.queueName(waiting)}` : 'This step was removed from its queue'} · started {day(r.created_at)}</small></span></div>
        <Bar title={`${p.title} #${r.number}`} n={n} />
        {r.status !== 'done' && (r.status === 'stopped' || !waiting) && <button type="button" className="btn ghost sm" onClick={() => processes.resume(r)}>Resume</button>}
        {r.status === 'running' && <button type="button" className="btn ghost sm" aria-label={`Stop ${p.title} #${r.number}`} onClick={() => processes.stop(r)}>Stop</button>}
      </div>
    )
  }

  return (
    <div className="stack">
      <div><button type="button" className="btn ghost" onClick={onBack}><IconLeft /> Processes</button></div>
      <section className="card stack" aria-label={p.title}>
        <div className="pj-head">
          <input key={p.title} className="input pj-title" aria-label="Process name" defaultValue={p.title}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
            onBlur={(e) => { const title = e.target.value.trim(); if (!title) e.target.value = p.title; else if (title !== p.title) items.update(p.id, { title }) }} />
          <RunButton p={p} processes={processes} />
          <button type="button" className="s-ico" aria-label={`Delete ${p.title}`} onClick={async () => { if (await processes.remove(p)) onBack() }}><IconTrash /></button>
        </div>
        <span className="tagname"><OrgDot org={o} />{o?.name}</span>
      </section>

      <section className="card stack" aria-label="Steps">
        <div><h2 style={{ margin: 0 }}>Steps</h2><p className="sub">Each step lands in its queue when the one before is done.{agents.all.length > 0 && ' An agent does its step by itself, and only lands there if it needs you.'} Changes here only affect new runs.</p></div>
        <div>
          {steps.map((s, k) => (
            <div key={s.id} className="pr-step">
              <span className="q-n">{k + 1}</span>
              <input key={s.title} className="input" aria-label={`Step ${k + 1}`} defaultValue={s.title}
                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                onBlur={(e) => { const title = e.target.value.trim(); if (!title) e.target.value = s.title; else if (title !== s.title) list.update(s.id, { title }) }} />
              <WhoSelect p={p} agents={agents} value={s.mode_id} label={`Who does step ${k + 1}`} onPick={(mode_id) => list.update(s.id, { mode_id })} />
              <QueueSelect p={p} queues={queues} value={queues.find(s)} label={`Where step ${k + 1} lands`} onPick={(q) => list.update(s.id, queues.fieldsFor(q))} />
              <span className="pr-acts">
                <button type="button" className="x" aria-label={`Move step ${k + 1} earlier`} disabled={!k} onClick={() => swap(s, steps[k - 1])}>↑</button>
                <button type="button" className="x" aria-label={`Move step ${k + 1} later`} disabled={k === steps.length - 1} onClick={() => swap(s, steps[k + 1])}>↓</button>
                <button type="button" className="x" aria-label={`Remove step ${k + 1}`} onClick={() => list.remove(s.id)}>×</button>
              </span>
            </div>
          ))}
        </div>
        <AddStep p={p} queues={queues} agents={agents} list={list} last={steps[steps.length - 1]} />
      </section>

      <section className="card stack" aria-label="Runs">
        <h2 style={{ margin: 0 }}>Runs</h2>
        <div>
          {going.map(run)}
          {!going.length && <p className="empty">{steps.length ? 'Nothing running. Press Run to start one.' : 'Add a step, then press Run.'}</p>}
        </div>
        {past.length > 0 && <div>
          <button type="button" className="q-done" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>{showDone ? 'Hide past runs' : 'Show past runs'} ({past.length})</button>
          {showDone && past.map(run)}
        </div>}
      </section>
    </div>
  )
}

function QueueSelect({ p, queues, value, label, onPick }) {
  const all = [INBOX, ...queues.queues]
  const choices = all.filter((q) => q.id === value || (!q.hidden && (!q.org_id || q.org_id === p.org_id)))
  return <select className="input" aria-label={label} value={value} onChange={(e) => onPick(all.find((q) => q.id === e.target.value))}>{choices.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select>
}

// You, or an agent in one of its modes. Hidden until this organisation has an agent.
function WhoSelect({ p, agents, value, label, onPick }) {
  const mine = agents.all.filter((a) => a.org_id === p.org_id)
  if (!mine.length) return null
  return (
    <span className="ag-who">
      {value ? <AgentIcon /> : null}
      <select className="input" aria-label={label} value={value || ''} onChange={(e) => onPick(e.target.value || null)}>
        <option value="">You</option>
        {mine.map((a) => <optgroup key={a.id} label={a.title}>{agents.modesOf(a.id).map((m) => <option key={m.id} value={m.id}>{a.title} in {m.title}</option>)}</optgroup>)}
      </select>
    </span>
  )
}

function AddStep({ p, queues, agents, list, last }) {
  const [title, setTitle] = useState('')
  const [q, setQ] = useState(INBOX)
  const [mode, setMode] = useState(null)
  async function add(e) {
    e.preventDefault()
    try { await list.add({ process_id: p.id, org_id: p.org_id, title, ...(mode ? { mode_id: mode } : {}), ...queues.fieldsFor(q), position: Math.max(nowPos(), (last?.position ?? 0) + 1) }); setTitle(''); setMode(null) } catch { /* shown as a toast */ }
  }
  return (
    <form className="addrow q-add" onSubmit={add}>
      <input className="input grow" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a step" aria-label="Add a step" enterKeyHint="done" />
      <WhoSelect p={p} agents={agents} value={mode} label="Who does it" onPick={setMode} />
      <label className="field"><QueueSelect p={p} queues={queues} value={q.id} label="Where it lands" onPick={setQ} /></label>
      <button className="btn primary">Add step</button>
    </form>
  )
}
