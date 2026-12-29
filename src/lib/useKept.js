import { useCallback, useState } from 'react'

// Switching organisation starts the page afresh so nothing from the last one lingers. This is useState for where you are
// on the page (the open tab, month or filter), which stays put. Going to another page clears it: see App.jsx.
const kept = new Map()
export const clearKept = () => kept.clear()

export function useKept(key, initial) {
  const [value, setValue] = useState(kept.has(key) ? () => kept.get(key) : initial)
  const set = useCallback((v) => { kept.set(key, v); setValue(v) }, [key])
  return [value, set]
}
