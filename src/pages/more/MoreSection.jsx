import { Navigate, useParams } from 'react-router-dom'
import { SECTIONS } from './sections.js'
import ComingSoon from '../../components/ComingSoon.jsx'
import Admin from './Admin.jsx'
import Agents from './Agents.jsx'
import Artifacts from './Artifacts.jsx'
import Apps from './Apps.jsx'
import Comms from './Comms.jsx'
import Integrations from './Integrations.jsx'
import Items from './Items.jsx'
import Notifications from './Notifications.jsx'
import Settings from './Settings.jsx'
import Features from './Features.jsx'
import Changelog from './Changelog.jsx'

const BUILT = { admin: Admin, agents: Agents, artifacts: Artifacts, apps: Apps, comms: Comms, items: Items, integrations: Integrations, notifications: Notifications, settings: Settings, features: Features, changelog: Changelog }

export default function MoreSection() {
  const { section } = useParams()
  const s = SECTIONS.find((x) => x.id === section)
  if (!s) return <Navigate to="/more" replace />
  const Page = BUILT[s.id]
  return Page ? <Page /> : <ComingSoon title={s.title} text={s.text} />
}
