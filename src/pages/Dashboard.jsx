import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useApp } from '../App.jsx'
import { useList } from '../lib/useList.js'
import { rowsIn, useQueues } from '../lib/useQueues.js'
import { useProjects } from '../lib/useProjects.js'
import { InsightPanel, InsightTitle } from '../components/Insights.jsx'
import { useAgentNews, useAgents } from '../lib/agents.js'
import { headline } from '../lib/agentModes.js'
import { useProcesses } from '../lib/useProcesses.js'
import { safeUrl } from '../lib/constants.js'
import { pinnedApps } from '../lib/apps.js'
import { useCountdownSetting } from '../lib/useCountdown.js'
import { IconLeft, IconRight, IconSliders, SectionIcons } from '../components/Icons.jsx'
import { OrgDot } from '../components/OrgTile.jsx'
import Money from '../components/Money.jsx'
import Calendar from '../components/Calendar.jsx'
import Processes from '../components/Processes.jsx'
import ProcessTag from '../components/ProcessTag.jsx'
import Projects from '../components/Projects.jsx'
import Schedule from '../components/Schedule.jsx'
import Roadmap from '../components/Roadmap.jsx'
import Status from '../components/Status.jsx'
import Tracking from '../components/Tracking.jsx'
import Performance from '../components/Performance.jsx'
import { activity, buildTracking, inView } from '../lib/tracking.js'
import { useZeros } from '../lib/useZeros.js'
import { today as todayIs } from '../lib/dates.js'
import InboxQueues from '../components/InboxQueues.jsx'
import { useBank } from '../lib/bank.js'
import { useKept } from '../lib/useKept.js'

const PANELS = ['Overview', 'Inbox', 'Schedule', 'Pinned']
// The page title follows the panel in view; the first one is today's overview.
const TITLES = ['Today', 'Inbox', 'Schedule', 'Pinned']
// The last panel is the dashboard's own More: a few sections, always opening on the first one.
const SECTIONS = ['Money', 'Status', 'Projects', 'Processes', 'Tracking', 'Performance', 'Apps', 'Artifacts']
const SCHEDULE = ['Schedule', 'Calendar', 'Roadmap']
const PANEL_KEY = 'endometer-panel'

export default function Dashboard() {
  const { org, pins } = useApp()
  const inbox = useList('inbox')
  const queues = useQueues()
  const items = useList('items')
  const projects = useProjects(items, inbox)
  const processes = useProcesses(items, inbox, queues)
  const agents = useAgents()
  // Leaves out steps an agent is busy with: they only show if it needs you.
  const inboxNow = { ...inbox, rows: inbox.rows?.filter((r) => !agents.working(r)) }
  const [openProcess, setOpenProcess] = useKept('dash-process', null)
  const [openProject, setOpenProject] = useKept('dash-project', null)
  const events = useList('events')
  const routine = useList('routine')
  const roadmap = useList('roadmap')
  const [counting, setCounting] = useCountdownSetting()
  const [showSettings, setShowSettings] = useState(false)
  const [when, setWhen] = useKept('dash-when', SCHEDULE[0])
  const links = useList('links')
  const money = useList('money')
  const bank = useBank(money)
  const launches = useList('launches')
  useAgentNews(useCallback(() => { processes.reload(); money.reload() }, [processes.reload, money.reload])) // eslint-disable-line react-hooks/exhaustive-deps
  const trackers = useList('trackers')
  const logs = useList('tracker_logs')
  const [logDay, setLogDay] = useKept('dash-log-day', todayIs)
  const zeros = useZeros(inbox.rows, trackers.rows)
  const now = todayIs()
  const done = useMemo(() => activity({ inbox: inbox.rows, zeros, items: items.rows, launches: launches.rows, money: money.rows }), [inbox.rows, zeros, items.rows, launches.rows, money.rows, now]) // eslint-disable-line react-hooks/exhaustive-deps
  const tracking = useMemo(() => buildTracking(inView(trackers.rows || [], org), logs.rows || [], done), [trackers.rows, org, logs.rows, done, now]) // eslint-disable-line react-hooks/exhaustive-deps
  const [why, setWhy] = useState(null) // the title whose thinking is open. Moving to another section closes it
  const [section, setSection] = useKept('dash-section', SECTIONS[0])
  const [showQueue, setShowQueue] = useState(null)
  const [cur, setCur] = useState(() => { try { return Math.min(+localStorage.getItem(PANEL_KEY) || 0, PANELS.length - 1) } catch { return 0 } })
  const track = useRef(null)
  const [focusAdd, setFocusAdd] = useState(0) // goes up each time + Add to inbox is pressed

  // Keep the panel in view in step with the dots, whether moved by arrows, dots, keys or a swipe.
  const go = (i, smooth = true) => {
    const n = Math.max(0, Math.min(PANELS.length - 1, i))
    const el = track.current?.children[n]
    if (el) track.current.scrollTo({ left: el.offsetLeft - track.current.offsetLeft, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' })
  }
  useEffect(() => { go(cur, false) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // Opened from a notification: ?see= is inbox or a section, and ?open= is a process.
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    const see = params.get('see'), to = SECTIONS.find((x) => x.toLowerCase() === see)
    if (!see) return
    if (to) setSection(to)
    if (to === 'Processes' && params.get('open')) setOpenProcess(params.get('open'))
    if (to || see === 'inbox') go(to ? PANELS.length - 1 : 1, false)
    setParams({}, { replace: true })
  }, [params]) // eslint-disable-line react-hooks/exhaustive-deps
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

  const rows = inboxNow.rows || []
  const open = (b) => rows.filter((i) => !i.done && !i.queue_id && i.bucket === b).length
  const needsYou = rowsIn(rows, queues, 'inbox')
  const mine = queues.queues.filter((q) => !q.bucket && !q.hidden)
  const heads = mine.map((q) => ({ q, list: rowsIn(rows, queues, q.id) })).filter((x) => x.list.length)
  const stats = [
    ['Needs you', needsYou.length, 'in your inbox'],
    ...(mine.length ? [['In queues', heads.reduce((n, x) => n + x.list.length, 0), 'your own queues']] : []),
    ['Waiting on others', open('waiting'), 'blocked or stalled'],
    ['Money to sort', open('money'), 'in and out'],
    ['Done', rows.filter((i) => i.done).length, 'ticked off'],
    ['In progress', (items.rows || []).filter((i) => i.status === 'progress').length, 'items'],
  ]
  const moneyQueue = queues.queues.find((q) => q.bucket === 'money')
  const title = cur === PANELS.length - 1 ? section : PANELS[cur] === 'Schedule' ? when : TITLES[cur]
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <div className="page">
      <div className="top">
        <div>
          <div className="dh">
            <InsightTitle id={title.toLowerCase()} open={why === title} onToggle={() => setWhy(why === title ? null : title)} aria-live="polite">{title}</InsightTitle>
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
        <button className="btn primary" type="button" onClick={() => { go(1); setFocusAdd((n) => n + 1) }}>+ Add to inbox</button>
      </div>
      {why === title && <InsightPanel id={title.toLowerCase()} title={title} onClose={() => setWhy(null)} />}

      <div className="slides" ref={track} onScroll={onScroll} onKeyDown={onKey} tabIndex={0} aria-label="Dashboard panels: swipe, or use the arrows">
        <section className="slide stack" aria-label="Overview">
          <div className="stats">
            {stats.map(([l, n, s]) => <div key={l} className="card stat"><span>{l}</span><strong>{inbox.rows ? n : '–'}</strong><small>{s}</small></div>)}
          </div>
          <section className="card">
            <h2>Next up</h2>
            <List empty="Nothing needs you right now.">
              {[
                ...needsYou.slice(0, 3).map((i) => <NextRow key={i.id} item={i} step={processes.stepInfo(i)} run={agents.waiting(i)} />),
                ...heads.slice(0, 4).map(({ q, list }) => <NextRow key={list[0].id} item={list[0]} queue={q} step={processes.stepInfo(list[0])} run={agents.waiting(list[0])} />),
              ]}
            </List>
          </section>
        </section>

        <section className="slide" aria-label="Inbox">
          <InboxQueues list={inboxNow} queues={queues} projects={projects} processes={processes} agents={agents} focusAdd={focusAdd} show={showQueue}
            onOpenProject={(id) => { setOpenProject(id); setSection('Projects'); go(PANELS.length - 1) }}
            onOpenProcess={(id) => { setOpenProcess(id); setSection('Processes'); go(PANELS.length - 1) }} />
        </section>

        <section className="slide stack" aria-label="Schedule">
          <div className="q-tabs" role="group" aria-label="Schedule sections">
            {SCHEDULE.map((x) => <button key={x} type="button" aria-pressed={x === when} onClick={() => setWhen(x)}>{x}</button>)}
            {when !== 'Roadmap' && <button type="button" className="set-pill" aria-label="Settings" aria-expanded={showSettings} onClick={() => setShowSettings(!showSettings)}><IconSliders /><span>Settings</span></button>}
          </div>
          {showSettings && when !== 'Roadmap' && (
            <section className="card set-row" aria-label="Schedule settings">
              <div><b>Countdown</b><small>Show how long until each event, in Schedule and Calendar.</small></div>
              <button type="button" className="switch" role="switch" aria-checked={counting} aria-label="Countdown" onClick={() => setCounting(!counting)}>{counting ? 'On' : 'Off'}<span /></button>
            </section>
          )}
          {when === 'Schedule' ? <Schedule events={events} inbox={inbox} routine={routine} counting={counting} /> : when === 'Roadmap' ? (
            <Roadmap roadmap={roadmap} projects={projects} launches={launches} events={events} inbox={inbox} onOpenProject={(id) => { setOpenProject(id); setSection('Projects'); go(PANELS.length - 1) }} />
          ) : <Calendar events={events} inbox={inbox} routine={routine} counting={counting} />}
        </section>

        <section className="slide stack" aria-label="Pinned">
          <div className="q-tabs" role="group" aria-label="Pinned sections">
            {SECTIONS.map((x) => <button key={x} type="button" aria-pressed={x === section} onClick={() => setSection(x)}>{x}</button>)}
          </div>
          {section === 'Money' && (
            <Money list={money} bank={bank} toSort={moneyQueue ? rowsIn(rows, queues, moneyQueue.id) : []}
              onOpenQueue={moneyQueue && !moneyQueue.hidden ? () => { setShowQueue({ id: moneyQueue.id }); go(1) } : null} />
          )}
          {section === 'Status' && <Status />}
          {section === 'Projects' && <Projects projects={projects} items={items} inbox={inbox} queues={queues} openId={openProject} onOpen={setOpenProject} />}
          {section === 'Processes' && <Processes processes={processes} items={items} queues={queues} openId={openProcess} onOpen={setOpenProcess} />}
          {section === 'Tracking' && <Tracking tracking={tracking} trackers={trackers} logs={logs} done={done} day={logDay} onDay={setLogDay} />}
          {section === 'Performance' && (
            <Performance tracking={tracking} trackers={trackers} logs={logs} done={done} onLog={(d) => { setLogDay(d); setSection('Tracking') }} />
          )}
          {section === 'Apps' && (
            <div className="card">
              <List empty="No apps pinned yet.">{pinnedApps(pins.dash).map((a) => <AppRow key={a.id} app={a} />)}</List>
              <p className="note">Pin apps to the dashboard in <Link to="/more/apps">Apps</Link>.</p>
            </div>
          )}
          {section === 'Artifacts' && (
            <div className="card">
              <List empty="No artifacts pinned yet.">{(links.rows || []).filter((l) => l.pinned).map((l) => <PinnedRow key={l.id} link={l} />)}</List>
              <p className="note">Pin saved links in <Link to="/more/artifacts">Artifacts</Link>.</p>
            </div>
          )}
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

// A row in Next up. `queue` is set when it's the first in one of your queues.
function NextRow({ item, queue, step, run }) {
  const { orgById } = useApp()
  const o = orgById(item.org_id)
  return (
    <div className="li">
      <div className="t"><b>{run ? headline(run) : item.title}</b>{step && <ProcessTag step={step} />}<small><OrgDot org={o} />{o?.name}{queue ? ` · next in ${queue.name}` : item.note ? ` · ${item.note}` : ''}</small></div>
      {item.due && <span className="due">{item.due}</span>}
    </div>
  )
}
