// Starting a chat on your own Claude account, through a scheduled task's API trigger. Shared by claude-chat.js and claude-inbox.js.
export const FIRE_URL = /^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/[\w-]+\/fire$/
export const CHECK_FIRST = 'Check claude.ai/code before sending again, in case the chat did start.'
const oops = (status, message) => Object.assign(new Error(message), { status })

// Gives back the chat's link. If it can't, throws an error with words for the person and a status to send.
export async function startChat(url, key, text) {
  let reply, j
  try {
    reply = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'anthropic-version': '2026-10-21', 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(40000),
    })
    j = await reply.json().catch(() => null)
  } catch { throw oops(504, `Claude didn't answer in time. ${CHECK_FIRST}`) }
  if (!reply.ok) { console.error('start chat', reply.status, j?.error?.type, j?.error?.message); throw oops(502, problem(reply, j)) }
  const link = j?.claude_code_session_url
  if (!/^https:\/\/claude\.ai\//.test(link || '')) throw oops(502, `Claude didn't send back a link. ${CHECK_FIRST}`)
  return link
}

function problem(reply, j) {
  const s = reply.status
  if (s === 401) return 'Claude didn\'t accept the token. Generate a new one in the scheduled task and update it in Vercel.'
  if (s === 403) return 'Your Claude account can\'t use this feature. Check that Claude Code on the web is turned on.'
  if (s === 404) return 'The scheduled task wasn\'t found. Check its Fire URL in Vercel.'
  if (s === 429) {
    const mins = Math.ceil(Number(reply.headers.get('retry-after')) / 60)
    return `You've reached Claude's hourly limit. Try again ${mins > 0 ? `in about ${mins} ${mins === 1 ? 'minute' : 'minutes'}` : 'later'}.`
  }
  if (s === 503) return 'Claude is busy. Try again in a few minutes.'
  if (s >= 500) return `Something went wrong at Claude's end. ${CHECK_FIRST}`
  return `Claude couldn't start the chat: ${j?.error?.message || `error ${s}`}`
}
