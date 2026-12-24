// Delivers notifications. The database calls this when something is due (see supabase/migrations/20261224200000_notifications.sql).
//
// POST /api/push { secret } → collects what's waiting in the database and sends it to each device.
// The secret is made by the database and never leaves it except to come here. There's nothing to set up in Vercel:
// it uses the same VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY as the app.
import { createClient } from '@supabase/supabase-js'
import webpush from 'web-push'

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' })
  let body = req.body || {}
  if (typeof body === 'string') { try { body = JSON.parse(body) } catch { body = {} } }
  const secret = body?.secret
  const sbUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const sbKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
  if (!sbUrl || !sbKey) return res.status(501).json({ error: 'Supabase isn\'t set up' })
  if (typeof secret !== 'string' || secret.length > 200) return res.status(401).json({ error: 'Not allowed' })

  const sb = createClient(sbUrl, sbKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await sb.rpc('push_claim', { p_secret: secret })
  if (error) { console.error('push_claim', error.message); return res.status(502).json({ error: 'Couldn\'t reach the database' }) }
  if (!data) return res.status(401).json({ error: 'Not allowed' })

  const results = await Promise.all(data.messages.map(async (m) => {
    try {
      const r = await webpush.sendNotification({ endpoint: m.endpoint, keys: { p256dh: m.p256dh, auth: m.auth } }, JSON.stringify(m.payload), {
        vapidDetails: { subject: 'https://endometer.com', publicKey: data.public, privateKey: data.private },
        TTL: m.ttl, urgency: 'high', timeout: 10000,
      })
      return { device: m.device, status: r.statusCode }
    } catch (e) {
      console.error('push failed', e.statusCode || e.message, e.body || '')
      return { device: m.device, status: e.statusCode || 0 }
    }
  }))
  if (results.length) {
    const { error: e } = await sb.rpc('push_report', { p_secret: secret, p_results: results })
    if (e) console.error('push_report', e.message)
  }
  return res.status(200).json({ sent: results.filter((r) => r.status >= 200 && r.status < 300).length, failed: results.filter((r) => r.status < 200 || r.status >= 300).length })
}
