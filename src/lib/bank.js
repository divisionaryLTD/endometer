// The bank feed: talks to /api/bank, and to the functions in supabase/migrations/20261229230000_bank_feed.sql.
import { useCallback, useEffect, useState } from 'react'
import { supabase, DEMO } from './api.js'

const STALE = 3 * 36e5 // opening the dashboard updates anything older than three hours
let tried = false // once per visit, so a problem isn't retried on every page

async function call(method) {
  const { data } = await supabase.auth.getSession()
  let r
  try {
    r = await fetch('/api/bank', { method, headers: { Authorization: `Bearer ${data.session?.access_token || ''}` } })
  } catch { throw new Error('Lost the connection. Try again.') }
  const j = await r.json().catch(() => null)
  if (!r.ok || !j) throw new Error(j?.error || 'Couldn\'t reach the bank feed. Try again.')
  return j
}
const run = async (name, args) => { const { data, error } = await supabase.rpc(name, args); if (error) throw new Error(error.message); return data }

export const loadFeed = () => call('GET')
export const updateBank = () => call('POST')
export const linkBank = (a, { org_id, money_id, from }) => run('bank_link', { p_external: a.id, p_name: a.name, p_institution: a.institution, p_org: org_id, p_money: money_id || null, p_from: from })
export const unlinkBank = (id) => run('bank_unlink', { p_account: id })

// Connected accounts. null means the SQL hasn't been run yet.
export async function listLinked() {
  const { data, error } = await supabase.from('bank_accounts').select('*').eq('linked', true).order('created_at')
  if (['42P01', 'PGRST205'].includes(error?.code)) return null
  if (error) throw new Error(error.message)
  return data
}

// For the dashboard's Money section: connected accounts, and transactions that might be something already entered.
export function useBank(money) {
  const { reload: reloadMoney, notify } = money
  const [accounts, setAccounts] = useState([])
  const [waiting, setWaiting] = useState([])
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const list = await listLinked() || []
    setAccounts(list)
    setWaiting(list.length ? await run('bank_waiting') : [])
    return list
  }, [])
  const update = useCallback(async (quiet) => {
    setBusy(true)
    try {
      const { problems } = await updateBank()
      if (!quiet) notify(problems[0] || 'Up to date')
    } catch (e) { if (!quiet) notify(e.message) }
    await Promise.all([load().catch(() => {}), reloadMoney()])
    setBusy(false)
  }, [load, reloadMoney, notify])

  useEffect(() => {
    if (DEMO) return
    load().then((list) => {
      if (tried || !list.some((a) => !a.synced_at || Date.now() - new Date(a.synced_at) > STALE)) return
      tried = true
      update(true)
    }).catch(() => {}) // Money still works without its bank feed
  }, [load, update])

  const change = async (name, args, done) => {
    setBusy(true)
    try { await run(name, args); notify(done) } catch (e) { notify(e.message) }
    await Promise.all([load().catch(() => {}), reloadMoney()])
    setBusy(false)
  }
  const match = (tx, moneyId) => change('bank_match', { p_tx: tx, p_money: moneyId }, 'Matched')
  const keep = (tx) => change('bank_keep', { p_tx: tx }, 'Added on its own')
  // For one that's already in Transactions.
  const matchRow = async (rowId, moneyId) => {
    const { data } = await supabase.from('bank_transactions').select('id').eq('money_id', rowId).maybeSingle()
    if (data) await match(data.id, moneyId)
    else notify('Couldn\'t find that at the bank. Reload the page and try again.')
  }
  return { accounts, waiting, busy, update: () => update(false), match, keep, matchRow }
}
