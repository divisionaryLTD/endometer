import { Link } from 'react-router-dom'
import { CHANGELOG } from '../../lib/changelog.js'

export default function Changelog() {
  return (
    <div className="page">
      <div><Link className="back" to="/more">← More</Link><h1>Changelog</h1><p className="sub">Every change made to Endometer, newest first</p></div>
      <div className="card log">
        {CHANGELOG.map((d) => (
          <div key={d.date}><h3>{d.date}</h3><ul>{d.items.map((x) => <li key={x}>{x}</li>)}</ul></div>
        ))}
      </div>
    </div>
  )
}
