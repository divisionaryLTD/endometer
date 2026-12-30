import { CHANGELOG } from '../../lib/changelog.js'
import PageHead from '../../components/Insights.jsx'

export default function Changelog() {
  return (
    <div className="page">
      <PageHead id="changelog" title="Changelog" sub="Every change made to Endometer, newest first" />
      <div className="card log">
        {CHANGELOG.map((d) => (
          <div key={d.date}><h3>{d.date}</h3><ul>{d.items.map((x) => <li key={x}>{x}</li>)}</ul></div>
        ))}
      </div>
    </div>
  )
}
