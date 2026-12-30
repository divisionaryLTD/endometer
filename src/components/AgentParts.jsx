import { LEVELS } from '../lib/agentModes.js'
import { SectionIcons } from './Icons.jsx'

export const AgentIcon = SectionIcons.agents

// Four bars, filled up to how far a mode can go alone.
export function Meter({ level }) {
  const at = LEVELS.findIndex((l) => l.id === level)
  return <span className="ag-m" aria-hidden="true">{LEVELS.map((l, i) => <i key={l.id} className={i <= at ? 'on' : ''} />)}</span>
}

const STATES = {
  queued: ['progress', 'Starting'], running: ['progress', 'Running'], waiting: ['warning', 'Needs you'], limit: ['warning', 'Stopped at limit'],
  failed: ['issue', 'Failed'], done: ['planned', 'Done'], closed: ['hold', 'Closed'],
}
export function RunPill({ run }) {
  const [look, label] = STATES[run.status]
  return <span className={`s-pill ag-pill ${look}`}>{label}</span>
}

// Shown wherever agents would do nothing yet, with what to do about it.
export function NotReady({ agents }) {
  if (agents.error) return <p className="notice" style={{ margin: 0 }}>{agents.error}</p>
  if (agents.setup === undefined || agents.setup?.ready) return null
  return <p className="notice" style={{ margin: 0 }}>{!agents.setup ? 'Couldn\'t check whether agents are set up. Reload the page to try again.'
    : agents.setup.allowed ? <>Agents can't run yet: add <b>ANTHROPIC_API_KEY</b> in Vercel, then redeploy. You can set them up here first. The steps are in docs/agents.md.</>
      : <>Agents can't run yet: add <b>ANTHROPIC_API_KEY</b> and your sign-in email as <b>AGENT_ALLOWED_EMAILS</b> in Vercel, then redeploy. You can set them up here first. The steps are in docs/agents.md.</>}</p>
}
