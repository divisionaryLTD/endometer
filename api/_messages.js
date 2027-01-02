// Texts (Twilio) and emails (Resend), shared by message.js and message-in.js. Setup steps are in docs/messages.md.
//
// Environment variables (Vercel → Settings → Environment Variables). Never put VITE_ in front of these:
// that would publish them to every visitor.
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN   from Twilio
//   TWILIO_CHAT_NUMBER                      Endometer's own number, like +447…
//   RESEND_API_KEY                          from Resend
//   RESEND_INBOUND_SECRET                   the signing secret of Endometer's webhook in Resend (whsec_…)
//   MESSAGE_EMAIL_DOMAIN                    the domain replies go to, like mail.endometer.com. Not one with a mailbox on it already
//   MESSAGE_EMAIL_FROM                      optional: the address emails come from. It's chat@ that domain if you leave it out
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

const env = (k) => (process.env[k] || '').trim()
export const twilio = () => ({ sid: env('TWILIO_ACCOUNT_SID'), token: env('TWILIO_AUTH_TOKEN'), number: e164(env('TWILIO_CHAT_NUMBER')) })
export const resend = () => {
  const domain = env('MESSAGE_EMAIL_DOMAIN').toLowerCase().replace(/^@/, '')
  return { key: env('RESEND_API_KEY'), secret: env('RESEND_INBOUND_SECRET'), domain, from: env('MESSAGE_EMAIL_FROM').toLowerCase() || `chat@${domain}` }
}
export const canText = () => { const t = twilio(); return !!(t.sid && t.token && t.number) }
export const canEmail = () => { const r = resend(); return !!(r.key && r.secret && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(r.domain) && /^[^@\s<>,;"]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(r.from)) }

// What the server shows the database to add a reply, and the scrambled one the database keeps: see message_hooks in the messages SQL.
export const hookKey = () => createHmac('sha256', [env('TWILIO_AUTH_TOKEN'), env('RESEND_API_KEY'), env('RESEND_INBOUND_SECRET')].join('|')).update('endometer messages').digest('hex')
export const hookHash = () => createHash('sha256').update(hookKey()).digest('hex')

export function e164(raw) {
  const d = String(raw || '').replace(/\(0\)/g, '').replace(/[^\d+]/g, '')
  const n = d.startsWith('+') ? d : d.startsWith('00') ? `+${d.slice(2)}` : d.startsWith('0') ? `+44${d.slice(1)}` : d ? `+${d}` : ''
  return /^\+[1-9]\d{7,14}$/.test(n) ? n : ''
}

const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }
// Twilio signs the address it calls, then every field in order.
export function fromTwilio(url, params, signature) {
  const { token } = twilio()
  if (!token || !signature) return false
  let data = url
  for (const k of [...new Set(params.keys())].sort()) for (const v of params.getAll(k)) data += k + v
  return same(createHmac('sha1', token).update(data).digest('base64'), signature)
}
// Resend signs with Svix. An old one is refused, so it can't be sent again later.
export function fromResend(headers, raw) {
  const { secret } = resend(), id = headers.get('svix-id'), at = headers.get('svix-timestamp'), signed = headers.get('svix-signature')
  if (!secret || !id || !at || !signed || !(Math.abs(Date.now() / 1000 - Number(at)) < 600)) return false
  const good = createHmac('sha256', Buffer.from(secret.replace(/^whsec_/, ''), 'base64')).update(`${id}.${at}.${raw}`).digest('base64')
  return signed.split(' ').some((s) => s.startsWith('v1,') && same(good, s.slice(3)))
}

const lost = (who) => new Error(`Couldn't tell whether ${who} got it. Check before sending again.`)
// Both give back the provider's id, or throw an error with words for the person.
export async function sendText({ to, body, callback }) {
  const t = twilio()
  let r, j
  try {
    r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(t.sid)}/Messages.json`, {
      method: 'POST', signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Basic ${Buffer.from(`${t.sid}:${t.token}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ From: t.number, To: to, Body: body, StatusCallback: callback }),
    })
    j = await r.json().catch(() => null)
  } catch { throw lost('Twilio') }
  if (r.ok && j?.sid) return j.sid
  console.error('twilio', r.status, j?.code, j?.message)
  throw new Error(r.status === 401 ? 'Twilio didn\'t accept the keys. Check them in Vercel.' : textProblem(j?.code) || j?.message || 'Twilio couldn\'t send it. Try again.')
}
export const textProblem = (code) => ({
  21211: 'That isn\'t a number Twilio can text.', 21408: 'Your Twilio account can\'t text that country. Allow it in Twilio first.', 21610: 'They\'ve replied STOP, so Twilio won\'t text them.', 21614: 'That isn\'t a mobile number.',
  30003: 'Their phone is off or can\'t be reached.', 30004: 'Their phone blocked it.', 30005: 'That number doesn\'t exist.', 30006: 'That number can\'t get texts. It may be a landline.', 30007: 'Their network blocked it as spam.',
})[Number(code)]

export async function sendEmail({ to, org, code, subject, body, files, thread }) {
  const { key, domain, from } = resend()
  const name = String(org || 'Endometer').replace(/[^\p{L}\p{N} &'.-]/gu, '').trim() || 'Endometer'
  let r, j
  try {
    r = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(40000),
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: `"${name}" <${from}>`, to: [to], reply_to: `c-${code}@${domain}`, subject, text: body, html: html(body),
        ...(files.length ? { attachments: files } : {}),
        ...(/^<[^<>\s]+>$/.test(thread || '') ? { headers: { 'In-Reply-To': thread, References: thread } } : {}),
        tags: [{ name: 'kind', value: 'chat' }], // Easy Repair's admin panel leaves out emails with this tag, if they share a Resend account
      }),
    })
    j = await r.json().catch(() => null)
  } catch { throw lost('Resend') }
  if (r.ok && j?.id) return j.id
  console.error('resend', r.status, j?.name, j?.message)
  throw new Error(r.status === 401 ? 'Resend didn\'t accept the key. Check it in Vercel.' : j?.message || 'Resend couldn\'t send it. Try again.')
}
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const html = (s) => `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#111">${esc(s).split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px">${p.replace(/\n/g, '<br>')}</p>`).join('')}</div>`

export async function askResend(path) {
  const r = await fetch(`https://api.resend.com${path}`, { headers: { Authorization: `Bearer ${resend().key}` }, signal: AbortSignal.timeout(20000) })
  if (!r.ok) throw new Error(`Resend ${r.status}`)
  return r.json()
}

// The new part of a reply, without what it quotes.
export function newPart(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n'), out = []
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], next = lines[i + 1] || ''
    if (/^\s*On .{0,200}wrote:\s*$/i.test(l) || (/^\s*On .{0,200}$/i.test(l) && /wrote:\s*$/i.test(next))) break
    if (/^-{2,}\s*Original Message\s*-{2,}/i.test(l) || (/^_{5,}\s*$/.test(l) && /^\*?From:/i.test(next)) || (/^\*?From:\*?\s.+/i.test(l) && /^\*?(Sent|Date):\*?\s/i.test(next))) break
    if (!/^\s*>/.test(l)) out.push(l)
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}
// For an email with no plain version. What comes out is only ever shown as plain text.
export const plain = (h) => h.slice(0, 500000).replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, '').replace(/\s*\n\s*/g, ' ').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|li|h\d|blockquote)>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
