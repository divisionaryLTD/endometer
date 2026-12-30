import { useCallback, useMemo } from 'react'
import { api } from './api.js'
import { nudgeAgents } from './agents.js'
import { useList } from './useList.js'
import { INBOX } from './useQueues.js'
import { useApp } from '../App.jsx'

// Processes are items with the type "process": blueprints made of steps. Running one makes a numbered run, and its steps
// land in the inbox or a queue one at a time. Finishing a step brings in the next (the database does that part).
// `items`, `inbox` and `queues` are the page's own, so everything on the page stays in step.
export function useProcesses(items, inbox, queues) {
  const { notify } = useApp()
  const steps = useList('process_steps')
  const runs = useList('process_runs')
  const all = useMemo(() => (items.rows || []).filter((i) => i.type === 'process').sort((a, b) => a.title.localeCompare(b.title)), [items.rows])
  const byId = useCallback((id) => (id && all.find((p) => p.id === id)) || null, [all])
  const stepsOf = (id) => (steps.rows || []).filter((s) => s.process_id === id).sort((a, b) => a.position - b.position)
  const runsOf = (id) => (runs.rows || []).filter((r) => r.process_id === id).sort((a, b) => b.number - a.number)
  const openStep = (run) => (inbox.rows || []).find((r) => r.run_id === run.id && !r.done)
  const queueName = (step) => [INBOX, ...queues.queues].find((q) => q.id === queues.find(step))?.name

  // What an inbox row is a step of: { run, process, n, total }, or null for an ordinary task.
  const stepInfo = (row) => {
    const run = row.run_id && (runs.rows || []).find((r) => r.id === row.run_id), process = run && byId(run.process_id)
    return process ? { run, process, n: row.step_no, total: run.steps.length, name: `${process.title} #${run.number}` } : null
  }

  // The step that's just arrived might be an agent's, so let them know.
  const refresh = () => Promise.all([inbox.reload(), runs.reload()]).then(nudgeAgents)
  const reload = useCallback(() => Promise.all([inbox.reload(), runs.reload()]), [inbox.reload, runs.reload]) // eslint-disable-line react-hooks/exhaustive-deps
  const attempt = async (job) => { try { return await job() } catch (e) { notify(e.message); return null } }

  const start = (p) => attempt(async () => {
    const run = await api.startProcess(p.id)
    await refresh()
    notify(run.steps[0].mode_id ? `${p.title} #${run.number} started. An agent has step 1.` : `${p.title} #${run.number} started. Step 1 is in ${queueName(run.steps[0])}.`)
    return run
  })
  const resume = (run) => attempt(async () => { await api.resumeRun(run.id); await refresh() })
  const stop = (run) => attempt(async () => {
    await api.stopRun(run.id)
    await refresh()
    notify(`${byId(run.process_id)?.title} #${run.number} stopped`, () => resume(run))
  })

  const putBack = async (row) => { await inbox.update(row.id, { done: false }); await refresh() }
  async function finish(row) {
    const { run, n, total, name } = stepInfo(row)
    if (!(await inbox.update(row.id, { done: true }))) return
    const current = run.status === 'running' && n === run.step
    notify(!current ? 'Marked as done' : n < total ? run.steps[n].mode_id ? `Next: ${run.steps[n].title}, by an agent` : `Next: ${run.steps[n].title}, in ${queueName(run.steps[n])}` : `${name} is finished`, () => putBack(row))
    await refresh()
  }

  // Resolves to the new process, or null if it couldn't be added.
  const create = (title, org_id) => items.add({ title, org_id, type: 'process', status: 'backlog' }).catch(() => null)
  async function remove(p) {
    if (!window.confirm(`Delete ${p.title}? Its steps and runs go too. Any step already in a queue stays there as an ordinary task.`)) return false
    if (!(await items.remove(p.id))) return false
    await Promise.all([refresh(), steps.reload()])
    return true
  }

  return { error: steps.error || runs.error, loaded: !!(steps.rows && runs.rows), all, byId, steps, stepsOf, runsOf, openStep, queueName, stepInfo, reload, start, stop, resume, finish, putBack, create, remove }
}
