import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { useAgentNews } from './agents.js'
import { useApp } from '../App.jsx'

// Whether texts and email are set up in Vercel, asked once for each visit. Null if it couldn't be checked, so it's asked again next time.
let asked = null
const setup = () => (asked ||= api.messageSetup().catch(() => { asked = null; return null }))

// A number typed any usual way, as +44…, or '' if it isn't one. The same rules are in api/_messages.js.
export function phoneOf(raw) {
  const d = String(raw || '').replace(/\(0\)/g, '').replace(/[^\d+]/g, '')
  const n = d.startsWith('+') ? d : d.startsWith('00') ? `+${d.slice(2)}` : d.startsWith('0') ? `+44${d.slice(1)}` : d ? `+${d}` : ''
  return /^\+[1-9]\d{7,14}$/.test(n) ? n : ''
}
export const emailOf = (raw) => { const e = String(raw || '').trim().toLowerCase(); return /^[^@\s<>,;"]+@[^@\s<>,;"]+\.[^@\s<>,;"]+$/.test(e) ? e : '' }
export const showPhone = (p) => (p?.startsWith('+447') && p.length === 13 ? `0${p.slice(3, 7)} ${p.slice(7, 10)} ${p.slice(10)}` : p?.startsWith('+44') ? `0${p.slice(3)}` : p || '')

// How many texts a message is charged as. Anything outside the basic alphabet, like an emoji, makes each one hold less.
const BASIC = /^[\n\r @£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[\]~|€]*$/
export function textsIn(s) {
  const basic = BASIC.test(s), n = basic ? s.length + (s.match(/[\^{}\\[\]~|€]/g) || []).length : s.length
  const [one, each] = basic ? [160, 153] : [70, 67]
  return n <= one ? 1 : Math.ceil(n / each)
}

// Conversations with people on inbox rows, by text and email. api/message.js sends, and api/message-in.js brings replies back.
export function useMessages() {
  const { notify } = useApp()
  const [state, setState] = useState(undefined) // undefined = still asking, null = couldn't ask
  const [list, setList] = useState(undefined) // null = the messages SQL hasn't been run yet
  const [sending, setSending] = useState({}) // by row: the message on its way, { channel, subject, body, files }
  const latest = useRef(0)

  const reload = useCallback(async () => {
    const n = ++latest.current
    try { const l = await api.listMessageChats(); if (n === latest.current) setList(l) } catch { setList((l) => l || []) }
  }, [])
  useEffect(() => { reload(); setup().then(setState) }, [reload])
  useAgentNews(reload)
  // Replies come whenever they like, so look now and then.
  const any = !!list?.length
  useEffect(() => {
    const look = () => { if (!document.hidden) reload() }
    document.addEventListener('visibilitychange', look)
    const t = any && setInterval(look, 10000)
    return () => { document.removeEventListener('visibilitychange', look); clearInterval(t) }
  }, [any, reload])

  const put = (c) => setList((l) => [...(l || []).filter((x) => x.inbox_id !== c.inbox_id), c])
  return {
    list: list || [], any, reload, number: state?.number || '', domain: state?.domain || '',
    of: (row) => (row && list?.find((c) => c.inbox_id === row.id)) || null,
    // Why one can't be sent that way yet, or ''. Nothing while it's still being checked.
    blocked: (channel) => (list === undefined || state === undefined ? '' : list === null ? 'sql' : !state ? 'offline' : !state.allowed ? 'email' : state[channel] ? '' : channel === 'text' ? 'twilio' : 'resend'),
    usable: (channel) => !!list && !!state?.[channel],
    sending: (id) => sending[id] || null,
    async start(id, who) { try { put(await api.startMessages(id, who)); return true } catch (e) { notify(e.message); return false } },
    async change(c, patch) { try { await api.updateMessageChat(c.inbox_id, patch); put({ ...c, ...patch }); return true } catch (e) { notify(e.message); return false } },
    // Sends one. Gives back false if it never got as far as being saved, so the words can go back in the box. A saved one that failed says so in the chat.
    async send(id, m) {
      setSending((s) => ({ ...s, [id]: m }))
      let ok = true
      try {
        const files = []
        for (const f of m.files) files.push(m.channel === 'text' ? await api.addMessagePhoto(f) : await api.addChatFile(id, f))
        const r = await api.sendMessage({ row: id, channel: m.channel, subject: m.subject, message: m.body, files })
        if (r.problem) notify(r.problem)
      } catch (e) {
        // The connection can drop after it's gone, so check before offering to send it again.
        const since = Date.now() - 2 * 60000
        ok = (await api.listMessageLines(id).catch(() => [])).some((l) => !l.theirs && l.body === m.body && new Date(l.created_at) > since)
        if (!ok) notify(e.message)
      }
      await reload()
      setSending((s) => ({ ...s, [id]: null }))
      return ok
    },
    read(c) { put({ ...c, unread: false, failed: false }); api.readMessages(c.inbox_id).catch(() => {}) },
  }
}
