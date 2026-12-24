// All data access goes through this file.
// With Supabase keys set (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) it uses Supabase.
// Without them the app runs in demo mode, keeping data in this browser only.
//
// Lists are scoped by api.setOrg(id). An org of null means "All organisations", minus any set with api.setHidden(ids).
import { createClient } from '@supabase/supabase-js'
import { currentSubscription, makeKeys, timeZone } from './push.js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const DEMO = !url || !key
export const supabase = DEMO ? null : createClient(url, key)

let ORG = null
let HIDDEN = [] // hidden organisations, left out of "All organisations"

// The columns each table accepts from the app.
const FIELDS = {
  inbox: ['org_id', 'title', 'note', 'due', 'bucket', 'done', 'queue_id', 'position'],
  items: ['org_id', 'title', 'type', 'status'],
  links: ['org_id', 'title', 'url', 'status', 'pinned'],
  launches: ['org_id', 'title', 'kind', 'url', 'go_live', 'repeat', 'live', 'live_on'],
  money: ['org_id', 'kind', 'title', 'amount', 'due', 'repeat', 'done', 'done_on', 'subscription', 'budget_id'],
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
// Money needs its table, with the columns the app uses.
function checkMoney(table, res) {
  if (table === 'money' && ['42P01', '42703', '23514', 'PGRST204', 'PGRST205'].includes(res.error?.code)) throw new Error('Money isn\'t fully switched on yet. Run the latest supabase/migrations/20261224170000_money.sql in Endometer\'s Supabase project, then reload this page.')
  return check(res)
}
// Queues. Until the queues SQL has been run, the app shows the two built-in ones and can't add more.
const BUILT_IN = [{ name: 'Waiting', bucket: 'waiting', position: 1 }, { name: 'Money', bucket: 'money', position: 2 }]
const queuePatch = (patch) => {
  const out = {}
  for (const k of ['id', 'name', 'org_id', 'hidden', 'position']) if (k in patch) out[k] = patch[k]
  if ('name' in out && !out.name?.trim()) throw new Error('Give the queue a name first.')
  if (out.name) out.name = out.name.trim().slice(0, 60)
  return out
}
// Only the organisation details being changed are sent.
const orgPatch = (patch) => {
  const out = {}
  for (const k of ['name', 'color', 'icon', 'hidden']) if (k in patch) out[k] = patch[k]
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
const NOTIFY_DEFAULTS = { daily_time: '08:30', summary: true, bills: true, bill_days: 1, owed: true, launches: true }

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

  async listOrgs() {
    const get = (cols) => supabase.from('organisations').select(cols).order('name')
    const res = await get('id, name, color, icon, hidden')
    // 42703 = no such column: the icons and hiding SQL hasn't been run yet, so carry on without them.
    return check(res.error?.code === '42703' ? await get('id, name, color') : res)
  },
  async createOrg(name, color) { return check(await supabase.rpc('create_organisation', { org_name: name, org_color: color })) },
  async updateOrg(id, patch) {
    const { error } = await supabase.from('organisations').update(orgPatch(patch)).eq('id', id)
    if (['42703', 'PGRST204'].includes(error?.code)) throw new Error('Run 20261222090000_org_icons_hidden.sql in Supabase first, then try again.')
    if (error) throw new Error(error.message)
  },

  async list(table) {
    let q = supabase.from(table).select('*').order('created_at', { ascending: false })
    if (ORG) q = q.eq('org_id', ORG)
    else if (HIDDEN.length) q = q.not('org_id', 'in', `(${HIDDEN.join(',')})`)
    const res = await q
    return checkMoney(table, res)
  },
  async add(table, row) {
    const r = pick(table, row); needTitle(r); needOrg(r)
    return checkMoney(table, await supabase.from(table).insert(r).select().single())
  },
  async update(table, id, patch) {
    const r = pick(table, patch); needTitle(r)
    return checkMoney(table, await supabase.from(table).update({ ...r, updated_at: new Date().toISOString() }).eq('id', id).select().single())
  },
  async remove(table, id) { check(await supabase.from(table).delete().eq('id', id)) },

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
    return { ready: true, queues }
  },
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

  // More → Notifications. Devices, choices and history belong to you, not to an organisation.
  async getNotify() {
    const [prefs, devices, recent] = await Promise.all([
      supabase.from('notify_prefs').select('*').maybeSingle(),
      supabase.from('push_devices').select(DEVICE_COLS).order('created_at'),
      supabase.from('notifications').select('id, title, body, url, created_at').order('created_at', { ascending: false }).limit(30),
    ])
    return { prefs: { ...NOTIFY_DEFAULTS, ...timesFor(checkNotify(prefs)) }, devices: checkNotify(devices), recent: checkNotify(recent) }
  },
  async listDevices() { return checkNotify(await supabase.from('push_devices').select(DEVICE_COLS).order('created_at')) },
  async saveNotifyPrefs(prefs) {
    const row = Object.fromEntries(Object.keys(NOTIFY_DEFAULTS).map((k) => [k, prefs[k]]))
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
  const queued = (q, position, title, note, due) => row('inbox', 'Easy Repair', { title, note, due, bucket: 'attention', done: false, queue_id: q.id, position })
  const budget = (org, title, amount) => row('money', org, { kind: 'budget', title, amount, due: null, repeat: 'once', done: false })
  const parts = budget('Easy Repair', 'Example: tools and parts', 100), subs = budget('Personal', 'Example: subscriptions', 30)
  return {
    orgs,
    queues: [...BUILT_IN.map((q) => ({ ...q, id: uid(), org_id: null, hidden: false })), calls, jobs],
    inbox: [
      queued(calls, 1, 'Customer asking about a quote', 'second time calling', 'Today'),
      queued(calls, 2, 'Supplier about a parts delivery', null, 'Today'),
      queued(calls, 3, 'Customer moving their appointment', null, 'Tomorrow'),
      queued(jobs, 1, 'Order the part for the open job', null, 'Today'),
      queued(jobs, 2, 'Confirm the next visit time', null, 'Mon'),
      row('inbox', 'Easy Repair', { title: 'Reply to quote request', note: 'new lead', due: 'Today', bucket: 'attention', done: false }),
      row('inbox', 'Zensite', { title: 'Send first website proposal', note: 'deadline', due: 'Wed', bucket: 'attention', done: false }),
      row('inbox', 'Personal', { title: 'Book travel north', note: 'trip coming up', due: 'Fri', bucket: 'attention', done: false }),
      row('inbox', 'Easy Repair', { title: 'Chase unpaid invoice', note: 'owed to you', due: 'Overdue', bucket: 'money', done: false }),
      row('inbox', 'Endometer', { title: 'Renew Endometer domain', note: 'bill due', due: 'Next week', bucket: 'money', done: false }),
      row('inbox', 'Dialbase', { title: 'Hosting decision for Dialbase', note: 'blocked', due: 'Stalled', bucket: 'waiting', done: false }),
      row('inbox', 'Easy Repair', { title: 'Waiting on partner sign-off', note: 'waiting', due: '3 days', bucket: 'waiting', done: false }),
    ],
    items: [
      row('items', 'Zensite', { title: 'Launch Zensite pricing page', type: 'project', status: 'progress' }),
      row('items', 'Personal', { title: 'Weekly money check', type: 'process', status: 'progress' }),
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
      row('money', 'Easy Repair', { kind: 'bill', title: 'Example: van insurance', amount: 60, due: inDays(4), repeat: 'monthly', done: false }),
      row('money', 'Personal', { kind: 'bill', title: 'Example: phone', amount: 20, due: inDays(9), repeat: 'monthly', done: false, subscription: true, budget_id: subs.id }),
      row('money', 'Zensite', { kind: 'owed', title: 'Example: website deposit', amount: 150, repeat: 'once', done: true, done_on: inDays(0) }),
      row('money', 'Personal', { kind: 'bill', title: 'Example: software', amount: 12, repeat: 'once', done: true, done_on: inDays(0), subscription: true, budget_id: subs.id }),
      row('money', 'Easy Repair', { kind: 'bill', title: 'Example: parts', amount: 45, repeat: 'once', done: true, done_on: inDays(0) }),
      row('money', 'Zensite', { kind: 'owed', title: 'Example: website invoice', amount: 199, due: inDays(6), repeat: 'once', done: false }),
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
const commit = () => { try { localStorage.setItem(LS, JSON.stringify(mem)) } catch { /* storage off */ } }

const local = {
  async session() { return sessionStorage.getItem('endometer-demo-in') ? { user: { email: 'demo@endometer.com' } } : null },
  onAuth(cb) { local._cb = cb; return () => {} },
  async signIn() { sessionStorage.setItem('endometer-demo-in', '1'); local._cb?.({ user: { email: 'demo@endometer.com' } }) },
  async signUp() { await local.signIn(); return { needsConfirm: false } },
  async magicLink() { await local.signIn() },
  async signOut() { sessionStorage.removeItem('endometer-demo-in'); local._cb?.(null) },

  async getPins() { return later(db().pins || null) },
  async savePins(pins) { db().pins = structuredClone(pins); commit() },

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
    }[table]
    const x = { id: uid(), created_at: now(), updated_at: now(), ...defaults, ...r }
    db()[table].push(x); commit(); return later(x)
  },
  async update(table, id, patch) {
    const r = pick(table, patch); needTitle(r)
    const x = db()[table].find((y) => y.id === id)
    Object.assign(x, r, { updated_at: now() }); commit(); return later(x)
  },
  async remove(table, id) { mem[table] = db()[table].filter((r) => r.id !== id); commit() },

  async listQueues() {
    const list = (db().queues ||= [])
    for (const b of BUILT_IN) if (!list.some((q) => q.bucket === b.bucket)) list.push({ ...b, id: uid(), org_id: null, hidden: false })
    commit()
    return later({ ready: true, queues: list })
  },
  async addQueue(q) {
    const x = { id: uid(), org_id: null, bucket: null, hidden: false, position: Date.now() / 1000, ...queuePatch(q) }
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

  // Notifications need the live site, so demo mode only remembers the choices.
  async getNotify() { return later({ prefs: { ...NOTIFY_DEFAULTS, ...db().notify }, devices: [], recent: [] }) },
  async saveNotifyPrefs(prefs) { db().notify = structuredClone(prefs); commit() },

  async resetDemo() { mem = seed(); commit() },
}

const impl = DEMO ? local : remote
export const api = { ...impl, setOrg(id) { ORG = id || null }, setHidden(ids) { HIDDEN = ids }, get org() { return ORG } }
