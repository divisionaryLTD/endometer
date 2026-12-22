// Turns an uploaded picture into a small square icon that fits the organisation's box.
// The whole picture is kept (never cropped or stretched), and it's stored as a small PNG with the organisation.
const SIZE = 128

const load = (file) => new Promise((resolve, reject) => {
  const src = URL.createObjectURL(file)
  const img = new Image()
  img.onload = () => { URL.revokeObjectURL(src); resolve(img) }
  img.onerror = () => { URL.revokeObjectURL(src); reject(new Error("Couldn't read that picture. Try a PNG, JPG, SVG or WebP.")) }
  img.src = src
})
const canvas = (w, h) => {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const x = c.getContext('2d', { willReadFrequently: true })
  x.imageSmoothingQuality = 'high'
  return [c, x]
}

export async function makeIcon(file) {
  if (!file.type.startsWith('image/')) throw new Error('Choose a picture: PNG, JPG, SVG or WebP.')
  if (file.size > 10 * 1024 * 1024) throw new Error('That picture is over 10 MB. Choose a smaller one.')
  const img = await load(file)
  const iw = img.naturalWidth || 512, ih = img.naturalHeight || 512 // some SVGs have no size of their own
  const vector = file.type === 'image/svg+xml'
  const scale = vector ? 512 / Math.max(iw, ih) : Math.min(1, 512 / Math.max(iw, ih))
  const w = Math.max(1, Math.round(iw * scale)), h = Math.max(1, Math.round(ih * scale))
  const [work, wx] = canvas(w, h)
  wx.drawImage(img, 0, 0, w, h)

  // Find the visible part, and how light it is.
  const px = wx.getImageData(0, 0, w, h).data
  let x0 = w, y0 = h, x1 = -1, y1 = -1, seen = 0, light = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4
    if (px[i + 3] < 16) continue
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
    seen++; light += (px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114) / 255
  }
  if (!seen) throw new Error('That picture looks empty.')
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1
  const solid = seen / (bw * bh) > 0.9 // a photo or full app icon, rather than a cut-out logo

  const [out, ox] = canvas(SIZE, SIZE)
  if (solid) {
    // Fill any space beside a wide or tall picture with its own edge colour.
    const mid = (y0 + (bh >> 1)) * w + x0
    if (bw !== bh) { ox.fillStyle = `rgb(${px[mid * 4]}, ${px[mid * 4 + 1]}, ${px[mid * 4 + 2]})`; ox.fillRect(0, 0, SIZE, SIZE) }
  } else if (light / seen < 0.8) {
    // Cut-out logos sit on white. Pale ones keep the organisation's colour behind them so they still show.
    ox.fillStyle = '#fff'; ox.fillRect(0, 0, SIZE, SIZE)
  }
  const room = solid ? SIZE : SIZE * 0.8
  const fit = room / Math.max(bw, bh)
  const dw = bw * fit, dh = bh * fit
  ox.drawImage(work, x0, y0, bw, bh, (SIZE - dw) / 2, (SIZE - dh) / 2, dw, dh)
  return out.toDataURL('image/png')
}
