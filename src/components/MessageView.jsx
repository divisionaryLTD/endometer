import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { emailOf, phoneOf, showPhone, textsIn } from '../lib/messages.js'
import { useKept } from '../lib/useKept.js'
import { AttachButton, Sent, useFiles, Waiting } from './ChatFiles.jsx'
import { IconLeft, SectionIcons } from './Icons.jsx'
import { OrgDot } from './OrgTile.jsx'

const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const phone = () => matchMedia('(max-width: 760px)').matches
const size = (n) => (n > 1e6 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
const STATE = { sending: 'Not confirmed as sent', sent: 'Sent', delivered: 'Delivered', failed: 'Not sent' }
// Web addresses become links. Everything else stays as plain words, whoever wrote it.
const Words = ({ text }) => text.split(/(https?:\/\/[^\s<>"]+)/g).map((p, i) => (i % 2 ? <a key={i} href={p} target="_blank" rel="noopener noreferrer nofollow">{p}</a> : p))

export function ChannelSwitch({ value, onChange }) {
  return (
    <div className="seg m-channel" role="group" aria-label="Send by">
      <button type="button" aria-pressed={value === 'text'} onClick={() => onChange('text')}>Text</button>
      <button type="button" aria-pressed={value === 'email'} onClick={() => onChange('email')}>Email</button>
    </div>
  )
}

// A conversation with someone by text and email, in one thread. `place` is where it opens, as for Claude chats.
export default function MessageView({ row, chat, messages: m, place, where, back, doneLabel = 'Done', onDone, onClose, onNext }) {
  const { orgById, notify } = useApp()
  const [lines, setLines] = useState(null)
  const [channel, setChannel] = useKept(`msg-by-${row.id}`, chat.channel)
  const [draft, setDraft] = useKept(`msg-draft-${row.id}`, '')
  const [subject, setSubject] = useKept(`msg-subject-${row.id}`, null) // null = the one suggested
  const files = useFiles()
  const near = useRef(true), log = useRef(null), input = useRef(null), box = useRef(null)
  const o = orgById(row.org_id), text = channel === 'text', going = m.sending(row.id)
  const to = text ? chat.phone : chat.email, blocked = m.blocked(channel)
  const before = lines?.filter((l) => l.channel === 'email' && l.subject).at(-1)?.subject
  const suggested = before ? (/^re:/i.test(before) ? before : `Re: ${before}`) : o?.name || ''
  const title = subject ?? suggested

  useEffect(() => {
    let on = true
    api.listMessageLines(row.id).then((l) => on && setLines(l)).catch((e) => { if (on) { setLines((l) => l || []); notify(e.message) } })
    return () => { on = false }
  }, [row.id, chat.updated_at]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if ((chat.unread || chat.failed) && lines && !document.hidden) m.read(chat) }, [chat.unread, chat.failed, lines]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (going) near.current = true }, [going])
  useLayoutEffect(() => { if (log.current && near.current) log.current.scrollTop = log.current.scrollHeight }, [lines, going])
  useEffect(() => { (phone() || !input.current ? box : input).current?.focus({ preventScroll: true }) }, [row.id, place])
  useEffect(() => { const el = input.current; if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight + 2, 220)}px` } }, [draft, channel, to])
  useEffect(() => {
    if (place !== 'dialog') return
    const key = (e) => { if (e.key === 'Escape' && !document.querySelector('.modal')) onClose() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }) // eslint-disable-line react-hooks/exhaustive-deps

  const pictures = files.files.every((f) => f.type.startsWith('image/'))
  const can = m.usable(channel) && !!to && !going && !files.busy && (draft.trim() || files.files.length > 0) && (text ? pictures && draft.length <= 800 : !!title.trim())
  async function send(e) {
    e?.preventDefault()
    if (!can) return
    const it = { channel, subject: text ? null : title.trim(), body: draft.trim(), files: files.files }
    setDraft(''); files.clear()
    if (await m.send(row.id, it)) { if (!text) setSubject(null) } else { setDraft(it.body); files.put(it.files) }
  }
  const again = (l) => { setChannel(l.channel); if (l.subject) setSubject(l.subject); setDraft(l.body); input.current?.focus() }
  const hint = !pictures && text ? 'Texts can only carry pictures. Take the other files off, or send an email.'
    : !text ? 'Replies come back here'
      : draft.length > 800 ? `${draft.length} characters. The most is 800.`
        : draft ? `${draft.length} characters · ${textsIn(draft) === 1 ? '1 text' : `${textsIn(draft)} texts`}${files.files.length ? ', plus a link to each picture' : ''}` : `Sent from ${m.number ? showPhone(m.number) : 'your chat number'} · replies come back here`

  const view = (
    <section className={`chat msg at-${place}`} aria-label={`Chat with ${chat.name}`} ref={box} tabIndex={-1} {...files.drop} {...(place === 'dialog' ? { role: 'dialog', 'aria-modal': true } : { onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } } })}>
      <div className="chat-head">
        <button type="button" className="btn ghost chat-back" aria-label={`Back to ${back}`} onClick={onClose}><IconLeft /><span>{back}</span></button>
        <div className="chat-t"><h2>{chat.name}</h2><small><OrgDot org={o} />{o?.name} · {where}</small></div>
        {onNext && <button type="button" className="btn chat-next" onClick={onNext}>Next reply</button>}
        <button type="button" className="btn ghost" onClick={onDone}>{doneLabel}</button>
        <button type="button" className="x chat-x" aria-label="Close chat" onClick={onClose}>×</button>
      </div>
      <div className="m-to">
        <Address key={channel} chat={chat} channel={channel} onSave={(patch) => m.change(chat, patch)} />
        <ChannelSwitch value={channel} onChange={setChannel} />
      </div>

      <div className="chat-log" ref={log} role="log" aria-label="Messages" tabIndex={0} onScroll={(e) => { const el = e.currentTarget; near.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60 }}>
        {!lines && <p className="empty">Loading…</p>}
        {lines && !lines.length && !going && <p className="empty">Nothing sent yet.</p>}
        {lines?.map((l) => <Line key={l.id} line={l} name={chat.name} onAgain={() => again(l)} />)}
        {going && !lines?.some((l) => l.status === 'sending' && l.body === going.body) && <Line line={{ ...going, files: [], address: to, status: 'going' }} name={chat.name} />}
      </div>

      <form className="chat-form" onSubmit={send}>
        {blocked ? <MessagesBlocked why={blocked} /> : !to ? <p>{text ? 'Add their mobile number above to text them.' : 'Add their email address above to email them.'}</p> : <>
          {!text && <input className="input m-subject" aria-label="Subject" placeholder="Subject" maxLength={200} value={title} onChange={(e) => setSubject(e.target.value)} />}
          <Waiting files={files} />
          <div className="row">
            <AttachButton files={files} pictures={text} />
            <textarea ref={input} className="input" rows={text ? 1 : 3} maxLength={text ? undefined : 20000} aria-label={`${text ? 'Text' : 'Email'} to ${chat.name}`} placeholder={`${text ? 'Text' : 'Email'} ${chat.name}`} value={draft} onChange={(e) => setDraft(e.target.value)} onPaste={files.paste}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(e) }} />
            <button className="btn primary" disabled={!can}>{going ? 'Sending…' : text ? 'Send text' : 'Send email'}</button>
          </div>
          <p className={(text && draft.length > 800) || (text && !pictures) ? 'm-late' : undefined}>{hint}</p>
        </>}
      </form>
    </section>
  )
  return place === 'dialog' ? <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>{view}</div> : view
}

// Who it goes to, with a box to add or change it.
function Address({ chat, channel, onSave }) {
  const text = channel === 'text', now = text ? chat.phone : chat.email
  const [edit, setEdit] = useState(!now)
  const [value, setValue] = useState(now ? (text ? showPhone(now) : now) : '')
  const [bad, setBad] = useState(false)
  async function save(e) {
    e.preventDefault()
    const good = text ? phoneOf(value) : emailOf(value)
    if (!good) { setBad(true); return }
    if (good === now || (await onSave({ [text ? 'phone' : 'email']: good }))) setEdit(false)
  }
  if (!edit) return <p className="m-addr"><span>{text ? showPhone(now) : now}</span><button type="button" className="btn ghost sm" aria-label={`Change their ${text ? 'number' : 'email address'}`} onClick={() => setEdit(true)}>Change</button></p>
  return (
    <form className="m-addr" onSubmit={save} noValidate>
      <input className="input" type={text ? 'tel' : 'email'} autoComplete="off" aria-label={text ? 'Their mobile number' : 'Their email address'} aria-invalid={bad} placeholder={text ? 'Mobile number' : 'Email address'} value={value} onChange={(e) => { setValue(e.target.value); setBad(false) }} />
      <button className="btn ghost sm" disabled={!value.trim()}>Save</button>
      {bad && <span className="m-late small" role="alert">{text ? 'Check that number' : 'Check that address'}</span>}
    </form>
  )
}

function Line({ line: l, name, onAgain }) {
  const [all, setAll] = useState(false)
  const mine = !l.theirs, mail = l.channel === 'email', failed = l.status === 'failed'
  return (
    <div className={`m-line${mine ? ' mine' : ''}${failed ? ' failed' : ''}`}>
      <div className="m-bubble">
        <span className="sr">{mine ? 'You said:' : `${name} said:`}</span>
        {mail && <div className="m-head"><small>Email</small><b>{l.subject || 'No subject'}</b></div>}
        {(all ? l.original : l.body) && <div className="m-body"><Words text={all ? l.original : l.body} /></div>}
        {l.original && <button type="button" className="m-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show only the reply' : 'Show whole email'}</button>}
        {l.files?.length > 0 && (mine ? <Sent files={l.files} /> : <Theirs line={l} />)}
      </div>
      <small className="m-meta">{l.status === 'going' ? 'Sending…' : <>{when(l.created_at)}{mine && ` · ${STATE[l.status]}`}{!mine && mail && ` · ${l.address}`}{failed && l.problem && `: ${l.problem}`}</>}
        {failed && l.body && onAgain && <button type="button" className="m-more" onClick={onAgain}>Write it again</button>}</small>
    </div>
  )
}

// What they attached. Resend keeps it, so a link is fetched as you press one. The window opens first, or the browser would block it.
function Theirs({ line }) {
  const { notify } = useApp()
  async function open(f) {
    const w = window.open('', '_blank')
    if (w) w.opener = null
    try { const { url } = await api.openMessageFile(line.id, f.id); if (w) w.location.replace(url); else location.assign(url) } catch (e) { w?.close(); notify(e.message) }
  }
  return <div className="chat-files">{line.files.map((f) => <button key={f.id} type="button" className="chat-file" aria-label={`Open ${f.name}`} onClick={() => open(f)}><SectionIcons.documents /><span>{f.name}</span>{f.size > 0 && <small>{size(f.size)}</small>}</button>)}</div>
}

const WHY = {
  sql: <>Chat isn't switched on yet. Run <b>supabase/migrations/20270102020000_messages.sql</b> in Endometer's Supabase project, then reload this page.</>,
  email: <>Chat isn't switched on yet. Add your sign-in email as <b>AGENT_ALLOWED_EMAILS</b> in Vercel, then redeploy. The steps are in docs/messages.md.</>,
  twilio: <>Texts need setting up once. Follow <b>Texts</b> in docs/messages.md, then redeploy and reload this page.</>,
  resend: <>Email needs setting up once. Follow <b>Email</b> in docs/messages.md, then redeploy and reload this page.</>,
  offline: 'Couldn\'t check whether chat is set up. Reload the page to try again.',
}
export const MessagesBlocked = ({ why }) => <p className="notice m-blocked">{WHY[why]}</p>
