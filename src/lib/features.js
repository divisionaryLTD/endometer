// Everything Endometer does today, shown in More → Features. Add an entry whenever a feature is added,
// and remove it if the feature goes. Don't change an `id`: ratings and notes are saved against it.
export const FEATURE_GROUPS = [
  { name: 'Dashboard', to: '/', features: [
    { id: 'dash-overview', name: 'Today overview', desc: 'Counts of what needs you, what\'s waiting, money to sort, done and in progress, with the next three things that need you.' },
    { id: 'dash-inbox', name: 'Inbox', desc: 'The main place things land. Tick to finish, add new ones with a due note, or move them to a queue.' },
    { id: 'dash-queues', name: 'Queues', desc: 'Your own ordered lists beside the inbox, worked from the top. Add, rename, hide, reorder or delete them, for one organisation or all.' },
    { id: 'dash-inbox-views', name: 'Tabs and Side by side', desc: 'See one list at a time, or the inbox and every queue as columns.' },
    { id: 'dash-move', name: 'Drag and move', desc: 'Drag things into order or onto a queue, or use the Move menu. Undo puts them back.' },
    { id: 'dash-schedule', name: 'Schedule', desc: 'Today\'s events at a glance, from your calendar.' },
    { id: 'dash-calendar', name: 'Calendar', desc: 'A month of events beside Schedule. Add them for a day or several, with a time, a colour, and weekly, two-weekly, monthly or yearly repeats.' },
    { id: 'dash-money', name: 'Money', desc: 'What\'s free to spend after the next 30 days of bills, with bills, subscriptions, money owed to you and account balances. Repeating ones book the next in.' },
    { id: 'money-flow', name: 'In and out this month', desc: 'Money in and out so far and still to come, and the surplus or shortfall it leaves. Switch on Show due to list what\'s still due in and out.' },
    { id: 'money-transactions', name: 'Transactions', desc: 'Everything paid and received, month by month. Filter by in, out or subscriptions, or add one by hand.' },
    { id: 'money-budget', name: 'Budgets', desc: 'Set a monthly limit for things like food or fuel, and see what\'s spent, still due and left. Sort anything that isn\'t in a budget yet.' },
    { id: 'dash-status', name: 'Status', desc: 'The components of each organisation, like a website or portal, with a status, progress worked out from its cards (or given by hand) and how far along everything is overall. Click an open component\'s name for a list to jump between them.' },
    { id: 'status-nnl', name: 'Now, Next, Later', desc: 'Each component has its own tasks, sorted into backlog, now, next, later and done, and a log of its activity. Drag a task to move it, or tick it to finish it.' },
    { id: 'dash-projects', name: 'Projects', desc: 'Every project with how many of its tasks are done. Open one to see what\'s left, which queue each task is in, and to add more.' },
    { id: 'project-tasks', name: 'Tasks in projects', desc: 'Link any task to a project when you add it or from its Move menu, or leave it without one. Show one project\'s tasks across all your queues.' },
    { id: 'dash-processes', name: 'Processes', desc: 'Blueprints for things you do the same way each time. Set the steps and which queue each lands in, then run it as often as you like and see how far each run has got.' },
    { id: 'process-steps', name: 'Process steps in your queues', desc: 'A run\'s steps arrive one at a time, labelled with the process, run number and place, like Step 3 of 4. Finishing one brings in the next.' },
    { id: 'dash-tracking', name: 'Tracking', desc: 'Log habits and numbers for any day, against a daily, weekly or monthly target. Daily ones can skip the days you choose, and show your streak.' },
    { id: 'track-auto', name: 'Targets that count themselves', desc: 'Set a target for inbox things finished, items finished, launches or money received, and Endometer keeps the count.' },
    { id: 'dash-performance', name: 'Performance', desc: 'A calendar by day, week, month or year. Each day is good, okay or off by how many targets you hit, and a day opens to show what got done.' },
    { id: 'dash-pinned', name: 'Pinned panel', desc: 'Sections for the dashboard: Money first, then Status, Projects, Processes, Tracking, Performance, and the apps and artifacts you\'ve pinned.' },
    { id: 'dash-panels', name: 'Swipe between panels', desc: 'Move between panels with the arrows, dots, a swipe or the arrow keys. It remembers the last one.' },
  ] },
  { name: 'Admin', to: '/admin', features: [
    { id: 'admin-todos', name: 'Todos', desc: 'Your open todos in one list. Tick to finish, or add a new one.' },
    { id: 'admin-money', name: 'Money', desc: 'Totals for bills, money owed to you and monthly bills, from the dashboard\'s Money section.' },
    { id: 'admin-travel', name: 'Plans & travel', desc: 'Next trip and time with the kids. A placeholder for now.' },
  ] },
  { name: 'Apps', to: '/more/apps', features: [
    { id: 'apps-launcher', name: 'Apps launcher', desc: 'Every app inside Endometer in one place.' },
    { id: 'apps-pins', name: 'Pin apps', desc: 'Pin an app to the side menu on a computer, or to the dashboard. Pins follow you to every device.' },
    { id: 'launch-plan', name: 'Launch', to: '/more/apps/launch', desc: 'Plan and track sites, pages and content going live, with go-live dates and what\'s overdue.' },
    { id: 'launch-repeat', name: 'Repeating launches', to: '/more/apps/launch', desc: 'Set a launch to repeat weekly or monthly. Pressing Go live books the next one in.' },
  ] },
  { name: 'Items', to: '/more/items', features: [
    { id: 'items-board', name: 'Items board', desc: 'Todos, projects and processes on a board: Backlog, In progress, On hold and Done.' },
    { id: 'items-filter', name: 'Filter by type', desc: 'Show only todos, projects or processes.' },
  ] },
  { name: 'Artifacts', to: '/more/artifacts', features: [
    { id: 'art-links', name: 'Saved links', desc: 'Save links to experiments, hosted pages and artifacts, and open them on the go.' },
    { id: 'art-status', name: 'Keep or Experiment', desc: 'Mark each link as one to keep or an experiment, and pin the ones you use most.' },
  ] },
  { name: 'Organisations', to: '/more/settings', features: [
    { id: 'org-switch', name: 'Organisation picker', desc: 'See everything together, or focus on one business or part of life.' },
    { id: 'org-look', name: 'Names, colours and icons', desc: 'Give each organisation its own name, colour and uploaded icon.' },
    { id: 'org-hide', name: 'Hide organisations', desc: 'Take one out of the picker, lists and dashboard without deleting anything.' },
  ] },
  { name: 'Chrome extension', features: [
    { id: 'ext-add', name: 'Quick add', desc: 'Add to your inbox, Launch, Items or Artifacts from any web page.' },
    { id: 'ext-sidebar', name: 'Sidebar', desc: 'Work through your inbox, launches, items and artifacts beside any page.' },
  ] },
  { name: 'Account', to: '/more/settings', features: [
    { id: 'acc-signin', name: 'Sign in', desc: 'Sign in with a password or an emailed link.' },
    { id: 'acc-theme', name: 'Day and Night', desc: 'Switch between light and dark with the moon/sun button.' },
    { id: 'acc-phone', name: 'Phone app', desc: 'Add Endometer to your home screen and it opens full screen.' },
    { id: 'acc-changelog', name: 'Changelog', to: '/more/changelog', desc: 'Every change made to Endometer, newest first.' },
    { id: 'acc-features', name: 'Features and requests', to: '/more/features', desc: 'This list, with your ratings and notes, and your ideas for what to build next.' },
  ] },
]
export const FEATURES = FEATURE_GROUPS.flatMap((g) => g.features.map((f) => ({ to: g.to, ...f, group: g.name })))
