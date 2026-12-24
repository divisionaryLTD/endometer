// Apps that live inside Endometer, shown in More → Apps. Add new ones here as they're built.
// icon is a name from SectionIcons in components/Icons.jsx.
export const APPS = [
  { id: 'launch', name: 'Launch', to: '/more/apps/launch', icon: 'launch', color: '#c53e29', text: 'Publish sites, pages and content' },
  { id: 'items', name: 'Items', to: '/more/items', icon: 'items', color: '#2e2e34', text: 'Todos, projects and processes' },
  { id: 'artifacts', name: 'Artifacts', to: '/more/artifacts', icon: 'artifacts', color: '#2f6fd6', text: 'Saved links and experiments' },
]

// Where an app can be pinned: nav is the side menu (computer only; the phone bottom bar stays at three sections), dash is the dashboard's Pinned panel.
export const NO_PINS = { nav: [], dash: [] }
export const cleanPins = (p) => ({
  nav: Array.isArray(p?.nav) ? p.nav : [],
  dash: Array.isArray(p?.dash) ? p.dash : [],
})
// Pinned apps in the order they were pinned, skipping any that no longer exist.
export const pinnedApps = (ids) => ids.map((id) => APPS.find((a) => a.id === id)).filter(Boolean)
