import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../../App.jsx'
import { useList } from '../../lib/useList.js'
import { safeUrl } from '../../lib/constants.js'
import { OrgDot } from '../../components/OrgTile.jsx'
import OrgSelect from '../../components/OrgSelect.jsx'

// Launch: plan and track sites, pages and content going live, one-off or on a weekly/monthly routine.
export const KINDS = [{ id: 'site', label: 'Site' }, { id: 'page', label: 'Page' }, { id: 'content', label: 'Content' }]
export const REPEATS = [{ id: 'once', label: 'One-off' }, { id: 'weekly', label: 'Weekly' }, { id: 'monthly', label: 'Monthly' }]

const iso = (d) => { const z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}` }
const today = () => iso(new Date())
const plusDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d) }
const nextDate = (from, repeat) => {
  const d = new Date(`${from || today()}T12:00`)
  if (repeat === 'weekly') d.setDate(d.getDate() + 7)
  else {
    // Keep to the end of shorter months: 31 Jan goes to 28 Feb, not 3 Mar.
    const day = d.getDate()
    d.setDate(1); d.setMonth(d.getMonth() + 1)
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
  }
  return iso(d)
}
const fmt = (s) => (s ? new Date(`${s}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'No date')
const label = (list, id) => list.find((x) => x.id === id)?.label || id

export default function Launch() {
  const { org, orgById, notify } = useApp()
  const launches = useList('launches')
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState('page')
  const [date, setDate] = useState('')
  const [repeat, setRepeat] = useState('once')
  const [url, setUrl] = useState('')
  const [orgId, setOrgId] = useState('')

  const rows = launches.rows || []
  const now = today()
  const next = rows.filter((l) => !l.live).sort((a, b) => (a.go_live || '9999').localeCompare(b.go_live || '9999'))
  const live = rows.filter((l) => l.live).sort((a, b) => (b.live_on || '').localeCompare(a.live_on || ''))
  const stats = [
    ['Up next', next.length, 'drafted or scheduled'],
    ['Due this week', next.filter((l) => l.go_live && l.go_live <= plusDays(7)).length, 'including overdue'],
    ['Live this month', live.filter((l) => (l.live_on || '').slice(0, 7) === now.slice(0, 7)).length, 'published'],
    ['Repeating', next.filter((l) => l.repeat !== 'once').length, 'weekly or monthly'],
  ]

  async function add(e) {
    e.preventDefault()
    if (url.trim() && !safeUrl(url.trim())) { notify('Links need to start with https://'); return }
    try {
      await launches.add({ title, kind, go_live: date, repeat, url, org_id: org || orgId, live: false })
      setTitle(''); setDate(''); setUrl(''); notify('Launch added')
    } catch { /* toast */ }
  }

  async function goLive(l) {
    const saved = await launches.update(l.id, { live: true, live_on: now })
    if (!saved) return // didn't save; the error is already showing
    let msg = `Live: ${l.title}`
    if (l.repeat !== 'once') {
      const d = nextDate(l.go_live, l.repeat)
      try {
        await launches.add({ org_id: l.org_id, title: l.title, kind: l.kind, url: l.url, repeat: l.repeat, go_live: d, live: false })
        msg += ` · next one ${fmt(d)}`
      } catch { /* toast */ }
    }
    notify(msg)
  }

  const row = (l, isLive) => {
    const o = orgById(l.org_id), u = safeUrl(l.url), late = !isLive && l.go_live && l.go_live < now
    return (
      <div key={l.id} className="li launch">
        <OrgDot org={o} />
        <div className="t">
          <b>{l.title}</b>
          <small>
            {label(KINDS, l.kind)} · {o?.name}
            {l.repeat !== 'once' && <> · <span className="rep">{label(REPEATS, l.repeat)}</span></>}
            {u && <> · <a href={u} target="_blank" rel="noopener noreferrer">Open ↗</a></>}
          </small>
        </div>
        {isLive
          ? <span className="due">Live {fmt(l.live_on)}</span>
          : <>
              <span className={`due${late ? ' late' : ''}`}>{late ? 'Overdue · ' : ''}{fmt(l.go_live)}</span>
              <button type="button" className="btn primary sm" onClick={() => goLive(l)}>Go live</button>
            </>}
        <button type="button" className="x" aria-label={`Remove ${l.title}`} onClick={() => launches.remove(l.id)}>×</button>
      </div>
    )
  }

  return (
    <div className="page">
      <div><Link className="back" to="/more/apps">← Apps</Link><h1>Launch</h1><p className="sub">Publish sites, pages and content quickly and routinely</p></div>
      <div className="stats">
        {stats.map(([l, n, s]) => <div key={l} className="card stat"><span>{l}</span><strong>{launches.rows ? n : '–'}</strong><small>{s}</small></div>)}
      </div>
      <form className="card form-row" onSubmit={add}>
        <label className="field grow"><span>What are you launching?</span><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. New town page" /></label>
        <label className="field"><span>Type</span><select className="input" value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></label>
        <OrgSelect value={orgId} onChange={setOrgId} />
        <label className="field"><span>Go-live date</span><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="field"><span>Repeat</span><select className="input" value={repeat} onChange={(e) => setRepeat(e.target.value)}>{REPEATS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
        <label className="field grow"><span>Link (optional)</span><input className="input" type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" /></label>
        <button className="btn primary">Add launch</button>
      </form>
      {launches.error && <div className="error">{launches.error}</div>}
      <section className="card"><h2>Up next</h2><div className="list">
        {next.map((l) => row(l, false))}
        {launches.rows && !next.length && <p className="empty">Nothing lined up. Add a launch above.</p>}
      </div></section>
      <section className="card"><h2>Live</h2><div className="list">
        {live.map((l) => row(l, true))}
        {launches.rows && !live.length && <p className="empty">Nothing live yet.</p>}
      </div></section>
      <p className="muted small">Repeating launches book the next one in automatically when you press Go live. Publishing straight to your hosting comes once Launch is connected to it.</p>
    </div>
  )
}
