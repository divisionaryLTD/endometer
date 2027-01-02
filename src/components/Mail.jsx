import { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { connectMail, toData } from '../lib/mail.js'
import { kindOf } from '../lib/mailSort.js'
import { emailOf } from '../lib/messages.js'
import { INBOX } from '../lib/useQueues.js'
import { useKept } from '../lib/useKept.js'
import { AttachButton, useFiles, Waiting as Attached } from './ChatFiles.jsx'
import EmailBody from './EmailBody.jsx'
import { IconLeft, SectionIcons } from './Icons.jsx'
import OrgSelect from './OrgSelect.jsx'

const FOLDERS = [['inbox', 'Inbox'], ['sentitems', 'Sent'], ['archive', 'Archive'], ['deleteditems', 'Deleted'], ['junkemail', 'Junk']]
const KINDS = [['people', 'People'], ['receipts', 'Receipts'], ['other', 'Everything else']]
const size = (n) => (n > 1e6 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
export const when = (iso) => { const d = new Date(iso), now = new Date(); return d.toDateString() === now.toDateString() ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) }) }
const full = (iso) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const names = (l) => l.map((p) => p.name || p.address).join(', ')
const MOST = 3 * 1024 * 1024

// Your mailbox: the list, and the email you've opened beside it. On a phone it's one at a time.
export default function Mail({ mail, inbox, queues, messages, openId, onOpen, onChats }) {
  const { notify } = useApp()
  const [folder, setFolder] = useKept('mail-folder', 'inbox')
  const [kind, setKind] = useKept('mail-kind', 'people')
  const [words, setWords] = useState('')
  const [search, setSearch] = useKept('mail-search', '')
  const [list, setList] = useState(null)
  const [next, setNext] = useState(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [writing, setWriting] = useState(false)
  const asked = useRef(0)
  const sorted = folder === 'inbox' && !search

  const load = useCallback(async (quietly) => {
    const n = ++asked.current
    if (!quietly) { setList(null); setNext(null) }
    setProblem('')
    try {
      const r = await api.mail({ do: 'list', folder, search })
      if (n !== asked.current) return
      // Looking again keeps the older pages, and drops anything that's gone from the newest one.
      setList((l) => (quietly && l && r.next ? [...r.list, ...l.filter((m) => m.at < r.list.at(-1)?.at && !r.list.some((x) => x.id === m.id))] : r.list))
      if (!quietly) setNext(r.next)
    } catch (e) { if (n === asked.current && !quietly) { setList([]); setProblem(e.message) } }
  }, [folder, search])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (search) return
    const look = () => { if (!document.hidden) load(true) }
    const t = setInterval(look, 60000)
    document.addEventListener('visibilitychange', look)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', look) }
  }, [load, search])

  const shown = (list || []).filter((m) => !sorted || kindOf(m, mail.known) === kind)
  const more = useCallback(async () => {
    const n = asked.current
    setBusy(true)
    try { const r = await api.mail({ do: 'list', folder, search, next }); if (n === asked.current) { setList((l) => [...l, ...r.list.filter((m) => !l.some((x) => x.id === m.id))]); setNext(r.next) } } catch (e) { notify(e.message); setNext(null) }
    setBusy(false)
  }, [folder, search, next, notify])
  // Most email may be newsletters, so keep going until there's a screenful of the kind you're looking at.
  useEffect(() => { if (sorted && list && next && !busy && shown.length < 12 && list.length < 400) more() }, [sorted, list, next, busy, shown.length, more])

  const put = (id, patch) => setList((l) => l && l.map((m) => (m.id === id ? { ...m, ...patch } : m)))
  async function move(m, to) {
    const was = list, back = search ? 'inbox' : folder
    setList((l) => l && l.filter((x) => x.id !== m.id)); onOpen(null)
    try {
      await api.mail({ do: 'move', id: m.id, to })
      notify(to === 'archive' ? 'Archived' : to === 'inbox' ? 'Moved to the inbox' : 'Deleted', () => api.mail({ do: 'move', id: m.id, to: back }).then(() => load(true)).catch((e) => notify(e.message)))
    } catch (e) { setList(was); notify(e.message) }
  }
  const unread = (k) => (list || []).filter((m) => !m.read && kindOf(m, mail.known) === k).length
  const from = (m) => (m.from.address === mail.account.address ? `To ${names(m.to) || 'nobody'}` : m.from.name || m.from.address)

  return (
    <div className={`ml${openId || writing ? ' opened' : ''}`}>
      <section className="card ml-list" aria-label="Emails">
        <form className="row" role="search" onSubmit={(e) => { e.preventDefault(); setSearch(words.trim()) }}>
          <input className="input" type="search" placeholder="Search all your mail" aria-label="Search all your mail" value={words} onChange={(e) => { setWords(e.target.value); if (!e.target.value) setSearch('') }} />
          <button type="button" className="btn primary" onClick={() => { onOpen(null); setWriting(true) }}>New email</button>
        </form>
        {search ? <p className="muted small ml-note">Results for “{search}”, in every folder <button type="button" className="m-more" onClick={() => { setWords(''); setSearch('') }}>Clear</button></p> : (
          <div className="ml-bar">
            <select className="input" aria-label="Folder" value={folder} onChange={(e) => { setFolder(e.target.value); onOpen(null) }}>{FOLDERS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
            {sorted && <div className="chips" role="group" aria-label="Show">{KINDS.map(([id, label]) => { const n = unread(id); return <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)}>{label}{n > 0 && ` ${n}${next ? '+' : ''}`}</button> })}</div>}
          </div>
        )}
        {problem && <p className="notice">{problem} {/Connect your mailbox again/.test(problem) ? <button type="button" className="btn ghost sm" onClick={() => connectMail().catch((e) => notify(e.message))}>Connect</button> : <button type="button" className="btn ghost sm" onClick={() => load()}>Try again</button>}</p>}
        <div className="ml-rows">
          {shown.map((m) => (
            <button key={m.id} type="button" className={`ml-row${m.read ? '' : ' new'}`} aria-pressed={m.id === openId} onClick={() => { setWriting(false); onOpen(m.id) }}>
              <span className="ml-top"><b>{!m.read && <span className="sr">Unread: </span>}{from(m)}</b><small>{when(m.at)}</small></span>
              <span className="ml-sub">{m.subject || 'No subject'}{m.files && <span className="sr"> (has files)</span>}</span>
              <small className="ml-pre">{m.preview}</small>
            </button>
          ))}
          {list === null || (busy && !shown.length) ? <p className="empty">Loading…</p> : !shown.length && !problem && <p className="empty">{search ? 'Nothing found.' : next ? `None in your newest ${list.length} emails.` : 'Nothing here.'}</p>}
          {next && list && !(busy && !shown.length) && <button type="button" className="btn ghost ml-more" disabled={busy} onClick={more}>{busy ? 'Loading…' : 'Show older'}</button>}
        </div>
      </section>

      {writing ? <section className="card ml-open" aria-label="New email"><div className="row between"><h2>New email</h2><button type="button" className="x" aria-label="Close" onClick={() => setWriting(false)}>×</button></div>
        <Write mode="new" onSent={() => { setWriting(false); mail.refresh(true); if (folder === 'sentitems') load(true) }} /></section>
        : openId ? <Open key={openId} id={openId} {...{ mail, inbox, queues, messages, onOpen, onChats, put, move }} folder={search ? '' : folder} /> : <section className="card ml-open ml-none"><p className="empty">Choose an email to read it here.</p></section>}
    </div>
  )
}

function Open({ id, mail, inbox, queues, messages, folder, onOpen, onChats, put, move }) {
  const { notify } = useApp()
  const [got, setGot] = useState(null)
  const [error, setError] = useState('')
  const [mode, setMode] = useState('') // 'reply', 'all', 'forward' or 'task'
  const top = useRef(null)
  const load = useCallback(() => api.mail({ do: 'open', id }).then((r) => {
    setGot(r)
    if (!r.mail.read) { put(id, { read: true }); api.mail({ do: 'mark', id, read: true }).catch(() => {}) }
  }).catch((e) => setError(e.message)), [id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); top.current?.focus({ preventScroll: true }) }, [load])
  const back = <button type="button" className="btn ghost ml-back" onClick={() => onOpen(null)}><IconLeft />Mail</button>
  if (!got) return <section className="card ml-open" ref={top} tabIndex={-1} aria-label="Email">{back}<p className="empty">{error || 'Loading…'}</p></section>

  const m = got.mail, mine = m.from.address === mail.account.address, who = mine ? m.to[0] : m.from
  const others = [...m.to, ...m.cc].filter((p) => p.address !== mail.account.address && p.address !== m.from.address)
  const pick = (x) => setMode(mode === x ? '' : x)
  return (
    <section className="card ml-open" ref={top} tabIndex={-1} aria-label={m.subject || 'Email'}>
      <div className="ml-acts">
        {back}
        <button type="button" className="btn primary" aria-expanded={mode === 'reply'} onClick={() => pick('reply')}>Reply</button>
        {!mine && others.length > 0 && <button type="button" className="btn ghost" aria-expanded={mode === 'all'} onClick={() => pick('all')}>Reply all</button>}
        <button type="button" className="btn ghost" aria-expanded={mode === 'forward'} onClick={() => pick('forward')}>Forward</button>
        <button type="button" className="btn ghost" aria-expanded={mode === 'task'} onClick={() => pick('task')}>Make a task</button>
        {folder !== 'archive' && <button type="button" className="btn ghost" onClick={() => move(m, 'archive')}>Archive</button>}
        {['archive', 'deleteditems', 'junkemail'].includes(folder) && <button type="button" className="btn ghost" onClick={() => move(m, 'inbox')}>Move to inbox</button>}
        {folder !== 'deleteditems' && <button type="button" className="btn ghost" onClick={() => move(m, 'deleteditems')}>Delete</button>}
      </div>
      {mode === 'task' && <MakeTask m={m} who={who} inbox={inbox} queues={queues} onClose={() => setMode('')} />}
      {['reply', 'all', 'forward'].includes(mode) && <Write key={mode} mode={mode} id={m.id} to={mode === 'forward' ? null : mine ? m.to : m.replyTo?.length ? m.replyTo : [m.from]} send={mine && mode === 'reply' ? m.to.map((p) => p.address) : []} plus={mode === 'all' ? others : []} onSent={() => { setMode(''); load(); mail.refresh(true) }} />}
      <header>
        <h2>{m.subject || 'No subject'}</h2>
        <p><b>{m.from.name || m.from.address}</b>{m.from.name && m.from.name !== m.from.address && <> &lt;{m.from.address}&gt;</>}</p>
        <p className="muted small">To {names(m.to) || 'nobody'}{m.cc.length > 0 && `, copied to ${names(m.cc)}`} · {full(m.at)} <button type="button" className="m-more" onClick={() => { put(id, { read: false }); api.mail({ do: 'mark', id, read: false }).then(() => onOpen(null)).catch((e) => notify(e.message)) }}>Mark unread</button></p>
      </header>
      {m.attachments.length > 0 && <div className="chat-files">{m.attachments.map((f) => <FileButton key={f.id} id={m.id} file={f} />)}</div>}
      <EmailBody html={m.html} title={`Email from ${m.from.name || m.from.address}`} />
      {got.thread.length > 0 && <details className="ml-thread"><summary>{got.thread.length === 1 ? '1 other email' : `${got.thread.length} other emails`} in this conversation</summary>{got.thread.map((x) => <MiniRow key={x.id} m={x} me={mail.account.address} onClick={() => onOpen(x.id)} />)}</details>}
      {who && <Together key={who.address} who={who} {...{ mail, inbox, messages, onOpen, onChats, id }} />}
    </section>
  )
}

const MiniRow = ({ m, me, onClick }) => <button type="button" className="ml-mini" onClick={onClick}><span><b>{m.from.address === me ? 'You' : m.from.name || m.from.address}</b> {m.subject || 'No subject'}</span><small>{when(m.at)}</small></button>

function FileButton({ id, file }) {
  const { notify } = useApp()
  const [busy, setBusy] = useState(false)
  async function save() {
    setBusy(true)
    try {
      const url = URL.createObjectURL(await api.mailFile(id, file.id)), a = document.createElement('a')
      a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (e) { notify(e.message) }
    setBusy(false)
  }
  return <button type="button" className="chat-file" disabled={busy} aria-label={`Download ${file.name}`} onClick={save}><SectionIcons.documents /><span>{file.name}</span><small>{busy ? 'Getting it…' : size(file.size)}</small></button>
}

// Everything with one person: their emails, your texts and chats, and tasks you've made from their emails.
function Together({ who, id, mail, inbox, messages, onOpen, onChats }) {
  const [open, setOpen] = useState(false)
  const [got, setGot] = useState(null)
  const chats = messages.list.filter((c) => c.email === who.address || (c.name && c.name.toLowerCase() === who.name?.toLowerCase()))
  const tasks = (inbox.rows || []).filter((r) => r.about?.startsWith(`mail:${who.address}|`))
  useEffect(() => { if (open && !got) api.mail({ do: 'person', address: who.address }).then(setGot).catch((e) => setGot({ list: [], error: e.message })) }, [open, got, who.address])
  const emails = (got?.list || []).filter((m) => m.id !== id)
  return (
    <details className="ml-thread" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Everything with {who.name || who.address}{chats.length + tasks.length > 0 && ` · ${[chats.length && `${chats.length} ${chats.length === 1 ? 'chat' : 'chats'}`, tasks.length && `${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}`].filter(Boolean).join(', ')}`}</summary>
      {tasks.length > 0 && <><h3>Tasks</h3>{tasks.map((t) => <p key={t.id} className="ml-task">{t.title}{t.done && <span className="muted"> · Done</span>}</p>)}</>}
      {chats.length > 0 && <><h3>Texts and chats</h3>{chats.map((c) => <button key={c.inbox_id} type="button" className="ml-mini" onClick={() => onChats(c.inbox_id)}><span><b>{c.name}</b> {c.last}</span><small>{when(c.updated_at)}</small></button>)}</>}
      <h3>Emails</h3>
      {!got ? <p className="empty">Loading…</p> : got.error ? <p className="notice">{got.error}</p> : emails.length ? emails.map((m) => <MiniRow key={m.id} m={m} me={mail.account.address} onClick={() => onOpen(m.id)} />) : <p className="empty">No others.</p>}
      {got?.more && <p className="muted small">The newest 25. Search for their address to see more.</p>}
    </details>
  )
}

function MakeTask({ m, who, inbox, queues, onClose }) {
  const { org, notify } = useApp()
  const [title, setTitle] = useState((m.subject || '').replace(/^((re|fwd?|fw):\s*)+/i, '').slice(0, 200))
  const [orgId, setOrgId] = useState('')
  const [busy, setBusy] = useState(false)
  const field = useRef(null)
  useEffect(() => { field.current?.select() }, [])
  async function add(e) {
    e.preventDefault()
    setBusy(true)
    const r = await inbox.add({ title: title.trim(), org_id: org?.id || orgId, note: `Email from ${who?.name || who?.address || 'someone'}`, about: `mail:${who?.address || ''}|${m.id}`, ...queues.fieldsFor(INBOX) }).catch(() => null) // shown as a toast
    setBusy(false)
    if (r) { notify('Added to your inbox'); onClose() }
  }
  return (
    <form className="ml-write" onSubmit={add}>
      <label className="field"><span>Task</span><input ref={field} className="input" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <OrgSelect value={orgId} onChange={setOrgId} />
      <div className="row end"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy || !title.trim()}>Add to inbox</button></div>
    </form>
  )
}

const split = (s) => s.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean)
// Writes one. `to` is who a reply goes to, shown but not changed. `send` says so outright, for answering one of your own.
function Write({ mode, id, to, send = [], plus = [], onSent }) {
  const { notify } = useApp()
  const key = `mail-draft-${mode}-${id || ''}`
  const [f, setF] = useKept(key, { to: '', cc: '', subject: '', body: '' })
  const [busy, setBusy] = useState(false)
  const [bad, setBad] = useState('')
  const files = useFiles()
  const first = useRef(null)
  useEffect(() => { first.current?.focus({ preventScroll: true }) }, [])
  const fill = (k) => ({ value: f[k], onChange: (e) => { setF({ ...f, [k]: e.target.value }); setBad('') } })
  const fresh = mode === 'new', ask = fresh || mode === 'forward'
  const heavy = files.files.reduce((n, x) => n + x.size, 0) > MOST
  const can = !busy && !files.busy && !heavy && (f.body.trim() || files.files.length > 0 || mode === 'forward') && (!ask || f.to.trim()) && (!fresh || f.subject.trim())
  async function go(e) {
    e?.preventDefault()
    if (!can) return
    const all = [...split(f.to), ...split(f.cc)], wrong = all.find((x) => !emailOf(x))
    if (wrong) { setBad(`Check this address: ${wrong}`); return }
    setBusy(true)
    try {
      const sent = await Promise.all(files.files.map(async (x) => ({ name: x.name, type: x.type, data: await toData(x.blob) })))
      await api.mail({ do: 'send', mode, id, to: ask ? split(f.to) : send, cc: split(f.cc), subject: f.subject, body: f.body, files: sent })
      setF({ to: '', cc: '', subject: '', body: '' }); files.clear(); notify('Sent'); onSent()
    } catch (err) { notify(err.message); setBusy(false) }
  }
  return (
    <form className="ml-write" onSubmit={go} {...files.drop}>
      {ask ? <>
        <label className="field"><span>To</span><input ref={first} className="input" required autoComplete="off" inputMode="email" placeholder="Separate addresses with commas" {...fill('to')} /></label>
        {fresh && <label className="field"><span>Copy to (if you like)</span><input className="input" autoComplete="off" inputMode="email" {...fill('cc')} /></label>}
        {fresh && <label className="field"><span>Subject</span><input className="input" required maxLength={250} {...fill('subject')} /></label>}
      </> : <p className="muted small">To {[...to, ...plus].map((p) => (p.name && p.name !== p.address ? `${p.name} <${p.address}>` : p.address)).join(', ')}</p>}
      <textarea ref={ask ? undefined : first} className="input" rows={7} aria-label={mode === 'forward' ? 'Your message, above the email' : 'Your message'} placeholder={mode === 'forward' ? 'Add a message, if you like' : 'Your message'} {...fill('body')} onPaste={files.paste} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) go(e) }} />
      <Attached files={files} />
      {(bad || heavy) && <p className="m-late small" role="alert">{bad || 'Those files are too big together. The most is 3 MB.'}</p>}
      <div className="row between"><AttachButton files={files} disabled={busy} /><button className="btn primary" disabled={!can}>{busy ? 'Sending…' : 'Send'}</button></div>
    </form>
  )
}
