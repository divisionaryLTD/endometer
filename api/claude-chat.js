// Send to Claude: starts a Claude Code chat from a feature request. Setup steps are in docs/claude-chats.md.
//
// GET  /api/claude-chat                          → { allowed, ready }   should this person see the box, and is it set up?
// POST /api/claude-chat { requestId, message }   → { chat, saved }      starts a chat and saves its link on the request
//
// Each POST starts a new chat on the owner's Claude account, so only CLAUDE_ALLOWED_EMAILS can use it.
//
// Environment variables (Vercel → Settings → Environment Variables). Never put VITE_ in front of these:
// that would publish them to every visitor.
//   CLAUDE_ALLOWED_EMAILS  who can use it: Endometer sign-in emails, separated by commas. Empty means nobody.
//   CLAUDE_TASK_URL        the scheduled task's Fire URL
//   CLAUDE_TASK_TOKEN      the scheduled task's token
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

  const list = (process.env.CLAUDE_ALLOWED_EMAILS || '').toLowerCase().split(',').map((e) => e.trim()).filter(Boolean)
  const allowed = !!data.user.email && list.includes(data.user.email.toLowerCase())
  const url = (process.env.CLAUDE_TASK_URL || '').trim()
  const key = (process.env.CLAUDE_TASK_TOKEN || '').trim()
  const ready = FIRE_URL.test(url) && !!key
  if (req.method === 'GET') return res.status(200).json({ allowed, ready: allowed && ready })

  if (!allowed) return res.status(403).json({ error: 'Your login can\'t start Claude chats.' })
  if (!ready) return res.status(501).json({ error: 'Send to Claude isn\'t set up yet: check CLAUDE_TASK_URL and CLAUDE_TASK_TOKEN in Vercel (see docs/claude-chats.md).' })

  let body = req.body || {}
  if (typeof body === 'string') { try { body = JSON.parse(body) } catch { return res.status(400).json({ error: 'That message couldn\'t be read. Try again.' }) } }
  const message = String(body.message || '').trim()
  if (!UUID.test(body.requestId || '')) return res.status(400).json({ error: 'Choose a feature request first.' })
  if (message.length > 5000) return res.status(400).json({ error: 'Keep the message under 5,000 characters.' })

  // Check the table is there before starting a chat, so its link has somewhere to go.
  const table = await sb.from('claude_chats').select('id').limit(1)
  if (table.error) return res.status(501).json({ error: 'Run supabase/migrations/20261224000000_features.sql in Supabase first, then try again.' })
  const found = await sb.from('feature_requests').select('id, title, details').eq('id', body.requestId).maybeSingle()
  if (found.error) return res.status(502).json({ error: 'Couldn\'t load that request. Try again.' })
  if (!found.data) return res.status(404).json({ error: 'That request no longer exists.' })
  const r = found.data

  const text = [`Feature request: ${r.title}`, r.details && `Details:\n${r.details}`, message && `Message:\n${message}`].filter(Boolean).join('\n\n')
  let link
  try { link = await startChat(url, key, text) } catch (e) { return res.status(e.status).json({ error: e.message }) }

  const chat = { request_id: r.id, message: message || null, url: link }
  const save = await sb.from('claude_chats').insert(chat).select('id, request_id, message, url, created_at').single()
  if (save.error) console.error('claude-chat save', save.error.message)
  return res.status(200).json({ chat: save.data || { ...chat, id: link, created_at: new Date().toISOString() }, saved: !save.error })
}
