import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { IconLeft, IconOut } from './Icons.jsx'
import { OrgDot } from './OrgTile.jsx'

const Markdown = lazy(() => import('./Markdown.jsx'))

// The copy Claude keeps here of a chat in its app, to read only. `place` is where it opens, as for other chats.
export default function ClaudeCopy({ row, chat, place, where, back, onOpen, onClose }) {
  const { orgById, notify } = useApp()
  const [messages, setMessages] = useState(null)
  const log = useRef(null), box = useRef(null), near = useRef(true)
  const o = orgById(row.org_id)
  useEffect(() => {
    let on = true
    api.listChatMessages(row.id).then((m) => on && setMessages(m)).catch((e) => { if (on) { setMessages((l) => l || []); notify(e.message) } })
    return () => { on = false }
  }, [row.id, chat.updated_at]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (log.current && near.current) log.current.scrollTop = log.current.scrollHeight }, [messages])
  useEffect(() => { box.current?.focus({ preventScroll: true }) }, [row.id, place])
  useEffect(() => {
    if (place !== 'dialog') return
    const key = (e) => { if (e.key === 'Escape' && !document.querySelector('.modal')) onClose() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }) // eslint-disable-line react-hooks/exhaustive-deps

  const view = (
    <section className={`chat at-${place}`} aria-label={`Copy of chat: ${row.title}`} ref={box} tabIndex={-1} {...(place === 'dialog' ? { role: 'dialog', 'aria-modal': true } : { onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } } })}>
      <div className="chat-head">
        <button type="button" className="btn ghost chat-back" aria-label={`Back to ${back}`} onClick={onClose}><IconLeft /><span>{back}</span></button>
        <div className="chat-t"><h2>{row.title}</h2><small><OrgDot org={o} />{o?.name} · {where} · Read only</small></div>
        <button type="button" className="btn primary" onClick={onOpen}>Open in Claude <IconOut /></button>
        <button type="button" className="x chat-x" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <div className="chat-log" ref={log} role="log" aria-label="Messages" tabIndex={0} onScroll={(e) => { const el = e.currentTarget; near.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60 }}>
        {!messages && <p className="empty">Loading…</p>}
        {messages && !messages.length && <p className="empty">Claude hasn't saved a copy of this chat yet.</p>}
        {messages?.map((m) => (
          <div key={m.id} className={m.by_claude ? 'chat-claude' : 'chat-you'}>
            <span className="sr">{m.by_claude ? 'Claude said:' : 'You said:'}</span>
            {m.by_claude ? <Suspense fallback={<div className="chat-md">{m.body}</div>}><Markdown text={m.body} /></Suspense> : m.body}
          </div>
        ))}
      </div>
      <p className="note chat-copied">A copy Claude saves as it replies, so it can miss something. Open it in Claude to reply.</p>
    </section>
  )
  return place === 'dialog' ? <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>{view}</div> : view
}
