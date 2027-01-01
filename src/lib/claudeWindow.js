// A real Claude chat, in a window of its own placed over where the chat would be. Claude can't be shown inside another site.
const open = {} // by inbox row, so pressing it again brings back the same window
export const onPhone = () => matchMedia('(max-width: 760px)').matches

// Where on the screen it goes: over the inbox, down the right of it, or in the middle, to match where chats open.
function spot(place) {
  const page = (document.querySelector('.page') || document.body).getBoundingClientRect()
  const left = screenX + (outerWidth - innerWidth) / 2, top = screenY + (outerHeight - innerHeight)
  let w = page.width, x = page.left
  if (place === 'side') { w = Math.max(480, page.width * 0.55); x = page.right - w }
  if (place === 'dialog') { w = Math.min(820, page.width); x = page.left + (page.width - w) / 2 }
  const y = place === 'dialog' ? 40 : 90
  return `popup,width=${Math.round(w)},height=${Math.round(Math.max(480, innerHeight - y - 16))},left=${Math.round(left + x)},top=${Math.round(top + y)}`
}

// Call this straight from a press, or the browser blocks it. With no address yet it opens a blank window for go() to fill. Null if it was blocked.
// `anew` opens another window even if it has one, for a chat that's being replaced. The browser won't let us shut the old one.
export function claudeWindow(id, place, url, anew) {
  if (anew) delete open[id]
  const had = open[id]
  if (had && !had.closed) { had.focus(); return { go() {}, close() {} } }
  const w = onPhone() ? window.open(url || '', '_blank') : window.open(url || '', '_blank', spot(place))
  if (!w) return null
  if (!url) try { w.document.title = 'Claude'; w.document.body.style.cssText = 'margin:0;display:grid;place-items:center;height:100vh;font:16px system-ui;color:#555'; w.document.body.textContent = 'Starting your chat with Claude…' } catch { /* it'll just be blank */ }
  open[id] = w
  return { go(to) { w.opener = null; w.location.replace(to); w.focus() }, close() { w.close(); delete open[id] }, keep(as) { open[as] = w; if (as !== id) delete open[id] } }
}
