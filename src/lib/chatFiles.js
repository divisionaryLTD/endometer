// Files for a chat: checked, and pictures made small enough to send. Claude reads pictures, PDFs and plain text.
export const MAX_FILES = 5
const MAX = 10 * 1024 * 1024, WIDE = 1568 // Claude shrinks anything bigger than this anyway
const TEXT = /\.(txt|md|csv|tsv|json|log|xml|html?|css|jsx?|tsx?|py|sql|ya?ml)$/i
export const ACCEPT = 'image/*,application/pdf,text/*,.md,.csv,.json,.log,.sql'

async function shrink(file) {
  const src = URL.createObjectURL(file)
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src })
    const k = Math.min(1, WIDE / Math.max(img.naturalWidth, img.naturalHeight))
    if (k === 1 && /^image\/(jpeg|png|gif|webp)$/.test(file.type) && file.size < 3e6) return file
    const c = document.createElement('canvas')
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k)
    const x = c.getContext('2d')
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height)
    return await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.88))
  } catch { throw new Error(`Couldn't open ${file.name}. Try a JPG or PNG.`) } finally { URL.revokeObjectURL(src) }
}

// Resolves to { id, name, type, size, blob }, or throws an error saying what's wrong with it.
export async function readyFile(file) {
  const name = (file.name || 'Pasted picture').slice(0, 120), id = crypto.randomUUID()
  if (file.size > 25 * 1024 * 1024) throw new Error(`${name} is too big. The most is 10 MB.`)
  let blob = file, type = file.type
  if (type.startsWith('image/')) { blob = await shrink(file); type = blob.type }
  else if (type.startsWith('text/') || type === 'application/json' || TEXT.test(name)) { type = 'text/plain'; blob = new Blob([await file.text()], { type }) }
  else if (type !== 'application/pdf') throw new Error(`Claude can't read ${name} here. Attach a picture, PDF or text file. For Word or Excel, save it as a PDF first.`)
  if (blob.size > MAX) throw new Error(`${name} is too big. The most is 10 MB.`)
  return { id, name, type, size: blob.size, blob }
}
