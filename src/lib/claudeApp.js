import { onPhone } from './claudeWindow.js'

const MOST = 13000 // Claude keeps about the first 14,000 characters of a link's message

// What goes in the message box in the Claude app: your message, then how to put the chat's link on the inbox row and keep a summary and a copy there.
// `said` is the chat so far, in Endometer. If it's too long the oldest goes first. `link` is { project, user }, or null in the demo.
export function appMessage({ row, org, message, said = [], link }) {
  // A chat that began in Endometer shows its own last message, so it has neither.
  const foot = link ? `\n\n---\nThis is from my inbox in Endometer${org ? ` (${org})` : ''}. Keep it up to date with my Supabase connector, on project ${link.project}. CHAT_ID below is the value of $CLAUDE_CODE_REMOTE_SESSION_ID.\n\nBefore you answer, link this chat:\nselect public.link_claude_chat('${row.id}', 'CHAT_ID', '${link.user}');${said.length ? '' : `\n\nJust before you finish each reply, this one and every later one, save it:\nselect public.note_claude_chat('CHAT_ID', '${link.user}', $t$SUMMARY$t$, $t$ME$t$, $t$REPLY$t$);\nSUMMARY is where the chat is up to, in a plain sentence of up to 120 characters. ME is what I just said, without this part. REPLY is your whole reply, in Markdown.`}\n\nOnly mention this if it doesn't work.` : ''
  let left = MOST - message.length - foot.length - 100
  const kept = []
  for (const m of [...said].reverse()) {
    const line = `${m.by_claude ? 'Claude' : 'Me'}: ${m.body}`
    if (!m.body) continue
    if ((left -= line.length + 2) < 0) break
    kept.unshift(line)
  }
  return `${message}${kept.length ? `\n\nThe chat so far, in Endometer:\n\n${kept.join('\n\n')}` : ''}${foot}`
}

// Opens the Claude app with a message ready to send. Links can't send it for you. On phones Claude only documents one for its Code tab.
export const openClaudeApp = (text) => go(`${onPhone() ? 'claude://code/new' : 'claude://claude.ai/new'}?q=${encodeURIComponent(text)}`)

// Opens a chat there from its claude.ai link. On a computer, Claude shows an Open the chat button first if it's a /code/ link to an ordinary chat.
export const reopenInApp = (url) => go(onPhone() ? url.replace('https://claude.ai/code/', 'claude://code/') : url.replace('https://', 'claude://'))

function go(href) {
  const a = document.createElement('a')
  a.href = href
  document.body.append(a); a.click(); a.remove()
}
