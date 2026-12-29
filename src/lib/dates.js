// Dates are kept as 'YYYY-MM-DD' in your own time zone.
export const REPEATS = [{ id: 'once', label: 'One-off' }, { id: 'weekly', label: 'Weekly' }, { id: 'monthly', label: 'Monthly' }]
const iso = (d) => { const z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}` }
export const today = () => iso(new Date())
export const timeNow = () => new Date().toTimeString().slice(0, 5) // '13:05'
export const dayOf = (stamp) => iso(new Date(stamp)) // the day a timestamp fell on, where you are
export const shiftDay = (s, n) => { const d = new Date(`${s}T12:00`); d.setDate(d.getDate() + n); return iso(d) }
export const weekday = (s) => new Date(`${s}T12:00`).getDay() || 7 // Monday = 1
export const weekStart = (s) => shiftDay(s, 1 - weekday(s))
export const monthStart = (s) => `${s.slice(0, 7)}-01`
export const monthEnd = (s) => iso(new Date(+s.slice(0, 4), +s.slice(5, 7), 0, 12))
export const plusDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d) }
// Yearly is for money only: Launch doesn't use it.
export const MONEY_REPEATS = [...REPEATS, { id: 'yearly', label: 'Yearly' }]
export const nextDate = (from, repeat) => {
  const d = new Date(`${from || today()}T12:00`)
  if (repeat === 'weekly') d.setDate(d.getDate() + 7)
  else {
    // Monthly or yearly. Keep to the end of shorter months: 31 Jan goes to 28 Feb, not 3 Mar.
    const day = d.getDate()
    d.setDate(1); d.setMonth(d.getMonth() + (repeat === 'yearly' ? 12 : 1))
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
  }
  return iso(d)
}
// The year is only shown for dates more than about six months away, where it could be mistaken.
export const fmtDate = (s) => {
  if (!s) return 'No date'
  const d = new Date(`${s}T12:00`), far = Math.abs(d - new Date()) > 183 * 864e5
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(far ? { year: 'numeric' } : {}) })
}
