import Markdown from 'react-markdown'
import gfm from 'remark-gfm'

// Claude's replies, formatted. HTML in them is never used, and pictures aren't loaded, as an address in a reply could be anything.
// A link that's only a number is a source: see reply() in api/chat.js.
const parts = {
  a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer" className={/^\d+$/.test(String(children)) ? 'chat-src' : undefined} aria-label={/^\d+$/.test(String(children)) ? `Source ${children}` : undefined}>{children}</a>,
  table: ({ children }) => <div className="chat-table"><table>{children}</table></div>,
}
export default function Formatted({ text }) {
  return <div className="chat-md"><Markdown remarkPlugins={[gfm]} disallowedElements={['img', 'input']} components={parts}>{text}</Markdown></div>
}
