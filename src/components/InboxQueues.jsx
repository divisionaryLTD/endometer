import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { INBOX, nowPos, rowsIn } from '../lib/useQueues.js'
import { IconChat, IconPeople, IconChevron, IconGrip, IconInbox, IconOut, IconSliders } from './Icons.jsx'
import { OrgDot } from './OrgTile.jsx'
import OrgSelect from './OrgSelect.jsx'
import ProcessTag from './ProcessTag.jsx'
import AgentReview from './AgentReview.jsx'
import { AgentIcon } from './AgentParts.jsx'
import { headline, nameOf } from '../lib/agentModes.js'
import ProjectSelect from './ProjectSelect.jsx'
import ChatView, { ChatBlocked } from './ChatView.jsx'
import { AttachButton, useFiles, Waiting } from './ChatFiles.jsx'
import MessageView, { ChannelSwitch, MessagesBlocked } from './MessageView.jsx'
import { emailOf, phoneOf } from '../lib/messages.js'
import ClaudeCopy from './ClaudeCopy.jsx'
import NewClaudeChat from './NewClaudeChat.jsx'
import { useInboxPrefs } from '../lib/inboxPrefs.js'
import { useKept } from '../lib/useKept.js'

const PICKS = ['Calls to return', 'Quotes to send', 'Errands', 'Things to buy']
const hasCopy = (c) => !!(c?.in_claude && c.url && c.last) // Claude saves a copy along with each summary: see claudeApp.js
const isQueue = (q) => q.id !== 'inbox'

// The Inbox page: the main inbox, plus as many queues as you like.
// Two views of the same thing: Tabs (one list at a time) and Side by side (a column each).
export default function InboxQueues({ list, queues, projects, processes, agents, chats, messages, onSettings, focusAdd, show, onOpenProject, onOpenProcess }) {
  const { org, orgs, notify } = useApp()
  const prefs = useInboxPrefs(), { view } = prefs
  const [sel, setSel] = useKept('inbox-queue', 'inbox')
  const [panel, setPanel] = useState('') // '', 'new' or 'manage'
  const [newIn, setNewIn] = useState('') // the group a new queue is for
  const [opened, setOpened] = useState(null) // id of a group opened without choosing a queue in it. Otherwise the open group is the one your queue is in
  const [last, setLast] = useKept('inbox-group-last', {}) // the queue you last used in each group
  const [cols, setCols] = useKept('inbox-side-group', '') // Side by side: '' for everything, 'none' for queues in no group, or a group id
  const [drag, setDrag] = useState(null) // id of the row being dragged
  const [over, setOver] = useState(null) // what it's over: a row id, or q: and a queue id
  const [menu, setMenu] = useState(null) // { id, el } of the open Move menu. With projects: true it's choosing a project
  const [chatId, setChatId] = useKept('inbox-chat', null) // id of the row whose chat is open
  const [review, setReview] = useState(null) // id of the row whose agent you're answering
  const [anew, setAnew] = useState(null) // id of the row getting a new chat in Claude
  const [only, setOnly] = useState('') // show one project's tasks: '' for everything, 'none' for no project, 'steps' for steps of processes, 'chats' for Claude chats, 'people' for chats with people, or a project id
  const inboxInput = useRef(null)

  const setView = (v) => { prefs.set({ view: v }); setMenu(null) }

  // + Add to inbox at the top of the page
  useEffect(() => {
    if (!focusAdd) return
    setSel('inbox'); setPanel(''); setOpened(null); if (prefs.chats !== 'side' || innerWidth <= 760) setChatId(null)
    const t = setTimeout(() => inboxInput.current?.focus({ preventScroll: true }), 350)
    return () => clearTimeout(t)
  }, [focusAdd])

  // Opened at a particular queue, e.g. from Money
  useEffect(() => { if (!show) return; if (show.chat) { setChatId(show.chat); return } setSel(show.id); setPanel(''); setOpened(null); setCols('') }, [show])
  // A reply can bring back a row you'd finished, or make a new one.
  const replied = messages.list.filter((c) => c.unread && !list.rows?.some((r) => r.id === c.inbox_id && !r.done)).map((c) => c.updated_at).join()
  useEffect(() => { if (replied && list.rows) list.reload() }, [replied, !list.rows])

  const rows = list.rows || []
  const all = [INBOX, ...queues.queues]
  const inQueue = (id) => rowsIn(rows, queues, id)
  // What's in view: the same, less anything the project filter leaves out.
  const filter = only === 'none' || only === 'steps' || only === 'agents' || only === 'chats' || only === 'people' || projects.byId(only) ? only : ''
  const inView = (r) => !filter || (filter === 'steps' ? !!processes.stepInfo(r) : filter === 'agents' ? !!agents.waiting(r) : filter === 'chats' ? !!chats.of(r) : filter === 'people' ? !!messages.of(r) : filter === 'none' ? !projects.byId(r.project_id) : r.project_id === filter)
  const visible = (id) => inQueue(id).filter(inView)
  const visibleDone = (id) => rowsIn(rows, queues, id, true).filter(inView)
  // A queue for another organisation still shows if something in view is waiting in it, so nothing goes missing.
  const fits = (q) => !isQueue(q) || (!q.hidden && ((!org && (!q.org_id || orgs.some((o) => o.id === q.org_id))) || !q.org_id || q.org_id === org || inQueue(q.id).length > 0))
  const shown = all.filter(fits)
  const cur = shown.find((q) => q.id === sel) || INBOX
  const hidden = queues.queues.filter((q) => q.hidden).length
  // Groups for the organisation in view, and the queues in them. A queue whose group isn't in view stands on its own.
  const groups = queues.groups.filter((g) => (org ? g.org_id === org : orgs.some((o) => o.id === g.org_id)))
  const groupOf = (q) => groups.find((g) => g.id === q.group_id)
  const inGroup = (g) => shown.filter((q) => q.group_id === g.id)
  const loose = shown.filter((q) => !groupOf(q))
  const openGroup = groups.find((g) => g.id === opened) || groupOf(cur)
  const waiting = (list) => list.reduce((n, q) => n + visible(q.id).length, 0)
  const side = cols === 'none' || groups.some((g) => g.id === cols) ? cols : ''
  const columns = !side || !groups.length ? shown : [INBOX, ...(side === 'none' ? loose.filter(isQueue) : inGroup({ id: side }))]

  function choose(q) {
    setSel(q.id); setPanel(''); setOpened(null)
    if (groupOf(q)) setLast({ ...last, [q.group_id]: q.id })
  }
  function toggleGroup(g) {
    const list = inGroup(g)
    if (panel !== 'manage' && openGroup?.id === g.id) { setOpened(null); if (groupOf(cur)) choose(INBOX) }
    else if (list.length) choose(list.find((q) => q.id === last[g.id]) || list[0])
    else { setPanel(''); setOpened(g.id) }
  }
  const startNew = (groupId = '') => { setNewIn(groupId); setPanel(groupId ? 'new' : 'pick') }

  // Puts a row into a queue: before or after another row, or at the end (the top, for the inbox).
  function place(row, q, target, after) {
    if (!row || target?.id === row.id) return
    const same = queues.find(row) === q.id && !row.done
    const others = inQueue(q.id).filter((r) => r.id !== row.id)
    const dir = isQueue(q) ? 1 : -1
    const at = target ? others.findIndex((r) => r.id === target.id) + (after ? 1 : 0) : isQueue(q) ? others.length : 0
    const patch = { done: false, ...queues.fieldsFor(q) }
    if (queues.ready) {
      const prev = others[at - 1]?.position, next = others[at]?.position
      if (prev == null) patch.position = next == null ? nowPos() : isQueue(q) || target ? next - dir : Math.max(next + 1, nowPos())
      else if (next == null) patch.position = target || !isQueue(q) ? prev + dir : Math.max(prev + 1, nowPos())
      else if (Math.abs(next - prev) > 0.001) patch.position = (prev + next) / 2
      else {
        // No room between the two, so number the whole queue again.
        const order = [...others]; order.splice(at, 0, row)
        order.forEach((r, k) => { const position = others[0].position + k * dir; if (r.id === row.id) patch.position = position; else if (r.position !== position) list.update(r.id, { position }) })
      }
    } else if (same) return
    const before = Object.fromEntries(Object.keys(patch).map((k) => [k, row[k] ?? null]))
    list.update(row.id, patch)
    if (!same) notify(`${row.done ? 'Put back in' : 'Moved to'} ${q.name}`, () => list.update(row.id, { ...before, done: !!row.done }))
  }
  const finish = (row) => (agents.waiting(row) ? setReview(row.id) : processes.stepInfo(row) ? processes.finish(row) : projects.finish(row))
  const putBack = (row) => (processes.stepInfo(row) ? processes.putBack(row) : list.update(row.id, { done: false }))
  // One that lives in Claude opens a window there. Any other opens here.
  const openChat = (row) => { setMenu(null); if (messages.of(row)) { setChatId(row.id); return } const c = chats.of(row); if (chats.unlinked(c)) chats.inApp(row); else if (c?.in_claude) chats.inClaude(row); else setChatId(row.id) }
  // Turns a task into a chat about it. It keeps its place.
  const askAbout = async (row) => { if (chats.engine === 'app') chats.inApp(row); else if (chats.engine === 'claude') chats.inClaude(row); else if (await chats.start(row.id)) setChatId(row.id) }
  const canAsk = (row) => chats.usable && !chats.of(row) && !messages.of(row) && !row.about && !processes.stepInfo(row) && !agents.runFor(row)
  const removeRow = (row) => {
    // A chat can't be put back, so it asks first.
    if (messages.of(row)) { if (window.confirm(`Remove "${row.title}"? Everything said goes too, and can't be undone.`)) api.clearMessageFiles(row.id).catch(() => {}).then(() => list.remove(row.id)); return }
    if (chats.of(row)) { if (window.confirm(`Remove "${row.title}"? Its chat with Claude goes too, and can't be undone.`)) api.clearChatFiles(row.id).catch(() => {}).then(() => list.remove(row.id)); return }
    list.remove(row.id); notify('Removed', () => list.add(row).catch(() => {}))
  }

  const stop = () => { setDrag(null); setOver(null); if (drag) setOpened(null) }
  // Dragging something onto a group opens it, so you can drop it on the right queue.
  const hoverGroup = (g) => (e) => { hover(`g:${g.id}`)(e); if (drag && openGroup?.id !== g.id) setOpened(g.id) }
  const hover = (key) => (e) => { if (!drag) return; e.preventDefault(); e.stopPropagation(); if (over !== key) setOver(key) }
  const dropOn = (q, target) => (e) => {
    e.preventDefault(); e.stopPropagation()
    const row = rows.find((r) => r.id === drag)
    stop()
    if (!row) return
    const order = inQueue(q.id), from = order.indexOf(row)
    place(row, q, target, target && from > -1 && from < order.indexOf(target)) // dragged down the same list: lands below
  }
  const rowProps = (row, q, k) => ({
    row, project: projects.byId(row.project_id), step: processes.stepInfo(row), run: agents.waiting(row), chat: chats.of(row), person: messages.of(row), replying: chats.replying(chats.of(row)), chatOpen: !!(chat || person) && chatId === row.id, slim: !!(chat || person), onChat: () => openChat(row), onRead: () => { setMenu(null); setChatId(row.id) }, onReview: () => setReview(row.id), n: isQueue(q) ? k + 1 : 0, next: isQueue(q) && k === 0, fading: drag === row.id, over: over === row.id && drag !== row.id,
    menuOpen: menu?.id === row.id, onDone: () => finish(row), onMenu: (e) => setMenu(menu?.id === row.id ? null : { id: row.id, el: e.currentTarget }),
    drag: {
      draggable: true, onDragEnd: stop, onDragOver: hover(row.id), onDrop: dropOn(q, row),
      onDragStart: (e) => { e.dataTransfer.setData('text/plain', row.title); e.dataTransfer.effectAllowed = 'move'; setMenu(null); setDrag(row.id) },
    },
  })

  // The Move menu's second page: open projects in the same organisation as the task.
  function projectItems(row) {
    const pick = projects.open.filter((p) => p.org_id === row.org_id && p.id !== row.project_id).map((p) => ({ label: p.title, run: () => projects.link(row, p) }))
    const create = async () => {
      const title = window.prompt('Name the new project')?.trim()
      const p = title && (await projects.create(title, row.org_id))
      if (p) projects.link(row, p)
    }
    return [pick, [{ label: '+ New project…', run: create }]]
  }
  function menuItems() {
    const row = rows.find((r) => r.id === menu.id)
    if (!row) return []
    if (menu.projects) return projectItems(row)
    const q = all.find((x) => x.id === queues.find(row)), order = visible(q.id), k = order.indexOf(row)
    const to = (l) => l.filter((x) => x.id !== q.id).map((x) => ({ label: x.name, org: groups.length && !org && isQueue(x) ? orgs.find((o) => o.id === x.org_id) || {} : null, run: () => place(row, x) }))
    const named = (head, l) => (l.length ? [{ head }, ...l] : [])
    const places = !groups.length ? [to(shown)] : [to([INBOX]),
      ...groups.map((g) => named(org ? g.name : `${g.name}, ${orgs.find((o) => o.id === g.org_id)?.name}`, to(inGroup(g)))),
      named('Not in a group', to(loose.filter(isQueue)))]
    const more = []
    if (queues.ready && k > 0) more.push({ label: 'Move to the front', run: () => place(row, q, order[0]) }, { label: 'Move up', run: () => place(row, q, order[k - 1]) })
    if (queues.ready && k < order.length - 1) more.push({ label: 'Move down', run: () => place(row, q, order[k + 1], true) })
    const step = processes.stepInfo(row)
    more.push(step ? { label: 'Stop this run', run: () => processes.stop(step.run) } : { label: 'Remove', run: () => removeRow(row) })
    const p = projects.byId(row.project_id), mine = []
    if (step) mine.push({ label: 'Open process', run: () => onOpenProcess(step.process.id) })
    else if (projects.ready) {
      if (p && onOpenProject) mine.push({ label: 'Open project', run: () => onOpenProject(p.id) })
      mine.push({ label: p ? 'Change project…' : 'Add to project…', run: () => setMenu({ ...menu, projects: true }) })
      if (p) mine.push({ label: 'Remove from project', run: () => projects.link(row, null) })
    }
    const read = hasCopy(chats.of(row)) ? [{ label: 'Read the copy here', icon: <IconChat size={18} />, run: () => setChatId(row.id) }] : []
    return [read, canAsk(row) ? [{ label: 'Ask Claude about this', icon: <IconChat size={18} />, run: () => askAbout(row) }]
      : chats.claudeReady && chats.of(row)?.url ? [{ label: 'Start a new chat in Claude', icon: <IconOut />, run: () => setAnew(row.id) }] : [], ...places, mine, more]
  }

  async function removeQueue(q) {
    const ids = rows.filter((r) => r.queue_id === q.id).map((r) => r.id)
    if (!(await queues.remove(q.id))) return
    list.reload()
    notify('Queue deleted. Anything in it is back in the inbox.', async () => {
      if (!(await queues.add(q))) return
      await Promise.all(ids.map((id) => list.update(id, { queue_id: q.id })))
    })
  }
  async function removeGroup(g) {
    const ids = queues.queues.filter((q) => q.group_id === g.id).map((q) => q.id)
    if (!(await queues.removeGroup(g.id))) return
    notify('Group deleted. Its queues are still here.', async () => {
      if (await queues.addGroup(g)) await Promise.all(ids.map((id) => queues.update(id, { group_id: g.id })))
    })
  }
  async function createGroup({ name, org_id, ids }) {
    const g = await queues.addGroup({ name, org_id })
    if (!g) return
    await Promise.all(ids.map((id) => queues.update(id, { group_id: g.id })))
    setPanel(''); setCols(g.id)
    const first = queues.queues.find((q) => ids.includes(q.id) && !q.hidden)
    if (first) { setSel(first.id); setOpened(null) } else setOpened(g.id)
  }

  const chatRow = rows.find((r) => r.id === chatId && !r.done), its = chats.of(chatRow), chat = its?.in_claude && !hasCopy(its) ? null : its
  const person = messages.of(chatRow)
  const fresh = rows.find((r) => !r.done && r.id !== chatId && (chats.of(r)?.unread || messages.of(r)?.unread))
  const queueOf = (row) => all.find((q) => q.id === queues.find(row)) || INBOX
  const chatView = person ? <MessageView key={chatRow.id} row={chatRow} chat={person} messages={messages} place={prefs.chats} where={queueOf(chatRow).name} back={view === 'side' ? 'Inbox' : cur.name}
    onDone={() => { setChatId(null); finish(chatRow) }} onClose={() => setChatId(null)} onNext={fresh && (() => openChat(fresh))} /> : chat && (chat.in_claude ? <ClaudeCopy key={chatRow.id} row={chatRow} chat={chat} place={prefs.chats} where={queueOf(chatRow).name} back={view === 'side' ? 'Inbox' : cur.name} onOpen={() => openChat(chatRow)} onClose={() => setChatId(null)} /> : <ChatView key={chatRow.id} row={chatRow} chat={chat} chats={chats} place={prefs.chats} where={queueOf(chatRow).name} back={view === 'side' ? 'Inbox' : cur.name}
    onPlace={(p) => prefs.set({ chats: p })} onSettings={onSettings} onDone={() => { setChatId(null); finish(chatRow) }} onClose={() => setChatId(null)} onNext={fresh && (() => openChat(fresh))} onAdded={list.reload} />)

  const asking = review && agents.waiting(rows.find((r) => r.id === review) || {})
  const renew = anew && rows.find((r) => r.id === anew)
  const newButton = <button type="button" className="q-new" onClick={() => startNew(view === 'side' && groups.some((g) => g.id === side) ? side : '')} disabled={!queues.ready}>{queues.groupsReady ? '+ New' : '+ New queue'}</button>
  const queueTab = (q) => (
    <button key={q.id} type="button" className={over === `q:${q.id}` ? 'over' : undefined} aria-pressed={q.id === cur.id && panel !== 'manage'}
      onClick={() => choose(q)} onDragOver={hover(`q:${q.id}`)} onDragLeave={() => setOver(null)} onDrop={dropOn(q)}>
      {!isQueue(q) && <IconInbox />}{q.name}<span className="n">{visible(q.id).length}</span>
    </button>
  )
  const addForm = (q, extra) => <AddForm key={`add-${q.id}-${filter}`} projects={projects} startIn={projects.byId(filter)} q={q} list={list} queues={queues} chats={chats} messages={messages} onPerson={(row, m) => { setChatId(row.id); messages.send(row.id, m) }} onChat={(row, text, files) => { setChatId(row.id); chats.ask(row.id, text, files) }} order={inQueue(q.id)} inputRef={isQueue(q) ? null : inboxInput} {...extra} />

  // In place of the list, the chat is all there is until you go back.
  if (chatView && prefs.chats === 'place') return chatView

  return (
    <div className={chatView && prefs.chats === 'side' ? 'chat-split' : undefined}>
    <div className="stack">
      <div className="row between wrap q-bar">
        <div className="seg q-view" role="group" aria-label="View">
          <button type="button" aria-pressed={view === 'tabs'} onClick={() => setView('tabs')}>Tabs</button>
          <button type="button" aria-pressed={view === 'side'} onClick={() => setView('side')}>Side by side</button>
        </div>
        <div className="row wrap">
        {((projects.ready && projects.all.length > 0) || processes.all.length > 0 || agents.all.length > 0 || chats.any || messages.any) && (
          <select className="input pj-filter" aria-label="Show tasks for" value={filter} onChange={(e) => { setOnly(e.target.value); setMenu(null) }}>
            <option value="">All tasks</option>
            {projects.ready && <option value="none">No project</option>}
            {processes.all.length > 0 && <option value="steps">Process steps</option>}
            {agents.all.length > 0 && <option value="agents">From agents</option>}
            {chats.any && <option value="chats">Claude chats</option>}
            {messages.any && <option value="people">Chats with people</option>}
            {projects.ready && projects.all.filter((p) => p.status !== 'done' || p.id === filter).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        )}
        {queues.ready && <button type="button" className="btn ghost" aria-pressed={panel === 'manage'} onClick={() => setPanel(panel === 'manage' ? '' : 'manage')}>Manage<span className="q-word">queues</span>{hidden ? ` · ${hidden} hidden` : ''}</button>}
        <button type="button" className="btn ghost in-set" aria-haspopup="dialog" onClick={onSettings}><IconSliders /> Settings</button>
        </div>
      </div>

      {queues.loaded && !queues.ready && <p className="notice" style={{ margin: 0 }}>Adding your own queues isn't switched on yet. Run <b>supabase/migrations/20261224150000_queues.sql</b> in Endometer's Supabase project, then reload this page.</p>}

      {view === 'tabs' && (
        <Tabs current={panel === 'manage' ? null : `${openGroup?.id} ${cur.id}`}>
          {queueTab(INBOX)}
          {groups.map((g) => (
            <button key={g.id} type="button" className={`q-gtab${over === `g:${g.id}` ? ' over' : ''}`} aria-expanded={openGroup?.id === g.id && panel !== 'manage'}
              onClick={() => toggleGroup(g)} onDragOver={hoverGroup(g)} onDragLeave={() => setOver(null)} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); stop() }}>
              <IconChevron />{!org && <OrgDot org={orgs.find((o) => o.id === g.org_id)} />}{g.name}<span className="n">{waiting(inGroup(g))}</span>
            </button>
          ))}
          {loose.filter(isQueue).map(queueTab)}
          {newButton}
        </Tabs>
      )}
      {view === 'tabs' && panel !== 'manage' && openGroup && (
        <div className="q-group">
          <p><b>{openGroup.name}</b> · {orgs.find((o) => o.id === openGroup.org_id)?.name}{!inGroup(openGroup).length && ' · No queues in it yet'}</p>
          <Tabs label={`Queues in ${openGroup.name}`} current={cur.id}>
            {inGroup(openGroup).map(queueTab)}
            <button type="button" className="q-new" onClick={() => startNew(openGroup.id)}>+ Queue</button>
          </Tabs>
        </div>
      )}
      {view === 'side' && panel !== 'manage' && groups.length > 0 && (
        <Tabs label="Which queues to show" current={side}>
          {[{ id: '', name: 'Everything' }, ...groups, { id: 'none', name: 'Not in a group' }].map((g) => (
            <button key={g.id} type="button" aria-pressed={side === g.id} onClick={() => setCols(g.id)}>
              {g.org_id && !org && <OrgDot org={orgs.find((o) => o.id === g.org_id)} />}{g.name}{g.id && <span className="n">{waiting(g.org_id ? inGroup(g) : loose.filter(isQueue))}</span>}
            </button>
          ))}
        </Tabs>
      )}

      {(panel === 'new' || panel === 'pick' || panel === 'group') && (
        <section className="card stack">
          {panel !== 'new' && queues.groupsReady && <div className="row"><div className="seg q-view" role="group" aria-label="What to add">
            <button type="button" aria-pressed={panel === 'pick'} onClick={() => setPanel('pick')}>Queue</button>
            <button type="button" aria-pressed={panel === 'group'} onClick={() => setPanel('group')}>Group</button>
          </div></div>}
          {panel === 'group' ? <NewGroup org={org} orgs={orgs} queues={queues} onClose={() => setPanel('')} onCreate={createGroup} />
            : <NewQueue key={newIn} group={panel === 'new' ? queues.groups.find((g) => g.id === newIn) : null} org={org} orgs={orgs} onClose={() => setPanel('')}
              onCreate={async (q) => { const r = await queues.add(q); if (r) { setSel(r.id); if (r.group_id) setLast({ ...last, [r.group_id]: r.id }); setPanel(''); setOpened(null); if (side && side !== r.group_id) setCols('') } }} />}
        </section>
      )}
      {panel === 'manage' && <Manage queues={queues} orgs={orgs} count={(id) => inQueue(id).length} onNew={() => startNew()} onNewGroup={() => setPanel('group')} onRemove={removeQueue} onRemoveGroup={removeGroup} onClose={() => setPanel('')} />}

      {panel !== 'manage' && view === 'tabs' && (
        <section className="card stack" aria-label={cur.name} onDragOver={hover(`q:${cur.id}`)} onDrop={dropOn(cur)}>
          {isQueue(cur) && visible(cur.id).length > 0 && <button type="button" className="btn primary q-serve" onClick={() => finish(visible(cur.id)[0])}>Done, next one</button>}
          {addForm(cur)}
          <div>
            {visible(cur.id).map((r, k) => <Row key={r.id} {...rowProps(r, cur, k)} />)}
            {!visible(cur.id).length && <p className="empty">{!list.rows ? 'Loading…' : filter ? 'Nothing here with this filter.' : isQueue(cur) ? 'Nothing waiting. Add something, or move it here from the inbox.' : 'Nothing here. Nice.'}</p>}
          </div>
          <DoneList key={`done-${cur.id}`} rows={visibleDone(cur.id)} onBack={putBack} stepInfo={processes.stepInfo} onRemove={removeRow} />
        </section>
      )}

      {panel !== 'manage' && view === 'side' && (
        <div className="q-cols">
          {columns.map((q) => {
            const order = visible(q.id)
            return (
              <section key={q.id} className={`q-col${isQueue(q) ? '' : ' main-inbox'}${over === `q:${q.id}` ? ' over' : ''}`} aria-label={q.name}
                onDragOver={hover(`q:${q.id}`)} onDrop={dropOn(q)}>
                <div className="q-col-head">
                  <h2>{q.name}</h2><span className="muted">{order.length}</span>
                  {isQueue(q) && order.length > 0 && <button type="button" className="btn ghost" onClick={() => finish(order[0])}>Done, next</button>}
                </div>
                {addForm(q, { compact: true })}
                {order.map((r, k) => <Row key={r.id} card {...rowProps(r, q, k)} />)}
                {!order.length && <p className="empty">{!list.rows ? 'Loading…' : 'Nothing waiting.'}</p>}
                <DoneList rows={visibleDone(q.id)} onBack={putBack} stepInfo={processes.stepInfo} onRemove={removeRow} />
              </section>
            )
          })}
          {newButton}
        </div>
      )}
      {renew && <NewClaudeChat row={renew} said={chats.of(renew)?.in_claude ? renew.note || renew.title : 'Carry on from here.'} onStart={(message) => (chats.engine === 'app' ? chats.inApp(renew, message) : chats.inClaude(renew, message, null, true))} onClose={() => setAnew(null)} />}
      {asking && <AgentReview key={asking.id} run={asking} agents={agents} step={processes.stepInfo(rows.find((r) => r.id === review))} onClose={() => setReview(null)} />}
      {menu && <Menu key={menu.projects ? 'projects' : 'move'} el={menu.el} groups={menuItems()} onClose={() => setMenu(null)} />}
    </div>
    {chatView}
    </div>
  )
}

// Keeps the chosen tab in view when there are more than fit (phones).
function Tabs({ current, label = 'Inbox and queues', children }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current, on = el.querySelector('[aria-pressed="true"], [aria-expanded="true"]')
    if (on) el.scrollLeft = on.offsetLeft - 16
  }, [current])
  return <div className="q-tabs" role="group" aria-label={label} ref={ref}>{children}</div>
}

function Row({ row, project, step, run, chat, person, replying, chatOpen, slim, onChat, onRead, onReview, n, next, card, fading, over, menuOpen, onDone, onMenu, drag }) {
  const { orgById } = useApp()
  const o = orgById(row.org_id)
  if (person) {
    const news = person.failed ? 'Not sent' : person.unread ? 'New reply' : ''
    return (
      <div className={`q-row q-chat${card ? ' q-card' : ''}${next ? ' next' : ''}${over ? ' over' : ''}${fading ? ' fading' : ''}${chatOpen ? ' open' : ''}`} {...drag}>
        {!card && <IconGrip />}
        {n > 0 && <span className="q-n">{n}</span>}
        <button type="button" className="q-open" aria-expanded={chatOpen} onClick={onChat}>
          <IconPeople />
          <span className="q-t">
            <b className={person.unread ? 'new' : undefined}>{row.title}</b>
            <small><OrgDot org={o} />{next && !card && !slim ? 'Next up · ' : ''}{o?.name}{project && <> · <span className="pj-tag">{project.title}</span></>} · {person.last || (person.channel === 'text' ? 'Text' : 'Email')}</small>
          </span>
          {news && <span className={`q-news${person.failed ? ' bad' : ''}`}>{news}</span>}
        </button>
        <button type="button" className="btn ghost q-move" aria-haspopup="menu" aria-expanded={menuOpen} aria-label={`Move: ${row.title}`} onClick={onMenu}><span>Move</span><IconChevron /></button>
      </div>
    )
  }
  if (chat) {
    const news = replying ? 'Replying' : chat.status === 'failed' ? 'Needs another go' : chat.unread ? 'New reply' : '', small = card || slim
    return (
      <div className={`q-row q-chat${card ? ' q-card' : ''}${next ? ' next' : ''}${over ? ' over' : ''}${fading ? ' fading' : ''}${chatOpen ? ' open' : ''}`} {...drag}>
        {!card && <IconGrip />}
        {n > 0 && <span className="q-n">{n}</span>}
        {chat.in_claude && <button type="button" className="q-tick" aria-label={`Mark done: ${row.title}`} onClick={onDone}><span className="tick" /></button>}
        <button type="button" className="q-open" aria-expanded={chat.in_claude ? undefined : chatOpen} onClick={onChat}>
          {!chat.in_claude && <IconChat />}
          <span className="q-t">
            <b className={chat.unread ? 'new' : undefined}>{row.title}</b>
            <small title={chat.in_claude && chat.last ? chat.last : undefined}><OrgDot org={o} />{next && !small ? 'Next up · ' : ''}{o?.name}{project && <> · <span className="pj-tag">{project.title}</span></>} · {chat.in_claude ? <span className="q-out">{!chat.url ? 'Press send in Claude' : chat.last ? <>{chat.last}<span className="sr"> Opens in Claude</span></> : 'Opens in Claude'} <IconOut /></span> : small || !chat.last ? 'Claude chat' : chat.last.replace(/[*_`#]|\[\d+\]\([^)]*\)/g, '')}</small>
          </span>
          {news && <span className="q-news">{news}</span>}
        </button>
        {hasCopy(chat) && !small && <button type="button" className="btn ghost q-read" aria-label={`Read the copy: ${row.title}`} onClick={onRead}>Read</button>}
        <button type="button" className="btn ghost q-move" aria-haspopup="menu" aria-expanded={menuOpen} aria-label={`Move: ${row.title}`} onClick={onMenu}><span>Move</span><IconChevron /></button>
      </div>
    )
  }
  return (
    <div className={`q-row${card ? ' q-card' : ''}${next ? ' next' : ''}${over ? ' over' : ''}${fading ? ' fading' : ''}`} {...drag}>
      {!card && <IconGrip />}
      {n > 0 && <span className="q-n">{n}</span>}
      {run ? <span className="q-tick ag-lead"><AgentIcon /></span> : <button type="button" className="q-tick" aria-label={`Mark done: ${row.title}`} onClick={onDone}><span className="tick" /></button>}
      <div className="q-t">
        <b>{run ? headline(run) : row.title}</b>
        {step && <ProcessTag step={step} />}
        <small><OrgDot org={o} />{next && !card ? 'Next up · ' : ''}{o?.name}{project && <> · <span className="pj-tag">{project.title}</span></>}{run ? ` · ${step ? row.title : nameOf(run)}` : row.note ? ` · ${row.note}` : ''}{row.due && <span className="q-due-in"> · <strong>{row.due}</strong></span>}</small>
      </div>
      {row.due && !card && <span className="due">{row.due}</span>}
      {run && <button type="button" className={`btn sm ${next ? 'soft' : 'primary'}`} onClick={onReview}>Review</button>}
      {row.about?.startsWith('mail:') && <Link className={`btn sm ${next ? 'soft' : 'ghost'}`} to={`/more/comms?mail=${encodeURIComponent(row.about.split('|').pop())}`}>Open email</Link>}
      {row.about?.startsWith('bank:') && <Link className={`btn sm ${next ? 'soft' : 'primary'}`} to="/more/integrations">Fix it</Link>}
      <button type="button" className="btn ghost q-move" aria-haspopup="menu" aria-expanded={menuOpen} aria-label={`Move: ${row.title}`} onClick={onMenu}><span>Move</span><IconChevron /></button>
    </div>
  )
}

// Sits over the page, so the panel's edges never cut it off.
function Menu({ el, groups, onClose }) {
  const ref = useRef(null)
  const [pos, setPos] = useState({ visibility: 'hidden' })
  useLayoutEffect(() => {
    const b = el.getBoundingClientRect(), h = ref.current.scrollHeight + 2, below = innerHeight - b.bottom - 12, above = b.top - 12
    const up = h > below && above > below
    setPos({ left: Math.max(8, Math.min(b.right - 230, innerWidth - 238)), maxHeight: up ? above : below, ...(up ? { bottom: innerHeight - b.top + 4 } : { top: b.bottom + 4 }) })
    ref.current.querySelector('button')?.focus({ preventScroll: true })
  }, [el])
  const top = useRef(el.getBoundingClientRect().top)
  useEffect(() => {
    const moved = () => { if (Math.abs(el.getBoundingClientRect().top - top.current) > 24) onClose() } // the page was scrolled away
    const out = (e) => { if (!ref.current?.contains(e.target) && !el.contains(e.target)) onClose() }
    const key = (e) => {
      if (e.key === 'Escape') { onClose(); el.focus() }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const b = [...ref.current.querySelectorAll('button')]
        b[(b.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length]?.focus()
      }
    }
    document.addEventListener('mousedown', out); document.addEventListener('scroll', moved, true); document.addEventListener('keydown', key); addEventListener('resize', onClose)
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('scroll', moved, true); document.removeEventListener('keydown', key); removeEventListener('resize', onClose) }
  }) // eslint-disable-line react-hooks/exhaustive-deps
  return createPortal(
    <div className="menu q-menu" role="menu" ref={ref} style={pos}>
      {groups.map((g, i) => g.length > 0 && (
        <div key={i}>{groups.slice(0, i).some((x) => x.length > 0) && <div className="menu-sep" />}
          {g.map((x, k) => (x.head ? <div key={k} className="q-head">{x.head}</div> : <button key={k} type="button" role="menuitem" onClick={() => { onClose(); x.run() }}>{x.icon}{x.org && <OrgDot org={x.org} />}{x.label}</button>))}
        </div>
      ))}
    </div>, document.body)
}

// `only` leaves out the choice of what to add: 'person' is always a chat with someone.
// `project` adds everything to that one project. Otherwise `projects` offers a choice, beginning with `startIn`.
export function AddForm({ q, list, queues, order, inputRef, compact, project, projects, startIn, chats, onChat, messages, onPerson, only, children }) {
  const { org } = useApp()
  const [open, setOpen] = useState(!compact)
  const [title, setTitle] = useState('')
  const [due, setDue] = useState('')
  const [kind, setKind] = useState(only || 'task') // or 'person' or 'chat' (with Claude), where there's a choice
  const chatting = !!chats && kind === 'chat', writing = !!messages && kind === 'person'
  const [by, setBy] = useState('text') // or 'email'
  const [who, setWho] = useState({ name: '', text: '', email: '', subject: '' })
  const [bad, setBad] = useState(false) // the number or address isn't one
  const fill = (k) => ({ value: who[k], onChange: (e) => { setWho({ ...who, [k]: e.target.value }); setBad(false) } })
  const files = useFiles()
  const [orgId, setOrgId] = useState(startIn?.org_id || q.org_id || '')
  const [projectId, setProjectId] = useState(startIn?.id || '')
  const own = useRef(null)
  const [busy, setBusy] = useState(false) // so pressing twice never sends twice
  const input = inputRef || own

  // Starts a chat with someone and sends them the first message.
  async function write() {
    const to = by === 'text' ? phoneOf(who.text) : emailOf(who.email), body = title.trim(), name = who.name.trim()
    if (!to) { setBad(true); return }
    if (!messages.usable(by) || !body) return
    const last = order[order.length - 1]?.position ?? 0
    const r = await list.add({ title: name, org_id: org || orgId, ...queues.fieldsFor(q), ...(queues.ready ? { position: Math.max(nowPos(), (isQueue(q) ? last : order[0]?.position ?? 0) + 0.01) } : {}) }).catch(() => null) // shown as a toast
    if (!r) return
    if (!(await messages.start(r.id, { name, phone: by === 'text' ? to : null, email: by === 'email' ? to : null, channel: by }))) { list.remove(r.id); return }
    setTitle(''); setWho({ name: '', text: '', email: '', subject: '' }); setKind(only || 'task')
    onPerson(r, { channel: by, subject: by === 'email' ? who.subject.trim() : null, body, files: [] })
  }
  async function add(front) {
    const said = title.trim()
    const row = { ...(chatting ? { title: shorten(said) } : { title, due }), org_id: project?.org_id || org || orgId, ...queues.fieldsFor(q) }
    const p = project || projects?.byId(projectId)
    if (p && !chatting) row.project_id = p.id
    if (queues.ready) {
      const last = order[order.length - 1]?.position ?? 0
      row.position = front && order.length ? order[0].position - 1 : Math.max(nowPos(), (isQueue(q) ? last : order[0]?.position ?? 0) + 0.01)
    }
    if (chatting) {
      if (chats.blocked || !said) return
      let r = null
      if (chats.engine === 'app') {
        // The note keeps the whole message, in case you need to send it again.
        if (said !== row.title) row.note = said
        if (await chats.inApp(null, said, async () => (r = await list.add(row)))) { setTitle(''); setKind('task') } else if (r) list.remove(r.id)
        return
      }
      if (chats.engine === 'claude') {
        if (await chats.inClaude(null, said, async () => (r = await list.add(row)))) { setTitle(''); setKind('task') } else if (r) list.remove(r.id)
        return
      }
      r = await list.add(row).catch(() => null) // shown as a toast
      if (!r) return
      if (await chats.start(r.id)) { setTitle(''); setKind('task'); files.clear(); onChat(r, said, files.files) } else list.remove(r.id)
      return
    }
    try { await list.add(row); setTitle(''); setDue(''); input.current?.focus({ preventScroll: true }) } catch { /* shown as a toast */ }
  }
  const pushFront = (e) => { if (e.currentTarget.form.reportValidity()) add(true) }

  if (compact && !open) {
    // The inbox keeps its box ready, so + Add to inbox has somewhere to go.
    return <input ref={input} className="input" placeholder="+ Add" aria-label={`Add to ${q.name}`} value="" readOnly onFocus={() => { setOpen(true); setTimeout(() => input.current?.focus({ preventScroll: true }), 0) }} />
  }
  return (
    <form className="addrow q-add" onSubmit={(e) => { e.preventDefault(); if (!busy) { setBusy(true); (writing ? write() : add(false)).finally(() => setBusy(false)) } }}>
      {chats && (
        <div className="q-kind"><div className="seg" role="group" aria-label="What to add">
          <button type="button" aria-pressed={!chatting && !writing} onClick={() => setKind('task')}>Task</button>
          {messages && <button type="button" aria-pressed={writing} onClick={() => setKind('person')}><IconPeople size={16} /> Chat</button>}
          <button type="button" aria-pressed={chatting} onClick={() => setKind('chat')}><IconChat size={16} /> Claude chat</button>
        </div></div>
      )}
      {chatting && chats.blocked && <ChatBlocked why={chats.blocked} />}
      {writing && <>
        {messages.blocked(by) && <MessagesBlocked why={messages.blocked(by)} />}
        <div className="m-who">
          <ChannelSwitch value={by} onChange={(v) => { setBy(v); setBad(false) }} />
          <input className="input" required maxLength={120} placeholder="Name" aria-label="Their name" autoComplete="off" {...fill('name')} />
          {by === 'text' ? <input key="text" className="input" type="tel" required placeholder="Mobile number" aria-label="Their mobile number" aria-invalid={bad} autoComplete="off" {...fill('text')} />
            : <input key="email" className="input" type="email" required placeholder="Email address" aria-label="Their email address" aria-invalid={bad} autoComplete="off" {...fill('email')} />}
        </div>
        {bad && <p className="m-late small m-full" role="alert">{by === 'text' ? 'Check that number. For one outside the UK, start with + and the country code.' : 'Check that email address.'}</p>}
        {by === 'email' && <input className="input m-full" required maxLength={200} placeholder="Subject" aria-label="Subject" {...fill('subject')} />}
      </>}
      {writing ? <textarea ref={input} className="input q-ask" required maxLength={by === 'text' ? 800 : 20000} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={by === 'text' ? 'Your text' : 'Your email'} aria-label={by === 'text' ? 'Your text' : 'Your email'} />
        : chatting ? <textarea ref={input} className="input q-ask" required maxLength={10000} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What do you want to ask Claude?" aria-label="Message to Claude" onPaste={chats.engine === 'own' ? files.paste : undefined} {...(chats.engine === 'own' ? files.drop : {})} />
        : <input ref={input} className="input grow" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder={isQueue(q) ? `Add to ${q.name}` : 'Something that needs doing'} aria-label={`Add to ${q.name}`} />}
      {!project && <OrgSelect value={orgId} onChange={(id) => { setOrgId(id); if (projects?.byId(projectId)?.org_id !== id) setProjectId('') }} className="field inline" />}
      {chatting && chats.engine === 'own' && <><Waiting files={files} /><AttachButton files={files} /></>}
      {projects?.ready && !chatting && !writing && <ProjectSelect projects={projects} value={projectId} orgId={orgId} onPick={(p) => { setProjectId(p?.id || ''); if (p) setOrgId(p.org_id) }} />}
      {children}
      {!chatting && !writing && <input className="input" style={{ flex: '1 1 110px' }} value={due} onChange={(e) => setDue(e.target.value)} placeholder="When? e.g. Fri" aria-label="Due" />}
      <button className="btn primary" disabled={writing ? busy || !messages.usable(by) || !title.trim() : chatting && (!chats.usable || !title.trim() || files.busy)}>{writing ? (by === 'text' ? 'Send text' : 'Send email') : chatting ? (chats.engine === 'own' ? 'Start chat' : 'Start in Claude') : isQueue(q) ? 'Add to back' : 'Add'}</button>
      {isQueue(q) && queues.ready && !chatting && !writing && <button type="button" className="btn ghost" onClick={pushFront}>Push to front</button>}
      {compact && <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Close</button>}
    </form>
  )
}

// A chat's first message makes its title.
const shorten = (s) => { const line = s.split('\n')[0].trim(); return line.length > 80 ? `${line.slice(0, 77).trim()}…` : line }

export function DoneList({ rows, onBack, onRemove, stepInfo, removeLabel = (r) => `Remove ${r.title}` }) {
  const [open, setOpen] = useState(false)
  if (!rows.length) return null
  return (
    <div>
      <button type="button" className="q-done" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide done' : 'Show done'} ({rows.length})</button>
      {open && <div className="list">{rows.map((r) => (
        <div key={r.id} className="li done"><div className="t"><b>{r.title}</b>{stepInfo?.(r) && <ProcessTag step={stepInfo(r)} />}</div>
          <button type="button" className="btn ghost sm" onClick={() => onBack(r)}>Put back</button>
          <button type="button" className="x" aria-label={removeLabel(r)} onClick={() => onRemove(r)}>×</button>
        </div>
      ))}</div>}
    </div>
  )
}

const OrgOptions = ({ orgs }) => <><option value="">All organisations</option>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</>

function NewQueue({ group, org, orgs, onCreate, onClose }) {
  const [name, setName] = useState('')
  const [orgId, setOrgId] = useState(org || '')
  const [busy, setBusy] = useState(false)
  return (
    <form className="stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onCreate(group ? { name, org_id: group.org_id, group_id: group.id } : { name, org_id: orgId || null }); setBusy(false) }}>
      <h2 style={{ margin: 0 }}>{group ? `New queue in ${group.name}` : 'New queue'}</h2>
      <div className="form-row">
        <label className="field grow"><span>Name</span><input className="input" autoFocus required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Quotes to send" /></label>
        {!group && <label className="field"><span>Show for</span><select className="input" value={orgId} onChange={(e) => setOrgId(e.target.value)}><OrgOptions orgs={orgs} /></select></label>}
        <button className="btn primary" disabled={busy || !name.trim()}>Create queue</button>
        <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
      </div>
      <div className="chips" role="group" aria-label="Quick picks">{PICKS.map((p) => <button key={p} type="button" onClick={() => setName(p)}>{p}</button>)}</div>
    </form>
  )
}

// A group belongs to one organisation, and holds only that organisation's queues.
function NewGroup({ org, orgs, queues, onCreate, onClose }) {
  const [name, setName] = useState('')
  const [orgId, setOrgId] = useState(org || orgs[0]?.id || '')
  const [ids, setIds] = useState([])
  const [busy, setBusy] = useState(false)
  const mine = queues.queues.filter((q) => q.org_id === orgId), o = orgs.find((x) => x.id === orgId)
  const flip = (id) => setIds(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])
  return (
    <form className="stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onCreate({ name, org_id: orgId, ids }); setBusy(false) }}>
      <h2 style={{ margin: 0 }}>New group</h2>
      <div className="form-row">
        <label className="field grow"><span>Name</span><input className="input" autoFocus required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. 10X" /></label>
        <label className="field"><span>Organisation</span><select className="input" value={orgId} onChange={(e) => { setOrgId(e.target.value); setIds([]) }}>{orgs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      </div>
      {mine.length > 0 ? (
        <div>
          <p className="sub" style={{ margin: '0 0 8px' }}>{o?.name}'s queues to put in it. You can add more later.</p>
          <div className="q-tabs" role="group" aria-label="Queues to put in it">{mine.map((q) => {
            const from = queues.groups.find((g) => g.id === q.group_id)
            return <button key={q.id} type="button" aria-pressed={ids.includes(q.id)} onClick={() => flip(q.id)}>{q.name}{from && <span className="n">in {from.name}</span>}</button>
          })}</div>
        </div>
      ) : <p className="sub" style={{ margin: 0 }}>{o?.name} has no queues of its own yet. Create the group, then add some to it.</p>}
      <div className="row"><button className="btn primary" disabled={busy || !name.trim() || !orgId}>Create group</button><button type="button" className="btn ghost" onClick={onClose}>Cancel</button></div>
    </form>
  )
}

function Manage({ queues, orgs, count, onNew, onNewGroup, onRemove, onRemoveGroup, onClose }) {
  const { orgById, notify } = useApp()
  const { groups } = queues
  const swap = (save, a, b) => { save(a.id, { position: b.position }); save(b.id, { position: a.position }) }
  function changeOrg(q, org_id) {
    const g = groups.find((x) => x.id === q.group_id)
    queues.update(q.id, { org_id })
    if (g && g.org_id !== org_id) notify(`${q.name} has left ${g.name}, which is ${orgById(g.org_id)?.name || 'another organisation'}'s`, () => queues.update(q.id, { org_id: q.org_id, group_id: g.id }))
  }
  const rename = (x, save) => ({
    maxLength: 60, defaultValue: x.name, onKeyDown: (e) => { if (e.key === 'Enter') e.currentTarget.blur() },
    onBlur: (e) => { const name = e.target.value.trim(); if (!name) e.target.value = x.name; else if (name !== x.name) save(x.id, { name }) },
  })
  const rowsOf = (list) => list.map((q, k) => (
    <div className="q-manage" key={q.id}>
      <input key={q.name} className="input" aria-label="Queue name" {...rename(q, queues.update)} />
      <span className="muted small">{count(q.id)} waiting</span>
      <select className="input" aria-label={`Show ${q.name} for`} value={q.org_id || ''} onChange={(e) => changeOrg(q, e.target.value || null)}><OrgOptions orgs={orgs} /></select>
      {groups.length > 0 && (
        <select className="input" aria-label={`Group for ${q.name}`} value={q.group_id || ''} disabled={!q.org_id} title={q.org_id ? undefined : 'Choose one organisation first. Groups only hold one organisation\'s queues.'} onChange={(e) => queues.update(q.id, { group_id: e.target.value || null })}>
          <option value="">No group</option>{groups.filter((g) => g.org_id === q.org_id).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      )}
      <label className="q-check"><input type="checkbox" checked={!q.hidden} onChange={(e) => queues.update(q.id, { hidden: !e.target.checked })} />Shown</label>
      <div className="row" style={{ gap: 0 }}>
        <button type="button" className="x" aria-label={`Move ${q.name} earlier`} disabled={!k} onClick={() => swap(queues.update, q, list[k - 1])}>↑</button>
        <button type="button" className="x" aria-label={`Move ${q.name} later`} disabled={k === list.length - 1} onClick={() => swap(queues.update, q, list[k + 1])}>↓</button>
        {q.bucket ? <span className="q-built muted small">Built in</span> : <button type="button" className="x q-built small" onClick={() => onRemove(q)}>Delete</button>}
      </div>
    </div>
  ))
  const alone = queues.queues.filter((q) => !groups.some((g) => g.id === q.group_id))
  return (
    <section className="card" aria-label="Manage queues">
      <div className="row between wrap" style={{ marginBottom: 12 }}>
        <div><h2 style={{ margin: 0 }}>Manage queues</h2><p className="sub">Hidden queues keep what's in them. Inbox always stays first.</p></div>
        <div className="row wrap">{queues.groupsReady && <button type="button" className="btn ghost" onClick={onNewGroup}>+ New group</button>}<button type="button" className="btn ghost" onClick={onNew}>+ New queue</button><button type="button" className="btn primary" onClick={onClose}>Done</button></div>
      </div>
      {queues.ready && !queues.groupsReady && <p className="notice" style={{ margin: '0 0 12px' }}>Groups aren't switched on yet. Run <b>supabase/migrations/20261231150000_queue_groups.sql</b> in Endometer's Supabase project, then reload this page.</p>}
      {!groups.length ? rowsOf(alone) : <>
        {groups.map((g, k) => {
          const list = queues.queues.filter((q) => q.group_id === g.id)
          return (
            <div className="q-gm" key={g.id} role="group" aria-label={g.name}>
              <div className="q-gh">
                <input key={g.name} className="input" aria-label="Group name" {...rename(g, queues.updateGroup)} />
                <span className="row small"><OrgDot org={orgById(g.org_id)} />{orgById(g.org_id)?.name}</span>
                <div className="row" style={{ gap: 0 }}>
                  <button type="button" className="x" aria-label={`Move ${g.name} earlier`} disabled={!k} onClick={() => swap(queues.updateGroup, g, groups[k - 1])}>↑</button>
                  <button type="button" className="x" aria-label={`Move ${g.name} later`} disabled={k === groups.length - 1} onClick={() => swap(queues.updateGroup, g, groups[k + 1])}>↓</button>
                  <button type="button" className="x small" onClick={() => onRemoveGroup(g)}>Delete group</button>
                </div>
              </div>
              {list.length ? rowsOf(list) : <p className="empty">No queues in it yet. Choose this group beside one of {orgById(g.org_id)?.name || 'its organisation'}'s queues.</p>}
            </div>
          )
        })}
        {alone.length > 0 && <div className="q-gm" role="group" aria-label="Not in a group"><div className="q-gh"><b>Not in a group</b></div>{rowsOf(alone)}</div>}
      </>}
    </section>
  )
}
