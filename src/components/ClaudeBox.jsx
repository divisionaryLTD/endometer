import { useState } from 'react'
import { sendToClaude } from '../lib/claudeChats.js'

const when = (d) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// On a feature request: the chats already started from it, and a box to start another.
export default function ClaudeBox({ request, ready, chats, onSent }) {
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function send(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try {
      const { chat, saved } = await sendToClaude(request.id, message.trim())
      setMessage(''); setOpen(false); onSent(chat)
      if (!saved) setError('The chat started, but its link couldn\'t be saved. Open it now, or find it later at claude.ai/code.')
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  return (
    <div className="stack" style={{ gap: 8, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
      {chats.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          <span className="caption">Chats with Claude</span>
          {chats.map((c) => (
            <a key={c.id} className="small" href={c.url} target="_blank" rel="noreferrer" aria-label={`Open chat from ${when(c.created_at)} in a new tab`}
              style={{ display: 'flex', gap: 8, minHeight: 28, alignItems: 'center' }}>
              <span style={{ flex: 'none' }}>{when(c.created_at)}</span>
              <span className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.message || 'Build this request'}</span>
              <span aria-hidden="true" style={{ marginLeft: 'auto', flex: 'none' }}>Open ↗</span>
            </a>
          ))}
        </div>
      )}
      {error && <div className="error" role="alert">{error}</div>}
      {!open ? <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(true)}>{chats.length ? 'Start another chat' : 'Send to Claude'}</button>
        : !ready ? <p className="small muted" style={{ margin: 0 }}>Not set up yet. Follow docs/claude-chats.md in the Endometer repo, then redeploy and reload this page.</p> : (
          <form className="stack" style={{ gap: 8 }} onSubmit={send}>
            <label className="field"><span>Message to Claude (optional)</span>
              <textarea className="input" autoFocus maxLength={5000} disabled={busy} placeholder="Anything to add? Claude also gets the request and its details."
                value={message} onChange={(e) => setMessage(e.target.value)} /></label>
            <div className="row wrap between">
              <span className="small muted">Starts a new Claude Code chat, using your Claude plan.</span>
              <span className="row" style={{ gap: 4, marginLeft: 'auto' }}>
                <button type="button" className="btn ghost sm" disabled={busy} onClick={() => { setOpen(false); setError('') }}>Cancel</button>
                <button className="btn primary sm" disabled={busy}>{busy ? 'Starting…' : 'Send'}</button>
              </span>
            </div>
          </form>
        )}
    </div>
  )
}
