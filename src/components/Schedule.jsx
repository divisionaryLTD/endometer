import { useApp } from '../App.jsx'
import { SAMPLE_SCHEDULE } from '../lib/constants.js'
import { useNow } from '../lib/useCountdown.js'
import { clock, countdown, isPast, occurrences } from '../lib/events.js'
import { OrgDot } from './OrgTile.jsx'

// The Schedule panel's first tab: today's events. Until there's anything in the calendar it shows a sample day.
export default function Schedule({ events, counting }) {
  const { orgById } = useApp()
  const { day: now, time: at } = useNow()
  if (events.rows?.length) {
    const list = occurrences(events.rows, now, now).sort((a, b) => (a.event.start_time || '').localeCompare(b.event.start_time || ''))
    return (
      <section className="card" aria-label="Today's events">
        <div className="sched">
          {list.map((x) => {
            const { key, event: e, from, to, missed } = x
            const on = !missed && e.start_time && from === to && e.start_time.slice(0, 5) <= at && e.end_time && at < e.end_time.slice(0, 5)
            const count = counting && countdown(x, now, at)
            return <div key={key} className={missed ? 'missed' : on ? 'now' : isPast(x, now, at) ? 'past' : ''}><span>{e.start_time && from === now ? clock(e.start_time) : 'All day'}</span><b>{e.title}</b>{count && <i className={`count${count.now ? ' on' : ''}`}>{count.long}</i>}<small>{missed && 'Didn\'t happen · '}<OrgDot org={orgById(e.org_id)} />{orgById(e.org_id)?.name}</small></div>
          })}
        </div>
        {!list.length && <p className="empty">Nothing in your calendar today.</p>}
      </section>
    )
  }
  return (
    <section className="card" aria-label="Sample day">
      <div className="sched">
        {SAMPLE_SCHEDULE.map(([t, w], k) => {
          const h = +t.slice(0, 2), next = SAMPLE_SCHEDULE[k + 1] ? +SAMPLE_SCHEDULE[k + 1][0].slice(0, 2) : 24, hr = new Date().getHours()
          return <div key={t} className={hr >= h && hr < next ? 'now' : ''}><span>{t}</span>{w}</div>
        })}
      </div>
      <p className="note">Sample day. Add events in the Calendar tab and today's show here instead.</p>
    </section>
  )
}
