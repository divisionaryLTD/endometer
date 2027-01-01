import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useList } from '../lib/useList.js'
import { useQueues } from '../lib/useQueues.js'
import { useProjects } from '../lib/useProjects.js'
import { useProcesses } from '../lib/useProcesses.js'
import { useAgentNews, useAgents } from '../lib/agents.js'
import { useChats } from '../lib/chats.js'
import { useMessages } from '../lib/messages.js'
import { useInboxPrefs } from '../lib/inboxPrefs.js'
import { InsightPanel, InsightTitle } from '../components/Insights.jsx'
import InboxQueues from '../components/InboxQueues.jsx'
import { InboxSettings } from '../components/InboxOptions.jsx'
import { IconSliders } from '../components/Icons.jsx'

export default function Inbox() {
  const inbox = useList('inbox')
  const queues = useQueues()
  const items = useList('items')
  const projects = useProjects(items, inbox)
  const processes = useProcesses(items, inbox, queues)
  const agents = useAgents()
  const chats = useChats()
  const messages = useMessages()
  const prefs = useInboxPrefs()
  useAgentNews(processes.reload) // reloads the inbox too
  // Leaves out steps an agent is busy with: they only show if it needs you.
  const inboxNow = { ...inbox, rows: inbox.rows?.filter((r) => !agents.working(r)) }
  const [why, setWhy] = useState(false)
  const [settings, setSettings] = useState(false)
  const [focusAdd, setFocusAdd] = useState(0) // goes up each time + Add to inbox is pressed
  const [show, setShow] = useState(null)
  const navigate = useNavigate()
  const openInDash = useCallback((see) => (id) => navigate(`/?see=${see}&open=${id}`), [navigate])

  // Opened from the dashboard: ?add=1 is ready to type in, and ?queue= opens at that queue. ?chat= opens a chat, from its notification.
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    const queue = params.get('queue'), add = params.get('add'), chat = params.get('chat')
    if (!queue && !add && !chat) return
    if (chat) setShow({ chat })
    if (queue) setShow({ id: queue })
    if (add) setFocusAdd((n) => n + 1)
    setParams({}, { replace: true })
  }, [params]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="page">
      <div className="top">
        <div><InsightTitle id="inbox" open={why} onToggle={() => setWhy(!why)}>Inbox</InsightTitle><p className="sub">Where things land, and the queues you sort them into</p></div>
        <div className="row">
          <button className="btn ghost in-set phone" type="button" aria-label="Inbox settings" aria-haspopup="dialog" onClick={() => setSettings(true)}><IconSliders /></button>
          <button className="btn primary" type="button" onClick={() => setFocusAdd((n) => n + 1)}>+ Add to inbox</button>
        </div>
      </div>
      {why && <InsightPanel id="inbox" title="Inbox" onClose={() => setWhy(false)} />}
      <div className="beta">
        <span className="beta-tag">Beta</span>
        <div className="seg" role="group" aria-label="Where new Claude chats happen">
          <button type="button" aria-pressed={prefs.engine === 'own'} onClick={() => prefs.set({ engine: 'own' })} aria-label="Chat in Endometer"><span>Chat in </span>Endometer</button>
          <button type="button" aria-pressed={prefs.engine === 'claude'} onClick={() => prefs.set({ engine: 'claude' })} aria-label="Chat in Claude"><span>Chat in </span>Claude</button>
          <button type="button" aria-pressed={prefs.engine === 'app'} onClick={() => prefs.set({ engine: 'app' })} aria-label="Chat in Claude app"><span>Chat in </span>Claude app</button>
        </div>
        <p>{{ own: 'New chats happen right here, and use your API credit.', claude: 'New chats open in a Claude window, and use your Claude plan.', app: 'New chats open in the Claude app for you to send, and use your Claude plan.' }[prefs.engine]}</p>
      </div>
      <InboxQueues list={inboxNow} queues={queues} projects={projects} processes={processes} agents={agents} chats={chats} messages={messages} onSettings={() => setSettings(true)} focusAdd={focusAdd} show={show}
        onOpenProject={openInDash('projects')} onOpenProcess={openInDash('processes')} />
      {settings && <InboxSettings onClose={() => setSettings(false)} />}
    </div>
  )
}
