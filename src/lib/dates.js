// Dates are kept as 'YYYY-MM-DD' in your own time zone.
export const REPEATS = [{ id: 'once', label: 'One-off' }, { id: 'weekly', label: 'Weekly' }, { id: 'monthly', label: 'Monthly' }]
const iso = (d) => { const z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}` }
export const today = () => iso(new Date())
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
