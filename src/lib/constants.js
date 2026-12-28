export const BUCKETS = [
  { id: 'attention', label: 'Needs you' },
  { id: 'waiting', label: 'Waiting' },
  { id: 'money', label: 'Money' },
]
export const TYPES = [
  { id: 'todo', label: 'Todo', plural: 'Todos' },
  { id: 'project', label: 'Project', plural: 'Projects' },
  { id: 'process', label: 'Process', plural: 'Processes' },
]
export const STATUSES = [
  { id: 'backlog', label: 'Backlog', color: '#9a9aa3' },
  { id: 'progress', label: 'In progress', color: '#2f6fd6' },
  { id: 'hold', label: 'On hold', color: '#d08a1c' },
  { id: 'done', label: 'Done', color: '#17784a' },
]
export const COMPONENT_STATUSES = [
  { id: 'active', label: 'Active' },
  { id: 'progress', label: 'In progress' },
  { id: 'warning', label: 'Warning' },
  { id: 'issue', label: 'Issue' },
  { id: 'planned', label: 'Planned' },
  { id: 'hold', label: 'On hold' },
]
export const LANES = [{ id: 'backlog', label: 'Backlog' }, { id: 'now', label: 'Now' }, { id: 'next', label: 'Next' }, { id: 'later', label: 'Later' }]
export const ORG_COLORS = ['#b86e08', '#2f6fd6', '#7a4fc9', '#3a3a40', '#c2416f', '#17784a', '#0e7490', '#9e2b26']
export const SUGGESTED_ORGS = [
  { name: 'Personal', color: '#c2416f' },
  { name: 'Easy Repair', color: '#b86e08' },
  { name: 'Zensite', color: '#2f6fd6' },
  { name: 'Dialbase', color: '#7a4fc9' },
  { name: 'Endometer', color: '#3a3a40' },
]
// Sample day until Outlook is connected.
export const SAMPLE_SCHEDULE = [
  ['09:30', 'Daily check-in'],
  ['11:00', 'Client call'],
  ['14:00', 'Jobs and follow-ups'],
  ['17:00', 'Weekly review prep'],
]
export const hostOf = (u) => { try { return u ? new URL(u).host : 'no link yet' } catch { return 'no link yet' } }
export const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '')
export const shortDate = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
