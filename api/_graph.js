// Talking to Microsoft for mail.js: signing in, keeping the sign-in locked away, and asking Microsoft Graph for things.
//
// Environment variables (Vercel → Settings → Environment Variables). Never put VITE_ in front of these:
// that would publish them to every visitor.
//   MICROSOFT_CLIENT_ID, MICROSOFT_TENANT_ID   from the app's Overview page in Microsoft Entra
//   MICROSOFT_CLIENT_SECRET                    the Value of its client secret, not the Secret ID
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

const env = (k) => (process.env[k] || '').trim()
const ids = () => ({ client: env('MICROSOFT_CLIENT_ID'), tenant: env('MICROSOFT_TENANT_ID'), secret: env('MICROSOFT_CLIENT_SECRET') })
export const ready = () => { const i = ids(); return !!i.secret && [i.client, i.tenant].every((x) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x)) }
const SCOPE = 'offline_access https://graph.microsoft.com/User.Read https://graph.microsoft.com/Mail.ReadWrite https://graph.microsoft.com/Mail.Send'
export const AGAIN = 'Microsoft has ended the sign-in. Connect your mailbox again.'

// Locked with a key made from the client secret, so a copy of the database alone opens nothing. A new secret means connecting again.
const key = () => createHash('sha256').update(`endometer mail|${ids().secret}`).digest()
export function lock(value) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv), body = Buffer.concat([c.update(JSON.stringify(value), 'utf8'), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64')
}
export function unlock(text) {
  try {
    const b = Buffer.from(text, 'base64'), d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12))
    d.setAuthTag(b.subarray(12, 28))
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'))
  } catch { throw new Error(AGAIN) }
}

const login = (path) => `https://login.microsoftonline.com/${ids().tenant}/oauth2/v2.0/${path}`
export const signInUrl = ({ back, state, challenge }) => `${login('authorize')}?${new URLSearchParams({ client_id: ids().client, response_type: 'code', redirect_uri: back, response_mode: 'query', scope: SCOPE, state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account' })}`

async function tokens(fields) {
  let r, j
  try {
    r = await fetch(login('token'), { method: 'POST', signal: AbortSignal.timeout(20000), body: new URLSearchParams({ client_id: ids().client, client_secret: ids().secret, scope: SCOPE, ...fields }) })
    j = await r.json()
  } catch { throw new Error('Microsoft didn\'t answer. Try again in a minute.') }
  if (r.ok && j.access_token) return { access: j.access_token, refresh: j.refresh_token || fields.refresh_token, until: Date.now() + (j.expires_in - 120) * 1000 }
  const code = j?.error_codes?.[0]
  console.error('microsoft sign-in', r.status, j?.error, code)
  if (code === 7000215 || code === 7000222) throw new Error(`Microsoft ${code === 7000222 ? 'says the client secret has run out. Make a new one' : 'didn\'t accept the client secret. Check it\'s the Value, not the Secret ID'}, put it in Vercel and redeploy.`)
  throw new Error(fields.refresh_token ? AGAIN : 'Microsoft didn\'t accept that sign-in. Try connecting again.')
}
export const fromCode = ({ code, verifier, back }) => tokens({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: back })
export const renew = (t) => tokens({ grant_type: 'refresh_token', refresh_token: t.refresh })

const ROOT = 'https://graph.microsoft.com/v1.0/me'
// Asks Graph for `path`, under the signed-in mailbox. Ids stay the same when an email moves folder. Gives back what it answered, or the response itself with `raw`.
export async function graph(access, path, { method = 'GET', body, raw, prefer = [], headers = {} } = {}) {
  const url = path.startsWith('https://') ? path : ROOT + path
  if (!url.startsWith('https://graph.microsoft.com/v1.0/')) throw new Error('Try that again from the start.') // the next page's address comes back through the browser
  let r
  for (let go = 0; ; go++) {
    try {
      r = await fetch(url, { method, redirect: raw ? 'follow' : 'error', signal: AbortSignal.timeout(45000), headers: { Authorization: `Bearer ${access}`, Prefer: ['IdType="ImmutableId"', ...prefer].join(', '), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body && JSON.stringify(body) })
    } catch { throw new Error(method === 'GET' ? 'Microsoft didn\'t answer. Try again.' : 'Lost touch with Microsoft. Check your mailbox before trying again.') }
    // Too many at once, so wait as long as it says. Only reading is tried again by itself.
    const wait = Number(r.headers.get('retry-after')) || 2
    if ((r.status === 429 || r.status === 503) && method === 'GET' && go < 2 && wait <= 10) { await new Promise((d) => setTimeout(d, wait * 1000)); continue }
    break
  }
  if (r.ok) return raw ? r : r.status === 202 || r.status === 204 ? null : r.json()
  const j = await r.json().catch(() => null), code = j?.error?.code
  console.error('graph', method, r.status, code)
  const e = new Error(r.status === 401 ? AGAIN : r.status === 404 || code === 'ErrorItemNotFound' ? 'That email isn\'t there any more.' : r.status === 403 ? 'Microsoft won\'t allow that. Check the app\'s permissions in Microsoft Entra.'
    : r.status === 429 ? 'Microsoft is limiting requests. Try again in a minute.' : code === 'MailboxNotEnabledForRESTAPI' ? 'That sign-in has no Microsoft 365 mailbox.' : code === 'ErrorInvalidRecipients' ? 'Check the addresses. Microsoft didn\'t accept one of them.' : 'Something went wrong at Microsoft. Try again.')
  e.status = r.status; e.code = code
  throw e
}
