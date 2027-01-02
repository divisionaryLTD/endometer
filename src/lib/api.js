// All data access goes through this file.
// With Supabase keys set (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) it uses Supabase.
// Without them the app runs in demo mode, keeping data in this browser only.
//
// Lists are scoped by api.setOrg(id). An org of null means "All organisations", minus any set with api.setHidden(ids).
import { mailDemo } from './mailDemo.js'
import { createClient } from '@supabase/supabase-js'
import { dayOf, plusDays } from './dates.js'
import { currentSubscription, makeKeys, timeZone } from './push.js'
import { TEMPLATES } from './agentModes.js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const DEMO = !url || !key
export const supabase = DEMO ? null : createClient(url, key)

let ORG = null
let HIDDEN = [] // hidden organisations, left out of "All organisations"

// The columns each table accepts from the app.
const FIELDS = {
  inbox: ['org_id', 'title', 'note', 'due', 'bucket', 'done', 'queue_id', 'position', 'project_id', 'run_id', 'step_no', 'about'],
  items: ['org_id', 'title', 'type', 'status', 'start_on', 'end_on'],
  links: ['org_id', 'title', 'url', 'status', 'pinned'],
  launches: ['org_id', 'title', 'kind', 'url', 'go_live', 'repeat', 'live', 'live_on'],
  money: ['org_id', 'kind', 'title', 'amount', 'due', 'repeat', 'done', 'done_on', 'subscription', 'budget_id'],
  trackers: ['org_id', 'title', 'kind', 'unit', 'target', 'period', 'days', 'history', 'start_on', 'ended_on'],
  tracker_logs: ['org_id', 'tracker_id', 'day', 'amount'],
  components: ['org_id', 'title', 'status', 'progress', 'manual_progress', 'details'],
  component_tasks: ['org_id', 'component_id', 'title', 'lane', 'done'],
  component_activity: ['org_id', 'component_id', 'title'],
  events: ['org_id', 'title', 'start_on', 'end_on', 'start_time', 'end_time', 'repeat', 'repeat_until', 'skips', 'missed', 'color', 'notes'],
  roadmap: ['org_id', 'title', 'start_on', 'end_on', 'lane', 'done', 'color', 'notes'],
  routine: ['org_id', 'title', 'at_time', 'days', 'start_on', 'ended_on'],
  schedule_ticks: [], // changed only by setTick
  process_steps: ['org_id', 'process_id', 'title', 'queue_id', 'bucket', 'position', 'mode_id'],
  process_runs: [], // changed only by startProcess, stopRun and resumeRun
  agents: ['org_id', 'title', 'about', 'paused'],
  agent_modes: ['org_id', 'agent_id', 'title', 'instructions', 'level', 'tools', 'max_steps', 'max_pence', 'next_id', 'position', 'forget_before'],
  agent_automations: ['org_id', 'title', 'kind', 'at_time', 'day', 'mode_id', 'process_id', 'enabled'],
  agent_runs: [], // changed only by the agent functions below
}
function pick(table, obj) {
  const out = {}
  for (const k of FIELDS[table]) if (k in obj) out[k] = typeof obj[k] === 'string' ? (obj[k].trim() || null) : obj[k]
  return out
}
function check({ data, error }) {
  if (error) throw new Error(error.message)
  return data
}
// Says so plainly if the Features tables haven't been added in Supabase yet.
function checkFeatures(res) {
  if (['42P01', 'PGRST205'].includes(res.error?.code)) throw new Error('Features isn\'t switched on yet. Run supabase/migrations/20261224000000_features.sql in Supabase, then reload this page.')
  return check(res)
}
// Money, Tracking and Status need their tables, with the columns the app uses.
function checkTable(table, res) {
  if ((table.startsWith('agent') && ['42P01', '42703', 'PGRST202', 'PGRST204', 'PGRST205'].includes(res.error?.code)) || (table === 'process_steps' && res.error?.message?.includes('mode_id'))) throw new Error('Agents aren\'t switched on yet. Run supabase/migrations/20261230120000_agents.sql in Endometer\'s Supabase project, then reload this page.')
  if ((table === 'roadmap' && ['42P01', '42703', 'PGRST204', 'PGRST205'].includes(res.error?.code)) || (table === 'items' && /start_on|end_on/.test(res.error?.message || ''))) throw new Error('The roadmap and project dates aren\'t switched on yet. Run supabase/migrations/20261229220000_roadmap.sql in Endometer\'s Supabase project, then reload this page.')
  if (['routine', 'schedule_ticks'].includes(table) && ['42P01', '42703', 'PGRST204', 'PGRST205'].includes(res.error?.code)) throw new Error('Ticking off and your routine aren\'t switched on yet. Run supabase/migrations/20261229210000_routine.sql in Endometer\'s Supabase project, then reload this page.')
  if (table === 'events' && res.error?.message?.includes('missed')) throw new Error('Didn\'t happen isn\'t switched on yet. Run supabase/migrations/20261229200000_events_missed.sql in Endometer\'s Supabase project, then try again.')
  if (table === 'events' && ['42P01', '42703', 'PGRST204', 'PGRST205'].includes(res.error?.code)) throw new Error('The calendar isn\'t switched on yet. Run supabase/migrations/20261229190000_events.sql in Endometer\'s Supabase project, then reload this page.')
  if (table.startsWith('process') && ['42P01', '42703', 'PGRST202', 'PGRST204', 'PGRST205'].includes(res.error?.code)) throw new Error('Processes aren\'t switched on yet. Run supabase/migrations/20261229110000_processes.sql in Endometer\'s Supabase project, then reload this page.')
  if (table === 'inbox' && res.error?.message?.includes('project_id')) throw new Error('Adding tasks to projects isn\'t switched on yet. Run supabase/migrations/20261229100000_project_tasks.sql in Endometer\'s Supabase project, then reload this page.')
  if (table === 'components' && res.error?.code === '23514' && res.error.message?.includes('status')) throw new Error('That status isn\'t switched on yet. Run supabase/migrations/20261228230000_component_manual_progress.sql in Endometer\'s Supabase project, then try again.')
  if (table === 'components' && res.error?.message?.includes('manual_progress')) throw new Error('Giving the % yourself isn\'t switched on yet. Run supabase/migrations/20261228230000_component_manual_progress.sql in Endometer\'s Supabase project, then reload this page.')
  if (table === 'component_tasks' && res.error?.code === '23514' && res.error.message?.includes('lane')) throw new Error('Backlog isn\'t switched on yet. Run supabase/migrations/20261228240000_component_backlog.sql in Endometer\'s Supabase project, then try again.')
  if (table.startsWith('component') && ['42P01', '42703', 'PGRST204', 'PGRST205'].includes(res.error?.code)) throw new Error('Status isn\'t switched on yet. Run supabase/migrations/20261224210000_components.sql in Endometer\'s Supabase project, then reload this page.')
  if (table.startsWith('tracker') && ['42P01', '42703', 'PGRST204', 'PGRST205'].includes(res.error?.code)) throw new Error('Tracking and Performance aren\'t switched on yet. Run supabase/migrations/20261224200000_tracking.sql in Endometer\'s Supabase project, then reload this page.')
  if (table === 'trackers' && res.error?.code === '23514' && res.error.message?.includes('kind')) throw new Error('That way of counting isn\'t switched on yet. Run supabase/migrations/20261231190000_tracking_schedule.sql in Endometer\'s Supabase project, then try again.')
  if (table === 'money' && ['42P01', '42703', '23514', 'PGRST204', 'PGRST205'].includes(res.error?.code)) throw new Error('Money isn\'t fully switched on yet. Run the latest supabase/migrations/20261224170000_money.sql in Endometer\'s Supabase project, then reload this page.')
  return check(res)
}
// Queues. Until the queues SQL has been run, the app shows the two built-in ones and can't add more.
const BUILT_IN = [{ name: 'Waiting', bucket: 'waiting', position: 1 }, { name: 'Money', bucket: 'money', position: 2 }]
const queuePatch = (patch) => {
  const out = {}
  for (const k of ['id', 'name', 'org_id', 'group_id', 'hidden', 'position']) if (k in patch) out[k] = patch[k]
  if ('name' in out && !out.name?.trim()) throw new Error('Give the queue a name first.')
  if (out.name) out.name = out.name.trim().slice(0, 60)
  return out
}
const groupPatch = (patch) => {
  const out = {}
  for (const k of ['id', 'name', 'org_id', 'position']) if (k in patch) out[k] = patch[k]
  if ('name' in out && !out.name?.trim()) throw new Error('Give the group a name first.')
  if (out.name) out.name = out.name.trim().slice(0, 60)
  return out
}
// Only the organisation details being changed are sent.
const orgPatch = (patch) => {
  const out = {}
  for (const k of ['name', 'color', 'icon', 'hidden', 'sender']) if (k in patch) out[k] = patch[k]
  return out
}
const needTitle = (row) => { if ('title' in row && !row.title) throw new Error('Give it a title first.') }
const needOrg = (row) => { if (!row.org_id) throw new Error('Choose an organisation first.') }

// Notifications (More → Notifications).
const DEVICE_COLS = 'id, endpoint, label, last_status, last_at, created_at'
const timesFor = (p) => (p ? Object.fromEntries(Object.entries(p).map(([k, v]) => [k, k.endsWith('_time') ? v.slice(0, 5) : v])) : {})
function checkNotify(res) {
  if (['42P01', '42883', 'PGRST202', 'PGRST205'].includes(res.error?.code)) throw new Error('Notifications isn\'t switched on yet. Run supabase/migrations/20261224200000_notifications.sql in Endometer\'s Supabase project, then reload this page.')
  return check(res)
}
// Signing out stops this device getting your notifications.
async function forgetDevice() {
  const sub = await currentSubscription()
  if (!sub) return
  await supabase.from('push_devices').delete().eq('endpoint', sub.endpoint)
  await sub.unsubscribe()
}
const LATER_PREFS = ['agents', 'breaks', 'starts', 'finishes', 'insights', 'messages', 'corner', 'to_inbox'] // each only once its SQL has been run
const NOTIFY_DEFAULTS = { daily_time: '08:30', summary: true, bills: true, bill_days: 1, owed: true, launches: true }

const callAgent = (method, body) => callServer('/api/agent', method, body, 'Couldn\'t reach the agents. Try again.')
const callChat = (method, body, live) => callServer('/api/chat', method, body, 'Couldn\'t reach Claude. Try again.', live)
const callMessage = (method, body) => callServer('/api/message', method, body, 'Couldn\'t reach Endometer\'s server. Check the chat before sending again.')
// With `live`, the answer comes a line of JSON at a time, and each is passed on as it arrives. The last one is given back.
async function callServer(path, method, body, sorry, live) {
  const { data } = await supabase.auth.getSession()
  let r
  try {
    r = await fetch(path, { method, headers: { Authorization: `Bearer ${data.session?.access_token || ''}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
  } catch { throw new Error('Lost the connection. Try again.') }
  if (live && r.ok && r.body) {
    const reader = r.body.getReader(), decoder = new TextDecoder()
    let rest = '', last = null
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        rest += decoder.decode(value, { stream: true })
        const lines = rest.split('\n')
        rest = lines.pop()
        for (const line of lines) if (line) live(last = JSON.parse(line))
      }
    } catch { /* cut off: the server carries on, and the app checks back for the reply */ }
    if (last?.error) throw new Error(last.error)
    return last
  }
  const j = await r.json().catch(() => null)
  if (!r.ok || !j) throw new Error(j?.error || sorry)
  return j
}

// ---------------------------------------------------------------- Supabase
const remote = {
  async session() { const { data } = await supabase.auth.getSession(); return data.session },
  onAuth(cb) {
    const { data } = supabase.auth.onAuthStateChange((_e, s) => cb(s))
    return () => data.subscription.unsubscribe()
  },
  async signIn(email, password) { check(await supabase.auth.signInWithPassword({ email, password })) },
  async signUp(email, password) {
    const d = check(await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } }))
    return { needsConfirm: !d.session }
  },
  async magicLink(email) { check(await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } })) },
  async signOut() {
    // Never let a slow connection stop you signing out.
    await Promise.race([forgetDevice().catch(() => {}), new Promise((ok) => setTimeout(ok, 3000))])
    await supabase.auth.signOut()
  },

  // Pinned apps are kept on your account, so they're the same on every device.
  async getPins() { return check(await supabase.auth.getUser()).user?.user_metadata?.app_pins },
  async savePins(pins) { check(await supabase.auth.updateUser({ data: { app_pins: pins } })) },
  // Subscriptions you've shown or hidden, by code: { code: true or false }. Kept on your account too.
  async getSubRows() { return check(await supabase.auth.getUser()).user?.user_metadata?.sub_rows },
  async saveSubRows(rows) { check(await supabase.auth.updateUser({ data: { sub_rows: rows } })) },
  // How often you've said one is paid, by code: { code: 'Yearly' }.
  async getSubOften() { return check(await supabase.auth.getUser()).user?.user_metadata?.sub_often },
  async saveSubOften(often) { check(await supabase.auth.updateUser({ data: { sub_often: often } })) },
  // Payment Run: your plan for each month, and one called 'settings'. ready is false until its SQL has been run.
  async listPlans() {
    const res = await supabase.from('payment_runs').select('month, plan').order('month', { ascending: false }).limit(60)
    if (['42P01', 'PGRST205'].includes(res.error?.code)) return { ready: false, plans: {} }
    return { ready: true, plans: Object.fromEntries(check(res).map((r) => [r.month, r.plan])) }
  },
  // Scenarios are kept in the 'settings' row. Each of these leaves the other's part as it was last saved, so two open tabs don't undo each other.
  async savePlan(month, plan) { check(await supabase.from('payment_runs').upsert({ month, plan: month === 'settings' ? { ...plan, scenarios: (await this.savedSettings()).scenarios } : plan, updated_at: new Date().toISOString() }, { onConflict: 'user_id,month' })) },
  async saveScenarios(scenarios) { check(await supabase.from('payment_runs').upsert({ month: 'settings', plan: { ...(await this.savedSettings()), scenarios }, updated_at: new Date().toISOString() }, { onConflict: 'user_id,month' })) },
  async savedSettings() { return check(await supabase.from('payment_runs').select('plan').eq('month', 'settings').maybeSingle())?.plan || {} },
  // Which bank account each Money row was paid from. Empty until the bank feed SQL has been run.
  async listPaidFrom() {
    const accounts = await supabase.from('bank_accounts').select('id, name, institution, money_id').order('created_at').order('id')
    if (['42P01', 'PGRST205'].includes(accounts.error?.code)) return { accounts: [], of: {} }
    const of = {}, size = 1000
    for (let n = 0; ; n += size) {
      const rows = check(await supabase.from('bank_transactions').select('money_id, account_id').not('money_id', 'is', null).order('id').range(n, n + size - 1))
      for (const r of rows) of[r.money_id] = r.account_id
      if (rows.length < size) return { accounts: check(accounts), of }
    }
  },

  async listOrgs() {
    const get = (cols) => supabase.from('organisations').select(cols).order('name')
    let res = await get('id, name, color, icon, hidden, sender')
    if (res.error?.code === '42703') res = await get('id, name, color, icon, hidden') // the sender name SQL hasn't been run yet
    // 42703 = no such column: the icons and hiding SQL hasn't been run yet, so carry on without them.
    return check(res.error?.code === '42703' ? await get('id, name, color') : res)
  },
  async createOrg(name, color) { return check(await supabase.rpc('create_organisation', { org_name: name, org_color: color })) },
  async updateOrg(id, patch) {
    const { error } = await supabase.from('organisations').update(orgPatch(patch)).eq('id', id)
    if (['42703', 'PGRST204'].includes(error?.code)) throw new Error(`Run ${'sender' in patch ? '20270102030000_email_sender_name.sql' : '20261222090000_org_icons_hidden.sql'} in Supabase first, then try again.`)
    if (error) throw new Error(error.message)
  },

  async list(table) {
    // Supabase sends at most 1,000 rows at a time, so keep asking until there are no more.
    const all = [], size = 1000
    for (;;) {
      let q = supabase.from(table).select('*').order('created_at', { ascending: false }).order('id').range(all.length, all.length + size - 1)
      if (ORG) q = q.eq('org_id', ORG)
      else if (HIDDEN.length) q = q.not('org_id', 'in', `(${HIDDEN.join(',')})`)
      const rows = checkTable(table, await q)
      all.push(...rows)
      if (rows.length < size) return all
    }
  },
  async add(table, row) {
    const r = pick(table, row); needTitle(r); needOrg(r)
    return checkTable(table, await supabase.from(table).insert(r).select().single())
  },
  async update(table, id, patch) {
    const r = pick(table, patch); needTitle(r)
    return checkTable(table, await supabase.from(table).update({ ...r, updated_at: new Date().toISOString() }).eq('id', id).select().single())
  },
  // Times the inbox you're looking at was cleared, newest first: one organisation's, or all of them at once. None until the inbox zero SQL has been run.
  async listZeros() {
    const q = supabase.from('inbox_zeros').select('id, org_id, at, until').order('at', { ascending: false }).limit(1000)
    const res = await (ORG ? q.eq('org_id', ORG) : q.is('org_id', null))
    return ['42P01', '42703', 'PGRST205'].includes(res.error?.code) ? [] : check(res)
  },
  async remove(table, id) { check(await supabase.from(table).delete().eq('id', id)) },

  // Processes. Finishing a step brings in the next in the database: see step_ticked() in the processes SQL.
  async startProcess(id) { return checkTable('process', await supabase.rpc('start_process', { process: id })) },
  async stopRun(id) { checkTable('process', await supabase.rpc('stop_run', { run: id })) },
  async resumeRun(id) { checkTable('process', await supabase.rpc('resume_run', { run: id })) },

  // More → Notifications. Devices, choices and history belong to you, not to an organisation.
  async getNotify() {
    const [prefs, devices] = await Promise.all([
      supabase.from('notify_prefs').select('*').maybeSingle(),
      supabase.from('push_devices').select(DEVICE_COLS).order('created_at'),
    ])
    return { prefs: { ...NOTIFY_DEFAULTS, ...timesFor(checkNotify(prefs)) }, devices: checkNotify(devices) }
  },
  // Cards in the corner and the panel, newest first. Null until the cards SQL has been run.
  async listCards() {
    const res = await supabase.from('notifications').select('id, kind, ref, org_id, title, body, url, go, at, dismissed_at').order('at', { ascending: false }).limit(60)
    if (['42P01', '42703', 'PGRST204', 'PGRST205'].includes(res.error?.code)) return null
    return check(res)
  },
  async dismissCards(ids) { check(await supabase.from('notifications').update({ dismissed_at: new Date().toISOString() }).in('id', ids)) },
  // Today's notes, newest first. Null until the notes SQL has been run.
  async listNotes() {
    const res = await supabase.from('day_notes').select('id, day, body, created_at').order('created_at', { ascending: false }).limit(200)
    if (['42P01', 'PGRST205'].includes(res.error?.code)) return null
    return check(res)
  },
  async addNote(day, body) { return check(await supabase.from('day_notes').insert({ day, body: body.trim().slice(0, 2000) }).select('id, day, body, created_at').single()) },
  async removeNote(id) { check(await supabase.from('day_notes').delete().eq('id', id)) },
  async listDevices() { return checkNotify(await supabase.from('push_devices').select(DEVICE_COLS).order('created_at')) },
  async saveNotifyPrefs(prefs) {
    const row = Object.fromEntries([...Object.keys(NOTIFY_DEFAULTS), ...LATER_PREFS.filter((k) => k in prefs)].map((k) => [k, prefs[k]]))
    const { data } = await supabase.auth.getSession()
    checkNotify(await supabase.from('notify_prefs').upsert({ ...row, user_id: data.session?.user.id, tz: timeZone(), updated_at: new Date().toISOString() }))
  },
  // The public signing key, made by the first device to get here.
  async pushKey() {
    const have = checkNotify(await supabase.rpc('push_key'))
    if (have) return have
    const k = await makeKeys()
    return checkNotify(await supabase.rpc('push_key', { p_public: k.publicKey, p_private: k.privateKey }))
  },
  async addDevice(sub, label) {
    const { endpoint, keys } = sub.toJSON()
    checkNotify(await supabase.rpc('push_register', { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth, p_label: label, p_tz: timeZone() }))
  },
  async removeDevice(id) { checkNotify(await supabase.from('push_devices').delete().eq('id', id)) },
  async testNotify() { checkNotify(await supabase.rpc('push_test')) },

  // Agents. A run waits its turn in the database until workAgent sends it to /api/agent: see src/lib/agents.js.
  async listAgentRuns() {
    let q = supabase.from('agent_runs').select('*').order('created_at', { ascending: false }).limit(300)
    if (ORG) q = q.eq('org_id', ORG)
    else if (HIDDEN.length) q = q.not('org_id', 'in', `(${HIDDEN.join(',')})`)
    return checkTable('agent_runs', await q)
  },
  async queuedAgents() { return checkTable('agent_runs', await supabase.from('agent_runs').select('id').eq('status', 'queued').order('created_at').limit(20)) },
  // Changes whenever any run does, so the app can tell when the background has done something.
  async agentPulse() { return checkTable('agent_runs', await supabase.from('agent_runs').select('id, updated_at').order('updated_at', { ascending: false }).limit(1))[0]?.updated_at || '' },
  async fireAutomations() { return checkTable('agent', await supabase.rpc('fire_automations')) },
  async runAgent(mode) { return checkTable('agent', await supabase.rpc('run_agent', { p_mode: mode })) },
  async acceptAgent(run, picks) { return checkTable('agent', await supabase.rpc('accept_agent_run', { p_run: run, p_picks: picks })) },
  async closeAgent(run) { checkTable('agent', await supabase.rpc('close_agent_run', { p_run: run })) },
  async againAgent(run, note, change) { return checkTable('agent', await supabase.rpc('again_agent_run', { p_run: run, p_note: note || null, p_change: !!change })) },
  async agentSetup() { return callAgent('GET') },
  async workAgent(run) { return (await callAgent('POST', { run })).run },

  // Claude chats on inbox rows: see src/lib/chats.js. Null until the chats SQL has been run.
  async listChats() {
    const res = await supabase.from('inbox_chats').select('*').order('created_at', { ascending: false }).limit(1000)
    if (['42P01', 'PGRST205'].includes(res.error?.code)) return null
    return check(res)
  },
  // The newest 200, oldest first.
  async listChatMessages(row) { return check(await supabase.from('inbox_chat_messages').select('*').eq('inbox_id', row).order('created_at', { ascending: false }).limit(200)).reverse() },
  async startChat(row) { return check(await supabase.rpc('start_inbox_chat', { p_row: row })) },
  async readChat(row) { check(await supabase.from('inbox_chats').update({ unread: false }).eq('inbox_id', row)) },
  async addChatTasks(message, picks) { return check(await supabase.rpc('add_chat_tasks', { p_message: message, p_picks: picks })) },
  async chatSetup() { return callChat('GET') },
  async askChat(row, message, files, live) { return callChat('POST', { row, message, files }, live) },
  async stopChat(row) { check(await supabase.from('inbox_chats').update({ stop: true }).eq('inbox_id', row)) },
  // Attached files are private: a folder for you, then one for the row.
  async addChatFile(row, f) {
    const { data } = await supabase.auth.getSession()
    const path = `${data.session?.user.id}/${row}/${f.id}`
    const { error } = await supabase.storage.from('chat-files').upload(path, f.blob, { contentType: f.type, upsert: true })
    if (error) throw new Error(/bucket not found/i.test(error.message) ? 'Attaching files isn\'t switched on yet. Run supabase/migrations/20270101230000_chat_beta.sql in Supabase first.' : `Couldn't attach ${f.name}. Try again.`)
    return { path, name: f.name, type: f.type, size: f.size }
  },
  async chatFileUrls(paths) {
    const { data, error } = await supabase.storage.from('chat-files').createSignedUrls(paths, 3600)
    return error ? {} : Object.fromEntries(data.filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]))
  },
  async clearChatFiles(row) {
    const { data } = await supabase.from('inbox_chat_messages').select('files').eq('inbox_id', row)
    const paths = (data || []).flatMap((m) => (m.files || []).map((f) => f.path))
    if (paths.length) await supabase.storage.from('chat-files').remove(paths)
  },
  // Chats in Claude itself: see api/claude-inbox.js.
  async claudeSetup() { return callServer('/api/claude-inbox', 'GET', undefined, 'Couldn\'t reach Claude. Try again.') },
  async startInClaude(row, message, instead) { return callServer('/api/claude-inbox', 'POST', { row, message, instead }, 'Couldn\'t start the chat. Check claude.ai/code before trying again.') },

  // Chats in the Claude app: see src/lib/claudeApp.js. They have no link until Claude saves it, with link_claude_chat() in the SQL.
  async waitForApp(row) { check(await supabase.from('inbox_chats').update({ in_claude: true }).eq('inbox_id', row)) },
  async appLink() {
    const { data } = await supabase.auth.getSession()
    return { project: new URL(import.meta.env.VITE_SUPABASE_URL).hostname.split('.')[0], user: data.session?.user.id }
  },

  // Conversations with people by text and email: see src/lib/messages.js. Null until the messages SQL has been run.
  async listMessageChats() {
    const res = await supabase.from('message_chats').select('inbox_id, org_id, name, phone, email, channel, unread, failed, last, created_at, updated_at').order('created_at', { ascending: false }).limit(1000)
    if (['42P01', 'PGRST205'].includes(res.error?.code)) return null
    return check(res)
  },
  // The newest 200, oldest first.
  async listMessageLines(row) { return check(await supabase.from('message_lines').select('id, theirs, channel, address, subject, body, original, files, status, problem, created_at').eq('inbox_id', row).order('created_at', { ascending: false }).limit(200)).reverse() },
  async messageSetup() { return callMessage('GET') },
  async startMessages(row, { name, phone, email, channel }) { return check(await supabase.rpc('start_message_chat', { p_row: row, p_name: name, p_phone: phone || null, p_email: email || null, p_channel: channel })) },
  async updateMessageChat(row, patch) { check(await supabase.from('message_chats').update(patch).eq('inbox_id', row)) },
  async sendMessage(m) { return callMessage('POST', m) },
  async openMessageFile(line, file) { return callMessage('POST', { line, file }) },
  async readMessages(row) { check(await supabase.rpc('message_read', { p_row: row })) },
  // A picture for a text goes in as a link, so it's somewhere anyone with that link can open.
  async addMessagePhoto(f) {
    const path = `${f.id.replaceAll('-', '')}.${{ 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' }[f.type] || 'jpg'}`, photos = supabase.storage.from('message-photos')
    const { error } = await photos.upload(path, f.blob, { contentType: f.type })
    if (error) throw new Error(`Couldn't add ${f.name}. Try again.`)
    return { url: photos.getPublicUrl(path).data.publicUrl, name: f.name, type: f.type, size: f.size }
  },
  async clearMessageFiles(row) {
    const files = (check(await supabase.from('message_lines').select('files').eq('inbox_id', row).eq('theirs', false)) || []).flatMap((m) => m.files || [])
    const mine = files.filter((f) => f.path).map((f) => f.path), photos = files.filter((f) => f.url).map((f) => f.url.split('/').pop())
    if (mine.length) await supabase.storage.from('chat-files').remove(mine)
    if (photos.length) await supabase.storage.from('message-photos').remove(photos)
  },

  // Your mailbox: see src/lib/mail.js and api/mail.js. Emails are never saved in Endometer.
  async mailSetup() { return callServer('/api/mail', 'GET', undefined, 'Couldn\'t reach your email. Try again.') },
  async mail(body) { return callServer('/api/mail', 'POST', body, body.do === 'send' ? 'Couldn\'t tell whether it was sent. Check your Sent folder first.' : 'Couldn\'t reach your email. Try again.') },
  async mailFile(id, file) {
    const { data } = await supabase.auth.getSession()
    const r = await fetch('/api/mail', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token || ''}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ do: 'file', id, file }) }).catch(() => null)
    if (!r?.ok) throw new Error((await r?.json().catch(() => null))?.error || 'Couldn\'t get that file. Try again.')
    return r.blob()
  },
  async forgetMailbox() { const { data } = await supabase.auth.getSession(); check(await supabase.from('mail_accounts').delete().eq('user_id', data.session.user.id)) },
  async listQuiet() { return Object.fromEntries(check(await supabase.from('mail_quiet').select('thread, at').limit(1000)).map((q) => [q.thread, q.at])) },
  async setQuiet(thread, on) { check(on ? await supabase.from('mail_quiet').upsert({ thread, at: new Date().toISOString() }, { onConflict: 'user_id,thread' }) : await supabase.from('mail_quiet').delete().eq('thread', thread)) },

  // What's ticked off on the Schedule, a day at a time.
  async listTicks(day) { return checkTable('schedule_ticks', await supabase.from('schedule_ticks').select('routine_id, event_id').eq('day', day)) },
  async listTicksFrom(from) {
    const all = [], size = 1000 // the most Supabase sends at a time
    for (;;) {
      const rows = checkTable('schedule_ticks', await supabase.from('schedule_ticks').select('day, routine_id, event_id').gte('day', from).order('id').range(all.length, all.length + size - 1))
      all.push(...rows)
      if (rows.length < size) return all
    }
  },
  async listEventTicks(from, to) { return checkTable('schedule_ticks', await supabase.from('schedule_ticks').select('day, event_id').not('event_id', 'is', null).gte('day', from).lte('day', to)) },
  async setTick({ org_id, day, routine_id, event_id }, on) {
    const [key, id] = routine_id ? ['routine_id', routine_id] : ['event_id', event_id], table = supabase.from('schedule_ticks')
    // Ticking something already ticked, say on another device, changes nothing.
    checkTable('schedule_ticks', on ? await table.upsert({ org_id, day, [key]: id }, { onConflict: `day,${key}`, ignoreDuplicates: true }) : await table.delete().eq('day', day).eq(key, id))
  },

  // Whether tasks can be linked to projects yet, which needs a column from the project tasks SQL.
  async projectsReady() {
    const res = await supabase.from('inbox').select('project_id').limit(1)
    if (res.error?.code === '42703') return false
    check(res)
    return true
  },

  // Dashboard queues. They belong to you, not to an organisation.
  async listQueues() {
    const get = () => supabase.from('queues').select('*').order('position')
    const res = await get()
    if (['42P01', 'PGRST205'].includes(res.error?.code)) return { ready: false, queues: BUILT_IN.map((q) => ({ ...q, id: q.bucket })) }
    let queues = check(res)
    const missing = BUILT_IN.filter((b) => !queues.some((q) => q.bucket === b.bucket))
    if (missing.length) {
      check(await supabase.from('queues').upsert(missing, { onConflict: 'user_id,bucket', ignoreDuplicates: true }))
      queues = check(await get())
    }
    // Groups. Until their SQL has been run, queues work as before without them.
    const groups = await supabase.from('queue_groups').select('*').order('position')
    if (['42P01', 'PGRST205'].includes(groups.error?.code)) return { ready: true, queues, groups: [], groupsReady: false }
    return { ready: true, queues, groups: check(groups), groupsReady: true }
  },
  async addGroup(g) { return check(await supabase.from('queue_groups').insert(groupPatch(g)).select().single()) },
  async updateGroup(id, patch) { check(await supabase.from('queue_groups').update(groupPatch(patch)).eq('id', id)) },
  async deleteGroup(id) { check(await supabase.from('queue_groups').delete().eq('id', id)) },
  async addQueue(q) { return check(await supabase.from('queues').insert(queuePatch(q)).select().single()) },
  async updateQueue(id, patch) { check(await supabase.from('queues').update(queuePatch(patch)).eq('id', id)) },
  async deleteQueue(id) { check(await supabase.from('queues').delete().eq('id', id)) },

  // More → Features. Requests, ratings and notes belong to you, not to an organisation.
  async listFeatures() { return checkFeatures(await supabase.from('feature_requests').select('*').order('created_at', { ascending: false })) },
  async addFeature({ title, details }) { return checkFeatures(await supabase.from('feature_requests').insert({ title, details }).select().single()) },
  async updateFeature(id, patch) { checkFeatures(await supabase.from('feature_requests').update(patch).eq('id', id)) },
  async deleteFeature(id) { checkFeatures(await supabase.from('feature_requests').delete().eq('id', id)) },
  async listFeedback() { return checkFeatures(await supabase.from('feature_feedback').select('feature_id, rating, notes')) },
  async saveFeedback(feature_id, { rating, notes }) {
    checkFeatures(await supabase.from('feature_feedback').upsert({ feature_id, rating, notes, updated_at: new Date().toISOString() }, { onConflict: 'user_id,feature_id' }))
  },
}

// ---------------------------------------------------------------- Demo (this browser only)
const LS = 'endometer-demo'
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2))
const now = () => new Date().toISOString()
const later = (v) => new Promise((r) => setTimeout(() => r(structuredClone(v)), 60))
const inDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }

function seed() {
  const o = (name, color) => ({ id: uid(), name, color })
  const orgs = [o('Easy Repair', '#b86e08'), o('Zensite', '#2f6fd6'), o('Dialbase', '#7a4fc9'), o('Endometer', '#3a3a40'), o('Personal', '#c2416f')]
  const by = Object.fromEntries(orgs.map((x) => [x.name, x.id]))
  const row = (table, org, fields) => ({ id: uid(), org_id: by[org], created_at: now(), updated_at: now(), ...fields })
  const queue = (name, org, position) => ({ id: uid(), name, org_id: org ? by[org] : null, bucket: null, hidden: false, position })
  const calls = queue('Calls to return', 'Easy Repair', 3), jobs = queue('Repair jobs', 'Easy Repair', 4)
  const example = { id: uid(), name: 'Example group', org_id: by['Easy Repair'], position: 1 }
  jobs.group_id = example.id
  const queued = (q, position, title, note, due) => row('inbox', 'Easy Repair', { title, note, due, bucket: 'attention', done: false, queue_id: q.id, position })
  const budget = (org, title, amount) => row('money', org, { kind: 'budget', title, amount, due: null, repeat: 'once', done: false })
  const parts = budget('Easy Repair', 'Example: tools and parts', 100), subs = budget('Personal', 'Example: subscriptions', 30)
  // A few weeks of made-up logs, so Performance has something to show.
  const tracker = (org, title, fields) => row('trackers', org, { title, kind: 'count', unit: null, target: 1, period: 'day', days: [1, 2, 3, 4, 5, 6, 7], history: [], start_on: plusDays(-45), ended_on: null, ...fields })
  const calls5 = tracker('Easy Repair', 'Example: calls made', { unit: 'calls', target: 5, days: [1, 2, 3, 4, 5] })
  const move = tracker('Personal', 'Example: exercise', { kind: 'check' }), read = tracker('Personal', 'Example: reading', { unit: 'minutes', target: 20 })
  const quotes = tracker('Zensite', 'Example: quotes sent', { unit: 'quotes', target: 3, period: 'week' })
  // Over a year of made-up payments, so Subscriptions has something to show. change is [months ago, the amount before].
  const paid = (org, from, title, amount, day, { change, missed, ended = 0, every = 1, start = 14 } = {}) => Array.from({ length: start + 1 }, (_, ago) => {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - ago); d.setDate(day)
    return ago < ended || ago === missed || ago % every || d > new Date() ? null : row('money', org, { kind: 'bill', title: `Example: ${title}`, amount: change && ago >= change[0] ? change[1] : amount, due: null, repeat: 'once', done: true, done_on: dayOf(d), paid_from: from })
  }).filter(Boolean)
  const history = [
    ...paid('Personal', 'Current account', 'rent', 950, 1), ...paid('Personal', 'Current account', 'broadband', 36, 20, { change: [6, 32] }),
    ...paid('Personal', 'Current account', 'gym', 29.99, 3, { missed: 3 }), ...paid('Personal', 'Current account', 'water', 96, 11, { every: 3 }),
    ...paid('Personal', 'Current account', 'music', 11.99, 28), ...paid('Personal', 'Current account', 'credit card', 120, 24),
    ...paid('Easy Repair', 'Business account', 'breakdown cover', 142, 12, { ended: 5, start: 5 }), ...paid('Personal', 'Current account', 'new washing machine', 329, 17, { ended: 3, start: 3 }),
    ...paid('Zensite', 'Business account', 'web hosting', 23.99, 9), ...paid('Dialbase', 'Business account', 'design app', 14, 14, { ended: 4 }),
  ]
  const logs = []
  for (let i = 1; i <= 45; i++) {
    const log = (t, amount) => logs.push(row('tracker_logs', t === calls5 ? 'Easy Repair' : t === quotes ? 'Zensite' : 'Personal', { tracker_id: t.id, day: plusDays(-i), amount }))
    const weekend = [0, 6].includes(new Date(`${plusDays(-i)}T12:00`).getDay())
    if (!weekend) log(calls5, i % 4 === 0 ? 3 : 5 + (i % 3))
    if (i % 5 !== 0 && i % 8 !== 0) log(move, 1)
    if (i % 3 !== 0) log(read, i % 7 === 0 ? 10 : 25)
    if (!weekend && i % 2 === 0) log(quotes, 1)
  }
  const component = (org, title, fields) => row('components', org, { title, status: 'active', progress: 0, details: null, ...fields })
  const parts7 = ['Website', 'Portal', 'Admin Panel', 'Dialler / Telecom', 'Reporting / overview', 'Coverage', 'Marketing']
    .map((title, i) => component('Dialbase', title, { progress: 14, created_at: new Date(Date.now() + i).toISOString() }))
  const portal = parts7[1]
  const task = (c, lane, title) => row('component_tasks', 'Dialbase', { component_id: c.id, title, lane, done: false })
  const pricing = row('items', 'Zensite', { title: 'Launch Zensite pricing page', type: 'project', status: 'progress', start_on: plusDays(-10), end_on: plusDays(35) })
  const event = (org, title, from, to, fields) => row('events', org, { title, start_on: plusDays(from), end_on: plusDays(to), start_time: null, end_time: null, repeat: 'once', repeat_until: null, skips: [], missed: [], color: null, notes: null, ...fields })
  const check = row('items', 'Personal', { title: 'Weekly money check', type: 'process', status: 'progress' })
  const steps = [['Update account balances', 'money'], ['Chase anything owed', 'money'], ['Pay the bills due this week', 'money'], ['Look over the budget', 'attention']]
    .map(([title, bucket], i) => row('process_steps', 'Personal', { process_id: check.id, title, bucket, queue_id: null, position: i + 1 }))
  const run = row('process_runs', 'Personal', { process_id: check.id, number: 1, steps: steps.map(({ title, bucket }) => ({ title, bucket, queue_id: null })), step: 2, status: 'running' })
  const finance = row('agents', 'Easy Repair', { title: 'Finance', about: TEMPLATES[0].about, paused: false })
  const modes = TEMPLATES[0].modes.map((m, i) => row('agent_modes', 'Easy Repair', { ...m, agent_id: finance.id, position: i + 1, next_id: null }))
  modes.forEach((m, i) => { delete m.next; m.next_id = modes[TEMPLATES[0].modes[i].next]?.id || null })
  const stepRow = (n, done) => row('inbox', 'Personal', { title: steps[n - 1].title, note: null, due: null, bucket: steps[n - 1].bucket, done, run_id: run.id, step_no: n })
  return {
    orgs,
    roadmap: [
      row('roadmap', 'Endometer', { title: 'Example: first version finished', start_on: plusDays(20), end_on: null, lane: null, done: false, color: null, notes: null }),
      row('roadmap', 'Easy Repair', { title: 'Example: cover two more towns', start_on: plusDays(10), end_on: plusDays(100), lane: null, done: false, color: null, notes: null }),
      row('roadmap', 'Personal', { title: 'Example: something for one day', start_on: null, end_on: null, lane: null, done: false, color: null, notes: null }),
    ],
    routine: [['Example: brush teeth', '07:00'], ['Example: check messages', '08:30'], ['Example: put a wash on', null]]
      .map(([title, at_time]) => row('routine', 'Personal', { title, at_time, days: [1, 2, 3, 4, 5, 6, 7], start_on: plusDays(-7), ended_on: null })),
    events: [
      event('Personal', 'Example: trip away', 2, 5, { color: '#5b8a1f' }),
      event('Zensite', 'Example: weekly deadline', 1, 1, { repeat: 'weekly' }),
      event('Easy Repair', 'Example: supplier call', 0, 0, { start_time: '13:00', end_time: '13:30' }),
    ],
    agents: [finance],
    agent_modes: modes,
    agent_automations: [row('agent_automations', 'Easy Repair', { title: 'Example: weekly spending', kind: 'weekly', at_time: '08:00', day: 1, mode_id: modes[1].id, process_id: null, enabled: true })],
    agent_runs: [],
    process_steps: steps,
    process_runs: [run],
    components: parts7,
    component_tasks: [task(portal, 'now', 'Now example task'), task(portal, 'next', 'Next example task'), task(portal, 'later', 'Later example task')],
    component_activity: [],
    trackers: [calls5, move, read, quotes, tracker('Easy Repair', 'Example: inbox things finished', { kind: 'inbox', target: 2, start_on: plusDays(0) })],
    tracker_logs: logs,
    queues: [...BUILT_IN.map((q) => ({ ...q, id: uid(), org_id: null, hidden: false })), calls, jobs],
    queue_groups: [example],
    inbox: [
      stepRow(1, true), stepRow(2, false),
      queued(calls, 1, 'Customer asking about a quote', 'second time calling', 'Today'),
      queued(calls, 2, 'Supplier about a parts delivery', null, 'Today'),
      queued(calls, 3, 'Customer moving their appointment', null, 'Tomorrow'),
      queued(jobs, 1, 'Order the part for the open job', null, 'Today'),
      queued(jobs, 2, 'Confirm the next visit time', null, 'Mon'),
      row('inbox', 'Easy Repair', { title: 'Reply to quote request', note: 'new lead', due: 'Today', bucket: 'attention', done: false }),
      row('inbox', 'Zensite', { title: 'Send first website proposal', note: 'deadline', due: 'Wed', bucket: 'attention', done: false }),
      row('inbox', 'Zensite', { title: 'Write the pricing page copy', note: null, due: 'Thu', bucket: 'attention', done: false, project_id: pricing.id }),
      row('inbox', 'Zensite', { title: 'Agree the three price plans', note: null, due: null, bucket: 'attention', done: true, project_id: pricing.id }),
      row('inbox', 'Personal', { title: 'Book travel north', note: 'trip coming up', due: 'Fri', bucket: 'attention', done: false }),
      row('inbox', 'Easy Repair', { title: 'Chase unpaid invoice', note: 'owed to you', due: 'Overdue', bucket: 'money', done: false }),
      row('inbox', 'Endometer', { title: 'Renew Endometer domain', note: 'bill due', due: 'Next week', bucket: 'money', done: false }),
      row('inbox', 'Dialbase', { title: 'Hosting decision for Dialbase', note: 'blocked', due: 'Stalled', bucket: 'waiting', done: false }),
      row('inbox', 'Easy Repair', { title: 'Waiting on partner sign-off', note: 'waiting', due: '3 days', bucket: 'waiting', done: false }),
    ],
    items: [
      pricing,
      check,
      row('items', 'Easy Repair', { title: 'Town-level pages for Easy Repair', type: 'project', status: 'backlog' }),
      row('items', 'Dialbase', { title: 'Choose Dialbase hosting', type: 'todo', status: 'hold' }),
      row('items', 'Endometer', { title: 'Connect Outlook to Endometer', type: 'todo', status: 'backlog' }),
      row('items', 'Endometer', { title: 'Put Endometer live on endometer.com', type: 'todo', status: 'progress' }),
    ],
    links: [
      row('links', 'Endometer', { title: 'Endometer app mockup', url: 'https://claude.ai/artifact/3Kgn1aQe4Ym8NnbfBx1acu', status: 'keep', pinned: true }),
      row('links', 'Dialbase', { title: 'Dialbase design system', url: 'https://claude.ai/artifact/HnRCvnRgRSZSd5gKs9xT2E', status: 'keep', pinned: true }),
    ],
    money: [
      parts, subs,
      row('money', 'Personal', { kind: 'account', title: 'Current account', amount: 1000, due: null, repeat: 'once', done: false }),
      row('money', 'Easy Repair', { kind: 'account', title: 'Business account', amount: 20, due: null, repeat: 'once', done: false }),
      row('money', 'Easy Repair', { kind: 'bill', title: 'Example: van insurance', amount: 60, due: inDays(4), repeat: 'monthly', done: false }),
      row('money', 'Personal', { kind: 'bill', title: 'Example: phone', amount: 20, due: inDays(9), repeat: 'monthly', done: false, subscription: true, budget_id: subs.id }),
      row('money', 'Zensite', { kind: 'owed', title: 'Example: website deposit', amount: 150, repeat: 'once', done: true, done_on: inDays(0) }),
      row('money', 'Personal', { kind: 'bill', title: 'Example: software', amount: 12, repeat: 'once', done: true, done_on: inDays(0), subscription: true, budget_id: subs.id }),
      row('money', 'Easy Repair', { kind: 'bill', title: 'Example: parts', amount: 45, repeat: 'once', done: true, done_on: inDays(0) }),
      row('money', 'Zensite', { kind: 'owed', title: 'Example: website invoice', amount: 199, due: inDays(6), repeat: 'once', done: false }),
      ...history,
    ],
    launches: [
      row('launches', 'Easy Repair', { title: 'New Easy Repair town page', kind: 'page', go_live: inDays(1), repeat: 'weekly', url: null, live: false, live_on: null }),
      row('launches', 'Zensite', { title: 'Zensite pricing page', kind: 'page', go_live: inDays(3), repeat: 'once', url: null, live: false, live_on: null }),
      row('launches', 'Zensite', { title: 'Monthly Zensite blog post', kind: 'content', go_live: inDays(10), repeat: 'monthly', url: null, live: false, live_on: null }),
      row('launches', 'Endometer', { title: 'Endometer.com live', kind: 'site', go_live: null, repeat: 'once', url: null, live: false, live_on: null }),
    ],
  }
}
let mem = null
const db = () => {
  if (!mem) { try { mem = JSON.parse(localStorage.getItem(LS)) || seed() } catch { mem = seed() } }
  // Demo data saved before a table existed starts that table empty.
  for (const t of Object.keys(FIELDS)) if (!Array.isArray(mem[t])) mem[t] = []
  for (const r of mem.inbox) r.position ??= new Date(r.created_at).getTime() / 1000
  return mem
}
// The demo's copy of inbox_zero_check() in the inbox zero SQL.
function checkZero() {
  const list = (mem.zeros ||= []) // no org_id means All organisations
  const busy = (r) => ['queued', 'running'].includes(mem.agent_runs.filter((a) => a.inbox_id === r.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.status)
  for (const org_id of new Set([null, ...[...mem.inbox, ...mem.trackers.filter((t) => t.kind === 'inbox_zero')].map((r) => r.org_id)])) {
    const open = list.find((z) => (z.org_id || null) === org_id && !z.until)
    const left = mem.inbox.some((r) => (org_id ? r.org_id === org_id : !HIDDEN.includes(r.org_id)) && !r.done && !r.queue_id && r.bucket === 'attention' && !busy(r))
    if (left && open) open.until = now()
    if (!left && !open) list.push({ id: uid(), org_id, at: now(), until: null })
  }
}
const commit = () => { checkZero(); try { localStorage.setItem(LS, JSON.stringify(mem)) } catch { /* storage off */ } }

// The demo's copy of notify_tell() and notify_drop() in the cards SQL.
function tellCard(what, kind, ref, org_id, title, body, url, go) {
  const list = (db().cards ||= []), corner = what === 'breaks' || (mem.notify?.corner?.[what] ?? true)
  let c = list.find((x) => x.ref === ref)
  if (!c && !corner) return
  if (!c) list.push(c = { id: uid(), ref })
  Object.assign(c, { kind, org_id, title, body, url, go, at: now(), dismissed_at: corner ? null : now() })
}
const dropCard = (ref) => { const c = mem.cards?.find((x) => x.ref === ref); if (c && !c.dismissed_at) c.dismissed_at = now() }
function runCard(run) {
  const p = mem.items.find((i) => i.id === run.process_id), name = `${p?.title} #${run.number}`, total = run.steps.length, ref = `process:${run.id}`, to = `/?see=processes&open=${run.process_id}`
  const c = mem.cards?.find((x) => x.ref === ref), on = `Step ${run.step} of ${total}: ${run.steps[run.step - 1]?.title}`
  if (run.status === 'stopped') dropCard(ref)
  else if (run.status === 'done') { if (c?.kind !== 'good') tellCard('finishes', 'good', ref, run.org_id, `${name} is done`, `${total === 2 ? 'Both' : `All ${total}`} steps finished`, to, 'View process') }
  else if (c?.kind === 'busy' && !c.dismissed_at) c.body = on
  else if (c?.kind !== 'busy') tellCard('starts', 'busy', ref, run.org_id, `${name} is running`, on, to, 'View process')
}
const agentCard = (r, what, kind, title, body, go) => tellCard(what, kind, `agent:${r.id}`, r.org_id, `${r.agent_name} ${title}`, body, `/more/agents?view=activity&run=${r.id}`, go)

// The demo's copy of the functions in the processes SQL.
const findRun = (id) => db().process_runs.find((r) => r.id === id)
function landStep(run, n) {
  Object.assign(run, { step: n, updated_at: now() })
  runCard(run)
  const s = run.steps[n - 1]
  if (!s || mem.inbox.some((r) => r.run_id === run.id && r.step_no === n)) return
  const queue_id = mem.queues.some((q) => q.id === s.queue_id) ? s.queue_id : null
  mem.inbox.push({ id: uid(), org_id: run.org_id, title: s.title, note: null, due: null, bucket: s.bucket, queue_id, run_id: run.id, step_no: n, done: false, position: Date.now() / 1000, created_at: now(), updated_at: now() })
  if (s.mode_id) queueAgent(s.mode_id, 'process', mem.inbox[mem.inbox.length - 1].id)
}
// The demo's copy of the functions in the agents SQL. No Claude here: demoWork makes an example from what's in the demo.
function queueAgent(modeId, started_by, inbox_id = null, note = null, earlier = null) {
  const m = db().agent_modes.find((x) => x.id === modeId), a = m && mem.agents.find((x) => x.id === m.agent_id && !x.paused)
  if (!a) return null
  const r = { id: uid(), org_id: a.org_id, agent_id: a.id, mode_id: m.id, agent_name: a.title, mode: { ...structuredClone(m), next: mem.agent_modes.find((x) => x.id === m.next_id)?.title }, started_by, inbox_id, note, earlier, status: 'queued', summary: null, log: [], actions: [], wants_id: null, steps: 0, pence: 0, created_at: now(), updated_at: now() }
  mem.agent_runs.push(r)
  return r
}
function closeRow(r) { const x = mem.inbox.find((i) => i.id === r.inbox_id); if (x && !x.done) { Object.assign(x, { done: true, updated_at: now() }); if (x.run_id) stepTicked(x) } }
function agentAct(r, a) {
  if (a.kind === 'budget') { const m = mem.money.find((x) => x.id === a.data.id); if (m) m.budget_id = a.data.budget_id; return !!m }
  return a.kind === 'email'
}
function demoWork(r) {
  const t = r.mode.tools || {}, mine = mem.money.filter((x) => x.org_id === r.org_id), budget = mine.find((x) => x.kind === 'budget'), actions = []
  const bills = mine.filter((x) => x.kind === 'bill'), owed = mine.filter((x) => x.kind === 'owed' && !x.done)
  if (r.mode.level !== 'read' && t.budgets === 'change' && budget) for (const b of bills.filter((x) => !x.budget_id)) actions.push({ kind: 'budget', label: `${b.title} → ${budget.title}`, detail: `£${b.amount} · made-up reason, as this is the demo`, data: { id: b.id, budget_id: budget.id } })
  if (r.mode.level !== 'read' && t.email) for (const o of owed.length ? owed : [{ title: 'Example: repair invoice', amount: 85 }]) actions.push({ kind: 'email', label: 'Example customer', detail: `${o.title}, £${o.amount}`, data: { to: '', subject: 'A quick reminder', body: `Hi,\n\nJust a reminder that £${o.amount} is still to pay. If it's already on its way, please ignore this.\n\nThanks,\n[Your name]` } })
  const alone = r.mode.level === 'alone', waits = actions.some((a) => !alone || a.kind === 'email')
  if (alone) for (const a of actions) if (a.kind !== 'email') a.state = agentAct(r, a) ? 'done' : 'missed'
  Object.assign(r, { status: waits ? 'waiting' : 'done', actions, steps: 3, pence: 2, updated_at: now(), log: [{ title: 'Read the money', note: `${bills.length} bills, ${owed.length} owed to you` }],
    summary: `This is an example, made without Claude. ${actions.length ? 'Here is what I would do.' : 'Nothing needs you.'}` })
  if (waits && !r.inbox_id) { const x = { id: uid(), org_id: r.org_id, title: `${r.agent_name} needs you`, note: null, due: null, bucket: 'attention', queue_id: null, done: false, by_agent: true, position: Date.now() / 1000, created_at: now(), updated_at: now() }; mem.inbox.push(x); r.inbox_id = x.id }
  if (!waits) closeRow(r)
  if (waits) agentCard(r, 'agents', 'warn', 'needs you', r.summary, 'Review')
  else if (r.mode.level === 'read' && (mem.notify?.corner?.insights ?? true)) { // Read only modes show what an insight looks like
    const note = `Example: ${bills.length} bills this month`
    r.log.push({ title: 'Noticed', note, insight: true })
    tellCard('insights', 'plain', `agent:${r.id}`, r.org_id, note, `${r.agent_name}: ${r.summary}`, `/more/agents?view=activity&run=${r.id}`, 'View run')
  } else agentCard(r, 'finishes', 'good', 'has finished', r.summary, 'View run')
}
const openRun = (id) => { const r = db().agent_runs.find((x) => x.id === id && ['waiting', 'limit', 'failed'].includes(x.status)); if (!r) throw new Error('That\'s already been dealt with.'); return r }
const endRuns = (inboxId) => { for (const r of mem.agent_runs || []) if (r.inbox_id === inboxId && !['done', 'closed'].includes(r.status)) { r.status = 'closed'; dropCard(`agent:${r.id}`) } }
function stepTicked(row) {
  const run = findRun(row.run_id)
  if (!run || run.status === 'stopped') return
  if (row.done && row.step_no === run.step) {
    if (run.step < run.steps.length) landStep(run, run.step + 1)
    else { Object.assign(run, { status: 'done', updated_at: now() }); runCard(run) }
  } else if (!row.done && row.step_no === run.step && run.status === 'done') { Object.assign(run, { status: 'running', updated_at: now() }); runCard(run) }
  else if (!row.done && row.step_no === run.step - 1 && run.status === 'running') {
    mem.inbox = mem.inbox.filter((r) => !(r.run_id === run.id && r.step_no === run.step && !r.done))
    run.step = row.step_no
  }
}

const local = {
  async session() { return sessionStorage.getItem('endometer-demo-in') ? { user: { email: 'demo@endometer.com' } } : null },
  onAuth(cb) { local._cb = cb; return () => {} },
  async signIn() { sessionStorage.setItem('endometer-demo-in', '1'); local._cb?.({ user: { email: 'demo@endometer.com' } }) },
  async signUp() { await local.signIn(); return { needsConfirm: false } },
  async magicLink() { await local.signIn() },
  async signOut() { sessionStorage.removeItem('endometer-demo-in'); local._cb?.(null) },

  async getPins() { return later(db().pins || null) },
  async savePins(pins) { db().pins = structuredClone(pins); commit() },
  async listPlans() { return later({ ready: true, plans: db().plans || {} }) },
  async savePlan(month, plan) { const p = db().plans ||= {}; p[month] = structuredClone(month === 'settings' ? { ...plan, scenarios: p.settings?.scenarios } : plan); commit() },
  async saveScenarios(scenarios) { const p = db().plans ||= {}; p.settings = { ...p.settings, scenarios: structuredClone(scenarios) }; commit() },
  async getSubRows() { return later(db().sub_rows || null) },
  async saveSubRows(rows) { db().sub_rows = structuredClone(rows); commit() },
  async getSubOften() { return later(db().sub_often || null) },
  async saveSubOften(often) { db().sub_often = structuredClone(often); commit() },
  async listPaidFrom() { return later({ accounts: ['Current account', 'Business account'].map((name) => ({ id: name, name, money_id: db().money.find((r) => r.kind === 'account' && r.title === name)?.id })), of: Object.fromEntries(db().money.filter((r) => r.paid_from).map((r) => [r.id, r.paid_from])) }) },

  async listOrgs() { return later([...db().orgs].sort((a, b) => a.name.localeCompare(b.name))) },
  async createOrg(name, color) {
    if (!name?.trim()) throw new Error('Give the organisation a name.')
    const o = { id: uid(), name: name.trim(), color: color || '#3a3a40' }
    db().orgs.push(o); commit(); return later(o)
  },
  async updateOrg(id, patch) {
    const o = db().orgs.find((x) => x.id === id)
    Object.assign(o, orgPatch(patch)); commit()
  },

  async list(table) {
    return later(db()[table].filter((r) => (ORG ? r.org_id === ORG : !HIDDEN.includes(r.org_id))).sort((a, b) => b.created_at.localeCompare(a.created_at)))
  },
  async add(table, row) {
    const r = pick(table, row); needTitle(r); needOrg(r)
    const defaults = {
      inbox: { bucket: 'attention', done: false, queue_id: null, position: Date.now() / 1000 },
      items: { type: 'todo', status: 'backlog' },
      links: { status: 'experiment', pinned: false },
      launches: { kind: 'page', repeat: 'once', live: false },
      money: { due: null, repeat: 'once', done: false, done_on: null, subscription: false, budget_id: null },
      trackers: { kind: 'check', unit: null, target: 1, period: 'day', days: [1, 2, 3, 4, 5, 6, 7], history: [], ended_on: null },
      tracker_logs: { amount: 1 },
      components: { status: 'active', progress: 0, manual_progress: false, details: null },
      component_tasks: { lane: 'now', done: false },
      process_steps: { bucket: 'attention', queue_id: null, mode_id: null },
      agents: { about: null, paused: false },
      agent_modes: { instructions: null, level: 'read', tools: {}, max_steps: 15, max_pence: 25, next_id: null, position: Date.now() / 1000 },
      agent_automations: { at_time: '08:00', day: 1, mode_id: null, process_id: null, enabled: true },
      roadmap: { start_on: null, end_on: null, lane: null, done: false, color: null, notes: null },
      routine: { at_time: null, days: [1, 2, 3, 4, 5, 6, 7], ended_on: null },
      events: { start_time: null, end_time: null, repeat: 'once', repeat_until: null, skips: [], missed: [], color: null, notes: null },
    }[table]
    const x = { id: uid(), created_at: now(), updated_at: now(), ...defaults, ...r }
    db()[table].push(x); commit(); return later(x)
  },
  async update(table, id, patch) {
    const r = pick(table, patch); needTitle(r)
    const x = db()[table].find((y) => y.id === id)
    const ticked = table === 'inbox' && x.run_id && 'done' in r && r.done !== x.done
    Object.assign(x, r, { updated_at: now() })
    if (table === 'inbox' && r.done) endRuns(id)
    if (ticked) stepTicked(x)
    commit(); return later(x)
  },
  async remove(table, id) {
    mem[table] = db()[table].filter((r) => r.id !== id)
    if (table === 'inbox') { endRuns(id); for (const t of ['chats', 'chat_messages', 'message_chats', 'message_lines']) if (mem[t]) mem[t] = mem[t].filter((c) => c.inbox_id !== id) }
    if (table === 'agents') mem.agent_modes = mem.agent_modes.filter((m) => m.agent_id !== id)
    if (table === 'agents' || table === 'agent_modes') {
      const gone = (m) => m && !mem.agent_modes.some((x) => x.id === m)
      mem.agent_automations = mem.agent_automations.filter((a) => !gone(a.mode_id))
      for (const x of mem.process_steps) if (gone(x.mode_id)) x.mode_id = null
      for (const x of mem.agent_modes) if (gone(x.next_id)) x.next_id = null
    }
    if (table === 'components') for (const t of ['component_tasks', 'component_activity']) mem[t] = mem[t].filter((r) => r.component_id !== id)
    if (table === 'items') {
      for (const r of mem.inbox) { if (r.project_id === id) r.project_id = null; if (r.run_id && findRun(r.run_id)?.process_id === id) r.run_id = null }
      for (const t of ['process_steps', 'process_runs']) mem[t] = mem[t].filter((r) => r.process_id !== id)
    }
    if (table === 'routine' || table === 'events') mem.schedule_ticks = mem.schedule_ticks.filter((t) => t.routine_id !== id && t.event_id !== id)
    if (table === 'trackers') mem.tracker_logs = mem.tracker_logs.filter((l) => l.tracker_id !== id)
    commit()
  },

  async projectsReady() { return true },
  async listZeros() { return later((db().zeros || []).filter((z) => (z.org_id || null) === ORG)) },

  async listAgentRuns() { return local.list('agent_runs') },
  async queuedAgents() { return later(db().agent_runs.filter((r) => r.status === 'queued')) },
  // Notifications need the live site, so demo mode only remembers the choices.
  async getNotify() { return later({ prefs: { ...NOTIFY_DEFAULTS, agents: true, breaks: true, starts: false, finishes: false, insights: false, messages: true, corner: {}, to_inbox: {}, ...db().notify }, devices: [] }) },
  async listCards() { return later([...(db().cards || [])].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 60)) },
  async dismissCards(ids) { for (const c of db().cards || []) if (ids.includes(c.id)) c.dismissed_at = now(); commit() },
  async saveNotifyPrefs(prefs) { db().notify = structuredClone(prefs); commit() },
  async agentPulse() { return '' },
  async fireAutomations() { return 0 }, // schedules only run on the live site
  async runAgent(mode) { const r = queueAgent(mode, 'you'); if (!r) throw new Error('That agent is paused. Resume it first.'); commit(); return later(r) },
  async acceptAgent(id, picks) {
    const r = openRun(id)
    r.actions.forEach((a, i) => { if (!a.state) a.state = !picks.includes(i) ? 'no' : agentAct(r, a) ? 'done' : 'missed' })
    r.status = 'done'; dropCard(`agent:${id}`); closeRow(r); commit(); return later(r)
  },
  async closeAgent(id) {
    const r = db().agent_runs.find((x) => x.id === id)
    r.status = 'closed'; dropCard(`agent:${id}`)
    if (!mem.inbox.find((i) => i.id === r.inbox_id)?.run_id) closeRow(r)
    commit()
  },
  async againAgent(id, note, change) { const r = openRun(id), n = queueAgent(change ? r.wants_id : r.mode_id, 'again', r.inbox_id, note); if (!n) throw new Error('That agent is paused, or the mode has been deleted.'); r.status = 'closed'; dropCard(`agent:${id}`); commit(); return later(n) },
  async agentSetup() { return { allowed: true, ready: true, limit: 500 } },
  async workAgent(id) { const r = db().agent_runs.find((x) => x.id === id); if (r?.status === 'queued') { agentCard(r, 'starts', 'busy', 'is running', `In ${r.mode.title}`, 'View run'); commit() } await new Promise((d) => setTimeout(d, 4000)); if (r?.status === 'queued') { demoWork(r); commit() } return later(r) },

  // No Claude in the demo, so replies are made up.
  async listChats() { return later(db().chats ||= []) },
  async listChatMessages(row) { return later((db().chat_messages ||= []).filter((m) => m.inbox_id === row)) },
  async startChat(row) {
    const i = db().inbox.find((x) => x.id === row), list = (mem.chats ||= [])
    let c = list.find((x) => x.inbox_id === row)
    if (!c) list.push(c = { inbox_id: row, org_id: i.org_id, status: 'idle', asked_at: null, problem: null, unread: false, last: null, created_at: now(), updated_at: now() })
    i.by_agent = true; commit(); return later(c)
  },
  async readChat(row) { const c = db().chats.find((x) => x.inbox_id === row); if (c) c.unread = false; commit() },
  async addChatTasks(message, picks) {
    const m = db().chat_messages.find((x) => x.id === message), org_id = mem.chats.find((c) => c.inbox_id === m.inbox_id).org_id, top = Date.now() / 1000
    m.tasks.forEach((t, n) => {
      t.state = picks.includes(n) ? 'added' : 'no'
      if (picks.includes(n)) mem.inbox.push({ id: uid(), org_id, title: t.title, note: t.note, due: t.due, bucket: 'attention', queue_id: null, done: false, by_agent: true, position: top - n * 0.01, created_at: now(), updated_at: now() })
    })
    commit(); return later(m)
  },
  async chatSetup() { return { allowed: true, ready: true, limit: 500 } },
  async askChat(row, message, files = [], live = () => {}) {
    const say = (by_claude, body, more = {}) => (mem.chat_messages ||= []).push({ id: uid(), inbox_id: row, by_claude, body, tasks: [], files: [], sources: [], ...more, created_at: now() })
    const c = db().chats.find((x) => x.inbox_id === row)
    if (message || files.length) say(false, message, { files })
    Object.assign(c, { status: 'replying', asked_at: now(), unread: false, stop: false, last: message || files[0]?.name || c.last, updated_at: now() }); commit()
    live({ note: 'Thinking' })
    await new Promise((d) => setTimeout(d, 900))
    const first = !mem.chat_messages.some((m) => m.inbox_id === row && m.by_claude)
    const words = first ? 'This is an **example**, made without Claude, as this is the demo. On the live site Claude answers here, as it writes.\n\nIt can:\n\n1. Look at this organisation\'s tasks\n2. Search the web, with its sources [1](https://endometer.com)\n3. Read pictures, PDFs and text files you attach\n\n| What | Cost |\n|---|---|\n| This reply | Nothing |\n\nIt can also suggest tasks like these. Untick any you don\'t want.' : 'Another made-up reply, as this is the demo.'
    let text = ''
    for (const bit of words.match(/\S+\s*/g)) { if (c.stop) break; text += bit; live({ text: bit }); await new Promise((d) => setTimeout(d, 25)) }
    if (!mem.chats.includes(c)) return // removed meanwhile
    say(true, text || 'Stopped.', first && !c.stop ? { tasks: ['Example: list what you need to know', 'Example: ask the customer', 'Example: write the quote'].map((title) => ({ title, note: null, due: null })), sources: [{ url: 'https://endometer.com', title: 'Example source' }] } : {})
    Object.assign(c, { status: 'idle', unread: true, last: text.slice(0, 200), updated_at: now() }); commit(); live({ ok: true })
  },
  async stopChat(row) { db().chats.find((x) => x.inbox_id === row).stop = true },
  async addChatFile(row, f) { return { path: `demo/${row}/${f.id}`, name: f.name, type: f.type, size: f.size } }, // only its name is kept in the demo
  async chatFileUrls() { return {} },
  async clearChatFiles() {},
  async claudeSetup() { return { allowed: true, ready: true } },
  async waitForApp(row) { Object.assign(db().chats.find((x) => x.inbox_id === row), { in_claude: true }); commit() },
  async appLink() { return null },
  async startInClaude(row) { const c = await local.startChat(row), x = mem.chats.find((y) => y.inbox_id === row), had = mem.chat_messages?.some((m) => m.inbox_id === row); Object.assign(x, { url: 'https://claude.ai/new', in_claude: x.in_claude || (!had && !c.url) }); commit(); return { url: x.url, saved: true } },

  ...mailDemo,
  // Nothing is really sent from the demo, and the replies are made up.
  async listMessageChats() { return later(db().message_chats ||= []) },
  async listMessageLines(row) { return later((db().message_lines ||= []).filter((m) => m.inbox_id === row)) },
  async messageSetup() { return { allowed: true, text: true, email: true, number: '+447700900000', from: 'chat@mail.example.com' } },
  async startMessages(row, who) {
    const i = db().inbox.find((x) => x.id === row), c = { inbox_id: row, org_id: i.org_id, phone: null, email: null, ...who, unread: false, failed: false, last: null, created_at: now(), updated_at: now() }
    ;(mem.message_chats ||= []).push(c); i.by_agent = true; commit(); return later(c)
  },
  async updateMessageChat(row, patch) { Object.assign(db().message_chats.find((c) => c.inbox_id === row), patch); commit() },
  async sendMessage({ row, channel, subject, message, files }) {
    const c = db().message_chats.find((x) => x.inbox_id === row), to = channel === 'text' ? c.phone : c.email
    const say = (x) => (mem.message_lines ||= []).push({ id: uid(), inbox_id: row, channel, address: to, subject, original: null, files: [], problem: null, created_at: now(), ...x })
    await new Promise((d) => setTimeout(d, 500))
    say({ theirs: false, body: message, files, status: 'delivered' })
    Object.assign(c, { channel, failed: false, unread: false, last: `You: ${message || files[0]?.name}`, updated_at: now() }); commit()
    setTimeout(() => {
      if (!mem.message_chats.includes(c)) return // removed meanwhile
      const body = 'This is an example reply, as nothing is really sent from the demo.'
      say({ theirs: true, body, status: 'received', ...(channel === 'email' ? { subject: /^re:/i.test(subject) ? subject : `Re: ${subject}`, original: `${body}\n\nOn ${new Date().toLocaleDateString('en-GB')}, you wrote:\n> ${message.replace(/\n/g, '\n> ')}` } : {}) })
      Object.assign(c, { unread: true, last: body, updated_at: now() }); const i = mem.inbox.find((x) => x.id === row); if (i) i.done = false
      commit()
    }, 3000)
    return { ok: true }
  },
  async openMessageFile() { throw new Error('There are no files in the demo.') },
  async readMessages(row) { const c = db().message_chats.find((x) => x.inbox_id === row); if (c) Object.assign(c, { unread: false, failed: false }); commit() },
  async addMessagePhoto(f) { return { path: `demo/${f.id}`, name: f.name, type: f.type, size: f.size } },
  async clearMessageFiles() {},

  async listNotes() { return later([...(db().day_notes || [])].sort((a, b) => b.created_at.localeCompare(a.created_at))) },
  async addNote(day, body) { const x = { id: uid(), day, body: body.trim().slice(0, 2000), created_at: now() }; (db().day_notes ||= []).push(x); commit(); return later(x) },
  async removeNote(id) { mem.day_notes = (db().day_notes || []).filter((n) => n.id !== id); commit() },

  async listTicks(day) { return later(db().schedule_ticks.filter((t) => t.day === day)) },
  async listTicksFrom(from) { return later(db().schedule_ticks.filter((t) => t.day >= from)) },
  async listEventTicks(from, to) { return later(db().schedule_ticks.filter((t) => t.event_id && t.day >= from && t.day <= to)) },
  async setTick({ org_id, day, routine_id = null, event_id = null }, on) {
    mem.schedule_ticks = db().schedule_ticks.filter((t) => !(t.day === day && t.routine_id === routine_id && t.event_id === event_id))
    if (on) mem.schedule_ticks.push({ id: uid(), org_id, day, routine_id, event_id, created_at: now() })
    commit()
  },

  async startProcess(id) {
    const p = db().items.find((i) => i.id === id), list = mem.process_steps.filter((s) => s.process_id === id).sort((a, b) => a.position - b.position)
    if (!list.length) throw new Error('Add a step to the process first.')
    const number = Math.max(0, ...mem.process_runs.filter((r) => r.process_id === id).map((r) => r.number)) + 1
    const run = { id: uid(), org_id: p.org_id, process_id: id, number, steps: list.map(({ title, queue_id, bucket, mode_id }) => ({ title, queue_id, bucket, mode_id })), step: 1, status: 'running', created_at: now(), updated_at: now() }
    mem.process_runs.push(run); landStep(run, 1); commit(); return later(run)
  },
  async stopRun(id) {
    Object.assign(findRun(id), { status: 'stopped', updated_at: now() })
    mem.inbox = mem.inbox.filter((r) => r.run_id !== id || r.done); runCard(findRun(id)); commit()
  },
  async resumeRun(id) {
    const run = findRun(id)
    run.status = 'running'; runCard(run)
    if (!mem.inbox.some((r) => r.run_id === id && !r.done)) landStep(run, run.step)
    commit()
  },

  async listQueues() {
    const list = (db().queues ||= [])
    for (const b of BUILT_IN) if (!list.some((q) => q.bucket === b.bucket)) list.push({ ...b, id: uid(), org_id: null, hidden: false })
    commit()
    return later({ ready: true, queues: list, groups: (db().queue_groups ||= []), groupsReady: true })
  },
  async addGroup(g) {
    const x = { id: uid(), position: Date.now() / 1000, ...groupPatch(g) }
    ;(db().queue_groups ||= []).push(x); commit(); return later(x)
  },
  async updateGroup(id, patch) { Object.assign(db().queue_groups.find((g) => g.id === id), groupPatch(patch)); commit() },
  async deleteGroup(id) {
    mem.queue_groups = db().queue_groups.filter((g) => g.id !== id)
    for (const q of mem.queues) if (q.group_id === id) q.group_id = null
    commit()
  },
  async addQueue(q) {
    const x = { id: uid(), org_id: null, group_id: null, bucket: null, hidden: false, position: Date.now() / 1000, ...queuePatch(q) }
    db().queues.push(x); commit(); return later(x)
  },
  async updateQueue(id, patch) { Object.assign(db().queues.find((q) => q.id === id), queuePatch(patch)); commit() },
  async deleteQueue(id) {
    mem.queues = db().queues.filter((q) => q.id !== id)
    for (const r of mem.inbox) if (r.queue_id === id) r.queue_id = null
    commit()
  },

  async listFeatures() { return later([...(db().features || [])].sort((a, b) => b.created_at.localeCompare(a.created_at))) },
  async addFeature({ title, details }) {
    const x = { id: uid(), title, details, status: 'new', created_at: now() }
    ;(db().features ||= []).push(x); commit(); return later(x)
  },
  async updateFeature(id, patch) { Object.assign(db().features.find((x) => x.id === id), patch); commit() },
  async deleteFeature(id) { mem.features = db().features.filter((x) => x.id !== id); commit() },
  async listFeedback() { return later(Object.entries(db().feedback || {}).map(([feature_id, v]) => ({ feature_id, ...v }))) },
  async saveFeedback(feature_id, v) { (db().feedback ||= {})[feature_id] = v; commit() },

  async resetDemo() { mem = seed(); commit() },
}

const impl = DEMO ? local : remote
export const api = { ...impl, setOrg(id) { ORG = id || null }, setHidden(ids) { HIDDEN = ids }, get org() { return ORG } }
