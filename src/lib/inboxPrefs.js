import { useEffect, useState } from 'react'

// How the inbox looks on this device: its view, and where a chat opens. Changed from the inbox or More → Settings.
export const CHAT_PLACES = [
  { id: 'place', label: 'In place of the list', text: 'The chat fills the inbox, with a button to go back' },
  { id: 'side', label: 'At the side', text: 'The list stays on the left' },
  { id: 'dialog', label: 'In a centred dialog', text: 'The chat opens over the page' },
]
const KEYS = { view: ['endometer-inbox-view', ['tabs', 'side']], chats: ['endometer-chat-place', CHAT_PLACES.map((p) => p.id)], engine: ['endometer-chat-engine', ['own', 'claude', 'app']] }
const CHANGED = 'endometer-inbox-prefs'
const memory = {} // for when the browser won't store anything
function read(k) {
  const [key, allowed] = KEYS[k]
  let v = memory[k]
  try { v = localStorage.getItem(key) || v } catch { /* storage off */ }
  return allowed.includes(v) ? v : allowed[0]
}
const all = () => ({ view: read('view'), chats: read('chats'), engine: read('engine') })

// { view, chats, engine, set(patch) }. engine is the beta switch: new chats in Endometer ('own'), in a Claude window ('claude') or in the Claude app ('app'). Everywhere it's used stays in step.
export function useInboxPrefs() {
  const [prefs, setPrefs] = useState(all)
  useEffect(() => { const go = () => setPrefs(all()); addEventListener(CHANGED, go); return () => removeEventListener(CHANGED, go) }, [])
  const set = (patch) => {
    for (const [k, v] of Object.entries(patch)) { memory[k] = v; try { localStorage.setItem(KEYS[k][0], v) } catch { /* storage off */ } }
    dispatchEvent(new Event(CHANGED))
  }
  return { ...prefs, set }
}
