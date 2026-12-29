import { inkOn } from '../lib/color.js'

// The organisation's square: its icon if it has one, otherwise its first letter.
export default function OrgTile({ org, large }) {
  return (
    <span className={`tile${large ? ' lg' : ''}`} style={{ background: org?.color || '#2e2e34', color: inkOn(org?.color || '#2e2e34') }} aria-hidden="true">
      {org?.icon ? <img src={org.icon} alt="" /> : (org?.name || 'A').slice(0, 1).toUpperCase()}
    </span>
  )
}
export const OrgDot = ({ org }) => <span className="dot" style={{ background: org?.color || '#9a9aa3' }} aria-hidden="true" />
