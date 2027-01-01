// Chats in Claude itself, from the inbox: starts a Claude Code chat on your Claude account and keeps its link on the inbox row.
// Setup steps are in docs/inbox-chats.md.
//
// GET  /api/claude-inbox                  → { allowed, ready }   can this person use it, and is it set up?
// POST /api/claude-inbox { row, message } → { url }              starts one. If the row already has a chat in Endometer, what was said goes with it
//                          { …, instead }  the link to replace, for a row whose chat in Claude can't be opened. Left out, a row keeps the one it has
//
// Claude doesn't let other sites read or show its chats, so all Endometer keeps is the link.
//
// Environment variables (Vercel → Settings → Environment Variables). Never put VITE_ in front of these:
// that would publish them to every visitor.
//   AGENT_ALLOWED_EMAILS  who can use it: the same list as agents
//   INBOX_TASK_URL        the scheduled task's Fire URL
//   INBOX_TASK_TOKEN      the scheduled task's token
import { createClient } from '@supabase/supabase-js'
import { FIRE_URL, startChat } from './_routine.js'

export const config = { maxDuration: 60 }
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'Use GET or POST' })
  const sbUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const sbKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  if (!sbUrl || !sbKey || !token) return res.status(401).json({ error: 'Sign in first.' })
  // Works as the signed-in person, so the database's own access rules apply.
  const sb = createClient(sbUrl, sbKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } })
  const { data, error } = await sb.auth.getUser(token)
  if (error || !data?.user) return res.status(401).json({ error: 'Your session has expired. Sign in again.' })

  const list = (process.env.AGENT_ALLOWED_EMAILS || '').toLowerCase().split(',').map((e) => e.trim()).filter(Boolean)
  const allowed = !!data.user.email && list.includes(data.user.email.toLowerCase())
  const url = (process.env.INBOX_TASK_URL || '').trim(), key = (process.env.INBOX_TASK_TOKEN || '').trim()
  const ready = FIRE_URL.test(url) && !!key
  if (req.method === 'GET') return res.status(200).json({ allowed, ready: allowed && ready })
  if (!allowed) return res.status(403).json({ error: 'Your login can\'t start Claude chats. Check AGENT_ALLOWED_EMAILS in Vercel.' })
  if (!ready) return res.status(501).json({ error: 'Chats in Claude aren\'t set up yet: check INBOX_TASK_URL and INBOX_TASK_TOKEN in Vercel (see docs/inbox-chats.md).' })

  let body = req.body || {}
  if (typeof body === 'string') { try { body = JSON.parse(body) } catch { body = {} } }
  const message = String(body.message || '').trim()
  if (!UUID.test(body.row || '')) return res.status(400).json({ error: 'Choose something in the inbox first.' })
  if (message.length > 10000) return res.status(400).json({ error: 'Keep the message under 10,000 characters.' })

  // Check the link has somewhere to go before starting a chat.
  const before = await sb.from('inbox_chats').select('url, in_claude').eq('inbox_id', body.row).maybeSingle()
  if (before.error) return res.status(501).json({ error: 'Run supabase/migrations/20270101230000_chat_beta.sql in Supabase first, then try again.' })
  // It has one already, so it's never started twice, unless that's the very one to replace.
  if (before.data?.url && before.data.url !== body.instead) return res.status(200).json({ url: before.data.url })
  const found = await sb.from('inbox').select('title, note, due, organisations(name)').eq('id', body.row).maybeSingle()
  if (found.error) return res.status(502).json({ error: 'Couldn\'t load that. Try again.' })
  if (!found.data) return res.status(404).json({ error: 'That\'s no longer in your inbox.' })
  const r = found.data, said = before.data && !before.data.in_claude ? await sb.from('inbox_chat_messages').select('by_claude, body').eq('inbox_id', body.row).order('created_at', { ascending: false }).limit(60) : { data: [] }

  let size = 0
  const soFar = (said.data || []).filter((m) => m.body && (size += m.body.length) < 45000).reverse().map((m) => `${m.by_claude ? 'Claude' : 'Me'}: ${m.body}`)
  const text = [`Organisation: ${r.organisations?.name || ''}`, `Inbox item: ${r.title}`, r.note && `Note: ${r.note}`, r.due && `When: ${r.due}`, soFar.length && `The chat so far, in Endometer:\n\n${soFar.join('\n\n')}`, message && `Message:\n${message}`].filter(Boolean).join('\n\n')
  let link
  try { link = await startChat(url, key, text) } catch (e) { return res.status(e.status).json({ error: e.message }) }

  const started = before.data ? {} : await sb.rpc('start_inbox_chat', { p_row: body.row })
  const saved = started.error ? started : await sb.from('inbox_chats').update({ url: link, ...(before.data ? {} : { in_claude: true }), ...(before.data?.in_claude ? { last: null } : {}), updated_at: new Date().toISOString() }).eq('inbox_id', body.row)
  if (saved.error) console.error('claude-inbox save', saved.error.message)
  return res.status(200).json({ url: link, saved: !saved.error })
}
