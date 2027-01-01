import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { useKept } from '../lib/useKept.js'
import { CHAT_PLACES } from '../lib/inboxPrefs.js'
import { AttachButton, Sent, useFiles, Waiting } from './ChatFiles.jsx'
import { IconChat, IconLeft, IconOut, IconSliders, IconTick } from './Icons.jsx'
import { OrgDot } from './OrgTile.jsx'

const Markdown = lazy(() => import('./Markdown.jsx')) // only loaded once there's a chat to show
const Formatted = ({ text }) => <Suspense fallback={<div className="chat-md">{text}</div>}><Markdown text={text} /></Suspense>
// Whether the newest message is yours and says this, so it's been saved.
const isLast = (messages, body) => { const m = messages?.at(-1); return !!m && !m.by_claude && m.body === body }
const phone = () => matchMedia('(max-width: 760px)').matches

// One chat with Claude. `place` is where it opens (see inboxPrefs.js); on a phone it always fills the screen.
export default function ChatView({ row, chat, chats, place, where, back, onPlace, onSettings, onDone, onClose, onNext, onAdded }) {
  const { orgById, notify } = useApp()
  const [messages, setMessages] = useState(null)
  const [draft, setDraft] = useKept(`chat-draft-${row.id}`, '')
  const [menu, setMenu] = useState(false)
  const files = useFiles()
  const near = useRef(true) // whether you're at the bottom, so new words only scroll it if you are
  const log = useRef(null), input = useRef(null), box = useRef(null), head = useRef(null)
  const o = orgById(row.org_id), replying = chats.replying(chat), { pending, unsent, live, stopping, files: going } = chats.sending(row.id), problem = !replying && chats.problem(chat)

  useEffect(() => {
    let on = true
    api.listChatMessages(row.id).then((m) => {
      if (!on) return
      setMessages(m); chats.landed(row.id)
      // A message that never got there goes back in the box, so it isn't lost.
      if (unsent) { if (!isLast(m, unsent.message)) { setDraft(unsent.message); files.put(unsent.files) } chats.sent(row.id) }
    }).catch((e) => { if (on) { setMessages((l) => l || []); notify(e.message) } })
    return () => { on = false }
  }, [row.id, chat.updated_at, unsent]) // eslint-disable-line react-hooks/exhaustive-deps

  // Seen, once it's on the screen.
  useEffect(() => { if (chat.unread && messages && !document.hidden) chats.read(chat) }, [chat.unread, messages]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { near.current = true }, [pending])
  useEffect(() => { if (log.current && near.current) log.current.scrollTop = log.current.scrollHeight }, [messages, pending, replying, problem, live])
  useEffect(() => { (phone() ? box : input).current?.focus({ preventScroll: true }) }, [row.id, place])
  useEffect(() => { const el = input.current; if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight + 2, 180)}px` } }, [draft])
  useEffect(() => {
    if (!menu) return
    const out = (e) => { if (!head.current?.contains(e.target)) setMenu(false) }
    document.addEventListener('mousedown', out)
    return () => document.removeEventListener('mousedown', out)
  }, [menu])

  function send(e) {
    e?.preventDefault()
    const text = draft.trim()
    if ((!text && !files.files.length) || replying || files.busy) return
    setDraft(''); files.clear(); chats.ask(row.id, text, files.files)
  }
  async function addTasks(m, picks) {
    try {
      const r = await api.addChatTasks(m.id, picks)
      setMessages((l) => l.map((x) => (x.id === r.id ? r : x)))
      notify(picks.length === 1 ? 'Task added to your inbox' : `${picks.length} tasks added to your inbox`); onAdded()
    } catch (err) { notify(err.message) }
  }
  const key = (e) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    if (menu) setMenu(false); else onClose()
  }
  // A dialog closes with Escape wherever you are. Elsewhere it's only from inside the chat, as the rest of the page is still in use.
  const latest = useRef(key)
  latest.current = key
  useEffect(() => {
    if (place !== 'dialog') return
    const go = (e) => { if (!document.querySelector('.modal')) latest.current(e) }
    document.addEventListener('keydown', go)
    return () => document.removeEventListener('keydown', go)
  }, [place])
  const sentNow = pending != null && (pending || going?.length) && !isLast(messages, pending)
  const copy = async (text) => { try { await navigator.clipboard.writeText(text.replace(/ \[\d+\]\([^)]*\)/g, '')); notify('Copied') } catch { notify('Couldn\'t copy. Select the words instead.') } }

  const view = (
    <section className={`chat at-${place}`} aria-label={`Chat: ${row.title}`} ref={box} tabIndex={-1} {...files.drop} {...(place === 'dialog' ? { role: 'dialog', 'aria-modal': true } : { onKeyDown: key })}>
      <div className="chat-head">
        <button type="button" className="btn ghost chat-back" aria-label={`Back to ${back}`} onClick={onClose}><IconLeft /><span>{back}</span></button>
        <div className="chat-t"><h2>{row.title}</h2><small><OrgDot org={o} />{o?.name} · {where}</small></div>
        {onNext && <button type="button" className="btn chat-next" onClick={onNext}>Next reply</button>}
        <button type="button" className="btn ghost" onClick={onDone}>Done</button>
        <div className="chat-menu" ref={head}>
          <button type="button" className="s-ico" aria-label="Chat options" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><IconSliders /></button>
          {menu && (
            <div className="menu" role="menu" aria-label="Chat options">
              {(chats.claudeReady || chat.url) && <><button type="button" role="menuitem" onClick={() => { setMenu(false); if (chats.engine === 'app' && !chat.url) chats.inApp(row, 'Carry on from here.'); else chats.inClaude(row, chat.url ? '' : 'Carry on from here.') }}><IconOut />{chat.url ? 'Open in Claude' : 'Carry on in Claude'}</button><div className="menu-sep" /></>}
              <div className="q-head chat-places">Chats open</div>
              <div className="chat-places">{CHAT_PLACES.map((p) => <button key={p.id} type="button" role="menuitemradio" aria-checked={p.id === place} onClick={() => { setMenu(false); onPlace(p.id) }}>{p.label}{p.id === place && <span className="menu-check"><IconTick /></span>}</button>)}</div>
              <div className="menu-sep" /><button type="button" role="menuitem" onClick={() => { setMenu(false); onSettings() }}>Inbox settings</button>
            </div>
          )}
        </div>
        <button type="button" className="x chat-x" aria-label="Close chat" onClick={onClose}>×</button>
      </div>

      <div className="chat-log" ref={log} role="log" aria-label="Messages" aria-busy={replying} tabIndex={0} onScroll={(e) => { const el = e.currentTarget; near.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60 }}>
        {!messages && <p className="empty">Loading…</p>}
        {messages && !messages.length && !replying && <p className="empty chat-blank"><IconChat /> Claude has this task's name{row.note ? ' and note' : ''}. Ask anything about it, and the chat stays with the task until you tick it off.</p>}
        {messages?.map((m) => (
          <div key={m.id} className={m.by_claude ? 'chat-claude' : 'chat-you'}>
            <span className="sr">{m.by_claude ? 'Claude said:' : 'You said:'}</span>
            {m.files?.length > 0 && <Sent files={m.files} />}
            {m.by_claude ? <Formatted text={m.body} /> : m.body}
            {m.sources?.length > 0 && <ol className="chat-sources" aria-label="Sources">{m.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a></li>)}</ol>}
            {m.tasks?.length > 0 && <Suggested tasks={m.tasks} onAdd={(picks) => addTasks(m, picks)} />}
            {m.by_claude && <button type="button" className="chat-copy" onClick={() => copy(m.body)}>Copy</button>}
          </div>
        ))}
        {sentNow && <div className="chat-you">{going?.length > 0 && <div className="chat-files">{going.map((f) => <span key={f.id} className="chat-file"><span>{f.name}</span></span>)}</div>}{pending}</div>}
        {live?.text && <div className="chat-claude"><Formatted text={live.text} /></div>}
        {replying && (!live?.text || live.note) && <p className="chat-busy" role="status">{live?.note || 'Claude is replying'}…</p>}
        {problem && <div className="error chat-problem" role="alert"><span>{problem}</span>
          {messages?.length > 0 && !messages[messages.length - 1].by_claude && <button type="button" className="btn ghost sm" onClick={() => chats.ask(row.id)}>Try again</button>}</div>}
      </div>

      <form className="chat-form" onSubmit={send}>
        <Waiting files={files} />
        <div className="row">
          <AttachButton files={files} />
          <textarea ref={input} className="input" rows={1} maxLength={10000} aria-label="Message to Claude" placeholder={messages?.length ? 'Reply to Claude' : 'Ask Claude'} value={draft} onChange={(e) => setDraft(e.target.value)} onPaste={files.paste}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !phone()) send(e) }} />
          {replying ? <button type="button" className="btn ghost" disabled={stopping} onClick={() => chats.stop(row.id)}>{stopping ? 'Stopping…' : 'Stop'}</button>
            : <button className="btn primary" disabled={(!draft.trim() && !files.files.length) || files.busy}>Send</button>}
        </div>
        <p>Claude sees {o?.name}'s tasks, projects and Status, not Money. It can search the web, and asks before adding anything.</p>
      </form>
    </section>
  )
  return place === 'dialog' ? <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>{view}</div> : view
}

// Tasks Claude suggests. Nothing is added until you press the button, and each list is answered once.
function Suggested({ tasks, onAdd }) {
  const answered = tasks.some((t) => t.state)
  const [off, setOff] = useState([]) // places in the list you've unticked
  const [busy, setBusy] = useState(false)
  const picks = tasks.map((_, i) => i).filter((i) => !off.includes(i)), n = picks.length
  return (
    <div className="chat-tasks">
      {tasks.map((t, i) => (
        <label key={i}><input type="checkbox" disabled={answered || busy} checked={answered ? t.state === 'added' : !off.includes(i)} onChange={() => setOff(off.includes(i) ? off.filter((x) => x !== i) : [...off, i])} />
          <span><b>{t.title}</b>{(t.due || t.note) && <small>{[t.due, t.note].filter(Boolean).join(' · ')}</small>}</span></label>
      ))}
      {answered ? <p>Added to your inbox</p>
        : <button type="button" className="btn primary" disabled={busy || !n} onClick={async () => { setBusy(true); await onAdd(picks); setBusy(false) }}>{n ? `Add ${n} ${n === 1 ? 'task' : 'tasks'} to the inbox` : 'Tick the ones you want'}</button>}
    </div>
  )
}

const WHY = {
  sql: <>Chats aren't switched on yet. Run <b>supabase/migrations/20270101210000_inbox_chats.sql</b> and <b>20270101230000_chat_beta.sql</b> in Endometer's Supabase project, then reload this page.</>,
  email: <>Chats aren't switched on yet. Add your sign-in email as <b>AGENT_ALLOWED_EMAILS</b> and a key as <b>ANTHROPIC_API_KEY</b> in Vercel, then redeploy. The steps are in docs/inbox-chats.md.</>,
  key: <>Chats aren't switched on yet. Add <b>ANTHROPIC_API_KEY</b> in Vercel, then redeploy. The steps are in docs/inbox-chats.md.</>,
  task: <>Chats in Claude need setting up once. Follow <b>Chats in Claude itself</b> in docs/inbox-chats.md, then redeploy and reload this page. Chats in Endometer work meanwhile.</>,
  offline: 'Couldn\'t check whether chats are set up. Reload the page to try again.',
}
export const ChatBlocked = ({ why }) => <p className="notice" style={{ margin: 0, flex: '1 1 100%' }}>{WHY[why]}</p>
