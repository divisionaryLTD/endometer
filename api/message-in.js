// Replies to texts and emails sent from the inbox, and whether they arrived. Twilio and Resend call this. Setup steps are in docs/messages.md.
//
// Every call has to be signed by one of them. What's in it is then handed to message_in() in the messages SQL, which finds the chat it belongs to.
// It has to read exactly what was sent to check the signature, so it's written differently from the others here.
import { createClient } from '@supabase/supabase-js'
import { askResend, canEmail, e164, fromResend, fromTwilio, hookKey, newPart, plain, resend, textProblem } from './_messages.js'

export const config = { maxDuration: 60 }
const say = (status, text, type = 'text/plain') => new Response(text, { status, headers: { 'Content-Type': type, 'Cache-Control': 'no-store' } })
const list = (v) => (Array.isArray(v) ? v.map(String) : v ? [String(v)] : [])
const address = (s) => (String(s || '').match(/<([^<>]+)>\s*$/)?.[1] || String(s || '')).trim().toLowerCase()

export async function POST(request) {
  const raw = await request.text()
  try {
    if (request.headers.get('x-twilio-signature')) return await text(request, raw)
    if (request.headers.get('svix-signature')) return await email(request, raw)
  } catch (e) {
    console.error('message-in', e.message)
    return say(500, 'Try again') // Resend does
  }
  return say(401, 'Not allowed')
}

async function save(p) {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL, key = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await sb.rpc('message_in', { p_key: hookKey(), p })
  if (error) throw new Error(error.message)
  if (!data) throw new Error('The database didn\'t know the key. Open the inbox once, then it will.')
}

async function text(request, raw) {
  const p = new URLSearchParams(raw), at = new URL(request.url), host = request.headers.get('x-forwarded-host') || at.host
  if (!fromTwilio(`https://${host}${at.pathname}${at.search}`, p, request.headers.get('x-twilio-signature'))) return say(403, 'Bad signature')
  const line = at.searchParams.get('line')
  if (line) {
    const s = p.get('MessageStatus'), status = s === 'delivered' ? s : ['failed', 'undelivered'].includes(s) ? 'failed' : ''
    if (status) await save({ kind: 'status', line, status, problem: status === 'failed' ? textProblem(p.get('ErrorCode')) || `It wasn't delivered${p.get('ErrorCode') ? ` (Twilio error ${p.get('ErrorCode')})` : ''}.` : null })
    return say(204, null)
  }
  const pictures = Number(p.get('NumMedia')) || 0
  await save({ kind: 'text', from: e164(p.get('From')) || p.get('From'), id: p.get('MessageSid'), body: [p.get('Body'), pictures > 0 && `(Sent ${pictures === 1 ? 'a picture' : `${pictures} pictures`}. Open Twilio to see ${pictures === 1 ? 'it' : 'them'}.)`].filter(Boolean).join('\n') })
  return say(200, '<?xml version="1.0" encoding="UTF-8"?><Response></Response>', 'text/xml') // no automatic answer
}

async function email(request, raw) {
  if (!fromResend(request.headers, raw)) return say(401, 'Bad signature')
  const { type, data: d = {} } = JSON.parse(raw)
  if (type === 'email.delivered') await save({ kind: 'status', id: d.email_id, status: 'delivered' })
  if (type === 'email.bounced' || type === 'email.failed' || type === 'email.suppressed') await save({ kind: 'status', id: d.email_id, status: 'failed', problem: 'The email came back. Check the address.' })
  if (type !== 'email.received' || !canEmail()) return say(200, 'OK')

  // A Resend account can have other domains. Only replies to one of Endometer's chats are ours.
  const { domain } = resend(), mine = new RegExp(`^c-([0-9a-f]{32})@${domain.replace(/\./g, '\\.')}$`)
  const code = [...list(d.to), ...list(d.cc), ...list(d.received_for)].map((a) => address(a).match(mine)?.[1]).find(Boolean)
  const from = address(d.from)
  if (!code || !from || from.endsWith(`@${domain}`)) return say(200, 'Not ours')

  const id = encodeURIComponent(d.email_id), m = await askResend(`/emails/receiving/${id}`)
  const whole = (String(m.text || '').trim() || plain(String(m.html || ''))).replace(/\r\n/g, '\n').trim(), body = newPart(whole) || whole
  await save({
    kind: 'email', code, from, name: String(m.from || d.from).match(/^\s*"?([^"<]*?)"?\s*</)?.[1] || '', subject: m.subject || d.subject || '', body, original: whole.length > body.length + 5 ? whole : null, id: d.email_id, ref: m.message_id || d.message_id || null,
    files: (Array.isArray(m.attachments) ? m.attachments : []).slice(0, 20).map((a) => ({ mail: d.email_id, id: String(a.id), name: String(a.filename || 'File').slice(0, 120), type: String(a.content_type || '').slice(0, 80), size: Number(a.size) || 0 })),
  })
  return say(200, 'OK')
}
