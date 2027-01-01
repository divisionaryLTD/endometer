import { useApp } from '../../App.jsx'
import { DEMO } from '../../lib/api.js'
import { isInstalled, isPhone, isSafari, pushSupported } from '../../lib/push.js'
import { inCorner, inInbox } from '../../lib/cards.js'
import { useNotifications } from '../../lib/useNotifications.js'
import PageHead from '../../components/Insights.jsx'

const when = (iso) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// What you can be told about, and what each place it can go says. The defaults are in cards.js.
const NOW = [
  ['breaks', 'Something breaks', 'The bank feed stops, or an agent can\'t finish', 'always', 'always'],
  ['agents', 'An agent needs you', 'When one is waiting for a decision, or stopped at its limit', 'pick', 'always'],
  ['messages', 'Someone replies', 'A text or email to one of your chats, or one of yours that didn\'t arrive', 'pick', 'always'],
  ['insights', 'An agent noticed something', 'Worth knowing, but there\'s nothing for you to do', 'pick', 'never'],
  ['starts', 'Something starts', 'An agent or a process gets going', 'pick', 'never'],
  ['finishes', 'Something finishes', 'An agent or a process gets to the end', 'pick', 'never'],
]
const DAILY = [
  ['bills', 'Bills coming up', 'Each bill or subscription, once', 'pick', 'pick'],
  ['owed', 'Money owed to you', 'When a payment is expected, so you can check it arrived', 'pick', 'pick'],
  ['launches', 'Launches', 'On the day something is planned to go live', 'pick', 'pick'],
  ['summary', 'Daily summary', 'What\'s in your inbox and queues', 'pick', 'never'],
]

function Choices({ rows, p, setPref }) {
  const on = { corner: inCorner, to_inbox: inInbox }
  const cell = (id, label, place, how) => (how === 'always' ? <small>Always</small> : how === 'never' ? <small><span aria-hidden="true">–</span><span className="sr">Never</span></small>
    : <label><input type="checkbox" aria-label={`${label}: ${place === 'corner' ? 'in the corner' : 'in your inbox'}`} checked={on[place](p, id)} onChange={(e) => setPref({ [place]: { ...p[place], [id]: e.target.checked } })} /></label>)
  return rows.map(([id, label, hint, corner, box]) => (
    <div className="n-row" key={id}>
      <span className="n-what"><b>{label}</b><small>{hint}</small></span>
      {'corner' in p && <><span className="n-cell">{cell(id, label, 'corner', corner)}</span><span className="n-cell">{cell(id, label, 'to_inbox', box)}</span></>}
      <span className="n-cell">{id in p ? <label><input type="checkbox" aria-label={`${label}: on your devices`} checked={p[id]} onChange={(e) => setPref({ [id]: e.target.checked })} /></label> : <small>–</small>}</span>
    </div>
  ))
}

export default function Notifications() {
  const { notify } = useApp()
  const { data, mine, ready, busy, error, turnOn, remove, test, setPref } = useNotifications(notify)
  const p = data?.prefs
  const can = pushSupported()
  const inBrowser = can && !isInstalled()

  return (
    <div className="page">
      <PageHead id="notifications" title="Notifications" sub="The corner tells you something happened. The inbox holds what you need to do" />
      {error && <div className="error" role="alert">{error}</div>}
      <div className="n-cols">
        <section className="card n-wide">
          {p ? (
            <>
              <div className="n-row n-top"><h2 className="n-what">What to tell you about</h2>{'corner' in p && <><span className="n-cell">In the corner</span><span className="n-cell">In your inbox</span></>}<span className="n-cell">On your devices</span></div>
              {!('corner' in p) && <p className="notice">Choosing what shows in the app isn't switched on yet. Run <b>supabase/migrations/20261230210000_cards.sql</b> in Endometer's Supabase project, then reload this page.</p>}
              <h3>As it happens</h3>
              <Choices rows={NOW} p={p} setPref={setPref} />
              <h3>Once a day</h3>
              <Choices rows={DAILY} p={p} setPref={setPref} />
              <div className="n-when">
                <label className="field"><span>Send the daily ones at</span><input className="input" type="time" required value={p.daily_time} onChange={(e) => e.target.value && setPref({ daily_time: e.target.value })} /></label>
                <label className="field"><span>Tell me about bills</span>
                  <select className="input" value={p.bill_days} onChange={(e) => setPref({ bill_days: Number(e.target.value) })}>
                    <option value={0}>On the day</option>
                    <option value={1}>The day before</option>
                    <option value={3}>3 days before</option>
                    <option value={7}>A week before</option>
                  </select>
                </label>
              </div>
              <p className="note">As it happens: your devices only hear about these while Endometer is closed, apart from replies, which always come. Press the Endometer logo to see everything from the last 30 days.</p>
              <p className="note">Inbox due notes like "Fri" are plain text, so they can't set off a reminder. Hidden organisations are left out of the daily ones.</p>
            </>
          ) : !error && <p className="muted small">Loading…</p>}
        </section>
        <div className="n-col">
          <section className="card">
            <h2>This device</h2>
            {DEMO ? <p className="muted small">Notifications work on the live site once you're signed in. Demo mode only remembers your choices.</p>
              : !can ? <p className="muted small">{isPhone() ? 'On a phone, add Endometer to your home screen first (Share → Add to Home Screen), open it from there, then come back to this page.' : 'This browser can\'t show notifications. Use Safari on macOS Ventura or later, or Chrome.'}</p>
                : (
                  <>
                    <p className="n-state"><i className={mine ? 'on' : ''} />{mine ? `On: ${mine.label}` : 'Off'}</p>
                    {mine ? (
                      <div className="row">
                        <button type="button" className="btn primary" disabled={!!busy} onClick={test}>{busy === 'test' ? 'Sending…' : 'Send a test'}</button>
                        <button type="button" className="btn ghost" disabled={!!busy} onClick={() => remove(mine)}>Turn off</button>
                      </div>
                    ) : <button type="button" className="btn primary" disabled={!ready || !!busy} onClick={turnOn}>{busy === 'on' ? 'Turning on…' : 'Turn on notifications'}</button>}
                    {inBrowser && !mine && (
                      <p className="note">{isSafari() && !isPhone()
                        ? 'You\'re in a Safari tab. For the Dock app, choose File → Add to Dock, open Endometer from the Dock, sign in, and turn them on there. Use one or the other, or you\'ll get everything twice.'
                        : 'You\'re in a browser tab. If you also use Endometer as an app on this device, turn them on there instead, or you\'ll get everything twice.'}</p>
                    )}
                    {mine && <p className="note">They arrive even when Endometer is closed. If your computer is asleep, they arrive when it wakes.</p>}
                  </>
                )}
          </section>
          {data?.devices.length > 0 && (
            <section className="card">
              <h2>Your devices</h2>
              <ul className="n-list">
                {data.devices.map((d) => (
                  <li key={d.id}>
                    <span><b>{d.label}{d.id === mine?.id ? ' (this one)' : ''}</b><small>{d.last_at ? `Last sent ${when(d.last_at)}` : `Added ${when(d.created_at)}`}</small></span>
                    <button type="button" className="btn ghost sm" disabled={!!busy} aria-label={`Turn off ${d.label}`} onClick={() => remove(d)}>Turn off</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
