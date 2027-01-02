// Your Microsoft 365 mailbox, for Comms. Nothing is kept here or in the database: emails are read from Microsoft as you look. Setup steps are in docs/mail.md.
//
// GET  /api/mail                              → { allowed, ready, account }        can this person use it, is it set up, and which mailbox is connected
// POST /api/mail { do: 'connect', state, challenge } → { url }                     Microsoft's sign-in page
//                { do: 'finish', code, verifier }    → { account }                 what it sent back, swapped for a sign-in
//                { do: 'list', folder, search, next } → { list, next }
//                { do: 'open', id }                  → { mail, thread }
//                { do: 'mark', id, read }, { do: 'move', id, to }
//                { do: 'send', mode, id, to, cc, subject, body, files }
//                { do: 'file', id, file }            → the file itself
//                { do: 'person', address }           → { list }                    the latest emails with someone
//                { do: 'history', days }             → { sent, got, cut }          who wrote when, for Waiting and Numbers
//
// Environment variables: the ones in _graph.js, and AGENT_ALLOWED_EMAILS for who can use it, the same list as agents.
import { Readable } from 'node:stream'
import { createClient } from '@supabase/supabase-js'
import { AGAIN, fromCode, graph, lock, ready, renew, signInUrl, unlock } from './_graph.js'

export const config = { maxDuration: 60 }

const SQL = 'Run supabase/migrations/20270102120000_mail.sql in Supabase first, then try again.'
const FOLDERS = ['inbox', 'sentitems', 'archive', 'deleteditems', 'junkemail']
const FIELDS = 'id,conversationId,subject,from,toRecipients,ccRecipients,receivedDateTime,sentDateTime,isRead,hasAttachments,bodyPreview,inferenceClassification,isDraft'
const BULK = "singleValueExtendedProperties($filter=id eq 'String 0x1045')" // the unsubscribe link that newsletters carry
const EMAIL = /^[^@\s<>,;"']+@[^@\s<>,;"']+\.[^@\s<>,;"']+$/
const isId = (x) => typeof x === 'string' && /^[\w\-=+/]{10,600}$/.test(x)
const at = (id) => `/messages/${encodeURIComponent(id)}`
const person = (p) => ({ name: (p?.emailAddress?.name || p?.emailAddress?.address || '').slice(0, 200), address: (p?.emailAddress?.address || '').toLowerCase() })
const people = (l) => (l || []).map(person).filter((p) => p.address)
const short = (m) => ({
  id: m.id, thread: m.conversationId, subject: m.subject || '', from: person(m.from), to: people(m.toRecipients), cc: people(m.ccRecipients), at: m.receivedDateTime || m.sentDateTime, read: m.isRead !== false,
  files: !!m.hasAttachments, preview: (m.bodyPreview || '').replace(/\s+/g, ' ').slice(0, 200), other: m.inferenceClassification === 'other', bulk: !!m.singleValueExtendedProperties?.length,
})
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const html = (s) => `<div style="font-family:Arial,Helvetica,sans-serif;font-size:11pt">${esc(s).split(/\n{2,}/).map((p) => `<p style="margin:0 0 12px">${p.replace(/\n/g, '<br>')}</p>`).join('')}</div>`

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
  const user = data.user
  const list = (process.env.AGENT_ALLOWED_EMAILS || '').toLowerCase().split(',').map((e) => e.trim()).filter(Boolean)
  const allowed = !!user.email && list.includes(user.email.toLowerCase())

  const box = allowed ? await sb.from('mail_accounts').select('address, name, tokens').eq('user_id', user.id).maybeSingle() : { data: null }
  const account = box.data && { address: box.data.address, name: box.data.name }
  if (req.method === 'GET') return res.status(200).json({ allowed, ready: allowed && ready(), sql: !box.error, account: account || null })
  if (!allowed) return res.status(403).json({ error: 'Your login can\'t use email. Check AGENT_ALLOWED_EMAILS in Vercel.' })
  if (box.error) return res.status(501).json({ error: SQL })
  if (!ready()) return res.status(501).json({ error: 'Email isn\'t set up yet. The steps are in docs/mail.md.' })

  let b = req.body || {}
  if (typeof b === 'string') { try { b = JSON.parse(b) } catch { b = {} } }
  const back = `https://${req.headers['x-forwarded-host'] || req.headers.host}/more/comms`
  const bad = (m) => res.status(400).json({ error: m })

  try {
    if (b.do === 'connect') {
      if (![b.state, b.challenge].every((x) => /^[\w-]{20,128}$/.test(x || ''))) return bad('Try connecting again.')
      return res.status(200).json({ url: signInUrl({ back, state: b.state, challenge: b.challenge }) })
    }
    if (b.do === 'finish') {
      if (typeof b.code !== 'string' || b.code.length > 5000 || !/^[\w-]{40,128}$/.test(b.verifier || '')) return bad('Try connecting again.')
      const t = await fromCode({ code: b.code, verifier: b.verifier, back })
      const me = await graph(t.access, '?$select=displayName,mail,userPrincipalName')
      await graph(t.access, '/mailFolders/inbox?$select=id') // so a sign-in with no mailbox says so now
      const a = { address: (me.mail || me.userPrincipalName || '').toLowerCase(), name: me.displayName || null }
      const saved = await sb.from('mail_accounts').upsert({ user_id: user.id, ...a, tokens: lock(t) })
      if (saved.error) { console.error('mail_accounts', saved.error.message); return res.status(502).json({ error: 'Couldn\'t save the connection. Try again.' }) }
      return res.status(200).json({ account: a })
    }
    if (!box.data) return res.status(409).json({ error: 'Connect your mailbox first.' })

    let t = unlock(box.data.tokens)
    const fresh = async () => { t = await renew(t); await sb.from('mail_accounts').update({ tokens: lock(t) }).eq('user_id', user.id) }
    if (!(t.until > Date.now())) await fresh()
    const ask = async (path, o) => {
      try { return await graph(t.access, path, o) } catch (e) {
        if (e.status !== 401) throw e
        await fresh() // the password was changed, say, so the old one stopped early
        return graph(t.access, path, o)
      }
    }
    if (b.do !== 'list' && b.do !== 'person' && b.do !== 'history' && !(b.do === 'send' && b.mode === 'new') && !isId(b.id)) return bad('Choose an email first.')

    switch (b.do) {
      case 'list': return res.status(200).json(await listMail())
      case 'open': return res.status(200).json(await openMail())
      case 'mark': await ask(at(b.id), { method: 'PATCH', body: { isRead: !!b.read } }); return res.status(200).json({ ok: true })
      case 'move': {
        if (!FOLDERS.includes(b.to)) return bad('Choose a folder.')
        await ask(`${at(b.id)}/move`, { method: 'POST', body: { destinationId: b.to } })
        return res.status(200).json({ ok: true })
      }
      case 'send': return await send()
      case 'file': return await file()
      case 'person': {
        if (!EMAIL.test(b.address || '')) return bad('Choose someone first.')
        const r = await ask(`/messages?$search=${encodeURIComponent(`"participants:${b.address}"`)}&$select=${FIELDS}&$top=25`)
        return res.status(200).json({ list: r.value.filter((m) => !m.isDraft).map(short).sort((x, y) => y.at.localeCompare(x.at)), more: !!r['@odata.nextLink'] })
      }
      case 'history': return res.status(200).json(await history())
      default: return bad('Nothing to do.')
    }

    async function listMail() {
      const words = String(b.search || '').replace(/["\\]/g, ' ').trim().slice(0, 200)
      // Searching covers every folder, and Microsoft puts the best matches first.
      const where = words ? `/messages?$search=${encodeURIComponent(`"${words}"`)}&$top=50` : `/mailFolders/${FOLDERS.includes(b.folder) ? b.folder : 'inbox'}/messages?$orderby=receivedDateTime desc&$top=50`
      const path = typeof b.next === 'string' && b.next ? b.next : `${where}&$select=${FIELDS}`
      let r
      try { r = await ask(b.next || words ? path : `${path}&$expand=${encodeURIComponent(BULK)}`) } catch (e) {
        if (b.next || e.status !== 400) throw e
        r = await ask(path) // without spotting newsletters, rather than not at all
      }
      return { list: r.value.filter((m) => !m.isDraft).map(short), next: r['@odata.nextLink'] || null }
    }

    async function openMail() {
      const m = await ask(`${at(b.id)}?$select=${FIELDS},body,replyTo,webLink`, { prefer: ['outlook.body-content-type="html"'] })
      let body = m.body?.content || ''
      const inBody = /\bcid:/i.test(body)
      const [thread, atts] = await Promise.all([
        ask(`/messages?$filter=${encodeURIComponent(`conversationId eq '${m.conversationId.replace(/'/g, "''")}'`)}&$select=${FIELDS}&$top=50`).catch(() => ({ value: [] })),
        m.hasAttachments || inBody ? ask(`${at(b.id)}/attachments?$select=id,name,contentType,size,isInline,microsoft.graph.fileAttachment/contentId`) : { value: [] },
      ])
      // Pictures placed in the email itself, like a logo, go back where they were. Big ones are left as files.
      let room = 2.5e6
      const placed = new Set()
      if (inBody) for (const a of atts.value.filter((x) => x.contentId && /^image\/(png|jpe?g|gif|webp)$/i.test(x.contentType || '')).slice(0, 12)) {
        const ref = `cid:${a.contentId.replace(/^<|>$/g, '')}`
        if (!body.includes(ref) || a.size * 1.4 > room) continue
        try {
          const full = await ask(`${at(b.id)}/attachments/${encodeURIComponent(a.id)}`)
          body = body.split(ref).join(`data:${a.contentType};base64,${full.contentBytes}`); room -= a.size * 1.4; placed.add(a.id)
        } catch { /* it stays in the list of files */ }
      }
      return {
        mail: { ...short(m), replyTo: people(m.replyTo), html: body.slice(0, 3.5e6), link: m.webLink, attachments: atts.value.filter((a) => !placed.has(a.id)).map((a) => ({ id: a.id, name: (a.name || 'File').slice(0, 200), type: a.contentType || '', size: a.size || 0 })) },
        thread: thread.value.filter((x) => !x.isDraft && x.id !== m.id).map(short).sort((x, y) => x.at.localeCompare(y.at)),
      }
    }

    async function send() {
      const text = String(b.body || '').trim(), files = Array.isArray(b.files) ? b.files : [], mode = b.mode
      if (!['new', 'reply', 'all', 'forward'].includes(mode)) return bad('Choose how to send it.')
      const to = [b.to, b.cc].map((l) => (Array.isArray(l) ? l : []).map((x) => String(x).trim()).filter(Boolean))
      const wrong = to.flat().find((x) => !EMAIL.test(x))
      if (wrong) return bad(`Check this address: ${wrong.slice(0, 80)}`)
      if ((mode === 'new' || mode === 'forward') && !to[0].length) return bad('Say who it\'s to.')
      if (to.flat().length > 50) return bad('That\'s too many people. The most is 50.')
      if (!text && !files.length && mode !== 'forward') return bad('Write a message first.')
      if (text.length > 100000) return bad('That\'s too long.')
      const [toRecipients, ccRecipients] = to.map((l) => l.map((address) => ({ emailAddress: { address } })))
      const attachments = files.slice(0, 5).map((f) => ({ '@odata.type': '#microsoft.graph.fileAttachment', name: String(f.name || 'file').slice(0, 120), contentType: String(f.type || 'application/octet-stream').slice(0, 100), contentBytes: String(f.data || '') }))
      if (mode === 'new') {
        const subject = String(b.subject || '').replace(/\s+/g, ' ').trim().slice(0, 250)
        if (!subject) return bad('Give the email a subject.')
        await ask('/sendMail', { method: 'POST', body: { message: { subject, body: { contentType: 'HTML', content: html(text) }, toRecipients, ccRecipients, attachments }, saveToSentItems: true } })
        return res.status(200).json({ ok: true })
      }
      // Microsoft makes the draft, with what it quotes and the right thread. Then your words go on top, and it's sent.
      const draft = await ask(`${at(b.id)}/${{ reply: 'createReply', all: 'createReplyAll', forward: 'createForward' }[mode]}`, { method: 'POST', prefer: ['outlook.body-content-type="html"'] })
      try {
        const was = draft.body?.content || '', words = `${html(text)}<br>`, top = /<body[^>]*>/i
        await ask(at(draft.id), { method: 'PATCH', body: { body: { contentType: 'HTML', content: top.test(was) ? was.replace(top, (x) => x + words) : words + was }, ...(toRecipients.length ? { toRecipients } : {}), ...(ccRecipients.length ? { ccRecipients } : {}) } })
        for (const a of attachments) await ask(`${at(draft.id)}/attachments`, { method: 'POST', body: a })
      } catch (e) {
        await ask(at(draft.id), { method: 'DELETE' }).catch(() => {}) // nothing was sent, so don't leave half of one behind
        throw e
      }
      await ask(`${at(draft.id)}/send`, { method: 'POST' })
      return res.status(200).json({ ok: true })
    }

    async function file() {
      if (!isId(b.file)) return bad('Choose a file first.')
      const r = await ask(`${at(b.id)}/attachments/${encodeURIComponent(b.file)}/$value`, { raw: true })
      res.setHeader('Content-Type', 'application/octet-stream') // so a browser only ever saves it
      res.setHeader('X-Content-Type-Options', 'nosniff')
      await new Promise((ok, no) => Readable.fromWeb(r.body).on('error', no).pipe(res).on('finish', ok).on('error', no))
    }

    // Only who, when and what about. `cut` if there was too much to read it all.
    async function history() {
      const since = new Date(Date.now() - Math.min(Math.max(Number(b.days) || 56, 7), 120) * 864e5).toISOString()
      const read = async (path, pages) => {
        const all = []
        for (let n = 0; path; n++) {
          if (n === pages) return { all, cut: true }
          const r = await ask(path)
          all.push(...r.value); path = r['@odata.nextLink']
        }
        return { all, cut: false }
      }
      const [s, g] = await Promise.all([
        read(`/mailFolders/sentitems/messages?$filter=${encodeURIComponent(`sentDateTime ge ${since}`)}&$orderby=sentDateTime desc&$select=id,conversationId,subject,toRecipients,sentDateTime,bodyPreview&$top=500`, 4),
        read(`/messages?$filter=${encodeURIComponent(`receivedDateTime ge ${since}`)}&$orderby=receivedDateTime desc&$select=id,conversationId,from,receivedDateTime,isDraft&$top=1000`, 6),
      ])
      const mine = new Set(s.all.map((m) => m.id))
      return {
        cut: s.cut || g.cut,
        sent: s.all.map((m) => ({ id: m.id, thread: m.conversationId, subject: (m.subject || '').slice(0, 200), to: people(m.toRecipients).slice(0, 10), at: m.sentDateTime, preview: (m.bodyPreview || '').slice(0, 255) })),
        got: g.all.filter((m) => !m.isDraft && !mine.has(m.id) && m.from).map((m) => ({ thread: m.conversationId, from: person(m.from), at: m.receivedDateTime })),
      }
    }
  } catch (e) {
    if (res.headersSent) return res.end()
    return res.status(e.message === AGAIN ? 409 : e.status === 404 ? 404 : 502).json({ error: e.message })
  }
}
