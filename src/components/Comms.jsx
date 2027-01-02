import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useApp } from '../App.jsx'
import { showPhone, useMessages } from '../lib/messages.js'
import { INBOX } from '../lib/useQueues.js'
import { useKept } from '../lib/useKept.js'
import { connectMail, finishMail, useMail } from '../lib/mail.js'
import { AddForm } from './InboxQueues.jsx'
import Mail from './Mail.jsx'
import { MailNumbers, MailWaiting } from './MailWaiting.jsx'
import MessageView from './MessageView.jsx'
import { IconPeople } from './Icons.jsx'
import { OrgDot } from './OrgTile.jsx'

const SHOW = [
  { id: 'all', label: 'All', fits: () => true },
  { id: 'new', label: 'New replies', fits: (c) => c.unread },
  { id: 'failed', label: 'Not sent', fits: (c) => c.failed },
  { id: 'done', label: 'Done', fits: (c, row) => row.done },
]
const when = (iso) => { const d = new Date(iso), now = new Date(); return d.toDateString() === now.toDateString() ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) }) }

const TABS = [['mail', 'Mail'], ['waiting', 'Waiting'], ['numbers', 'Numbers'], ['chats', 'Texts and chats']]

// Your mailbox, and conversations by text and email. On the dashboard and in More.
export default function Comms({ inbox, queues }) {
  const { notify } = useApp()
  const messages = useMessages()
  const mail = useMail()
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useKept('comms-tab', null)
  const [mailId, setMailId] = useKept('comms-mail', null)
  const [chatId, setChatId] = useKept('comms-open', null)
  const back = useRef(false)
  // ?mail= opens an email, from a task made from it. ?code= or ?error= is Microsoft sending you back after signing in.
  useEffect(() => {
    const id = params.get('mail'), returned = params.has('state') && (params.has('code') || params.has('error'))
    if (!id && !returned) return
    const was = new URLSearchParams(params)
    setTab('mail'); setParams({}, { replace: true })
    if (id) { setMailId(id); return }
    if (back.current) return
    back.current = true
    finishMail(was).then(() => { notify('Mailbox connected'); return mail.look() }).catch((e) => notify(e.message)).finally(() => { back.current = false })
  }, [params]) // eslint-disable-line react-hooks/exhaustive-deps

  const at = tab || (mail.account ? 'mail' : 'chats'), openMail = (id) => { setMailId(id); setTab('mail') }
  return (
    <div className="stack">
      <div className="q-tabs" role="group" aria-label="Comms sections">{TABS.map(([id, label]) => <button key={id} type="button" aria-pressed={at === id} onClick={() => setTab(id)}>{label}</button>)}</div>
      {at === 'chats' ? <Chats {...{ inbox, queues, messages, openId: chatId, setOpenId: setChatId }} />
        : mail.blocked ? <MailSetup mail={mail} />
          : at === 'mail' ? <><Mail {...{ mail, inbox, queues, messages, openId: mailId, onOpen: setMailId }} onChats={(id) => { setChatId(id); setTab('chats') }} />
            <p className="note row wrap">Connected to {mail.account.address} <button type="button" className="m-more" onClick={() => { if (window.confirm('Disconnect this mailbox? Your email stays in Microsoft, and you can connect it again.')) mail.disconnect() }}>Disconnect</button></p></>
            : at === 'waiting' ? <MailWaiting mail={mail} onOpen={openMail} /> : <MailNumbers mail={mail} />}
    </div>
  )
}

const WHY = {
  wait: 'Loading…',
  offline: 'Couldn\'t check your email. Reload the page to try again.',
  email: <>Your login can't use email yet. Add your sign-in email as <b>AGENT_ALLOWED_EMAILS</b> in Vercel, then redeploy.</>,
  sql: <>Email isn't switched on yet. Run <b>supabase/migrations/20270102120000_mail.sql</b> in Endometer's Supabase project, then reload this page.</>,
  keys: <>Email needs setting up once. Follow <b>docs/mail.md</b>, then redeploy and reload this page.</>,
}
function MailSetup({ mail }) {
  const { notify } = useApp()
  const [busy, setBusy] = useState(false)
  if (mail.blocked !== 'connect') return <section className="card"><p className={mail.blocked === 'wait' ? 'empty' : 'notice'}>{WHY[mail.blocked]}</p></section>
  return (
    <section className="card stack">
      <div><h2>Connect your mailbox</h2><p className="muted">Read, search and answer your Microsoft 365 email here. It stays in Microsoft, so Outlook keeps working and shows the same thing. Endometer doesn't save your emails, and Claude can't see them.</p></div>
      <button type="button" className="btn primary ml-connect" disabled={busy} onClick={() => { setBusy(true); connectMail().catch((e) => { notify(e.message); setBusy(false) }) }}>{busy ? 'Opening Microsoft…' : 'Connect to Microsoft'}</button>
    </section>
  )
}

// Every conversation by text and email, newest first, finished ones too. Each is still a row in the inbox: this is another way to it.
function Chats({ inbox, queues, messages, openId, setOpenId }) {
  const { orgById, notify } = useApp()
  const [show, setShow] = useKept('comms-show', 'all')
  const [find, setFind] = useKept('comms-find', '')
  const [adding, setAdding] = useState(false)
  const rows = inbox.rows || []
  // Only ones in view: the inbox has already left out other organisations.
  const all = messages.list.map((c) => ({ c, row: rows.find((r) => r.id === c.inbox_id) })).filter((x) => x.row).sort((a, b) => b.c.updated_at.localeCompare(a.c.updated_at))
  // A reply can make a new row, or bring back a finished one.
  const behind = messages.list.filter((c) => c.unread && !rows.some((r) => r.id === c.inbox_id && !r.done)).map((c) => c.updated_at).join()
  useEffect(() => { if (behind && inbox.rows) inbox.reload() }, [behind, !inbox.rows]) // eslint-disable-line react-hooks/exhaustive-deps

  const open = all.find((x) => x.c.inbox_id === openId)
  function finish(row) {
    inbox.update(row.id, { done: !row.done }); setOpenId(null)
    notify(row.done ? 'Put back in the inbox' : 'Done', () => inbox.update(row.id, { done: row.done }))
  }
  if (open) {
    const next = all.find((x) => x.c.unread && x.c.inbox_id !== openId)
    return <MessageView key={openId} row={open.row} chat={open.c} messages={messages} place="place" where={open.row.done ? 'Done' : queues.queues.find((q) => q.id === queues.find(open.row))?.name || 'Inbox'} back="Comms"
      doneLabel={open.row.done ? 'Put back' : 'Done'} onDone={() => finish(open.row)} onClose={() => setOpenId(null)} onNext={next && (() => setOpenId(next.c.inbox_id))} />
  }

  const words = find.trim().toLowerCase(), digits = /^[\d\s+()-]+$/.test(words) ? words.replace(/\D/g, '').replace(/^0/, '') : ''
  const fits = ({ c }) => !words || [c.name, c.email, c.last].some((x) => x?.toLowerCase().includes(words)) || (digits && c.phone?.includes(digits))
  const pick = SHOW.find((s) => s.id === show) || SHOW[0], shown = all.filter((x) => pick.fits(x.c, x.row) && fits(x))
  const blocked = messages.blocked('text'), setUp = blocked !== 'sql' && blocked !== 'email' && blocked !== 'offline'
  return (
    <div className="stack">
      <section className="card stack" aria-label="Conversations">
        <div className="row between wrap">
          <input className="input cm-find" type="search" placeholder="Search names, numbers and emails" aria-label="Search conversations" value={find} onChange={(e) => setFind(e.target.value)} />
          <button type="button" className="btn primary" aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? 'Close' : '+ New message'}</button>
        </div>
        {adding && <AddForm only="person" q={INBOX} list={inbox} queues={queues} order={rows.filter((r) => !r.done && queues.find(r) === 'inbox').sort((a, b) => (b.position || 0) - (a.position || 0))} messages={messages} onPerson={(row, m) => { setAdding(false); setOpenId(row.id); messages.send(row.id, m) }} />}
        <div className="chips" role="group" aria-label="Show">
          {SHOW.map((s) => { const n = s.id === 'all' ? 0 : all.filter((x) => s.fits(x.c, x.row)).length; return <button key={s.id} type="button" aria-pressed={pick.id === s.id} onClick={() => setShow(s.id)}>{s.label}{n > 0 && ` (${n})`}</button> })}
        </div>
        <div>
          {shown.map(({ c, row }) => {
            const o = orgById(row.org_id), news = c.failed ? 'Not sent' : c.unread ? 'New reply' : ''
            return (
              <div className="q-row q-chat" key={c.inbox_id}>
                <button type="button" className="q-open" onClick={() => setOpenId(c.inbox_id)}>
                  <IconPeople />
                  <span className="q-t"><b className={c.unread ? 'new' : undefined}>{c.name}</b><small><OrgDot org={o} />{o?.name} · {c.channel === 'text' ? 'Text' : 'Email'}{row.done && ' · Done'}{c.last && ` · ${c.last}`}</small></span>
                  {news && <span className={`q-news${c.failed ? ' bad' : ''}`}>{news}</span>}
                  <span className="cm-when">{when(c.updated_at)}</span>
                </button>
              </div>
            )
          })}
          {!shown.length && <p className="empty">{!inbox.rows ? 'Loading…' : all.length ? 'Nothing matches.' : 'No conversations yet. Press + New message to text or email someone.'}</p>}
        </div>
      </section>
      {setUp && <section className="card" aria-label="Connections">
        <h2>Connections</h2>
        <Service name="Texts" by="Twilio" why={messages.blocked('text')} on={messages.usable('text')} text={`From ${showPhone(messages.number)}`} steps="Texts" />
        <Service name="Email" by="Resend" why={messages.blocked('email')} on={messages.usable('email')} text={`From ${messages.from}`} steps="Email" />
      </section>}
    </div>
  )
}

const Service = ({ name, by, why, on, text, steps }) => (
  <div className="cm-service"><p className="n-state"><i className={on ? 'on' : ''} />{name}, through {by}</p><small>{on ? text : why ? <>Not set up yet. Follow <b>{steps}</b> in docs/messages.md, then redeploy.</> : 'Checking…'}</small></div>
)
