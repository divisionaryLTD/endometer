import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useList } from '../lib/useList.js'
import { useQueues } from '../lib/useQueues.js'
import { useProjects } from '../lib/useProjects.js'
import { useProcesses } from '../lib/useProcesses.js'
import { useAgentNews, useAgents } from '../lib/agents.js'
import { InsightPanel, InsightTitle } from '../components/Insights.jsx'
import InboxQueues from '../components/InboxQueues.jsx'

export default function Inbox() {
  const inbox = useList('inbox')
  const queues = useQueues()
  const items = useList('items')
  const projects = useProjects(items, inbox)
  const processes = useProcesses(items, inbox, queues)
  const agents = useAgents()
  useAgentNews(processes.reload) // reloads the inbox too
  // Leaves out steps an agent is busy with: they only show if it needs you.
  const inboxNow = { ...inbox, rows: inbox.rows?.filter((r) => !agents.working(r)) }
  const [why, setWhy] = useState(false)
  const [focusAdd, setFocusAdd] = useState(0) // goes up each time + Add to inbox is pressed
  const [show, setShow] = useState(null)
  const navigate = useNavigate()
  const openInDash = useCallback((see) => (id) => navigate(`/?see=${see}&open=${id}`), [navigate])

  // Opened from the dashboard: ?add=1 is ready to type in, and ?queue= opens at that queue.
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    const queue = params.get('queue'), add = params.get('add')
    if (!queue && !add) return
    if (queue) setShow({ id: queue })
    if (add) setFocusAdd((n) => n + 1)
    setParams({}, { replace: true })
  }, [params]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="page">
      <div className="top">
        <div><InsightTitle id="inbox" open={why} onToggle={() => setWhy(!why)}>Inbox</InsightTitle><p className="sub">Where things land, and the queues you sort them into</p></div>
        <button className="btn primary" type="button" onClick={() => setFocusAdd((n) => n + 1)}>+ Add to inbox</button>
      </div>
      {why && <InsightPanel id="inbox" title="Inbox" onClose={() => setWhy(false)} />}
      <InboxQueues list={inboxNow} queues={queues} projects={projects} processes={processes} agents={agents} focusAdd={focusAdd} show={show}
        onOpenProject={openInDash('projects')} onOpenProcess={openInDash('processes')} />
    </div>
  )
}
