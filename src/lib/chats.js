import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'
import { useAgentNews } from './agents.js'
import { useApp } from '../App.jsx'

// Whether chats are set up in Vercel, asked once for each visit. Null if it couldn't be checked, so it's asked again next time.
let asked = null
const setup = () => (asked ||= api.chatSetup().catch(() => { asked = null; return null }))
const GIVE_UP = 5 * 60000 // as in ask_inbox_chat() in the chats SQL

// Claude chats on inbox rows. A row with a chat is a chat; api/chat.js writes Claude's replies.
export function useChats() {
  const { notify } = useApp()
  const [state, setState] = useState(undefined) // undefined = still asking, null = couldn't ask
  const [list, setList] = useState(undefined) // null = the chats SQL hasn't been run yet
  const [sending, setSending] = useState({}) // by row: { pending, error, unsent }

  const reload = useCallback(() => api.listChats().then(setList).catch(() => setList((l) => l || [])), [])
  useEffect(() => { reload(); setup().then(setState) }, [reload])
  useAgentNews(reload)
  useEffect(() => {
    const seen = () => { if (!document.hidden) reload() }
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  }, [reload])

  const of = (row) => (row && list?.find((c) => c.inbox_id === row.id)) || null
  const late = (c) => c.status === 'replying' && Date.now() - new Date(c.asked_at) > GIVE_UP
  const replying = (c) => !!c && (sending[c.inbox_id]?.pending != null || (c.status === 'replying' && !late(c)))
  // Replies come back to whoever asked. Anything asked before this page opened, or on another device, is checked for.
  const waiting = !!list?.some(replying)
  useEffect(() => { if (!waiting) return; const t = setInterval(reload, 4000); return () => clearInterval(t) }, [waiting, reload])

  const put = (c) => setList((l) => [...(l || []).filter((x) => x.inbox_id !== c.inbox_id), c])
  const mark = (id, patch) => setSending((s) => ({ ...s, [id]: { ...s[id], ...patch } }))

  return {
    // Why a chat can't be started yet, or ''. Nothing while it's still being checked.
    blocked: list === undefined || state === undefined ? '' : list === null ? 'sql' : !state ? 'offline' : !state.allowed ? 'email' : !state.ready ? 'key' : '',
    usable: !!list && !!state?.ready, any: !!list?.length, of, replying, reload,
    problem: (c) => sending[c.inbox_id]?.error || (c.status === 'failed' ? c.problem : late(c) ? 'Claude didn\'t answer in time. Try again.' : ''),
    sending: (id) => sending[id] || {},
    sent: (id) => mark(id, { unsent: '' }), // the words have been dealt with. Any error stays up
    // Puts a chat on a row. True if it worked.
    async start(id) { try { put(await api.startChat(id)); return true } catch (e) { notify(e.message); return false } },
    // Sends a message, or with none tries the last one again. What couldn't be sent is kept in `unsent`.
    async ask(id, message = '') {
      mark(id, { pending: message, error: '', unsent: '' })
      let error = ''
      try { await api.askChat(id, message) } catch (e) { error = e.message }
      await reload()
      mark(id, { pending: null, error, unsent: error ? message : '' })
    },
    read(c) { put({ ...c, unread: false }); api.readChat(c.inbox_id).catch(() => {}) },
  }
}
