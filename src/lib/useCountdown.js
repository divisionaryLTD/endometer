import { useEffect, useState } from 'react'
import { timeNow, today } from './dates.js'

const KEY = 'endometer-countdown'

// Whether events show a countdown. On until it's switched off, and remembered on this device.
export function useCountdownSetting() {
  const [on, setOn] = useState(() => { try { return localStorage.getItem(KEY) !== 'off' } catch { return true } })
  const set = (v) => { setOn(v); try { localStorage.setItem(KEY, v ? 'on' : 'off') } catch { /* storage off */ } }
  return [on, set]
}

// The day and time now, moving on by itself each minute.
export function useNow() {
  const [now, setNow] = useState(() => ({ day: today(), time: timeNow() }))
  useEffect(() => {
    const tick = () => setNow((n) => { const day = today(), time = timeNow(); return n.day === day && n.time === time ? n : { day, time } })
    const t = setInterval(tick, 5000)
    document.addEventListener('visibilitychange', tick) // straight away on coming back to the app
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick) }
  }, [])
  return now
}
