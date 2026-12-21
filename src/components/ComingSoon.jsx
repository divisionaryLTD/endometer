import { Link } from 'react-router-dom'

export default function ComingSoon({ title, text }) {
  return (
    <div className="page">
      <div><Link className="back" to="/more">← More</Link><h1>{title}</h1><p className="sub">{text}</p></div>
      <div className="card empty-card">
        <span className="soon">Soon</span>
        <p className="muted">This section isn't built yet. It's on the list.</p>
      </div>
    </div>
  )
}
