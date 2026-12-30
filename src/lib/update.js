import { useEffect, useState } from 'react'

// Notices when a newer version of Endometer has gone live. Each build gives its files new names, so if the names in the live page
// aren't the ones this window loaded, there's something newer. Nothing reloads until you say so.
const names = (doc) => [...doc.querySelectorAll('script[src*="/assets/"], link[href*="/assets/"]')].map((x) => x.getAttribute('src') || x.getAttribute('href')).sort().join()
const mine = names(document) // empty while developing, when files have no build names

export function useUpdate(on) {
  const [found, setFound] = useState(null) // { version, at }
  useEffect(() => {
    if (!on || !mine) return
    let off = false
    const look = async () => {
      if (document.hidden) return
      try {
        const r = await fetch('/', { cache: 'no-store' })
        const live = r.ok ? names(new DOMParser().parseFromString(await r.text(), 'text/html')) : ''
        if (off || !live) return // a sign-in page or an error, not Endometer
        setFound((f) => (live === mine ? null : f?.version === live ? f : { version: live, at: new Date().toISOString() }))
      } catch { /* no connection: try again next time */ }
    }
    look()
    const t = setInterval(look, 60000)
    document.addEventListener('visibilitychange', look)
    return () => { off = true; clearInterval(t); document.removeEventListener('visibilitychange', look) }
  }, [on])
  return found
}
