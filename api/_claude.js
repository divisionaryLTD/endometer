// Asking Claude, shared by agent.js and chat.js. The _ keeps Vercel from making this a page of its own.

// Dollars for a million tokens: in, out, saved to the cache, read from the cache. From platform.claude.com/docs, December 2026.
export const PRICES = { 'claude-sonnet-5-6': [2, 10, 2.5, 0.1], 'claude-opus-5-6': [4, 20, 5, 0.2], 'claude-haiku-5-5': [0.5, 2.5, 0.625, 0.05] }
const PENCE_PER_DOLLAR = 80 // near enough: costs are shown as "about"

export const modelFrom = (name) => (PRICES[name] ? name : 'claude-sonnet-5-6')
export function penceFor(model, usage) {
  const u = usage || {}, [i, o, save, read] = PRICES[model]
  return (((u.input_tokens || 0) * i + (u.output_tokens || 0) * o + (u.cache_creation_input_tokens || 0) * save + (u.cache_read_input_tokens || 0) * read) / 1e6) * PENCE_PER_DOLLAR
}

// An error whose words are for the person to read.
export const plain = (message) => Object.assign(new Error(message), { plain: true })
export const cut = (s, n) => String(s ?? '').trim().slice(0, n)

export async function claude(key, body, ms) {
  let r
  try {
    r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms),
    })
  } catch { throw plain('Claude didn\'t answer in time. Try again.') }
  const j = await r.json().catch(() => null)
  if (r.ok && j) return j
  console.error('claude', r.status, j?.error?.type, j?.error?.message)
  if (r.status === 401) throw plain('Claude didn\'t accept the key. Check ANTHROPIC_API_KEY in Vercel.')
  if (/credit|billing/i.test(j?.error?.message || '')) throw plain('The Claude API account needs more credit. Add some at platform.claude.com.')
  if (r.status === 429) throw plain('Claude is limiting requests. Try again in a few minutes.')
  if (r.status >= 500) throw plain('Claude is busy. Try again in a few minutes.')
  throw plain('Claude couldn\'t do this one. Try again, or check the server log in Vercel.')
}
