// What a mode is made of, and the agents you can start from. api/agent.js and the agents SQL enforce the same levels and tools.
export const LEVELS = [
  { id: 'read', label: 'Read only', text: 'Looks and reports back' },
  { id: 'suggest', label: 'Suggest', text: 'Proposes changes, you pick which to make' },
  { id: 'approve', label: 'Act with approval', text: 'Gets it all ready, you press go' },
  { id: 'alone', label: 'Act alone', text: 'Does it and tells you afterwards' },
]
export const levelOf = (id) => LEVELS.find((l) => l.id === id) || LEVELS[0]

const off = ['', 'Off'], read = ['read', 'Read']
export const TOOLS = [
  { id: 'money', label: 'Money and bank feed', options: [off, read] },
  { id: 'budgets', label: 'Budgets', options: [off, read, ['change', 'Read and sort']] },
  { id: 'inbox', label: 'Inbox and queues', options: [off, read, ['change', 'Read, add, move']] },
  { id: 'projects', label: 'Projects and todos', options: [off, read] },
  { id: 'status', label: 'Status', options: [off, read] },
  { id: 'email', label: 'Email', options: [off, ['draft', 'Write drafts']] },
]

// `next` is the place in the list of the mode it may ask to change to.
export const TEMPLATES = [
  { title: 'Finance', about: 'Keeps an eye on the money, sorts spending and chases what\'s owed.', modes: [
    { title: 'Watch', level: 'read', tools: { money: 'read', budgets: 'read' }, max_steps: 5, max_pence: 10, next: 1,
      instructions: 'Check the newest transactions against the last three months. Tell me about anything unusual: someone I haven\'t paid before, a double charge, or a subscription that has gone up. If it all looks normal, say so and don\'t bother me.' },
    { title: 'Review', level: 'suggest', tools: { money: 'read', budgets: 'change' }, max_steps: 15, max_pence: 25, next: 2,
      instructions: 'Go through money out from the last 7 days that has no budget. Suggest a budget for each one, and say when you aren\'t sure. Leave out anything that doesn\'t fit a budget and tell me which.' },
    { title: 'Chase', level: 'approve', tools: { money: 'read', email: 'draft' }, max_steps: 15, max_pence: 25,
      instructions: 'Find money owed to me that is more than 7 days overdue. Write a short, polite reminder for each one, with the amount and how late it is.' },
  ] },
  { title: 'Inbox triage', about: 'Keeps the inbox tidy.', modes: [
    { title: 'Sort', level: 'suggest', tools: { inbox: 'change', projects: 'read' }, max_steps: 10, max_pence: 20, next: null,
      instructions: 'Look at what\'s in the inbox. Suggest a queue for anything that clearly belongs in one, and leave the rest where it is. Point out anything that looks like a repeat.' },
    { title: 'Plan', level: 'read', tools: { inbox: 'read', projects: 'read', status: 'read' }, max_steps: 8, max_pence: 20, next: null,
      instructions: 'Tell me the three things that matter most today, and why. Mention anything overdue or stuck.' },
  ] },
]

// The words for a run that needs you.
export const nameOf = (run) => `${run.agent_name} in ${run.mode.title}`
export const needsYou = (run) => ['waiting', 'limit', 'failed'].includes(run?.status)
export const onlyDrafts = (run) => run.actions.length > 0 && run.actions.every((a) => a.kind === 'email')
export function headline(run) {
  const n = run.actions.filter((a) => !a.state).length, who = run.agent_name
  if (run.status === 'failed') return `${who} couldn't finish`
  if (run.status === 'limit') return `${who} stopped at its limit`
  if (run.wants_id) return `${who} wants to change from ${run.mode.title} to ${run.mode.next || 'another mode'}`
  if (n && onlyDrafts(run)) return `Check ${n} email ${n === 1 ? 'draft' : 'drafts'} from ${who}`
  if (n) return `Approve ${n} ${n === 1 ? 'change' : 'changes'} from ${who}`
  return `${who} has something to tell you`
}
