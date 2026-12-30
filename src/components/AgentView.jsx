import { useState } from 'react'
import { useApp } from '../App.jsx'
import { LEVELS, levelOf, needsYou, TOOLS } from '../lib/agentModes.js'
import { nowPos } from '../lib/useQueues.js'
import { useKept } from '../lib/useKept.js'
import { IconLeft, IconTrash } from './Icons.jsx'
import { OrgDot } from './OrgTile.jsx'
import { Meter, NotReady, RunPill } from './AgentParts.jsx'

const enter = (e) => { if (e.key === 'Enter') e.currentTarget.blur() }

// One agent: its name, whether it's paused, and its modes, one at a time or side by side.
export default function AgentView({ agent: a, agents, onBack, onReview }) {
  const { orgById, notify } = useApp()
  const [view, setView] = useKept('agent-view', 'tabs')
  const [sel, setSel] = useKept(`agent-mode-${a.id}`, null)
  const o = orgById(a.org_id), modes = agents.modesOf(a.id), cur = modes.find((m) => m.id === sel) || modes[0]
  const last = (agents.runs || []).find((r) => r.agent_id === a.id), open = (agents.runs || []).find((r) => r.agent_id === a.id && needsYou(r)) || last
  const save = (m, patch) => agents.modes.update(m.id, patch)
  const props = (m) => ({ m, a, agents, modes, save: (patch) => save(m, patch), onDelete: () => removeMode(m) })

  async function addMode() {
    const title = window.prompt('Name the new mode')?.trim().slice(0, 40)
    if (!title) return
    const m = await agents.modes.add({ org_id: a.org_id, agent_id: a.id, title, level: 'read', tools: {}, position: Math.max(nowPos(), (modes[modes.length - 1]?.position ?? 0) + 1) }).catch(() => null)
    if (m) setSel(m.id)
  }
  async function removeMode(m) {
    if (!window.confirm(`Delete ${m.title}? Automations that use it go too, and process steps that use it become yours to do.`)) return
    if (await agents.modes.remove(m.id)) notify('Mode deleted')
  }
  async function remove() {
    if (!window.confirm(`Delete ${a.title}? Its modes and automations go too. Process steps it does become yours to do. What it has done stays in Activity.`)) return
    if (await agents.agents.remove(a.id)) { agents.modes.reload(); onBack() }
  }

  return (
    <div className="stack">
      <div><button type="button" className="btn ghost" onClick={onBack}><IconLeft /> Agents</button></div>
      <NotReady agents={agents} />
      <section className="card stack" aria-label={a.title}>
        <div className="pj-head">
          <input key={a.title} className="input pj-title" aria-label="Agent name" maxLength={60} defaultValue={a.title} onKeyDown={enter}
            onBlur={(e) => { const title = e.target.value.trim(); if (!title) e.target.value = a.title; else if (title !== a.title) agents.agents.update(a.id, { title }) }} />
          {open && <button type="button" className="ag-open" aria-label={`Open the ${needsYou(open) ? 'run that needs you' : 'last run'}`} onClick={() => onReview(open)}><RunPill run={open} /></button>}
          <button type="button" className="btn ghost" onClick={() => agents.agents.update(a.id, { paused: !a.paused })}>{a.paused ? 'Resume' : 'Pause'}</button>
          <button type="button" className="s-ico" aria-label={`Delete ${a.title}`} onClick={remove}><IconTrash /></button>
        </div>
        <input key={`about-${a.about}`} className="input ag-about" aria-label="What it's for" placeholder="What it's for" maxLength={200} defaultValue={a.about || ''} onKeyDown={enter}
          onBlur={(e) => { const about = e.target.value.trim(); if (about !== (a.about || '')) agents.agents.update(a.id, { about }) }} />
        <span className="tagname"><OrgDot org={o} />{o?.name}{a.paused ? ' · Paused: it does nothing until you resume it' : ' · It only sees this organisation'}</span>
      </section>

      <div className="row q-bar"><div className="seg q-view" role="group" aria-label="View">
        <button type="button" aria-pressed={view === 'tabs'} onClick={() => setView('tabs')}>Tabs</button>
        <button type="button" aria-pressed={view === 'side'} onClick={() => setView('side')}>Side by side</button>
      </div></div>

      {view === 'tabs' ? <>
        <div className="q-tabs" role="group" aria-label="Modes">
          {modes.map((m) => <button key={m.id} type="button" aria-pressed={m.id === cur?.id} onClick={() => setSel(m.id)}><Meter level={m.level} />{m.title}</button>)}
          <button type="button" className="q-new" onClick={addMode}>+ New mode</button>
        </div>
        {cur ? <Mode key={cur.id} {...props(cur)} /> : <div className="card"><p className="empty">No modes yet. Add one to give this agent something to do.</p></div>}
      </> : (
        <div className="q-cols">
          {modes.map((m) => <ModeColumn key={m.id} {...props(m)} />)}
          <button type="button" className="q-new" onClick={addMode}>+ New mode</button>
        </div>
      )}
    </div>
  )
}

function RunMode({ m, a, agents, className = 'btn primary', label }) {
  const [busy, setBusy] = useState(false)
  const going = (agents.runs || []).find((r) => r.mode_id === m.id && ['queued', 'running'].includes(r.status))
  if (going) return <button type="button" className={className.replace('primary', 'ghost')} aria-label={`Stop ${m.title}`} onClick={() => agents.close(going, 'Stopped')}>Stop</button>
  return <button type="button" className={className} disabled={busy || a.paused || !agents.setup?.ready} title={a.paused ? 'Resume the agent first' : undefined} aria-label={`Run in ${m.title}`}
    onClick={async () => { setBusy(true); await agents.start(m, a.title); setBusy(false) }}>{label || `Run in ${m.title}`}</button>
}

function Tools({ m, save }) {
  const tools = m.tools || {}
  return (
    <div>
      {TOOLS.map((t) => (
        <div key={t.id} className="kv ag-kv"><span>{t.label}</span>
          <select className="input sm" aria-label={`${t.label} in ${m.title}`} value={tools[t.id] || ''} onChange={(e) => { const next = { ...tools }; if (e.target.value) next[t.id] = e.target.value; else delete next[t.id]; save({ tools: next }) }}>
            {t.options.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </div>
      ))}
    </div>
  )
}

// A read only mode with something that can change turned on would quietly not use it, so say so.
const idle = (m) => m.level === 'read' && Object.values(m.tools || {}).some((v) => v === 'change' || v === 'draft')

function Limit({ m, k, max, label, save }) {
  return <input key={m[k]} className="input sm" type="number" min="1" max={max} aria-label={`${label} in ${m.title}`} defaultValue={m[k]} onKeyDown={enter}
    onBlur={(e) => { const v = Math.round(+e.target.value); if (!(v >= 1 && v <= max)) e.target.value = m[k]; else if (v !== m[k]) save({ [k]: v }) }} />
}
function Rest({ m, modes, save }) {
  return <>
    <div className="kv ag-kv"><span>Most steps in a run</span><Limit m={m} k="max_steps" max={40} label="Most steps" save={save} /></div>
    <div className="kv ag-kv"><span>Most pence in a run</span><Limit m={m} k="max_pence" max={500} label="Most pence" save={save} /></div>
    <div className="kv ag-kv"><span>Can ask to change to</span>
      <select className="input sm" aria-label={`${m.title} can ask to change to`} value={m.next_id || ''} onChange={(e) => save({ next_id: e.target.value || null })}>
        <option value="">Nothing</option>{modes.filter((x) => x.id !== m.id).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
      </select>
    </div>
  </>
}
function Instructions({ m, save }) {
  return <label className="field"><span>Instructions</span>
    <textarea key={m.instructions} className="input ag-text" maxLength={5000} defaultValue={m.instructions || ''} placeholder="What should it do in this mode?"
      onBlur={(e) => { const v = e.target.value.trim(); if (v !== (m.instructions || '')) save({ instructions: v }) }} /></label>
}
function ModeName({ m, save }) {
  return <input key={m.title} className="input ag-name" aria-label="Mode name" maxLength={40} defaultValue={m.title} onKeyDown={enter}
    onBlur={(e) => { const title = e.target.value.trim(); if (!title) e.target.value = m.title; else if (title !== m.title) save({ title }) }} />
}

function Mode({ m, a, agents, modes, save, onDelete }) {
  const { notify } = useApp()
  return (
    <div className="cols">
      <section className="card stack" aria-label={m.title}>
        <div className="row between"><ModeName m={m} save={save} /><RunMode m={m} a={a} agents={agents} /></div>
        <Instructions m={m} save={save} />
        <div><h2>What it can use</h2><Tools m={m} save={save} />{idle(m) && <p className="note">This mode is Read only, so it can look but won't change or draft anything.</p>}</div>
      </section>
      <div className="stack ag-side">
        <section className="card" aria-label="How far it can go alone">
          <h2>How far it can go alone</h2>
          <div className="ag-levels">
            {LEVELS.map((l) => <button key={l.id} type="button" className="ag-lv" aria-pressed={l.id === m.level} onClick={() => save({ level: l.id })}><Meter level={l.id} /><span><b>{l.label}</b><small>{l.text}</small></span></button>)}
          </div>
          {m.level === 'alone' && <p className="notice" style={{ margin: '12px 0 0' }}>This mode changes things without asking you first. Its limits still stop it, and email drafts always wait for you.</p>}
        </section>
        <section className="card" aria-label="How it runs">
          <h2>How it runs</h2>
          <Rest m={m} modes={modes} save={save} />
          <p className="note">If it fails, hits a limit or wants to change mode, it stops and lands in your inbox.</p>
          <p className="note">It remembers what it's told you and what you've said no to for 60 days, so it only brings you what's new.</p>
          <div className="row wrap"><button type="button" className="q-done" onClick={async () => { if (window.confirm(`Make ${m.title} forget what it's told you? Its next run starts fresh.`)) { await save({ forget_before: new Date().toISOString() }); notify('Forgotten') } }}>Start fresh</button>
            <button type="button" className="q-done" onClick={onDelete}>Delete this mode</button></div>
        </section>
      </div>
    </div>
  )
}

function ModeColumn({ m, a, agents, modes, save }) {
  return (
    <section className="q-col ag-col" aria-label={m.title}>
      <div className="row"><ModeName m={m} save={save} /><RunMode m={m} a={a} agents={agents} className="btn ghost sm" label="Run" /></div>
      <label className="row ag-lvl"><Meter level={m.level} /><select className="input sm" aria-label={`How far ${m.title} can go alone`} value={m.level} onChange={(e) => save({ level: e.target.value })}>{LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</select></label>
      <p className="note" style={{ margin: 0 }}>{idle(m) ? 'Read only, so it won\'t change or draft anything' : levelOf(m.level).text}</p>
      <Instructions m={m} save={save} />
      <Tools m={m} save={save} />
      <div><Rest m={m} modes={modes} save={save} /></div>
    </section>
  )
}
