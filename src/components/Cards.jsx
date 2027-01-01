import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { SHOW_FOR, stays } from '../lib/cards.js'

const when = (stamp) => {
  const d = new Date(stamp), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(stamp).setHours(0, 0, 0, 0)) / 864e5)
  return days === 0 ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : days === 1 ? 'Yesterday' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

function Card({ card: c, cards, live }) {
  return (
    <section className={`cc-card ${c.kind}`} role={!live ? undefined : ['bad', 'warn'].includes(c.kind) ? 'alert' : 'status'}>
      <b>{c.title}</b>
      {c.body && <p>{c.body}</p>}
      <div className="cc-acts">
        <button type="button" aria-label={`Dismiss: ${c.title}`} onClick={() => cards.dismiss([c])}>Dismiss</button>
        <button type="button" className="cc-go" onClick={() => cards.follow(c)}>{c.go || 'Open'}</button>
      </div>
    </section>
  )
}

// In the corner. Most leave by themselves, but not while you're pointing at them or using their buttons.
function Popup({ card, cards }) {
  const [held, setHeld] = useState(false)
  const { expire } = cards, latest = useRef(card)
  latest.current = card
  useEffect(() => {
    if (held || stays(latest.current)) return
    let t
    const start = () => { clearTimeout(t); if (!document.hidden) t = setTimeout(() => expire(latest.current), SHOW_FOR) }
    start()
    document.addEventListener('visibilitychange', start)
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', start) }
  }, [held, expire, card.kind, card.at])
  return (
    <div onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <Card card={card} cards={cards} live />
    </div>
  )
}

export function CornerCards({ cards }) {
  return <div className="cc" role="region" aria-label="New notifications">{cards.corner.map((c) => <Popup key={c.id} card={c} cards={cards} />)}</div>
}

// Behind the logo. It pushes the page over on a computer, and slides down from the top on a phone.
export function CardPanel({ cards, open, onClose, today }) {
  const { current, past } = cards
  const [tab, setTab] = useState(() => { try { return localStorage.getItem('endometer-panel-tab') || 'today' } catch { return 'today' } })
  const [used, setUsed] = useState(false) // Today loads the first time it's looked at, then stays
  const go = (t) => { setTab(t); try { localStorage.setItem('endometer-panel-tab', t) } catch { /* storage off */ } }
  useEffect(() => { if (open && tab === 'today') setUsed(true) }, [open, tab])
  return (
    <aside className={`np${open ? ' open' : ''}`} id="notifications-panel" aria-label="Today and notifications" aria-hidden={!open}>
      <div className="np-in">
        <div className="np-head">
          <div className="tabs-line" role="group" aria-label="Panel">
            <button type="button" aria-pressed={tab === 'today'} onClick={() => go('today')}>Today</button>
            <button type="button" aria-pressed={tab === 'notes'} onClick={() => go('notes')}>Notifications{current.length > 0 && ` (${current.length})`}</button>
          </div>
          {tab === 'notes' && current.length > 1 && <button type="button" className="q-done" onClick={() => cards.dismiss(current)}>Dismiss all</button>}
          <button type="button" className="x" aria-label="Close panel" onClick={onClose}>×</button>
        </div>
        {used && <div className="np-body" hidden={tab !== 'today'}>{today}</div>}
        <div className="np-body" hidden={tab !== 'notes'}>
          {!cards.ready ? <p className="notice">Notifications in the app aren't switched on yet. Run <b>supabase/migrations/20261230210000_cards.sql</b> in Endometer's Supabase project, then reload this page.</p> : (
            <>
              {current.length > 0 ? <div className="np-list">{current.map((c) => <Card key={c.id} card={c} cards={cards} />)}</div> : <p className="empty">{cards.loading ? 'Loading…' : 'Nothing new right now.'}</p>}
              {past.length > 0 && (
                <>
                  <h3>Earlier</h3>
                  <ul>{past.map((c) => <li key={c.id}><Link to={c.url}><i className={c.kind} aria-hidden="true" /><span>{c.title}</span><small>{when(c.at)}</small></Link></li>)}</ul>
                </>
              )}
            </>
          )}
        </div>
        <div className="np-foot" hidden={tab !== 'notes'}><Link to="/more/notifications">Notification settings</Link></div>
      </div>
    </aside>
  )
}
