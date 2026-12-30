import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../../lib/api.js'
import { FEATURES, FEATURE_GROUPS } from '../../lib/features.js'
import { useApp } from '../../App.jsx'
import FeatureRequests from './FeatureRequests.jsx'
import PageHead from '../../components/Insights.jsx'

export default function Features() {
  const [params] = useSearchParams()
  const requests = params.get('view') === 'requests'
  return (
    <div className="page">
      <PageHead id="features" title="Features" sub="Everything Endometer does, with your ratings and notes, and your feature requests" />
      <nav className="tabs-line" aria-label="Features sections">
        <Link to="/more/features" replace className={requests ? '' : 'active'} aria-current={requests ? undefined : 'page'}>Features</Link>
        <Link to="/more/features?view=requests" replace className={requests ? 'active' : ''} aria-current={requests ? 'page' : undefined}>Feature requests</Link>
      </nav>
      {requests ? <FeatureRequests /> : <FeatureList />}
    </div>
  )
}

const rated = (f) => f?.rating !== null && f?.rating !== undefined

function FeatureList() {
  const { notify } = useApp()
  const [saved, setSaved] = useState(null) // feature id → { rating, notes }
  const [group, setGroup] = useState('')
  const [order, setOrder] = useState('')
  const [open, setOpen] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api.listFeedback().then((rows) => setSaved(Object.fromEntries(rows.map((r) => [r.feature_id, r]))))
      .catch((e) => { setSaved({}); setError(e.message) })
  }, [])
  if (!saved) return <div className="loading">Loading…</div>

  // Unrated features go last, whichever way ratings are ordered.
  const rows = FEATURES.filter((f) => (group === 'unrated' ? !rated(saved[f.id]) : !group || f.group === group))
  if (order) rows.sort((a, b) => rated(saved[b.id]) - rated(saved[a.id]) || (rated(saved[a.id]) ? (saved[a.id].rating - saved[b.id].rating) * (order === 'low' ? 1 : -1) : 0))

  return (
    <div className="stack">
      {error && <div className="error" role="alert">{error}</div>}
      <div className="row wrap between" style={{ gap: 12 }}>
        <div className="chips" style={{ flex: '1 1 480px' }}>
          <button aria-pressed={!group} onClick={() => setGroup('')}>All {FEATURES.length}</button>
          {FEATURE_GROUPS.map((g) => <button key={g.name} aria-pressed={group === g.name} onClick={() => setGroup(g.name)}>{g.name} {g.features.length}</button>)}
          <button aria-pressed={group === 'unrated'} onClick={() => setGroup('unrated')}>Not rated {FEATURES.filter((f) => !rated(saved[f.id])).length}</button>
        </div>
        <select className="input" style={{ width: 'auto' }} aria-label="Order" value={order} onChange={(e) => setOrder(e.target.value)}>
          <option value="">Order: Section</option>
          <option value="low">Order: Lowest rated</option>
          <option value="high">Order: Highest rated</option>
        </select>
      </div>
      {rows.length === 0 ? <div className="card"><p className="empty">Every feature has a rating.</p></div> : (
        <div className="table-wrap features">
          <table>
            <thead><tr><th>Feature</th><th className="hide-mobile">Section</th><th>Rating</th><th className="hide-mobile">Notes</th></tr></thead>
            <tbody>
              {rows.map((f) => (
                <tr key={f.id} onClick={() => setOpen(f)}>
                  <td><button type="button" className="feature-name" aria-haspopup="dialog">{f.name}</button><div className="small muted">{f.desc}</div></td>
                  <td className="small hide-mobile" style={{ whiteSpace: 'nowrap' }}>{f.group}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{rated(saved[f.id]) ? <Stars value={saved[f.id].rating} /> : <span className="small muted">Not rated</span>}</td>
                  <td className="small hide-mobile"><div className="feature-note">{saved[f.id]?.notes || <span className="muted">—</span>}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && (
        <FeaturePane feature={open} saved={saved[open.id]} onClose={() => setOpen(null)}
          onSave={async (v) => { await api.saveFeedback(open.id, v); setSaved((s) => ({ ...s, [open.id]: v })); setOpen(null); notify('Saved') }} />
      )}
    </div>
  )
}

const Star = ({ on }) => <svg viewBox="0 0 24 24" className={on ? 'on' : ''} aria-hidden="true"><path d="m12 2.8 2.8 5.8 6.4.9-4.6 4.4 1.1 6.3L12 17.2l-5.7 3 1.1-6.3-4.6-4.4 6.4-.9z" /></svg>
const Stars = ({ value }) => (
  <span className="stars" role="img" aria-label={`${value} out of 5 stars`} title={`${value} out of 5`}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} on={n <= value} />)}</span>
)

function FeaturePane({ feature, saved, onSave, onClose }) {
  const [rating, setRating] = useState(saved?.rating ?? null)
  const [notes, setNotes] = useState(saved?.notes || '')
  const [hover, setHover] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const changed = rating !== (saved?.rating ?? null) || notes.trim() !== (saved?.notes || '')
  const close = () => { if (!busy && (!changed || window.confirm('Close without saving your changes?'))) onClose() }

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  async function save(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try { await onSave({ rating, notes: notes.trim() || null }) } catch (err) { setError(err.message); setBusy(false) }
  }

  const lit = hover ?? rating ?? 0
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <form className="modal" style={{ maxWidth: 520 }} role="dialog" aria-modal="true" aria-labelledby="feature-title" onSubmit={save}>
        <div className="stack" style={{ gap: 6 }}>
          <span className="caption">{feature.group}</span>
          <h2 id="feature-title" style={{ fontSize: 18 }}>{feature.name}</h2>
          <p className="small muted" style={{ margin: 0 }}>{feature.desc}</p>
          {feature.to && <Link className="small" to={feature.to} style={{ alignSelf: 'flex-start' }} onClick={(e) => { if (changed && !window.confirm('Leave without saving your changes?')) e.preventDefault(); else onClose() }}>Open it in Endometer</Link>}
        </div>
        <div className="field"><span id="rating-label">Your rating</span>
          <div className="row wrap" style={{ gap: 12 }}>
            <div className="rate" role="radiogroup" aria-labelledby="rating-label" onMouseLeave={() => setHover(null)}>
              <button type="button" role="radio" aria-checked={rating === 0} aria-label="0 stars" className={`zero-star ${rating === 0 ? 'on' : ''}`} onMouseEnter={() => setHover(0)} onClick={() => setRating(0)}>0</button>
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`} onMouseEnter={() => setHover(n)} onClick={() => setRating(n)}><Star on={n <= lit} /></button>
              ))}
            </div>
            <span className="small muted">{rating === null ? 'Not rated' : `${rating} out of 5`}</span>
            {rating !== null && <button type="button" className="btn ghost sm" onClick={() => { setRating(null); setHover(null) }}>Clear</button>}
          </div>
        </div>
        <label className="field"><span>Notes</span>
          <textarea className="input" style={{ minHeight: 120 }} maxLength={5000} placeholder="What works, what doesn't, what you'd change" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        {error && <div className="error" role="alert">{error}</div>}
        <div className="row end">
          <button type="button" className="btn ghost" disabled={busy} onClick={close}>Cancel</button>
          <button className="btn primary" disabled={busy || !changed}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </div>
  )
}
