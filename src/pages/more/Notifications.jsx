import { Link } from 'react-router-dom'
import { useApp } from '../../App.jsx'
import { DEMO } from '../../lib/api.js'
import { isInstalled, isPhone, isSafari, pushSupported } from '../../lib/push.js'
import { useNotifications } from '../../lib/useNotifications.js'
import PageHead from '../../components/Insights.jsx'

const when = (iso) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// One thing you can be told about: a tick box, and its options once it's on.
function Choice({ label, hint, on, onChange, children }) {
  return (
    <div className="n-choice">
      <label className="n-tick"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} /><span><b>{label}</b><small>{hint}</small></span></label>
      {on && children && <div className="n-opts">{children}</div>}
    </div>
  )
}

export default function Notifications() {
  const { notify } = useApp()
  const { data, mine, ready, busy, error, turnOn, remove, test, setPref } = useNotifications(notify)
  const p = data?.prefs
  const can = pushSupported()
  const inBrowser = can && !isInstalled()

  return (
    <div className="page">
      <PageHead id="notifications" title="Notifications" sub="Reminders on this Mac, your phone or any browser, even when Endometer is closed" />
      {error && <div className="error" role="alert">{error}</div>}
      <div className="n-cols">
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

        <section className="card">
          <h2>What to tell you about</h2>
          {p ? (
            <>
              <div className="n-time"><label className="field"><span>Send them each day at</span><input className="input" type="time" required value={p.daily_time} onChange={(e) => e.target.value && setPref({ daily_time: e.target.value })} /></label></div>
              <Choice label="Daily summary" hint="How many things are in your inbox and queues, and what you're waiting on." on={p.summary} onChange={(summary) => setPref({ summary })} />
              <Choice label="Bills coming up" hint="Each bill or subscription, once." on={p.bills} onChange={(bills) => setPref({ bills })}>
                <label className="field"><span>Tell me</span>
                  <select className="input" value={p.bill_days} onChange={(e) => setPref({ bill_days: Number(e.target.value) })}>
                    <option value={0}>On the day</option>
                    <option value={1}>The day before</option>
                    <option value={3}>3 days before</option>
                    <option value={7}>A week before</option>
                  </select>
                </label>
              </Choice>
              <Choice label="Money owed to you" hint="When a payment is expected, so you can check it arrived." on={p.owed} onChange={(owed) => setPref({ owed })} />
              <Choice label="Launches" hint="On the day something is planned to go live." on={p.launches} onChange={(launches) => setPref({ launches })} />
              {'agents' in p && <Choice label="Agents" hint="When one needs you while Endometer is closed. Sent straight away, not at the time above." on={p.agents} onChange={(agents) => setPref({ agents })} />}
              <p className="note">Inbox due notes like "Fri" are plain text, so they can't set off a reminder. Hidden organisations are left out.</p>
            </>
          ) : !error && <p className="muted small">Loading…</p>}
        </section>

        <section className="card">
          <h2>Recent</h2>
          {data?.recent.length ? (
            <ul className="n-list">
              {data.recent.map((n) => (
                <li key={n.id}><Link to={n.url}><b>{n.title}</b>{n.body && <span>{n.body}</span>}<small>{when(n.created_at)}</small></Link></li>
              ))}
            </ul>
          ) : <p className="muted small">Nothing sent yet. The last 30 days show here.</p>}
        </section>
      </div>
    </div>
  )
}
