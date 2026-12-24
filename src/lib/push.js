// The browser's side of notifications: what this device can do, and turning them on or off here.
// Saving devices and choices is in api.js. Showing them is in public/sw.js.

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
export const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
export const isPhone = () => /iPhone|iPad|Android/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
export const isSafari = () => /Safari\//.test(navigator.userAgent) && !/Chrome|Chromium|Edg|Firefox|CriOS|FxiOS/.test(navigator.userAgent)
export const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/London'

export function deviceLabel() {
  const ua = navigator.userAgent
  const on = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'computer'
  if (isInstalled()) return on === 'Mac' && !/Chrome|Edg/.test(ua) ? 'Dock app on Mac' : `App on ${on}`
  const browser = /Edg/.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Browser'
  return `${browser} on ${on}`
}

const toB64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

// A new signing pair. Only made once, by the first device to open the Notifications page.
export async function makeKeys() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const [pub, priv] = await Promise.all([crypto.subtle.exportKey('raw', pair.publicKey), crypto.subtle.exportKey('jwk', pair.privateKey)])
  return { publicKey: toB64url(pub), privateKey: priv.d }
}

export async function startWorker() {
  await navigator.serviceWorker.register('/sw.js')
  return navigator.serviceWorker.ready
}
export async function currentSubscription() {
  if (!pushSupported()) return null
  const reg = await navigator.serviceWorker.getRegistration('/')
  return (await reg?.pushManager.getSubscription()) || null
}
// Safari only shows its permission box if this is called straight from the click, so get the worker and key ready first.
export function subscribe(reg, publicKey) {
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64url(publicKey) })
}
