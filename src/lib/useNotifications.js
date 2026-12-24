import { useCallback, useEffect, useRef, useState } from 'react'
import { api, DEMO } from './api.js'
import { currentSubscription, deviceLabel, pushSupported, startWorker, subscribe } from './push.js'

// Everything behind More → Notifications: your choices, your devices, and whether this device is on.
export function useNotifications(notify) {
  const [data, setData] = useState(null) // { prefs, devices, recent }
  const [endpoint, setEndpoint] = useState(null) // this device's address, once it's on
  const [ready, setReady] = useState(false) // true when Turn on can be pressed
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const kit = useRef({}) // the worker and signing key, fetched before the click
  const alive = useRef(true)
  const saving = useRef(Promise.resolve())

  const load = useCallback(async () => { const d = await api.getNotify(); if (alive.current) setData(d); return d }, [])
  useEffect(() => {
    alive.current = true
    ;(async () => {
      try {
        await load()
        if (DEMO || !pushSupported()) return
        const [reg, key, sub] = await Promise.all([startWorker(), api.pushKey(), currentSubscription()])
        kit.current = { reg, key }
        if (alive.current) { setEndpoint(sub?.endpoint || null); setReady(true) }
      } catch (e) { if (alive.current) setError(e.message) }
    })()
    return () => { alive.current = false }
  }, [load])

  // On means this device has a subscription and it's saved to your account.
  const mine = data?.devices.find((d) => d.endpoint === endpoint) || null

  async function run(name, fn) {
    setBusy(name); setError('')
    try { await fn() } catch (e) { setError(e.message) }
    setBusy('')
  }
  const turnOn = () => {
    const asked = subscribe(kit.current.reg, kit.current.key) // first, while it still counts as your click
    return run('on', async () => {
      let sub
      try { sub = await asked } catch (e) {
        if (Notification.permission === 'denied') throw new Error('Notifications are blocked for this app. On a Mac, open System Settings → Notifications, choose the app (or Safari\'s Settings → Websites → Notifications), allow them, then try again.')
        throw new Error(e.name === 'NotAllowedError' ? 'Permission wasn\'t given. Press Turn on and choose Allow.' : `This device couldn't turn notifications on: ${e.message}`)
      }
      await api.addDevice(sub, deviceLabel())
      setEndpoint(sub.endpoint)
      await load(); notify('Notifications are on')
    })
  }
  const remove = (d) => run('off', async () => {
    await api.removeDevice(d.id)
    if (d.endpoint === endpoint) { await (await currentSubscription())?.unsubscribe(); setEndpoint(null) }
    await load(); notify(`${d.label} turned off`)
  })
  // Sends a real one, then watches for the push service's answer so a problem is explained rather than silent.
  const test = () => run('test', async () => {
    const before = mine?.last_at
    await api.testNotify()
    for (let i = 0; i < 12 && alive.current; i++) {
      await new Promise((ok) => setTimeout(ok, 1500))
      const d = (await api.listDevices()).find((x) => x.id === mine.id)
      if (!d) { await load(); throw new Error('This device\'s sign-up had expired, so it\'s been removed. Press Turn on again.') }
      if (d.last_at !== before) {
        await load()
        if (d.last_status >= 200 && d.last_status < 300) { notify('Test sent. It should appear at the top right.'); return }
        throw new Error(`The push service turned the test down (code ${d.last_status}). Turn notifications off and on again on this device, then retry.`)
      }
    }
    if (alive.current) throw new Error('The test was asked for, but nothing was sent. Check the latest version is live in Vercel, and that api/push.js is in the GitHub repo.')
  })
  // Choices save as you make them, one after another so the last one always wins.
  const setPref = (patch) => {
    const prefs = { ...data.prefs, ...patch }
    setData({ ...data, prefs }); setError('')
    saving.current = saving.current.then(() => api.saveNotifyPrefs(prefs)).catch((e) => { if (alive.current) { setError(`That wasn't saved: ${e.message}`); load().catch(() => {}) } })
  }
  return { data, mine, ready, busy, error, turnOn, remove, test, setPref }
}
