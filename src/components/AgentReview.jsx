import { useEffect, useRef, useState } from 'react'
import { useApp } from '../App.jsx'
import { headline, levelOf, nameOf, needsYou, onlyDrafts } from '../lib/agentModes.js'
import ProcessTag from './ProcessTag.jsx'
import { RunPill } from './AgentParts.jsx'

const DONE = { done: 'Made', missed: 'Couldn\'t be made: it had changed or gone', no: 'Not made' }
const mailto = (d) => `mailto:${/^\S+@\S+\.\S+$/.test(d.to || '') ? encodeURIComponent(d.to) : ''}?subject=${encodeURIComponent(d.subject || '')}&body=${encodeURIComponent((d.body || '').replace(/\r?\n/g, '\r\n'))}`

// One run: what the agent found, what it wants to do, and your answer. Also opens finished runs from Activity.
export default function AgentReview({ run, agents, step, onClose }) {
  const { notify } = useApp()
  const left = run.actions.map((a, i) => i).filter((i) => !run.actions[i].state)
  // Suggestions start unticked, as you pick the ones you want. Anything it got ready starts ticked.
  const [picks, setPicks] = useState(() => (run.mode.level === 'suggest' ? left.filter((i) => run.actions[i].kind === 'email') : left))
  const [open, setOpen] = useState(() => run.actions.findIndex((a) => a.kind === 'email'))
  const [note, setNote] = useState(null) // null = not asking for changes
  const [busy, setBusy] = useState(false)
  const box = useRef(null)
  const live = needsYou(run), drafts = onlyDrafts(run), n = picks.length

  useEffect(() => {
    const before = document.activeElement, key = (e) => e.key === 'Escape' && onClose()
    box.current?.focus()
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('keydown', key); before?.focus?.({ preventScroll: true }) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const go = async (job) => { setBusy(true); const ok = await job(); setBusy(false); if (ok) onClose() }
  const toggle = (i) => setPicks(picks.includes(i) ? picks.filter((x) => x !== i) : [...picks, i])
  const accept = () => go(() => agents.accept(run, picks, drafts || !n ? 'Marked as dealt with' : `Done: ${n} ${n === 1 ? 'change' : 'changes'} approved`))
  const copy = async (d) => { try { await navigator.clipboard.writeText(`${d.subject}\n\n${d.body}`); notify('Copied') } catch { notify('Couldn\'t copy. Select the words instead.') } }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal ag-review" role="dialog" aria-modal="true" aria-labelledby="ag-title" ref={box} tabIndex={-1}>
        <div className="row between ag-top">
          <div><h2 id="ag-title">{live ? headline(run) : nameOf(run)}</h2><p className="sub">{nameOf(run)} · {levelOf(run.mode.level).label}</p></div>
          <button type="button" className="x" aria-label="Close" onClick={onClose}>×</button>
        </div>
        {step && <ProcessTag step={step} />}
        {!live && <RunPill run={run} />}
        {run.note && <p className="notice" style={{ margin: 0 }}>You asked: {run.note}</p>}
        {run.summary && <p className="ag-sum">{run.summary}</p>}

        {run.actions.length > 0 && (
          <div>
            {run.actions.map((a, i) => (
              <div key={i} className="ag-act">
                <div className="row">
                  {live && !a.state && !drafts && <label className="s-check"><input type="checkbox" checked={picks.includes(i)} onChange={() => toggle(i)} aria-label={a.label} /></label>}
                  <div className="t"><b>{a.label}</b><small>{a.detail}</small>{a.state && a.kind !== 'email' && <small className="ag-state">{DONE[a.state]}</small>}</div>
                  {a.kind === 'email' && <button type="button" className="btn ghost sm" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>{open === i ? 'Hide' : 'Read'}</button>}
                </div>
                {a.kind === 'email' && open === i && (
                  <div className="ag-draft">
                    <p><b>{a.data.subject}</b></p><p>{a.data.body}</p>
                    <div className="row wrap"><a className="btn primary sm" href={mailto(a.data)}>Open in email</a><button type="button" className="btn ghost sm" onClick={() => copy(a.data)}>Copy</button></div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        {live && run.actions.some((a) => a.kind === 'email') && <p className="note" style={{ margin: 0 }}>Endometer can't send email yet. Open each draft in your email app, add who it's for, and send it from there.</p>}

        {(run.log.length > 0 || run.steps > 0) && (
          <details className="ag-log"><summary>What it did</summary>
            {run.log.map((l, i) => <div key={i} className="kv"><span>{l.title}</span><span>{l.note}</span></div>)}
            <div className="kv"><span>Steps</span><span>{run.steps} of {run.mode.max_steps}</span></div>
            <div className="kv"><span>Cost</span><span>about {Math.max(run.pence > 0 ? 1 : 0, Math.round(run.pence))}p of {run.mode.max_pence}p</span></div>
          </details>
        )}

        {live && note === null && (
          <div className="row wrap">
            {run.wants_id ? <button type="button" className="btn primary" disabled={busy} onClick={() => go(() => agents.again(run, null, true))}>Allow</button>
              : left.length > 0 ? <button type="button" className="btn primary" disabled={busy || !n} onClick={accept}>{drafts ? 'I\'ve dealt with these' : n ? `Make ${n} ${n === 1 ? 'change' : 'changes'}` : 'Tick the ones you want'}</button>
                : run.status === 'waiting' && <button type="button" className="btn primary" disabled={busy} onClick={accept}>Got it</button>}
            {run.status !== 'waiting' && <button type="button" className={`btn ${left.length ? 'ghost' : 'primary'}`} disabled={busy} onClick={() => go(() => agents.again(run))}>{run.status === 'limit' ? 'Keep going' : 'Try again'}</button>}
            {run.status === 'waiting' && !run.wants_id && <button type="button" className="btn ghost" disabled={busy} onClick={() => setNote('')}>Ask for changes</button>}
            {(run.wants_id || left.length > 0 || run.status !== 'waiting') && <button type="button" className="btn ghost push" disabled={busy}
              onClick={() => go(() => agents.close(run, step ? 'This step is yours to do now' : 'Closed, with nothing changed'))}>{step ? 'I\'ll do it myself' : run.wants_id ? 'Not now' : left.length ? 'None of these' : 'Leave it'}</button>}
          </div>
        )}
        {live && note !== null && (
          <form className="stack" onSubmit={(e) => { e.preventDefault(); go(() => agents.again(run, note.trim())) }}>
            <label className="field"><span>What should it do differently?</span><textarea className="input" autoFocus required maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Leave out the van, and be friendlier" /></label>
            <div className="row"><button className="btn primary" disabled={busy || !note.trim()}>Send</button><button type="button" className="btn ghost" onClick={() => setNote(null)}>Cancel</button></div>
          </form>
        )}
      </div>
    </div>
  )
}
