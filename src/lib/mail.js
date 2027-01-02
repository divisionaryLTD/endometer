import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { useApp } from '../App.jsx'
import { knownFrom } from './mailSort.js'

// Kept while the app's open, so coming back to Comms doesn't ask Microsoft for it all again.
let seen = null, past = null, pastAt = 0
export const forgetMail = () => { seen = null; past = null; pastAt = 0 }

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const random = () => b64(crypto.getRandomValues(new Uint8Array(48)))

// Off to Microsoft to sign in. What's kept here proves it's the same person who comes back.
export async function connectMail() {
  const state = random(), verifier = random()
  const challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  const { url } = await api.mail({ do: 'connect', state, challenge })
  sessionStorage.setItem('em-mail', JSON.stringify({ state, verifier }))
  location.assign(url)
}
// Back again, with ?code= or ?error= in the address.
export async function finishMail(params) {
  let mine = null
  try { mine = JSON.parse(sessionStorage.getItem('em-mail')); sessionStorage.removeItem('em-mail') } catch { /* storage off */ }
  if (params.get('error')) throw new Error(/access_denied|consent_required/.test(params.get('error')) ? 'Microsoft said no, or you pressed Cancel. Nothing was connected.' : 'Microsoft couldn\'t finish the sign-in. Try again.')
  if (!mine || params.get('state') !== mine.state) throw new Error('That sign-in didn\'t start in this window. Press Connect to try again.')
  return api.mail({ do: 'finish', code: params.get('code'), verifier: mine.verifier })
}

// The mailbox you've connected, and what's needed if there isn't one. `history` is who wrote when over the last 8 weeks.
export function useMail() {
  const { notify } = useApp()
  const [setup, setSetup] = useState(seen) // null = still asking, false = couldn't
  const [history, setHistory] = useState(past)
  const [quiet, setQuiet] = useState({})
  const [trouble, setTrouble] = useState('') // why the history couldn't be read
  const going = useRef(false)

  const look = useCallback(async () => { try { seen = await api.mailSetup(); setSetup(seen) } catch { setSetup((s) => s || false) } }, [])
  useEffect(() => { look() }, [look])
  const account = setup?.account || null
  const refresh = useCallback(async (force) => {
    if (going.current || (!force && past && Date.now() - pastAt < 5 * 60000)) return
    going.current = true
    try { const [h, q] = await Promise.all([api.mail({ do: 'history', days: 56 }), api.listQuiet()]); past = h; pastAt = Date.now(); setHistory(h); setQuiet(q); setTrouble('') } catch (e) { setTrouble(e.message) }
    going.current = false
  }, [])
  useEffect(() => { if (account) { refresh(); api.listQuiet().then(setQuiet).catch(() => {}) } }, [!!account, refresh]) // eslint-disable-line react-hooks/exhaustive-deps

  return {
    account, setup, look, history, quiet, trouble, refresh, known: knownFrom(history),
    blocked: setup === null ? 'wait' : !setup ? 'offline' : !setup.allowed ? 'email' : !setup.sql ? 'sql' : !setup.ready ? 'keys' : account ? '' : 'connect',
    async disconnect() { try { await api.forgetMailbox(); forgetMail(); setHistory(null); await look(); notify('Mailbox disconnected') } catch (e) { notify(e.message) } },
    async hush(w) {
      const put = (on) => { setQuiet((q) => ({ ...q, [w.thread]: on ? new Date().toISOString() : undefined })); api.setQuiet(w.thread, on).catch((e) => notify(e.message)) }
      put(true); notify('Stopped waiting', () => put(false))
    },
  }
}

export const toData = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('Couldn\'t read that file.')); r.readAsDataURL(blob) })
