// '#1e7bff', '1E7BFF' and '#17f' all become '#1e7bff' style. Null if it isn't a hex code.
export function parseHex(text) {
  const h = String(text || '').trim().replace(/^#/, '').toLowerCase()
  if (/^[0-9a-f]{3}$/.test(h)) return `#${[...h].map((c) => c + c).join('')}`
  return /^[0-9a-f]{6}$/.test(h) ? `#${h}` : null
}

// Black or white, whichever reads better on a colour. White is kept unless it's too faint.
export function inkOn(color) {
  const h = parseHex(color)
  if (!h) return '#fff'
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05) >= 3 ? '#fff' : '#111'
}
