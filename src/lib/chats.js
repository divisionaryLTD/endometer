import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'
import { useAgentNews } from './agents.js'
import { appMessage, openClaudeApp, reopenInApp } from './claudeApp.js'
import { claudeWindow, onPhone } from './claudeWindow.js'
import { useInboxPrefs } from './inboxPrefs.js'
import { useApp } from '../App.jsx'

// Whether chats are set up in Vercel, asked once for each visit. Null if it couldn't be checked, so it's asked again next time.
let asked = null
const setup = () => (asked ||= api.chatSetup().catch(() => { asked = null; return null }))
let askedClaude = null
const claudeSetup = () => (askedClaude ||= api.claudeSetup().catch(() => { askedClaude = null; return null }))
const GIVE_UP = 5 * 60000 // as in ask_inbox_chat() in the chats SQL

// Claude chats on inbox rows. A row with a chat is a chat. In Endometer, api/chat.js writes Claude's replies. One marked in_claude opens
// on claude.ai instead, and all that's kept is its link: see api/claude-inbox.js, or claudeApp.js for ones in the Claude app. The beta switch says which kind a new one is.
export function useChats() {
  const { notify, orgById } = useApp()
  const { engine, chats: place } = useInboxPrefs()
  const [claude, setClaude] = useState(undefined) // the same as `state`, for chats in Claude itself
  const [state, setState] = useState(undefined) // undefined = still asking, null = couldn't ask
  const [list, setList] = useState(undefined) // null = the chats SQL hasn't been run yet
  const [sending, setSending] = useState({}) // by row: { pending, error, unsent, live }. live is the reply so far: { text, note }

  const reload = useCallback(() => api.listChats().then(setList).catch(() => setList((l) => l || [])), [])
  useEffect(() => { reload(); setup().then(setState); claudeSetup().then(setClaude) }, [reload])
  useAgentNews(reload)
  useEffect(() => {
    const seen = () => { if (!document.hidden) reload() }
    document.addEventListener('visibilitychange', seen); addEventListener('focus', seen) // focus is for coming back from the Claude app
    return () => { document.removeEventListener('visibilitychange', seen); removeEventListener('focus', seen) }
  }, [reload])

  const of = (row) => (row && list?.find((c) => c.inbox_id === row.id)) || null
  const late = (c) => c.status === 'replying' && Date.now() - new Date(c.asked_at) > GIVE_UP
  const replying = (c) => !!c && (sending[c.inbox_id]?.pending != null || (c.status === 'replying' && !late(c)))
  // Replies come back to whoever asked. Anything asked before this page opened, or on another device, is checked for.
  // So is a new one in the Claude app, for its first few minutes, as Claude saves its link.
  const unlinked = (c) => !!c?.in_claude && !c.url
  const waiting = !!list?.some((c) => replying(c) || (unlinked(c) && Date.now() - new Date(c.created_at) < GIVE_UP))
  useEffect(() => { if (!waiting) return; const t = setInterval(reload, 4000); return () => clearInterval(t) }, [waiting, reload])

  // Claude saves summaries of chats in its app whenever it likes, so look now and then.
  const outside = !!list?.some((c) => c.in_claude && c.url)
  useEffect(() => { if (!outside) return; const t = setInterval(() => { if (!document.hidden) reload() }, 20000); return () => clearInterval(t) }, [outside, reload])

  const put = (c) => setList((l) => [...(l || []).filter((x) => x.inbox_id !== c.inbox_id), c])
  const mark = (id, patch) => setSending((s) => ({ ...s, [id]: { ...s[id], ...patch } }))

  return {
    // Why a chat can't be started yet, or ''. Nothing while it's still being checked.
    blocked: engine === 'app' ? (list === null ? 'sql' : '') : engine === 'claude'
      ? (list === undefined || claude === undefined ? '' : list === null ? 'sql' : !claude ? 'offline' : !claude.allowed ? 'email' : !claude.ready ? 'task' : '')
      : list === undefined || state === undefined ? '' : list === null ? 'sql' : !state ? 'offline' : !state.allowed ? 'email' : !state.ready ? 'key' : '',
    engine, usable: !!list && (engine === 'app' || !!(engine === 'claude' ? claude : state)?.ready), claudeReady: !!list && (engine === 'app' || !!claude?.ready), unlinked, any: !!list?.length, of, replying, reload,
    problem: (c) => sending[c.inbox_id]?.error || (c.status === 'failed' ? c.problem : late(c) ? 'Claude didn\'t answer in time. Try again.' : ''),
    sending: (id) => sending[id] || {},
    sent: (id) => mark(id, { unsent: null }), // the words have been dealt with. Any error stays up
    // Puts a chat on a row. True if it worked.
    async start(id) { try { put(await api.startChat(id)); return true } catch (e) { notify(e.message); return false } },
    // Sends a message and any files, or with none tries the last one again. What couldn't be sent is kept in `unsent`.
    async ask(id, message = '', files = []) {
      mark(id, { pending: message, files, error: '', unsent: null, live: null })
      const so = { text: '', note: '' }
      let error = '', timer = null
      const show = () => { timer = null; mark(id, { live: { ...so } }) }
      try {
        const sent = []
        for (const f of files) { so.note = `Attaching ${f.name}`; show(); sent.push(await api.addChatFile(id, f)) }
        await api.askChat(id, message, sent, (x) => { if (x.text) so.text += x.text; if (x.note) so.note = x.note; else if (x.text) so.note = ''; timer ||= setTimeout(show, 60) })
      } catch (e) { error = e.message }
      clearTimeout(timer)
      await reload()
      mark(id, { pending: null, files: null, error, unsent: error ? { message, files } : null, live: error ? null : { ...so, note: '', over: true } })
    },
    landed: (id) => setSending((s) => (s[id]?.live?.over ? { ...s, [id]: { ...s[id], live: null } } : s)), // the saved reply is on the page now
    stop(id) { mark(id, { stopping: true }); api.stopChat(id).catch((e) => notify(e.message)).finally(() => setTimeout(() => mark(id, { stopping: false }), 4000)) },

    // Opens a row's chat in a Claude window, starting one if it has none. Call it straight from a press. `make` adds the row first, where there isn't one yet.
    // `anew` swaps the chat it has for a new one. True if there's a chat at the end of it.
    async inClaude(row, message = '', make, anew) {
      const url = of(row)?.url, key = row?.id || 'new'
      if (url && !anew && engine === 'app') { reopenInApp(url); return true }
      if (url && !anew) { if (!claudeWindow(key, place, url)) notify('Your browser blocked the window. Allow pop-ups for Endometer, then try again.'); return true }
      const phone = onPhone(), w = phone ? null : claudeWindow(key, place, '', anew)
      try {
        const r = row || (await make())
        w?.keep?.(r.id)
        const got = await api.startInClaude(r.id, message, anew ? url : undefined)
        if (w) w.go(got.url)
        // Phones only open a window straight from a press, so it takes one more.
        else notify(phone ? 'Your chat is ready' : 'Your chat has started, but the browser blocked its window', null, { label: 'Open in Claude', run: () => window.open(got.url, '_blank') })
        await reload()
        return r
      } catch (e) { w?.close(); notify(e.message); return false }
    },
    // Opens the Claude app with a message for you to send. Claude then saves the chat's link on the row, so until then nothing here changes.
    // `make` adds the row first, where there isn't one yet. That one waits as a chat with no link, and pressing it tries again. True if it worked.
    async inApp(row, message, make) {
      try {
        const r = row || (await make())
        if (!row) { await api.startChat(r.id); await api.waitForApp(r.id) }
        const c = of(r), said = c && !c.in_claude ? await api.listChatMessages(r.id) : []
        const about = c?.in_claude || !row ? r.note || r.title : [r.title, r.note, r.due && `When: ${r.due}`].filter(Boolean).join('\n\n')
        openClaudeApp(appMessage({ row: r, org: orgById(r.org_id)?.name, message: message || about, said, link: await api.appLink() }))
        notify('Press send in Claude to start the chat')
        await reload()
        return r
      } catch (e) { notify(e.message); return false }
    },
    read(c) { put({ ...c, unread: false }); api.readChat(c.inbox_id).catch(() => {}) },
  }
}
