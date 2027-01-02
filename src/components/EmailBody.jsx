import { useEffect, useMemo, useRef, useState } from 'react'
import DOMPurify from 'dompurify'

// Anyone can send you an email, so it's shown in a sealed box: no scripts, no forms, and nothing loaded from outside until you ask.
// Pictures from outside tell the sender you've opened it, which is why they wait.
export default function EmailBody({ html, title }) {
  const [pictures, setPictures] = useState(false)
  const [height, setHeight] = useState(160)
  const frame = useRef(null)
  const clean = useMemo(() => DOMPurify.sanitize(html, { WHOLE_DOCUMENT: false, FORCE_BODY: true, FORBID_TAGS: ['form', 'input', 'button', 'textarea', 'select', 'iframe', 'object', 'embed', 'base', 'meta', 'link', 'audio', 'video', 'svg', 'math'], FORBID_ATTR: ['srcset', 'ping'] }), [html])
  const outside = /(?:src|background)\s*=\s*["']?\s*(?:https?:)?\/\/|url\(\s*["']?(?:https?:)?\/\//i.test(clean)
  const page = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:${pictures ? ' https:' : ''}"><meta name="referrer" content="no-referrer"><base target="_blank"><style>html{overflow-y:hidden}body{margin:0;padding:2px;color:#111;background:#fff;font:15px/1.55 Inter,system-ui,sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%}pre{white-space:pre-wrap}</style></head><body>${clean}</body></html>`

  useEffect(() => {
    const el = frame.current
    let watch = null
    const fit = () => { const b = el.contentDocument?.body; if (b) setHeight(Math.min(20000, Math.max(60, Math.ceil(Math.max(b.scrollHeight, b.getBoundingClientRect().height)) + 20))) }
    const load = () => { watch?.disconnect(); fit(); const b = el.contentDocument?.body; if (b) { watch = new ResizeObserver(fit); watch.observe(b) } }
    el.addEventListener('load', load); load()
    return () => { el.removeEventListener('load', load); watch?.disconnect() }
  }, [page])
  return (
    <>
      {outside && !pictures && <p className="ml-pics">Pictures are hidden, as they can tell the sender you've opened this. <button type="button" className="btn ghost sm" onClick={() => setPictures(true)}>Show pictures</button></p>}
      <iframe ref={frame} className="ml-body" title={title} sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={page} style={{ height }} />
    </>
  )
}
