import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../App.jsx'
import { useList } from '../lib/useList.js'
import { BUCKETS, SAMPLE_SCHEDULE, safeUrl } from '../lib/constants.js'
import { pinnedApps } from '../lib/apps.js'
import { IconLeft, IconRight, SectionIcons } from '../components/Icons.jsx'
import { OrgDot } from '../components/OrgTile.jsx'
import OrgSelect from '../components/OrgSelect.jsx'

const PANELS = ['Overview', 'Inbox', 'Schedule', 'Pinned']
// The page title follows the panel in view; the first one is today's overview.
const TITLES = ['Today', 'Inbox', 'Schedule', 'Pinned']
const PANEL_KEY = 'endometer-panel'

export default function Dashboard() {
  const { org, pins } = useApp()
  const inbox = useList('inbox')
  const items = useList('items')
  const links = useList('links')
  const [cur, setCur] = useState(() => { try { return Math.min(+localStorage.getItem(PANEL_KEY) || 0, PANELS.length - 1) } catch { return 0 } })
  const track = useRef(null)
  const inboxInput = useRef(null)

  // Keep the panel in view in step with the dots, whether moved by arrows, dots, keys or a swipe.
  const go = (i, smooth = true) => {
    const n = Math.max(0, Math.min(PANELS.length - 1, i))
    const el = track.current?.children[n]
    if (el) track.current.scrollTo({ left: el.offsetLeft - track.current.offsetLeft, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' })
  }
  useEffect(() => { go(cur, false) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { localStorage.setItem(PANEL_KEY, cur) } catch { /* storage off */ } }, [cur])
  const onScroll = () => {
    const t = track.current
    const i = Math.round(t.scrollLeft / t.clientWidth)
    if (i !== cur) setCur(i)
  }
  const onKey = (e) => {
    if (e.target !== track.current) return
    if (e.key === 'ArrowRight') { e.preventDefault(); go(cur + 1) }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(cur - 1) }
  }

  const rows = inbox.rows || []
  const open = (b) => rows.filter((i) => !i.done && i.bucket === b).length
  const stats = [
    ['Needs you', open('attention'), 'major items only'],
    ['Waiting on others', open('waiting'), 'blocked or stalled'],
    ['Money to sort', open('money'), 'in and out'],
    ['Done', rows.filter((i) => i.done).length, 'ticked off'],
    ['In progress', (items.rows || []).filter((i) => i.status === 'progress').length, 'items'],
  ]
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <div className="page">
      <div className="top">
        <div>
          <div className="dh">
            <h1 aria-live="polite">{TITLES[cur]}</h1>
            <div className="pager">
              <button type="button" className="arr" onClick={() => go(cur - 1)} disabled={cur === 0} aria-label="Previous panel"><IconLeft /></button>
              <button type="button" className="arr" onClick={() => go(cur + 1)} disabled={cur === PANELS.length - 1} aria-label="Next panel"><IconRight /></button>
              <div className="dots" role="group" aria-label="Dashboard panels">
                {PANELS.map((p, i) => <button key={p} type="button" aria-label={p} aria-current={i === cur} onClick={() => go(i)} />)}
              </div>
            </div>
          </div>
          <p className="sub">{today}</p>
        </div>
        <button className="btn primary" type="button" onClick={() => { go(1); setTimeout(() => inboxInput.current?.focus({ preventScroll: true }), 350) }}>+ Add to inbox</button>
      </div>

      <div className="slides" ref={track} onScroll={onScroll} onKeyDown={onKey} tabIndex={0} aria-label="Dashboard panels: swipe, or use the arrows">
        <section className="slide stack" aria-label="Overview">
          <div className="stats">
            {stats.map(([l, n, s]) => <div key={l} className="card stat"><span>{l}</span><strong>{inbox.rows ? n : '–'}</strong><small>{s}</small></div>)}
          </div>
          <section className="card">
            <h2>Next up</h2>
            <List empty="Nothing needs you right now.">
              {rows.filter((i) => !i.done && i.bucket === 'attention').slice(0, 3).map((i) => <InboxRow key={i.id} item={i} compact />)}
            </List>
          </section>
        </section>

        <section className="slide card" aria-label="Inbox">
          <Inbox list={inbox} inputRef={inboxInput} defaultOrg={org} />
        </section>

        <section className="slide card" aria-label="Schedule">
          <div className="sched">
            {SAMPLE_SCHEDULE.map(([t, w], k) => {
              const h = +t.slice(0, 2), next = SAMPLE_SCHEDULE[k + 1] ? +SAMPLE_SCHEDULE[k + 1][0].slice(0, 2) : 24, hr = new Date().getHours()
              return <div key={t} className={hr >= h && hr < next ? 'now' : ''}><span>{t}</span>{w}</div>
            })}
          </div>
          <p className="note">Sample day. Your Outlook calendar fills this once connected.</p>
        </section>

        <section className="slide card" aria-label="Pinned">
          <List empty="Nothing pinned yet.">
            {[
              ...pinnedApps(pins.dash).map((a) => <AppRow key={`app-${a.id}`} app={a} />),
              ...(links.rows || []).filter((l) => l.pinned).map((l) => <PinnedRow key={l.id} link={l} />),
            ]}
          </List>
          <p className="note">Pin <Link to="/more/apps">apps</Link> and <Link to="/more/artifacts">artifacts</Link> to see them here.</p>
        </section>
      </div>
    </div>
  )
}

function List({ children, empty }) {
  const has = Array.isArray(children) ? children.length > 0 : !!children
  return <div className="list">{has ? children : <p className="empty">{empty}</p>}</div>
}

function AppRow({ app }) {
  const Icon = SectionIcons[app.icon]
  return (
    <div className="li">
      <span className="api sm" style={{ background: app.color }}><Icon /></span>
      <div className="t"><b>{app.name}</b><small>{app.text}</small></div>
      <Link className="chip-link" to={app.to} aria-label={`Open ${app.name}`}>Open</Link>
    </div>
  )
}

function PinnedRow({ link }) {
  const { orgById } = useApp()
  const o = orgById(link.org_id)
  const u = safeUrl(link.url)
  return (
    <div className="li">
      <div className="t"><b>{link.title}</b><small><OrgDot org={o} />{o?.name}</small></div>
      {u && <a className="chip-link" href={u} target="_blank" rel="noopener noreferrer">Open ↗</a>}
    </div>
  )
}

function InboxRow({ item, compact, onToggle, onRemove }) {
  const { orgById } = useApp()
  const o = orgById(item.org_id)
  return (
    <div className={`li${item.done ? ' done' : ''}`}>
      {!compact && (
        <button type="button" className="tick" aria-pressed={item.done} aria-label={`${item.done ? 'Mark not done' : 'Mark done'}: ${item.title}`} onClick={onToggle}>
          {item.done ? '✓' : ''}
        </button>
      )}
      <div className="t"><b>{item.title}</b><small><OrgDot org={o} />{o?.name}{item.note ? ` · ${item.note}` : ''}</small></div>
      {item.due && <span className="due">{item.due}</span>}
      {!compact && <button type="button" className="x" aria-label={`Remove ${item.title}`} onClick={onRemove}>×</button>}
    </div>
  )
}

function Inbox({ list, inputRef, defaultOrg }) {
  const [tab, setTab] = useState('attention')
  const [title, setTitle] = useState('')
  const [due, setDue] = useState('')
  const [orgId, setOrgId] = useState('')
  const rows = list.rows || []
  const shown = rows.filter((i) => (tab === 'done' ? i.done : !i.done && i.bucket === tab))
  const tabs = [...BUCKETS, { id: 'done', label: 'Done' }]
  const count = (id) => rows.filter((i) => (id === 'done' ? i.done : !i.done && i.bucket === id)).length

  async function add(e) {
    e.preventDefault()
    try {
      await list.add({ title, due, org_id: defaultOrg || orgId, bucket: tab === 'done' ? 'attention' : tab })
      setTitle(''); setDue('')
      if (tab === 'done') setTab('attention')
    } catch { /* shown as a toast */ }
  }

  return (
    <>
      <div className="chips" style={{ marginBottom: 12 }} role="group" aria-label="Inbox view">
        {tabs.map((t) => <button key={t.id} type="button" aria-pressed={t.id === tab} onClick={() => setTab(t.id)}>{t.label} · {count(t.id)}</button>)}
      </div>
      <List empty={list.rows ? 'Nothing here. Nice.' : 'Loading…'}>
        {shown.map((i) => (
          <InboxRow key={i.id} item={i} onToggle={() => list.update(i.id, { done: !i.done })} onRemove={() => list.remove(i.id)} />
        ))}
      </List>
      <form className="addrow" onSubmit={add}>
        <input ref={inputRef} className="input grow" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Something that needs doing" aria-label="New inbox item" />
        <OrgSelect value={orgId} onChange={setOrgId} className="field inline" />
        <input className="input" style={{ flex: '1 1 110px' }} value={due} onChange={(e) => setDue(e.target.value)} placeholder="When? e.g. Fri" aria-label="Due" />
        <button className="btn primary">Add</button>
      </form>
    </>
  )
}
