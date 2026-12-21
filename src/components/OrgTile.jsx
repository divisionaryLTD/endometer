export default function OrgTile({ org }) {
  return <span className="tile" style={{ background: org?.color || '#2e2e34' }} aria-hidden="true">{(org?.name || 'A').slice(0, 1).toUpperCase()}</span>
}
export const OrgDot = ({ org }) => <span className="dot" style={{ background: org?.color || '#9a9aa3' }} aria-hidden="true" />
