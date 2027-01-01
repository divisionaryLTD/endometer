import { useEffect, useRef, useState } from 'react'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { ACCEPT, MAX_FILES, readyFile } from '../lib/chatFiles.js'
import { IconClip, SectionIcons } from './Icons.jsx'

// Files waiting to be sent: { files, add, remove, clear, busy, paste, drop }.
export function useFiles() {
  const { notify } = useApp()
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  async function add(list) {
    const room = MAX_FILES - files.length, some = [...list]
    if (!some.length) return
    if (some.length > room) notify(`You can attach up to ${MAX_FILES} files at a time.`)
    setBusy(true)
    for (const f of some.slice(0, room)) try { const r = await readyFile(f); setFiles((l) => [...l, r]) } catch (e) { notify(e.message) }
    setBusy(false)
  }
  return {
    files, busy, add, remove: (id) => setFiles((l) => l.filter((f) => f.id !== id)), clear: () => setFiles([]), put: setFiles,
    paste: (e) => { const l = [...e.clipboardData.files]; if (l.length) { e.preventDefault(); add(l) } },
    drop: { onDragOver: (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.stopPropagation() } }, onDrop: (e) => { if (e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); add(e.dataTransfer.files) } } },
  }
}

// `pictures` is for texts, which can't carry anything else.
export function AttachButton({ files, disabled, pictures }) {
  const pick = useRef(null)
  return <>
    <button type="button" className="btn ghost chat-clip" aria-label={pictures ? 'Add a photo' : 'Attach files'} title={pictures ? 'Add a photo' : 'Attach pictures, PDFs or text files'} disabled={disabled || files.busy} onClick={() => pick.current.click()}><IconClip /></button>
    <input ref={pick} type="file" multiple hidden accept={pictures ? 'image/*' : ACCEPT} aria-label="Files to attach" onChange={(e) => { files.add(e.target.files); e.target.value = '' }} />
  </>
}

// Chips for files about to be sent.
export function Waiting({ files }) {
  if (!files.files.length && !files.busy) return null
  return <div className="chat-files">{files.files.map((f) => <span key={f.id} className="chat-file"><Thumb file={f} /><span>{f.name}</span><button type="button" className="x" aria-label={`Take off ${f.name}`} onClick={() => files.remove(f.id)}>×</button></span>)}{files.busy && <span className="chat-file"><span>Getting it ready…</span></span>}</div>
}
function Thumb({ file }) {
  const [src, setSrc] = useState('')
  useEffect(() => { if (!file.type.startsWith('image/')) return; const u = URL.createObjectURL(file.blob); setSrc(u); return () => URL.revokeObjectURL(u) }, [file])
  return src ? <img src={src} alt="" /> : <SectionIcons.documents />
}

// Files on a message that's been sent. They're private, so each needs a link made for it, which lasts an hour.
export function Sent({ files }) {
  const [urls, setUrls] = useState({})
  useEffect(() => { let on = true; api.chatFileUrls(files.filter((f) => f.path).map((f) => f.path)).then((u) => { if (on) setUrls(u) }).catch(() => {}); return () => { on = false } }, [files.map((f) => f.path).join()]) // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="chat-files">{files.map((f) => {
    const url = f.url || urls[f.path], pic = f.type.startsWith('image/') && url
    return <a key={f.path || f.url} className={`chat-file${pic ? ' pic' : ''}`} href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${f.name}`}>{pic ? <img src={url} alt={f.name} /> : <><SectionIcons.documents /><span>{f.name}</span></>}</a>
  })}</div>
}
