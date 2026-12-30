import { useEffect, useState } from 'react'
import { api } from './api.js'

// Each time your inbox was cleared. The database notes it, so it counts from any device: see the inbox zero SQL.
// Looks again shortly after the inbox changes, once the change has been saved.
export function useZeros(inboxRows) {
  const [zeros, setZeros] = useState([])
  useEffect(() => {
    if (!inboxRows) return
    let off = false
    const look = () => api.listZeros().then((l) => { if (!off) setZeros(l) }).catch(() => { /* no connection: try again next time */ })
    look()
    const t = setTimeout(look, 1500)
    return () => { off = true; clearTimeout(t) }
  }, [inboxRows])
  return zeros
}
