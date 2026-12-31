import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { today } from '../lib/dates.js'
import { pounds } from '../lib/money.js'
import { recurring, tile } from '../lib/recurring.js'
import { useKept } from '../lib/useKept.js'
import { IconLeft, IconRight } from './Icons.jsx'
import { OrgDot } from './OrgTile.jsx'

const NAMES = Array.from({ length: 12 }, (_, i) => new Date(2026, i, 1).toLocaleDateString('en-GB', { month: 'short' }).slice(0, 3))
const short = (n) => (n >= 100 || Number.isInteger(n) ? `£${Math.round(n).toLocaleString('en-GB')}` : pounds(n)) // tiles are small
const nth = (d) => `${d}${d > 10 && d < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][d % 10] || 'th'}`
const PAID = ['paid', 'changed']
const SAY = {
  paid: (c) => `paid ${pounds(c.sum)}${c.times > 1 ? ` in ${c.times} payments` : ''}`,
  changed: (c) => `paid ${pounds(c.sum)}, changed from ${pounds(c.was)}`,
  due: (c) => `${pounds(c.sum)} not paid yet`,
  missed: () => 'expected, not seen',
  none: (c) => (c.near ? 'paid just before or after' : 'nothing expected'),
}
const KEY = [['good', 'Paid', 'usual amount'], ['okay', 'Changed', '10% or more up or down'], ['off', 'Missed', 'expected, not seen'], ['sb-due', 'Due', 'not paid yet this month']]

// The subscriptions and bills in your payments, and which of them you've chosen to see.
export function useSubscriptions(list) {
  const { notify } = useApp()
  const [from, setFrom] = useState(null)
  const [picks, setPicks] = useState(null) // the ones you've shown or hidden yourself
  const latest = useRef({}) // so quick taps don't undo each other

  useEffect(() => {
    let on = true
    api.listPaidFrom().then((x) => on && setFrom(x)).catch((e) => { if (on) { setFrom({ accounts: [], of: {} }); notify(e.message) } })
    api.getSubRows().then((x) => { if (on) { latest.current = x || {}; setPicks(x || {}) } }).catch(() => { if (on) { setPicks({}); notify('Couldn\'t load which rows you\'ve hidden') } })
    return () => { on = false }
  }, [notify])

  const found = useMemo(() => (list.rows && from ? recurring(list.rows, from.of) : []), [list.rows, from])
  const isOn = (x) => picks?.[x.code] ?? x.bill
  const shown = found.filter(isOn)
  const paidIn = (month) => shown.reduce((n, x) => { const c = tile(x, month); return n + (PAID.includes(c.state) ? c.sum : 0) }, 0)

  const choose = useCallback(async (rows, on) => {
    const was = latest.current, next = { ...was }
    for (const x of rows) { if (on === x.bill) delete next[x.code]; else next[x.code] = on } // only what differs is saved
    latest.current = next; setPicks(next)
    try { await api.saveSubRows(next) } catch (e) { if (latest.current === next) { latest.current = was; setPicks(was) } notify(e.message) }
  }, [notify])

  return { ready: !!(list.rows && from && picks), found, from, isOn, choose, shown, paidIn }
}

// Money → Subscriptions: a row for each one, with a tile a month.
export default function Subscriptions({ subs }) {
  const { orgById } = useApp()
  const { ready, found, from, isOn, choose } = subs
  const thisYear = +today().slice(0, 4)
  const [year, setYear] = useKept('subs-year', thisYear)
  const firstYear = Math.min(thisYear, ...found.flatMap((x) => (x.list[0] ? [+x.list[0].day.slice(0, 4)] : [])))
  const [account, setAccount] = useKept('subs-account', '')
  const scroller = useRef(null)
  // Only accounts something is paid from. Two with the same name are numbered.
  const accounts = useMemo(() => {
    const used = (from?.accounts || []).filter((a) => found.some((x) => x.account === a.id))
    return used.map((a, i) => { const n = used.slice(0, i).filter((b) => b.name === a.name).length; return { ...a, name: n ? `${a.name} (${n + 1})` : a.name } })
  }, [from, found])
  const at = accounts.some((a) => a.id === account) ? account : ''
  const scope = found.filter((x) => !at || x.account === at)
  const shown = scope.filter(isOn)
  const months = NAMES.map((_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
  const table = shown.map((x) => ({ x, cells: months.map((m) => tile(x, m)) }))
  const total = (i) => table.reduce((n, { cells }) => n + (PAID.includes(cells[i].state) ? cells[i].sum : 0), 0)

  // On a narrow screen, start at the latest months rather than January.
  useEffect(() => {
    const el = scroller.current
    if (el && year === thisYear) el.scrollLeft = (el.scrollWidth - el.clientWidth) * ((+today().slice(5, 7) - 1) / 11)
  }, [ready, year, thisYear])

  if (!ready) return <div className="card"><p className="empty">Loading…</p></div>
  if (!found.length) return <div className="card"><p className="empty">None found yet. Anything paid three or more times on a steady pattern shows here, and anything you add to Money as a subscription.</p></div>
  const accountName = (x) => accounts.find((a) => a.id === x.account)?.name

  return (
    <>
      <section className="card sb-subs">
        <div className="sb-bar">
          <h2>Subscriptions and bills</h2>
          {accounts.length > 1 && <div className="chips" role="group" aria-label="Account">{[{ id: '', name: 'All' }, ...accounts].map((a) => <button key={a.id} type="button" aria-pressed={a.id === at} onClick={() => setAccount(a.id)}>{a.name}</button>)}</div>}
          <div className="sb-right">
            <div className="pager">
              <button type="button" className="arr" aria-label="Previous year" disabled={year <= firstYear} onClick={() => setYear(year - 1)}><IconLeft /></button>
              <b aria-live="polite">{year}</b>
              <button type="button" className="arr" aria-label="Next year" disabled={year >= thisYear} onClick={() => setYear(year + 1)}><IconRight /></button>
            </div>
            <RowPicker scope={scope} isOn={isOn} choose={choose} accountName={accountName} count={`${shown.length} of ${scope.length} shown`} />
          </div>
        </div>
        {!shown.length ? <p className="empty">Every row is hidden. Use the button above to choose what shows here.</p> : (
          <div className="sb-scroll" ref={scroller} tabIndex={0} role="region" aria-label={`Subscriptions and bills in ${year}`}>
            <table>
              <thead><tr><th scope="col"><span className="sr">Name</span></th>{months.map((m, i) => <th key={m} scope="col"><span className="sr">{NAMES[i]}</span></th>)}</tr></thead>
              <tbody>{table.map(({ x, cells }) => (
                <tr key={x.key}>
                  <th scope="row"><b title={x.name}>{x.name}</b><small><OrgDot org={orgById(x.org_id)} /><span>{x.often}{x.ended ? `, last paid ${new Date(`${x.list.at(-1).day}T12:00`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}` : x.step === 1 && x.often === 'Monthly' && x.day ? `, around the ${nth(x.day)}` : ''}</span></small></th>
                  {cells.map((c, i) => {
                    const words = SAY[c.state](c)
                    return <td key={i}><div className={`sb-tile ${c.state}`} title={`${NAMES[i]} ${year}: ${words}`}><span className="sr">{words}</span><i aria-hidden="true">{NAMES[i]}</i><b aria-hidden="true">{c.state === 'none' ? '·' : c.state === 'missed' ? '✕' : short(c.sum)}</b></div></td>
                  })}
                </tr>
              ))}</tbody>
              <tfoot><tr><th scope="row"><b>Total paid</b><small>Rows shown</small></th>{months.map((m, i) => <td key={m}>{m > today().slice(0, 7) ? '' : short(Math.round(total(i)))}</td>)}</tr></tfoot>
            </table>
          </div>
        )}
      </section>
      <div className="p-legend">{KEY.map(([look, name, rule]) => <span key={name}><i className={`p-key ${look}`} aria-hidden="true" /><b>{name}</b> {rule}</span>)}</div>
    </>
  )
}

// The button that says how many rows are showing, and the list to choose from.
function RowPicker({ scope, isOn, choose, accountName, count }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const box = useRef(null), button = useRef(null)
  useEffect(() => {
    if (!open) return
    box.current?.querySelector('.sb-pop')?.scrollIntoView({ block: 'nearest' })
    const away = (e) => { if (!box.current?.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus() } }
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  const match = scope.filter((x) => x.name.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <div className="sb-picker" ref={box}>
      <button ref={button} type="button" className="btn ghost sb-count" aria-expanded={open} aria-haspopup="dialog" onClick={() => { setOpen(!open); setQ('') }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
        {count}
      </button>
      {open && (
        <div className="sb-pop" role="dialog" aria-label="Choose which rows show">
          <div className="sb-pop-top">
            <b>Choose which rows show</b>
            <p>Paid three or more times on a steady pattern. Card payments and transfers start hidden.</p>
            <input className="input" type="search" aria-label="Search" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="row between"><span className="small" aria-live="polite">{count}</span>
              <span className="row"><button type="button" className="btn ghost sm" onClick={() => choose(match, true)}>Show all</button><button type="button" className="btn ghost sm" onClick={() => choose(match, false)}>Hide all</button></span></div>
          </div>
          <div className="sb-pop-list">
            {match.map((x) => (
              <label key={x.key}><input type="checkbox" checked={isOn(x)} onChange={(e) => choose([x], e.target.checked)} />
                <span><b>{x.name}</b><small>{[accountName(x), x.often, x.list.length ? `seen ${x.list.length} ${x.list.length === 1 ? 'time' : 'times'}` : 'not paid yet', x.ended && 'stopped'].filter(Boolean).join(' · ')}</small></span>
                <span className="m-amount">{pounds(x.amount)}</span></label>
            ))}
            {!match.length && <p className="empty">Nothing matches.</p>}
          </div>
          <div className="sb-pop-end"><button type="button" className="btn primary block" onClick={() => { setOpen(false); button.current?.focus() }}>Done</button></div>
        </div>
      )}
    </div>
  )
}
