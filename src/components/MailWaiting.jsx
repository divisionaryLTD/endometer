import { useState } from 'react'
import { replyTimes, took, waitingOn } from '../lib/mailSort.js'

const Gate = ({ mail }) => <section className="card"><p className="empty">{mail.trouble ? <>{mail.trouble} <button type="button" className="btn ghost sm" onClick={() => mail.refresh(true)}>Try again</button></> : 'Reading the last 8 weeks. This can take a minute the first time.'}</p></section>

// Who hasn't answered you, and for how long.
export function MailWaiting({ mail, onOpen }) {
  const [all, setAll] = useState(false)
  if (!mail.history) return <Gate mail={mail} />
  const list = waitingOn(mail.history, { quiet: mail.quiet, me: mail.account.address }), asked = list.filter((w) => w.asks), shown = all ? list : asked
  return (
    <section className="card" aria-label="You're waiting for them">
      <div className="row between wrap">
        <div><h2>You're waiting for them</h2><p className="muted small ml-note">You wrote last, and nothing has come back in 1 to 30 days</p></div>
        <div className="chips" role="group" aria-label="Show"><button type="button" aria-pressed={!all} onClick={() => setAll(false)}>You asked something ({asked.length})</button><button type="button" aria-pressed={all} onClick={() => setAll(true)}>All ({list.length})</button></div>
      </div>
      {shown.map((w) => (
        <div key={w.thread} className="mw-row">
          <p className={`mw-days${w.days >= 7 ? ' late' : ''}`}><b>{w.days}</b>{w.days === 1 ? 'day' : 'days'}</p>
          <div className="mw-t"><b>{w.name || w.address}</b><p>{w.subject || 'No subject'}</p>{w.text && <p className="muted small">{w.text.slice(0, 160)}</p>}
            <div className="row wrap"><button type="button" className="btn primary sm" onClick={() => onOpen(w.id)}>Open and reply</button><button type="button" className="btn ghost sm" onClick={() => mail.hush(w)}>Stop waiting</button></div></div>
        </div>
      ))}
      {!shown.length && <p className="empty">{list.length ? 'Nobody you\'ve asked something. Press All to see the rest.' : 'You\'re not waiting for anyone.'}</p>}
      <p className="note">“You asked something” means there's a question mark near the start of your email, so it can miss some.</p>
    </section>
  )
}

export function MailNumbers({ mail }) {
  if (!mail.history) return <Gate mail={mail} />
  const t = replyTimes(mail.history, { me: mail.account.address })
  return (
    <div className="stack">
      <div className="stats">
        <div className="card stat"><span>You reply in</span><strong>{took(t.mine)}</strong><small>usually, when you do</small></div>
        <div className="card stat"><span>They reply in</span><strong>{took(t.theirs)}</strong><small>usually, when they do</small></div>
        <div className="card stat"><span>You replied</span><strong>{t.answered}</strong><small>{t.answered === 1 ? 'time' : 'times'} in 8 weeks</small></div>
      </div>
      <section className="card">
        <h2>Who you email most</h2>
        {t.people.length ? <div className="ml-scroll"><table className="ml-table"><thead><tr><th scope="col">Person</th><th scope="col">Emails</th><th scope="col">You reply in</th><th scope="col">They reply in</th></tr></thead>
          <tbody>{t.people.map((p) => <tr key={p.address}><th scope="row">{p.name || p.address}</th><td>{p.count}</td><td>{took(p.mine)}</td><td>{took(p.theirs)}</td></tr>)}</tbody></table></div> : <p className="empty">Nothing to count yet.</p>}
        <p className="note">The last 8 weeks, both ways, with people you've written to. Newsletters and automatic emails aren't counted.{mail.history.cut && ' You have a lot of email, so only the newest was counted.'}</p>
      </section>
    </div>
  )
}
