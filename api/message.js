// Sends texts and emails from a chat in the inbox. Replies come back through message-in.js. Setup steps are in docs/messages.md.
//
// GET  /api/message                                         → { allowed, text, email, number, domain }   can this person use it, and which are set up?
// POST /api/message { row, channel, subject, message, files } → { ok } or { error }              sends one. What came of it is saved either way
// POST /api/message { line, file }                          → { url }                            a link to open a file someone emailed, for an hour or so
//
// Environment variables: the ones in _messages.js, and AGENT_ALLOWED_EMAILS for who can use it, the same list as agents.
import { createClient } from '@supabase/supabase-js'
import { askResend, canEmail, canText, hookHash, resend, sendEmail, sendText, twilio } from './_messages.js'

export const config = { maxDuration: 60 }
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const MAX_EMAIL = 25 * 1024 * 1024 // Resend takes 40 MB, and files grow by a third on the way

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
  // Lets replies in. Without it they'd be turned away, so nothing is sent until it's saved.
  const openDoor = async () => !(await sb.from('message_hooks').upsert({ user_id: data.user.id, key: hookHash() })).error
  if (req.method === 'GET') {
    const on = allowed && (canText() || canEmail()) && (await openDoor())
    return res.status(200).json({ allowed, text: on && canText(), email: on && canEmail(), number: on && canText() ? twilio().number : '', domain: on && canEmail() ? resend().domain : '' })
  }
  if (!allowed) return res.status(403).json({ error: 'Your login can\'t send messages. Check AGENT_ALLOWED_EMAILS in Vercel.' })

  let b = req.body || {}
  if (typeof b === 'string') { try { b = JSON.parse(b) } catch { b = {} } }
  if (b.file !== undefined) return openFile()

  const text = b.channel === 'text', message = String(b.message || '').trim(), files = Array.isArray(b.files) ? b.files : []
  if (!UUID.test(b.row || '') || (!text && b.channel !== 'email')) return res.status(400).json({ error: 'Choose a chat first.' })
  if (!(text ? canText() : canEmail())) return res.status(501).json({ error: `${text ? 'Texts aren\'t' : 'Email isn\'t'} set up yet. The steps are in docs/messages.md.` })
  if (files.length > 5) return res.status(400).json({ error: 'Attach up to 5 files at a time.' })
  const photos = `${sbUrl}/storage/v1/object/public/message-photos/`
  if (text && files.some((f) => !String(f?.url).startsWith(photos))) return res.status(400).json({ error: 'Texts can only carry pictures.' })
  const words = text ? [message, ...files.map((f) => f.url)].filter(Boolean).join('\n') : message
  if (words.length > (text ? 1000 : 20000)) return res.status(400).json({ error: `That's too long. Keep it under ${text ? '1,000' : '20,000'} characters.` })

  // Files for an email are private, so they're fetched as you and sent along with it.
  const attached = []
  if (!text) {
    let size = 0
    for (const f of files) {
      const got = await sb.storage.from('chat-files').download(String(f?.path || ''))
      if (got.error) return res.status(400).json({ error: 'Couldn\'t read an attached file. Attach it again.' })
      const bytes = Buffer.from(await got.data.arrayBuffer())
      if ((size += bytes.length) > MAX_EMAIL) return res.status(400).json({ error: 'Those files are too big together. The most is 25 MB an email.' })
      attached.push({ filename: String(f.name || 'file').slice(0, 120), content: bytes.toString('base64') })
    }
  }
  if (!(await openDoor())) return res.status(501).json({ error: 'Run supabase/migrations/20270102020000_messages.sql in Supabase first, then try again.' })

  const subject = text ? null : String(b.subject || '').replace(/\s+/g, ' ').trim()
  if (!text && !subject) return res.status(400).json({ error: 'Give the email a subject.' })
  const keep = files.map((f) => ({ ...(text ? { url: f.url } : { path: f.path }), name: String(f.name || 'file').slice(0, 120), type: String(f.type || '').slice(0, 80), size: Number(f.size) || 0 }))
  const out = await sb.rpc('message_out', { p_row: b.row, p_channel: b.channel, p_subject: subject, p_body: message, p_files: keep })
  if (out.error) return res.status(400).json({ error: out.error.message })

  const m = out.data, host = req.headers['x-forwarded-host'] || req.headers.host
  let id = null, problem = null
  try {
    id = text ? await sendText({ to: m.to, body: words, callback: `https://${host}/api/message-in?line=${m.id}` })
      : await sendEmail({ to: m.to, org: m.org, code: m.code, subject, body: message, files: attached, thread: m.thread })
  } catch (e) { problem = e.message }
  const saved = await sb.rpc('message_sent', { p_id: m.id, p_provider: id, p_problem: problem })
  if (saved.error) console.error('message_sent', saved.error.message)
  return res.status(200).json(problem ? { ok: false, problem } : { ok: true })

  // Resend keeps what people attach. Only someone who can see the message can get a link to it.
  async function openFile() {
    const got = UUID.test(b.line || '') && (await sb.from('message_lines').select('files').eq('id', b.line).eq('theirs', true).maybeSingle())
    const f = got && got.data?.files.find((x) => x.id === b.file)
    if (!f?.mail) return res.status(404).json({ error: 'That file is no longer here.' })
    try {
      const { download_url } = await askResend(`/emails/receiving/${encodeURIComponent(f.mail)}/attachments/${encodeURIComponent(f.id)}`)
      if (!/^https:\/\//.test(download_url || '')) throw new Error('no link')
      return res.status(200).json({ url: download_url })
    } catch (e) { console.error('open file', e.message); return res.status(502).json({ error: 'Couldn\'t get that file from Resend. Try again.' }) }
  }
}
