// Asking Claude, shared by agent.js and chat.js. The _ keeps Vercel from making this a page of its own.

// Dollars for a million tokens: in, out, saved to the cache, read from the cache. From platform.claude.com/docs, December 2026.
export const PRICES = { 'claude-sonnet-5-6': [2, 10, 2.5, 0.1], 'claude-opus-5-6': [4, 20, 5, 0.2], 'claude-haiku-5-5': [0.5, 2.5, 0.625, 0.05] }
const SEARCH = 0.01 // dollars for one web search
const PENCE_PER_DOLLAR = 80 // near enough: costs are shown as "about"

export const modelFrom = (name) => (PRICES[name] ? name : 'claude-sonnet-5-6')
export function penceFor(model, usage) {
  const u = usage || {}, [i, o, save, read] = PRICES[model]
  return (((u.input_tokens || 0) * i + (u.output_tokens || 0) * o + (u.cache_creation_input_tokens || 0) * save + (u.cache_read_input_tokens || 0) * read) / 1e6 + (u.server_tool_use?.web_search_requests || 0) * SEARCH) * PENCE_PER_DOLLAR
}

// An error whose words are for the person to read.
export const plain = (message) => Object.assign(new Error(message), { plain: true })
export const cut = (s, n) => String(s ?? '').trim().slice(0, n)

const ask = (key, body, signal) => fetch('https://api.anthropic.com/v1/messages', {
  method: 'POST', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
})
const LATE = 'Claude didn\'t answer in time. Try again.', BUSY = 'Claude is busy. Try again in a few minutes.'

export async function claude(key, body, ms) {
  let r
  try { r = await ask(key, body, AbortSignal.timeout(ms)) } catch { throw plain(LATE) }
  const j = await r.json().catch(() => null)
  if (r.ok && j) return j
  throw sorry(r.status, j)
}

// What went wrong, in words for the person. `status` and `detail` are for the code that asked.
function sorry(status, j) {
  const detail = j?.error?.message || ''
  console.error('claude', status, j?.error?.type, detail)
  const say = status === 401 ? 'Claude didn\'t accept the key. Check ANTHROPIC_API_KEY in Vercel.'
    : /credit|billing/i.test(detail) ? 'The Claude API account needs more credit. Add some at platform.claude.com.'
      : status === 429 ? 'Claude is limiting requests. Try again in a few minutes.'
        : status >= 500 ? BUSY : 'Claude couldn\'t do this one. Try again, or check the server log in Vercel.'
  return Object.assign(plain(say), { status, detail })
}

// The same, but tells `on` about each piece as it arrives: on('start', block), on('text', words), on('end', block).
// Gives back the whole message, as claude() does. If `signal` stops it part way, it gives back what there is, with stop_reason 'stopped'.
export async function claudeLive(key, body, ms, signal, on) {
  const late = AbortSignal.timeout(ms), out = { content: [], usage: {}, stop_reason: null }
  try {
    const r = await ask(key, { ...body, stream: true }, AbortSignal.any([late, signal]))
    if (!r.ok) throw sorry(r.status, await r.json().catch(() => null))
    const json = {}, decoder = new TextDecoder()
    let rest = ''
    for await (const chunk of r.body) {
      rest += decoder.decode(chunk, { stream: true })
      const lines = rest.split('\n')
      rest = lines.pop()
      for (const line of lines) if (line.startsWith('data:')) take(JSON.parse(line.slice(5)))
    }
    function take(e) {
      const b = out.content[e.index]
      if (e.type === 'message_start') Object.assign(out.usage, e.message.usage)
      else if (e.type === 'content_block_start') { out.content[e.index] = structuredClone(e.content_block); json[e.index] = ''; on('start', e.content_block) }
      else if (e.type === 'content_block_delta') {
        const d = e.delta
        if (d.type === 'text_delta') { b.text += d.text; on('text', d.text) }
        else if (d.type === 'input_json_delta') json[e.index] += d.partial_json
        else if (d.type === 'citations_delta') (b.citations ||= []).push(d.citation)
        else if (d.type === 'thinking_delta') b.thinking += d.thinking
        else if (d.type === 'signature_delta') b.signature = d.signature
      } else if (e.type === 'content_block_stop') { if (json[e.index]) b.input = JSON.parse(json[e.index]); on('end', b) }
      else if (e.type === 'message_delta') { out.stop_reason = e.delta.stop_reason; for (const [k, v] of Object.entries(e.usage || {})) if (v != null) out.usage[k] = v }
      else if (e.type === 'error') throw sorry(e.error?.type === 'overloaded_error' ? 529 : 500, e)
    }
  } catch (e) {
    if (signal.aborted) { // the last piece never says how much was written, so it's worked out from its length
      out.usage.output_tokens = Math.max(out.usage.output_tokens || 0, Math.ceil(out.content.reduce((n, b) => n + (b?.text || b?.thinking || '').length, 0) / 4))
      return { ...out, stop_reason: 'stopped' }
    }
    if (e.plain) throw e
    if (!late.aborted) console.error('claude live', e.message)
    throw plain(late.aborted ? LATE : 'The connection to Claude dropped. Try again.')
  }
  if (!out.stop_reason) throw plain('The connection to Claude dropped. Try again.')
  return out
}
