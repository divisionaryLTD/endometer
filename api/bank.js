// Bank feed: reads balances and transactions from Lunch Flow. Setup steps are in docs/bank-feed.md.
//
// GET  /api/bank → { allowed, ready, accounts }   the accounts in Lunch Flow, for More → Integrations
// POST /api/bank → { updated, problems }          brings each connected account up to date in Money
//
// POST /api/bank { secret }                      the same, asked for by the database while nobody has Endometer open
//
// The key opens the owner's bank data, so only BANK_ALLOWED_EMAILS can use this. It's read-only: nothing here can move money.
//
// Environment variables (Vercel → Settings → Environment Variables). Never put VITE_ in front of these:
// that would publish them to every visitor.
//   LUNCHFLOW_API_KEY    the key from Lunch Flow
//   BANK_ALLOWED_EMAILS  who can use it: Endometer sign-in emails, separated by commas. Empty means nobody.
import { createClient } from '@supabase/supabase-js'

export const config = { maxDuration: 60 }

const BASE = 'https://www.lunchflow.app/api/v1'
const LOOK_BACK = 30 // days fetched again each time, for transactions the bank adds late

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'Use GET or POST' })

  const sbUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const sbKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
  const list = (process.env.BANK_ALLOWED_EMAILS || '').toLowerCase().split(',').map((e) => e.trim()).filter(Boolean)
  const may = (email) => !!email && list.includes(email.toLowerCase())
  const key = (process.env.LUNCHFLOW_API_KEY || '').trim()
  let body = req.body || {}
  if (typeof body === 'string') { try { body = JSON.parse(body) } catch { body = {} } }
  if (req.method === 'POST' && body.secret !== undefined) return background()
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  if (!sbUrl || !sbKey || !token) return res.status(401).json({ error: 'Sign in first.' })
  // Works as the signed-in person, so the database's own access rules apply.
  const sb = createClient(sbUrl, sbKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } })
  const { data, error } = await sb.auth.getUser(token)
  if (error || !data?.user) return res.status(401).json({ error: 'Your session has expired. Sign in again.' })

  const allowed = may(data.user.email)
  const ready = allowed && !!key

  if (req.method === 'GET') {
    if (!ready) return res.status(200).json({ allowed, ready, accounts: [] })
    try {
      const { accounts } = await lunchFlow(key, '/accounts')
      if (!Array.isArray(accounts)) throw new Error(ODD)
      return res.status(200).json({ allowed, ready, accounts: accounts.map((a) => ({
        id: String(a.id), name: a.name || 'Account', institution: a.institution_name || '', currency: a.currency || '', status: a.status || '', fetched: a.last_synced_at || null,
      })) })
    } catch (e) { return res.status(502).json({ error: e.message }) }
  }

  if (!allowed) return res.status(403).json({ error: 'Your login can\'t use the bank feed. Check BANK_ALLOWED_EMAILS in Vercel.' })
  if (!ready) return res.status(501).json({ error: 'The bank feed isn\'t set up yet: check LUNCHFLOW_API_KEY in Vercel.' })

  const linked = await sb.from('bank_accounts').select('id, external_id, name, from_on, synced_at').eq('linked', true)
  if (linked.error) return res.status(501).json({ error: 'Run supabase/migrations/20261229230000_bank_feed.sql in Supabase first, then try again.' })

  const problems = await update(linked.data, key, (a, args) => sb.rpc('bank_sync', args), (a, problem) => sb.from('bank_accounts').update({ problem }).eq('id', a.id))
  return res.status(200).json({ updated: linked.data.length - problems.length, problems })

  // The database asks for this when an account hasn't been updated for a while. It works as someone in that account's organisation.
  async function background() {
    if (typeof body.secret !== 'string' || body.secret.length > 200) return res.status(401).json({ error: 'Not allowed' })
    if (!sbUrl || !sbKey || !key || !list.length) return res.status(501).json({ error: 'The bank feed isn\'t set up yet' })
    const sb = createClient(sbUrl, sbKey, { auth: { persistSession: false, autoRefreshToken: false } })
    const desk = (user, job, arg = {}) => sb.rpc('desk', { p_secret: body.secret, p_user: user, p_job: job, p_arg: arg })
    const { data, error } = await desk(null, 'bank')
    if (error) { console.error('desk', error.message); return res.status(502).json({ error: 'Couldn\'t reach the database' }) }
    if (!data) return res.status(401).json({ error: 'Not allowed' })
    const accounts = data.filter((a) => may(a.email))
    const problems = await update(accounts, key, (a, args) => desk(a.user, 'bank_sync', args), (a, problem) => desk(a.user, 'bank_problem', { account: a.id, problem }))
    return res.status(200).json({ updated: accounts.length - problems.length })
  }
}

// Brings each account up to date, and returns what went wrong.
async function update(accounts, key, save, saveProblem) {
  const problems = []
  await Promise.all(accounts.map(async (a) => {
    try {
      const path = `/accounts/${encodeURIComponent(a.external_id)}`
      const [b, t] = await Promise.all([lunchFlow(key, `${path}/balance`), lunchFlow(key, `${path}/transactions?from=${since(a)}`)])
      const balance = b.balance?.amount
      if (typeof balance !== 'number' || !Array.isArray(t.transactions)) throw new Error(ODD)
      if (b.balance.currency && b.balance.currency !== 'GBP') throw new Error('Only accounts in pounds can be connected.')
      const { error: e } = await save(a, { p_account: a.id, p_balance: balance, p_txs: tidy(t.transactions) })
      if (e) { console.error('bank_sync', e.message); throw new Error('Couldn\'t save the update. Try again.') }
    } catch (e) {
      problems.push(`${a.name}: ${e.message}`)
      await saveProblem(a, e.message)
    }
  }))
  return problems
}

const ODD = 'Lunch Flow sent back something unexpected. Try again later.'

// From a month before the last update, but never before the day chosen when connecting.
function since({ from_on, synced_at }) {
  if (!synced_at) return from_on
  const d = new Date(new Date(synced_at) - LOOK_BACK * 864e5).toISOString().slice(0, 10)
  return d > from_on ? d : from_on
}

// Only what Money needs. Pending ones are left out until the bank confirms them.
function tidy(list) {
  const seen = {}
  return list.filter((t) => !t.isPending && Number.isFinite(t.amount) && /^\d{4}-\d\d-\d\d/.test(t.date || '')).map((t) => {
    const x = { day: t.date.slice(0, 10), amount: Math.round(t.amount * 100) / 100, title: (t.merchant?.trim() || t.description?.trim() || 'Bank transaction').slice(0, 200) }
    // One with no id gets one made from its details, numbered in case two are the same.
    const same = `${x.day}|${x.amount}|${x.title}`
    return { id: t.id ? String(t.id) : `made:${same}|${(seen[same] = (seen[same] || 0) + 1)}`, ...x }
  })
}

async function lunchFlow(key, path) {
  let r
  try {
    r = await fetch(BASE + path, { headers: { 'x-api-key': key }, redirect: 'error', signal: AbortSignal.timeout(40000) })
  } catch { throw new Error('Lunch Flow didn\'t answer. Try again in a few minutes.') }
  const j = await r.json().catch(() => null)
  if (r.ok && j) return j
  console.error('lunchflow', r.status, j?.code, j?.request_id)
  if (j?.code === 'reconnection_required') throw new Error('Your bank needs you to approve access again. Reconnect it in Lunch Flow.')
  if (r.status === 401) throw new Error('Lunch Flow didn\'t accept the key. Check LUNCHFLOW_API_KEY in Vercel.')
  if (r.status === 403) throw new Error('Lunch Flow refused access. Check your plan and API destination there.')
  if (r.status === 404) throw new Error('This account isn\'t in Lunch Flow any more. If you reconnected it there, disconnect it here and connect the new one.')
  if (r.status === 429) throw new Error('Lunch Flow is limiting requests. Try again later.')
  throw new Error('Something went wrong at Lunch Flow. Try again later.')
}
