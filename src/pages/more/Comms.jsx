import { useCallback } from 'react'
import { useAgentNews } from '../../lib/agents.js'
import { useList } from '../../lib/useList.js'
import { useQueues } from '../../lib/useQueues.js'
import CommsList from '../../components/Comms.jsx'
import PageHead from '../../components/Insights.jsx'

export default function Comms() {
  const inbox = useList('inbox')
  const queues = useQueues()
  useAgentNews(useCallback(() => { inbox.reload() }, [inbox.reload])) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="page">
      <PageHead id="comms" title="Comms" sub="Your email, texts and chats in one place" />
      <CommsList inbox={inbox} queues={queues} />
    </div>
  )
}
