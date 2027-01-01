import { useEffect, useRef, useState } from 'react'

// Swaps a row's chat in Claude for a new one, for when the old one can't be opened. It asks for the message again, as the row only keeps the start of it.
export default function NewClaudeChat({ row, said, onStart, onClose }) {
  const [message, setMessage] = useState(said)
  const box = useRef(null)
  useEffect(() => { box.current?.focus({ preventScroll: true }) }, [])
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <form className="modal" style={{ maxWidth: 520 }} role="dialog" aria-modal="true" aria-labelledby="new-chat-title" onSubmit={(e) => { e.preventDefault(); onClose(); onStart(message.trim()) }}>
        <h2 id="new-chat-title">Start a new chat in Claude</h2>
        <p className="note" style={{ margin: 0 }}>“{row.title}” will open the new chat once it's started. The old one isn't deleted, but what was said in it doesn't carry over.</p>
        <label className="field"><span>Message to Claude</span>
          <textarea ref={box} className="input" rows={4} maxLength={10000} value={message} onChange={(e) => setMessage(e.target.value)} /></label>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary">Start in Claude</button>
        </div>
      </form>
    </div>
  )
}
