// Send to Claude: talks to /api/claude-chat, and reads the saved chat links from Supabase.
import { supabase, DEMO } from './api.js'

async function call(options = {}) {
  const { data } = await supabase.auth.getSession()
  let r
  try {
    r = await fetch('/api/claude-chat', { ...options, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` } })
  } catch { throw new Error('Lost the connection. Check claude.ai/code before sending again, in case the chat did start.') }
  const j = await r.json().catch(() => null)
  if (!r.ok || !j) throw new Error(j?.error || 'Couldn\'t confirm the chat started. Check claude.ai/code before sending again.')
  return j
}

// null means this person can't use it, so nothing is shown.
export async function loadClaude() {
  if (DEMO) return null
  const s = await call().catch(() => null)
  if (!s?.allowed) return null
  const { data } = await supabase.from('claude_chats').select('id, request_id, message, url, created_at').order('created_at', { ascending: false })
  return { ready: s.ready, chats: data || [] }
}
export const sendToClaude = (requestId, message) => call({ method: 'POST', body: JSON.stringify({ requestId, message }) })
