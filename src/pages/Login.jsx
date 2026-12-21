import { useState } from 'react'
import { api, DEMO } from '../lib/api.js'

export default function Login() {
  const [mode, setMode] = useState('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setError(''); setNotice('')
    try {
      if (mode === 'in') await api.signIn(email, password)
      else {
        const { needsConfirm } = await api.signUp(email, password)
        if (needsConfirm) setNotice('Check your email to confirm your account, then sign in.')
      }
    } catch (err) { setError(err.message) }
    setBusy(false)
  }

  async function magic() {
    if (!email) { setError('Enter your email first.'); return }
    setBusy(true); setError(''); setNotice('')
    try { await api.magicLink(email); setNotice('Sign-in link sent. Check your email.') }
    catch (err) { setError(err.message) }
    setBusy(false)
  }

  return (
    <div className="auth">
      <form className="auth-card" onSubmit={submit}>
        <img className="auth-logo" src="/logo.png" alt="Endometer" />
        <div>
          <h1 className="h2">{mode === 'in' ? 'Sign in' : 'Create your account'}</h1>
          <p className="small muted">Everything personal and business, in one place.</p>
        </div>
        {DEMO && <div className="notice">Demo mode: any email and password will do.</div>}
        <div className="seg" role="tablist">
          <button type="button" role="tab" aria-selected={mode === 'in'} onClick={() => setMode('in')}>Sign in</button>
          <button type="button" role="tab" aria-selected={mode === 'up'} onClick={() => setMode('up')}>Sign up</button>
        </div>
        <label className="field"><span>Email</span>
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field"><span>Password</span>
          <input className="input" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <div className="error">{error}</div>}
        {notice && <div className="notice">{notice}</div>}
        <button className="btn primary block" disabled={busy}>{mode === 'in' ? 'Sign in' : 'Create account'}</button>
        {mode === 'in' && <button type="button" className="btn ghost block" disabled={busy} onClick={magic}>Email me a sign-in link</button>}
      </form>
    </div>
  )
}
