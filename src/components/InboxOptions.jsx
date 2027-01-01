import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { CHAT_PLACES, useInboxPrefs } from '../lib/inboxPrefs.js'

// The inbox's choices. In More → Settings, and from the Settings button in the inbox.
export default function InboxOptions() {
  const prefs = useInboxPrefs()
  return (
    <>
      <div role="group" aria-labelledby="io-view"><h3 className="io-h" id="io-view">View</h3>
        <div className="seg">
          <button type="button" aria-pressed={prefs.view === 'tabs'} onClick={() => prefs.set({ view: 'tabs' })}>Tabs</button>
          <button type="button" aria-pressed={prefs.view === 'side'} onClick={() => prefs.set({ view: 'side' })}>Side by side</button>
        </div>
      </div>
      <div role="group" aria-labelledby="io-chat"><h3 className="io-h" id="io-chat">Where a chat opens</h3>
        <div className="ag-levels">
          {CHAT_PLACES.map((p) => (
            <button key={p.id} type="button" className="ag-lv io-place" aria-pressed={prefs.chats === p.id} onClick={() => prefs.set({ chats: p.id })}>
              <span className={`io-pic at-${p.id}`} aria-hidden="true"><i /><i /><i /></span><span><b>{p.label}</b><small>{p.text}</small></span>
            </button>
          ))}
        </div>
      </div>
      <p className="note" style={{ margin: 0 }}>Saved on this device. On a phone, a chat always fills the screen.</p>
    </>
  )
}

export function InboxSettings({ onClose }) {
  const box = useRef(null)
  useEffect(() => {
    const before = document.activeElement, key = (e) => e.key === 'Escape' && onClose()
    box.current?.focus()
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('keydown', key); before?.focus?.({ preventScroll: true }) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal io" role="dialog" aria-modal="true" aria-labelledby="io-title" ref={box} tabIndex={-1}>
        <div className="row between"><h2 id="io-title">Inbox settings</h2><button type="button" className="x" aria-label="Close" onClick={onClose}>×</button></div>
        <InboxOptions />
        <div><Link className="btn ghost" to="/more/settings">All settings</Link></div>
      </div>
    </div>
  )
}
