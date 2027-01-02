// A made-up mailbox for the demo. Nothing is sent or received.
const ago = (h) => new Date(Date.now() - h * 36e5).toISOString()
const me = { name: 'You', address: 'you@example.com' }
const P = { kirsty: { name: 'Kirsty Munro', address: 'kirsty@forthside.example' }, callum: { name: 'Callum Reid', address: 'callum@reid.example' }, priya: { name: 'Priya Nair', address: 'priya@nair.example' }, ross: { name: 'Ross Kerr', address: 'ross@kerr.example' }, tom: { name: 'Tom Ashby', address: 'tom@ashby.example' }, host: { name: 'Northline Hosting', address: 'no-reply@northline.example' }, shed: { name: 'Tool Shed Weekly', address: 'news@toolshed.example' } }
let n = 0
const mail = (folder, thread, from, to, h, subject, text, x = {}) => ({ id: `demo-mail-${String(++n).padStart(4, '0')}`, folder, thread, from, to: [to], cc: [], at: ago(h), subject, read: true, files: false, other: false, bulk: false, preview: text.replace(/\s+/g, ' ').slice(0, 200), html: text.split('\n\n').map((p) => `<p>${p}</p>`).join(''), attachments: [], ...x })
const box = [
  mail('inbox', 't1', P.kirsty, me, 2, 'Invoice 2291 for the oven element', 'Hi,\n\nThe element for the Musselburgh job went out this morning and should be with you on Monday. The invoice is attached. It comes to £186.40, due by 15 January.\n\nCould you let me know if you still want the second one held for you?\n\nThanks,\nKirsty', { read: false, files: true, attachments: [{ id: 'demo-file-01', name: 'Invoice-2291.pdf', type: 'application/pdf', size: 84000 }] }),
  mail('sentitems', 't1', me, P.kirsty, 30, 'Oven element', 'Can you send one out today?'),
  mail('inbox', 't1', P.kirsty, me, 31, 'Oven element', 'We have two left in stock.'),
  mail('inbox', 't2', P.callum, me, 3, 'Can you do Thursday instead?', 'Hi, something has come up on Wednesday. Is Thursday morning any good?', { read: false }),
  mail('inbox', 't3', P.host, me, 20, 'Your plan renews on 9 January', 'Your hosting plan renews for £96.', { read: false, bulk: true }),
  mail('inbox', 't4', P.shed, me, 22, 'This week in the shed', 'Ten tools under £20. <img src="https://example.com/pixel.png">', { read: false, bulk: true }),
  mail('sentitems', 't5', me, P.ross, 24 * 5, 'Dunbar jobs in February', 'Hi Ross, could you cover the Dunbar jobs in February?'),
  mail('inbox', 't5', P.ross, me, 24 * 8, 'Dunbar jobs in February', 'Busy until the end of January, then free.'),
  mail('sentitems', 't6', me, P.priya, 24 * 3, 'Contract to sign', 'Here is the contract. Shout if anything looks wrong.'),
  mail('inbox', 't7', P.tom, me, 24 * 2, 'Re: site launch dates', 'The 19th works for us.'),
  mail('sentitems', 't7', me, P.tom, 24 * 2 + 6, 'Site launch dates', 'Would the 19th work?'),
]
const list = (l) => l.map(({ html, attachments, folder, ...m }) => m).sort((a, b) => b.at.localeCompare(a.at)) // eslint-disable-line no-unused-vars
let account = null
const quiet = {}
export const mailDemo = {
  async mailSetup() { return { allowed: true, ready: true, sql: true, account } },
  async forgetMailbox() { account = null },
  async listQuiet() { return { ...quiet } },
  async setQuiet(t, on) { if (on) quiet[t] = new Date().toISOString(); else delete quiet[t] },
  async mailFile() { throw new Error('There are no real files in the demo.') },
  async mail(b) {
    await new Promise((d) => setTimeout(d, 120))
    const m = box.find((x) => x.id === b.id)
    if (b.do === 'connect') { account = { address: me.address, name: 'You' }; return { url: `${location.pathname}?${new URLSearchParams({ code: 'demo', state: b.state })}` } }
    if (b.do === 'finish') { account = { address: me.address, name: 'You' }; return { account } }
    if (b.do === 'list') { const w = (b.search || '').toLowerCase(); return { list: list(box.filter((x) => (w ? `${x.subject} ${x.preview} ${x.from.name}`.toLowerCase().includes(w) : x.folder === b.folder))), next: null } }
    if (b.do === 'open') { const { folder, ...x } = m; return { mail: { ...x, replyTo: [] }, thread: list(box.filter((y) => y.thread === m.thread && y !== m)).reverse() } } // eslint-disable-line no-unused-vars
    if (b.do === 'mark') m.read = b.read
    if (b.do === 'move') m.folder = b.to
    if (b.do === 'send') { const to = m ? (m.from.address === me.address ? m.to[0] : m.from) : { name: b.to[0], address: b.to[0] }; box.push(mail('sentitems', b.mode === 'forward' || !m ? `t${n + 100}` : m.thread, me, b.to?.[0] ? { name: b.to[0], address: b.to[0] } : to, 0, b.subject || `Re: ${m.subject}`, b.body)) }
    if (b.do === 'person') return { list: list(box.filter((x) => [x.from, ...x.to].some((p) => p.address === b.address))), more: false }
    if (b.do === 'history') return { cut: false, sent: box.filter((x) => x.folder === 'sentitems').map((x) => ({ id: x.id, thread: x.thread, subject: x.subject, to: x.to, at: x.at, preview: x.preview })), got: box.filter((x) => x.folder !== 'sentitems').map((x) => ({ thread: x.thread, from: x.from, at: x.at })) }
    return { ok: true }
  },
}
