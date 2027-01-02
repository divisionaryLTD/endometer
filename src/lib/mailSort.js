// Working things out from who wrote when. No Claude, and nothing leaves the browser.
const DAY = 864e5
const ROBOT = /(^|[._+-])(no-?reply|do-?not-?reply|donotreply|notifications?|notify|alerts?|mailer|mailer-daemon|postmaster|newsletters?|news|marketing|offers|updates?|automated|bounces?|digest)([._+-]|\d|@|$)/i
export const isRobot = (address) => ROBOT.test((address || '').split('@')[0] + '@')
const MONEY = /\b(invoice|receipt|order|payment|paid|statement|refund|bill|direct debit|renew(al|s)?|subscription|booking|dispatched|delivery|delivered)\b/i

// 'people', 'receipts' or 'other'. `known` is everyone you've written to lately: they're always people.
export function kindOf(m, known) {
  if (known?.has(m.from.address)) return 'people'
  const robot = m.bulk || isRobot(m.from.address)
  if ((robot || m.other) && MONEY.test(m.subject)) return 'receipts'
  return robot || m.other ? 'other' : 'people'
}

export const knownFrom = (history) => new Set((history?.sent || []).flatMap((m) => m.to.map((p) => p.address)).filter((a) => !isRobot(a)))

// What you wrote, without the start of what you were answering.
const own = (text) => text.split(/\r?\n\s*(?:_{5,}|-{2,}\s*Original Message|From:\s|On .{5,120} wrote:)/i)[0].trim()

// Each conversation's emails in order: { at, mine, who, name }.
function threads(history) {
  const all = new Map()
  const put = (thread, e) => { if (!all.has(thread)) all.set(thread, []); all.get(thread).push(e) }
  for (const m of history.sent) if (m.to[0]) put(m.thread, { at: Date.parse(m.at), mine: true, who: m.to[0].address, name: m.to[0].name, m })
  for (const m of history.got) put(m.thread, { at: Date.parse(m.at), mine: false, who: m.from.address, name: m.from.name })
  for (const l of all.values()) l.sort((a, b) => a.at - b.at)
  return all
}

// Conversations where yours is the last word, from a day to `most` days ago, longest first. `asks` if it has a question in it.
export function waitingOn(history, { quiet = {}, me = '', most = 30, now = Date.now() } = {}) {
  const list = []
  for (const [thread, l] of threads(history)) {
    const last = l.at(-1), days = Math.floor((now - last.at) / DAY)
    if (!last.mine || days < 1 || days > most || isRobot(last.who) || last.who === me) continue
    if (quiet[thread] && Date.parse(quiet[thread]) >= last.at) continue
    const text = own(last.m.preview)
    list.push({ thread, id: last.m.id, name: last.name, address: last.who, subject: last.m.subject, text, days, asks: text.includes('?') })
  }
  return list.sort((a, b) => b.days - a.days)
}

const middle = (l) => { if (!l.length) return null; const s = [...l].sort((a, b) => a - b), n = s.length >> 1; return s.length % 2 ? s[n] : (s[n - 1] + s[n]) / 2 }

// How long each side usually takes, in milliseconds, from the first email nobody had answered to the answer. Only people you've written to.
export function replyTimes(history, { me = '' } = {}) {
  const known = knownFrom(history), mine = [], theirs = [], by = new Map()
  const of = (e) => { if (!by.has(e.who)) by.set(e.who, { address: e.who, name: e.name, count: 0, mine: [], theirs: [] }); const p = by.get(e.who); if (e.name && e.name !== e.who) p.name = e.name; return p }
  for (const l of threads(history).values()) {
    let first = null // the oldest one still waiting for an answer
    for (const e of l) {
      if (!known.has(e.who) || e.who === me) continue
      of(e).count++
      if (first && first.mine !== e.mine) {
        const took = e.at - first.at
        if (took >= 0 && took < 21 * DAY) { const k = e.mine ? 'mine' : 'theirs'; (e.mine ? mine : theirs).push(took); of(e)[k].push(took) }
        first = e
      } else first ||= e
    }
  }
  return {
    mine: middle(mine), theirs: middle(theirs), answered: mine.length,
    people: [...by.values()].map((p) => ({ address: p.address, name: p.name, count: p.count, mine: middle(p.mine), theirs: middle(p.theirs) })).sort((a, b) => b.count - a.count).slice(0, 10),
  }
}

export function took(ms) {
  if (ms == null) return '–'
  const m = ms / 6e4, n = (v, w) => `${v} ${w}${v === 1 ? '' : 's'}`
  if (m < 1) return 'Under a minute'
  if (m < 59.5) return n(Math.round(m), 'minute')
  const h = m / 60
  if (h < 23.5) return n(Math.round(h), 'hour')
  const d = Math.round(h / 24 * 2) / 2
  return n(d, 'day')
}
