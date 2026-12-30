import { Link } from 'react-router-dom'
import { SECTIONS } from './more/sections.js'
import PageHead from '../components/Insights.jsx'
import { SectionIcons } from '../components/Icons.jsx'

export default function More() {
  return (
    <div className="page">
      <PageHead id="more" title="More" back={null} />
      <div className="hubs">
        {SECTIONS.map((s) => {
          const Icon = SectionIcons[s.id]
          const inner = (
            <>
              <span className="hh"><span className="ic"><Icon /></span><b>{s.title}</b>{!s.live && <span className="soon">Soon</span>}</span>
              <span className="hd">{s.text}</span>
            </>
          )
          return <Link key={s.id} className="hub" to={`/more/${s.id}`}>{inner}</Link>
        })}
      </div>
    </div>
  )
}
