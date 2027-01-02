// What you see when you press a section's title: the thinking behind it. When a change alters how a section works, or settles
// something, update its entry here as well as the changelog.
//   idea      what it's for, in a sentence
//   flow      how something moves through it, a few words each
//   numbers   [figure, what it means]: the rules with a number in them
//   tables    { title, head, rows }: things easier to look up than read. A cell of [kind, words] gets that card's colour as a dot
//   decisions [what was decided, why, when (empty if it isn't recorded)]
//   know      things that explain behaviour you might not expect
export const INSIGHTS = {
  today: {
    idea: 'One look tells you where everything stands and what to do next, without opening anything.',
    flow: ['Something lands in the inbox', 'You sort it into a queue', 'The first in each queue shows here'],
    numbers: [['3', 'inbox things under Next up'], ['4', 'of your own queues, one from each']],
    decisions: [
      ['It shows the next thing in each queue, not the whole list', 'So it answers "what now?" and leaves the full lists to Inbox, in the main menu.', '24 Dec 2026'],
      ['Steps an agent is working on are left out', 'They aren\'t yours to do unless the agent needs you.', '30 Dec 2026'],
      ['It opens on the panel you used last', 'So you carry on from where you were.', ''],
    ],
    know: ['The counts follow the organisation you\'ve chosen. All organisations adds them together.', 'Swipe, the arrows, the dots and the left and right keys all move between panels.'],
  },
  inbox: {
    idea: 'Everything lands in one place first. Queues are where it goes once you\'ve decided what kind of thing it is.',
    flow: ['It lands in the inbox', 'You move it to a queue', 'You work each queue from the top', 'You tick it off'],
    numbers: [['7 secs', 'to press Undo'], ['£5', 'the most chats cost in 7 days, unless you change it']],
    decisions: [
      ['Queues are ordered, with the next one highlighted', 'You only have to do the top one, not choose from a list each time.', '24 Dec 2026'],
      ['The inbox shows the newest first, but queues start with the oldest', 'New arrivals need sorting. Queued things have waited longest.', '24 Dec 2026'],
      ['Waiting and Money are built in, and can be hidden but not deleted', 'Other parts of Endometer file things into them.', '24 Dec 2026'],
      ['A group belongs to one organisation, and holds only its queues', 'Groups shared across organisations would be confusing: the same one would hold different things depending on where you were.', '31 Dec 2026'],
      ['Groups hold queues, never tasks', 'So there\'s no extra place to check. The number on a group is everything waiting in its queues.', '31 Dec 2026'],
      ['Some tasks tick themselves off', 'Ones Endometer added, like fixing the bank feed, go once that\'s sorted.', '30 Dec 2026'],
      ['An agent\'s row has Review instead of a tick', 'So its work can\'t be waved through by accident.', '30 Dec 2026'],
      ['A chat opens in place of the list', 'There\'s already a menu on the left and Today can open on the right. You can choose the side or a dialog instead.', '1 Jan 2027'],
      ['Asking Claude about a task turns it into a chat', 'So there\'s one entry for one thing, and it keeps its place.', '1 Jan 2027'],
      ['Three kinds of chat, with a beta switch', 'One stays in the inbox but isn\'t your Claude account. The other is, but Claude can\'t be shown inside another site. Trying them shows which matters more. The app needs you to press send, but its chats sit with your others.', '1 Jan 2027'],
      ['A chat with someone holds their texts and emails together', 'It\'s one conversation, however each message was sent.', '2 Jan 2027'],
      ['A reply brings back a chat you\'d marked done', 'Otherwise nobody would see it.', '2 Jan 2027'],
      ['Claude suggests tasks, and you add them', 'Nothing gets into your inbox from a chat without you.', '1 Jan 2027'],
      ['Chats and agents have separate weekly limits', 'A long chat can\'t stop your agents.', '1 Jan 2027'],
      ['It has its own place in the main menu, not a panel on the dashboard', 'It\'s one press away from anywhere.', '30 Dec 2026'],
    ],
    know: ['+ Add to inbox on the dashboard brings you here, ready to type.', 'Claude only sees the chat\'s own organisation, and never Money. Your chats are private to you.', 'Removing a chat deletes what was said. Marking it done keeps it.', 'The view and where chats open are saved on each device.', 'Due notes like "Fri" are plain text, so they can\'t set off a reminder.', 'Deleting a queue sends what\'s in it back to the inbox.', 'A queue can belong to one organisation or show for all of them. Only ones with an organisation can go in a group.', 'Deleting a group keeps its queues. A queue that changes organisation leaves its group.', 'Queues are yours alone, even in an organisation you share.'],
  },
  schedule: {
    idea: 'Today as a list you tick off: what\'s in the calendar, plus the routine things that would only clutter it.',
    flow: ['All-day events', 'Everything with a time, in order', 'Routine for any time of day'],
    decisions: [
      ['Routine is kept apart from the calendar', 'Brushing your teeth every day would bury the real events.', '29 Dec 2026'],
      ['It\'s a list, not a timetable', 'What matters is whether it\'s done, so each row can be ticked and counted.', '29 Dec 2026'],
      ['The countdown can be switched off', 'It\'s handy before a meeting and distracting the rest of the time.', '29 Dec 2026'],
    ],
    know: ['Taking something out of your routine keeps the days it was already on.', 'Ticks belong to a day, so looking back shows what you really did.'],
  },
  calendar: {
    idea: 'A month of events, honest about what did and didn\'t happen.',
    flow: ['You add an event', 'It fades once it\'s over', 'If it didn\'t happen, you cross it out', 'You can send it to your inbox to rearrange'],
    decisions: [
      ['Didn\'t happen crosses an event out instead of deleting it', 'You keep a true record, and can still rearrange it.', '29 Dec 2026'],
      ['Changing one date of a repeating event leaves the rest alone', 'One missed week shouldn\'t undo the pattern.', '29 Dec 2026'],
    ],
    know: ['A monthly event on the 31st uses the last day of shorter months, then goes back to the 31st.', 'Moving an event\'s start keeps it the same length.', 'Outlook isn\'t connected yet, so events here are only the ones you add.'],
  },
  roadmap: {
    idea: 'The months ahead, for goals and milestones too big or too far off for a list.',
    flow: ['Later', 'Next', 'Now', 'Done'],
    decisions: [
      ['Three views of the same plans', 'A timeline for dates, Now, Next and Later for priorities, and months for a quick read.', '29 Dec 2026'],
      ['Projects, launches and events are hidden until you switch them on', 'So it opens on your goals, not on everything.', '29 Dec 2026'],
      ['A goal doesn\'t need a date', 'Some plans are only "later" for now.', '29 Dec 2026'],
    ],
    know: ['Its place in Now, Next or Later comes from its dates unless you choose one.', 'Anything late counts as Now, because it still needs doing.', 'No end date makes it a milestone.'],
  },
  money: {
    idea: 'It answers one question first: how much can I actually spend?',
    flow: ['Balances in your accounts', 'Less every bill due in 30 days', 'Free to spend'],
    numbers: [['30 days', 'of bills taken off Free to spend'], ['7 days', 'either side when matching a paid bill to the bank'], ['6 hours', 'between bank updates while Endometer is closed']],
    decisions: [
      ['Free to spend leaves out money owed to you', 'It isn\'t yours until it arrives.', '24 Dec 2026'],
      ['A bank transaction that looks like a bill you entered waits for you', 'Guessing wrong would count it twice, or lose it.', '29 Dec 2026'],
      ['The bank feed can only read', 'Nothing in Endometer can move money.', '29 Dec 2026'],
      ['Subscriptions are worked out from your payments', 'The bank doesn\'t say which ones they are. Three or more to the same place, on a steady pattern, counts. Shops you use often don\'t.', '31 Dec 2026'],
      ['New subscriptions show by themselves', 'So one you\'d forgotten can\'t slip past you.', '31 Dec 2026'],
      ['You can say how often something is paid', 'A yearly bill only turns up once a year, so it looks like a one-off until you say.', '31 Dec 2026'],
      ['Payment Run only plans', 'Endometer can read your bank but not move money, so a direct debit leaves on its usual date until you change it with the company.', '31 Dec 2026'],
      ['Payment Run only counts money you expect', 'Money under Owed to you with a date, and what you plan yourself. Guessing from past income could say a bill is covered when it isn\'t.', '31 Dec 2026'],
      ['Scenarios does count on your usual money in', 'Payment Run asks if this month\'s bills are covered, so it only trusts money you expect. Over months, leaving out normal income would make every forecast look bad. It\'s an average, so change it if it\'s wrong.', '1 Jan 2027'],
      ['Scenarios opens on the lowest point of each month', 'A month can end well and still have a day when a bill wasn\'t covered.', '1 Jan 2027'],
      ['Credit cards are left out of Payment Run\'s balance', 'It isn\'t money you have. Paying the card off counts as a bill.', '31 Dec 2026'],
      ['Card payments and transfers start hidden in Subscriptions', 'They repeat like bills, but could count the same spending twice.', '31 Dec 2026'],
      ['Paying a repeating bill books the next one in', 'So the 30-day figure is never missing a bill you\'ve just paid.', '24 Dec 2026'],
    ],
    know: ['A weekly bill counts every time it falls in the 30 days, not once.', 'Bills in the next 30 days are the ones you\'ve entered, plus the rows you show in Subscriptions. Hide a row there and it isn\'t taken off.', 'Overdue bills, and ones with no date, are taken off too.', 'This month only counts on money coming in if it has a date.', 'Remove a bank transaction and it stays out for good.', 'In Subscriptions, a price change means 10% or more. Bills that differ every time aren\'t marked.', 'Payments the bank sends without a name are matched by their exact amount.', 'One-offs aren\'t counted in Subscriptions paid.', 'Payment Run works out everyday spending from the last eight weeks, leaving out regular bills and anything of £200 or more. You can change it.', 'On the same day, Payment Run puts money out before money in unless you move it.', 'In Subscriptions, a bill belongs to the account it was last paid from.', 'Scenarios leaves out dates you\'ve moved and money you\'ve only planned in Payment Run, as neither has happened yet.', 'Usual money in arrives a little each day in Scenarios, less anything already in or expected on a date. Transfers between your accounts and refunds aren\'t counted.'],
  },
  status: {
    idea: 'The parts that make up each business, how healthy each one is and how far along it is.',
    flow: ['Backlog', 'Later', 'Next', 'Now', 'Done'],
    decisions: [
      ['Progress is worked out from the cards', 'It stays true without anyone updating a percentage. Manually give % is there for parts that don\'t break into cards.', '28 Dec 2026'],
      ['The backlog doesn\'t count towards progress', 'Writing down an idea shouldn\'t make you look further behind.', '28 Dec 2026'],
      ['A component is never Done', 'A website is looked after, not finished. Done is for its cards.', '28 Dec 2026'],
      ['Health and progress are separate', 'Something can be 90% built and still have an issue.', ''],
    ],
    know: ['The overall bar is the average of every component, so a small one counts as much as a big one.', 'Untick a card and it goes back to the column it came from.'],
  },
  projects: {
    idea: 'A project is a label that gathers tasks, not a place they get buried.',
    flow: ['You create a project', 'You link tasks from any queue', 'You work through them where they are', 'The last one offers to finish the project'],
    decisions: [
      ['A project\'s tasks stay in your inbox and queues', 'There\'s one place to work from, and no second list to check.', '29 Dec 2026'],
      ['A task can have one project, or none', 'Small things shouldn\'t need a project to exist.', '29 Dec 2026'],
      ['Finishing the last task offers to mark the project done, but doesn\'t do it', 'You might not have written down the next task yet.', '29 Dec 2026'],
      ['Deleting a project keeps its tasks', 'The work may still need doing.', '29 Dec 2026'],
    ],
    know: ['A task and its project have to be in the same organisation.', 'Projects are also on the Items board, and can show on the Roadmap.'],
  },
  processes: {
    idea: 'Work out how to do something once, then run it as many times as you like.',
    flow: ['You write the blueprint', 'You press Run', 'One step lands', 'Finishing it brings the next', 'The run is done'],
    decisions: [
      ['Steps arrive one at a time', 'You only see what you can do now, not the whole list.', '29 Dec 2026'],
      ['Each run keeps its own copy of the steps', 'Improving the blueprint never changes a run already going.', '29 Dec 2026'],
      ['Every run has a number', 'So two on the go at once are never mixed up.', '29 Dec 2026'],
      ['A step can belong to an agent', 'It does the step itself, and it only reaches your queue if it needs you.', '30 Dec 2026'],
      ['Simple step lists, not a diagram builder', 'If a process needs a diagram to make sense, it\'s probably two processes.', '30 Dec 2026'],
    ],
    know: ['A project ends. A process is something you repeat.', 'Turn down an agent\'s work and that step becomes yours to do.', 'A process can start by itself from Automations.'],
  },
  tracking: {
    idea: 'Small things done often. Log them quickly and see whether they\'re adding up.',
    flow: ['You set a target', 'You log it, or it counts itself', 'It feeds your Performance'],
    decisions: [
      ['Some targets count themselves', 'If Endometer already knows, such as money received, you shouldn\'t have to log it.', '24 Dec 2026'],
      ['Changing a target only affects today onwards', 'Past days are judged by the target you had then.', '24 Dec 2026'],
      ['Inbox zero means the Inbox, not your queues', 'Sorting something into a queue is dealing with it, so it counts as cleared.', '30 Dec 2026'],
      ['Inbox zero follows the inbox you\'re looking at', 'In one organisation it\'s that inbox. In All organisations, every inbox has to be clear.', '30 Dec 2026'],
      ['Finishing the Schedule is one target, hit at 75%', 'A long routine shouldn\'t drown out your other targets, and missing one thing shouldn\'t spoil the day.', '31 Dec 2026'],
      ['A daily target can skip days', 'A rest day shouldn\'t break a streak.', '24 Dec 2026'],
    ],
    know: ['Today never breaks a streak. It can only add to one.', 'Yes or no counts once a day, however many times you press it.', 'Log an earlier day and the target starts from then.', 'Stop tracking something and its past days stay.', 'Changelog entries count for the whole of Endometer, whichever organisation the target is in.', 'If the inbox is still clear from yesterday, today counts too.', 'A day with nothing on the Schedule isn\'t counted for or against you.', 'The Schedule target uses your routine as it is now, so changing which days something is due also changes past days.'],
  },
  performance: {
    idea: 'It turns your daily targets into a picture you can read from across the room.',
    flow: ['Daily targets due', 'How many you hit', 'Good, okay or off'],
    numbers: [['75%', 'of targets or more is a good day'], ['50%', 'or more is an okay day'], ['Under 50%', 'is an off day']],
    decisions: [
      ['A good day is 75%, not 100%', 'Missing one thing shouldn\'t spoil the day.', '24 Dec 2026'],
      ['Weekly and monthly targets don\'t change a day\'s rating', 'You can\'t hit a monthly target on a Tuesday.', '24 Dec 2026'],
      ['Today isn\'t rated until it\'s over, unless it\'s already good', 'It isn\'t an off day at 9am.', ''],
    ],
    know: ['A day with no daily targets due has no rating, and isn\'t held against you.', 'Delete a finished task and it comes off the day it was finished.'],
  },
  admin: {
    idea: 'The running of things, gathered in one place.',
    decisions: [
      ['Money here is totals only', 'You add and pay things in one place, Money on the dashboard, so the two can\'t disagree.', '24 Dec 2026'],
      ['Todos here are the same as on the Items board', 'It\'s one list seen from two places.', '21 Dec 2026'],
    ],
    know: ['Todos are for things to get round to. The inbox is for things that need you now.', 'Plans & travel is a placeholder for now.'],
  },
  more: {
    idea: 'Everything that isn\'t needed every day, so the main menu can stay at three.',
    decisions: [
      ['Only ever three sections in the phone\'s bottom bar', 'They stay big enough to press.', '24 Dec 2026'],
      ['The three are Dashboard, Inbox and More, with Admin in here', 'Inbox took Admin\'s place in the main menu.', '30 Dec 2026'],
      ['Sections that aren\'t built yet still show', 'You can see where Endometer is heading.', '21 Dec 2026'],
    ],
    know: ['On a computer, pin an app and it sits in the side menu under Pinned.'],
  },
  artifacts: {
    idea: 'A shelf for things you\'ve made or found that live at a link.',
    flow: ['You save a link', 'It starts as an experiment', 'You keep it, or let it go'],
    decisions: [
      ['Every link is Keep or Experiment', 'It tells you later what\'s safe to clear out.', ''],
      ['It has its own page in More', 'So More stays a short list of sections instead of filling up with links.', '21 Dec 2026'],
    ],
    know: ['It saves the link, not a copy. If the page goes, the link stops working.', 'Pinned ones show on the dashboard.'],
  },
  apps: {
    idea: 'Small tools that live inside Endometer and share its organisations.',
    decisions: [
      ['Pins are saved to your account, not the device', 'So they\'re the same everywhere you sign in.', '22 Dec 2026'],
      ['Pinned apps don\'t show in the phone\'s bottom bar', 'It keeps to three sections. Pin them to the dashboard instead.', '24 Dec 2026'],
    ],
    know: ['An app is for doing one job, like Launch. A section is for seeing how things stand.'],
  },
  launch: {
    idea: 'It makes putting things out into the world a routine instead of an event.',
    flow: ['Drafted', 'Scheduled', 'Go live', 'The next one is booked'],
    decisions: [
      ['Going live on a repeating launch books the next one', 'The rhythm carries on without you setting it up again.', '22 Dec 2026'],
      ['The next date is counted from the planned date, not the day you pressed it', 'Being two days late doesn\'t push back every one after.', ''],
    ],
    know: ['Pressing Go live records it. It doesn\'t publish anything for you.', 'Launches can count towards a target in Tracking, and show on the Roadmap.'],
  },
  items: {
    idea: 'A board of bigger things, by how far along they are.',
    flow: ['Backlog', 'In progress', 'On hold', 'Done'],
    decisions: [
      ['Todos, projects and processes share one board', 'You can see everything on the go, whatever kind it is.', '21 Dec 2026'],
      ['On hold is its own column', 'Something stuck shouldn\'t look the same as something being worked on.', '21 Dec 2026'],
    ],
    know: ['Todo: one thing to do. Project: several tasks with an end. Process: steps you repeat.', 'Open a project or process here and it\'s the same one as on the dashboard.'],
  },
  agents: {
    idea: 'An agent is who does the work. A mode is how it\'s working right now, including how much you trust it to do alone.',
    flow: ['Something starts it', 'It looks things up', 'It gets changes ready', 'You say yes or no', 'It\'s written in Activity'],
    tables: [
      { title: 'How far each level can go alone', head: ['Level', 'What it does', 'What you do'], rows: [
        ['Read only', 'Looks and reports back. It can\'t change anything', 'Read it'],
        ['Suggest', 'Proposes changes, with nothing ticked', 'Pick which to make'],
        ['Act with approval', 'Gets it all ready, with everything ticked', 'Press go'],
        ['Act alone', 'Makes the changes and tells you afterwards', 'Nothing, except send any emails it drafts'],
      ] },
    ],
    numbers: [['60 days', 'that a mode remembers'], ['1 min', 'between checks for work while Endometer is closed'], ['£5', 'a week before new runs stop, unless you\'ve changed it'], ['10 mins', 'before a stuck run is given up on']],
    decisions: [
      ['How far it can go is set on the mode, not the agent', 'You might trust Finance to watch alone, but not to chase a customer.', '30 Dec 2026'],
      ['An agent can ask to change mode, but can\'t do it by itself', 'It should never be able to give itself more freedom.', '30 Dec 2026'],
      ['Suggest starts with nothing ticked, Act with approval with everything ticked', 'One is ideas to choose from. The other is work ready to go.', '30 Dec 2026'],
      ['The database checks every change again before it\'s made', 'Instructions can be misread. A rule in the database can\'t.', '30 Dec 2026'],
      ['It has three ways to finish: nothing new, worth knowing, or needs you', 'Only the last one goes in your inbox, so that stays a list of things to do.', '30 Dec 2026'],
      ['It only brings you what\'s new', 'Being told the same thing every day teaches you to ignore it.', '30 Dec 2026'],
      ['In the background it works with your access, and no more', 'The server never holds a key to the whole database.', '30 Dec 2026'],
    ],
    know: [
      'It can\'t move money, delete anything or send email. Even in Act alone, email drafts wait for you.',
      'An agent only sees its own organisation, so Finance in Personal knows nothing about Easy Repair.',
      'What it reads is sent to Claude to work on, but never your bank login.',
      'What an agent adds never sets off another automation, so they can\'t go round in circles.',
      'If Claude can\'t be reached, the run fails and lands in your inbox. It\'s never quietly skipped.',
    ],
  },
  comms: {
    idea: 'Everyone you\'re talking to in one list, whichever way you\'re talking.',
    flow: ['You text or email someone', 'They reply', 'It moves to the top here, and waits in your inbox', 'You answer, then mark it done'],
    decisions: [
      ['Your email stays in Microsoft', 'Endometer reads it as you look and doesn\'t save it, so Outlook always shows the same thing and you can stop at any time.', '2 Jan 2027'],
      ['Email doesn\'t go in the inbox by itself', 'Thousands of emails would bury your tasks. One goes in when you press Make a task.', '2 Jan 2027'],
      ['Waiting and Numbers are counted, without Claude', 'They only need who wrote and when, so they\'re free and nothing is sent to Claude.', '2 Jan 2027'],
      ['A conversation is the same one here and in the inbox', 'So nothing has to be dealt with twice. Marking it done in one does it in both.', '2 Jan 2027'],
      ['Finished ones stay in the list', 'The inbox is for what needs doing. This is where you look back at what was said.', '2 Jan 2027'],
      ['It\'s on the dashboard and in More', 'They\'re the same section, so use whichever is closer.', '2 Jan 2027'],
    ],
    know: ['It follows the organisation you\'ve chosen.', 'Texts and chats has only what\'s sent from Endometer, and the replies to it. Mail is your whole mailbox.', 'Mail is the same whichever organisation you\'ve chosen.'],
  },
  integrations: {
    idea: 'Where other services feed in, so you type less and trust it more.',
    flow: ['Your bank', 'Lunch Flow', 'Endometer', 'Money'],
    numbers: [['30 days', 'fetched again each time, for transactions the bank adds late']],
    decisions: [
      ['The bank comes through Lunch Flow', 'It holds the link to your bank, so Endometer never sees your bank login.', '29 Dec 2026'],
      ['You choose the day each account starts from', 'So years of old transactions don\'t swamp Money.', '29 Dec 2026'],
      ['Pending payments wait until the bank confirms them', 'They can change or disappear.', '29 Dec 2026'],
    ],
    know: ['Endometer only has what Lunch Flow last fetched, so a payment from an hour ago may not show yet.', 'Disconnecting keeps everything already brought in.', 'Only accounts in pounds can be connected.'],
  },
  notifications: {
    idea: 'A notification says something happened. The inbox is for what you need to do about it.',
    flow: ['Something happens', 'A card shows in the corner', 'It moves to the panel behind the logo', 'If it needs you, there\'s a task in the inbox too'],
    tables: [
      { title: 'What the colours mean', head: ['Card', 'Means', 'What you do'], rows: [
        [['busy', 'Blue'], 'In progress', 'Wait'],
        [['good', 'Green'], 'Finished', 'Nothing'],
        [['warn', 'Amber'], 'Needs you', 'Decide'],
        [['bad', 'Red'], 'Broken', 'Fix it'],
        [['plain', 'Black'], 'Worth knowing', 'Read it when you like'],
      ] },
      { title: 'When an agent finishes', head: ['The agent', 'Card', 'In your inbox?'], rows: [
        ['Found nothing new', ['good', 'Green'], 'No'],
        ['Noticed something worth knowing', ['plain', 'Black'], 'No'],
        ['Needs a decision, or stopped at its limit', ['warn', 'Amber'], 'Yes'],
        ['Couldn\'t finish', ['bad', 'Red'], 'Yes'],
      ] },
    ],
    numbers: [['8 secs', 'in the corner, unless it needs you, it\'s broken, or it\'s an agent at work or a new version'], ['1 a day', 'time for reminders, chosen by you'], ['30 days', 'of history kept']],
    decisions: [
      ['If ignoring it would leave something undone, it goes in the inbox too', 'So there\'s one list of things to do, and notifications never become a second one.', '30 Dec 2026'],
      ['Each colour tells you what to do: blue wait, green nothing, amber decide, red fix it', 'The colours match Status. Black is for things worth knowing: reminders, and what agents notice.', '30 Dec 2026'],
      ['Amber is only for decisions, never for "something might be wrong"', 'Vague warnings are soon ignored. If it matters, it needs a decision or needs fixing.', '30 Dec 2026'],
      ['The panel is behind the logo, and pushes the page over', 'You can see what happened without losing your place.', '30 Dec 2026'],
      ['Reminders go out together at one time', 'One buzz in the morning beats six through the day.', ''],
      ['Agents are the exception, and tell you straight away', 'If one needs you, waiting until tomorrow could be too late.', '30 Dec 2026'],
      ['You turn it on for each device', 'Your phone and your Mac might want different things.', ''],
    ],
    know: ['A new version of Endometer shows as a card within a minute or so. It never reloads by itself, so you won\'t lose what you\'re typing.', 'In Night mode black cards and dots are white, so you can still see them.', 'Your devices only hear about agents, processes and problems while Endometer is closed.', 'A bank problem that usually clears by itself is left for a day before it tells you.', 'Each bill, payment or launch is only mentioned once.', 'Hidden organisations are left out of the daily reminders.', 'If you use the app and a browser tab on one device, turn on just one, or you\'ll get everything twice.'],
  },
  settings: {
    idea: 'Organisations are the backbone: everything you add belongs to one.',
    decisions: [
      ['One login for everything, with a switcher', 'Life and work overlap, so you can see them together or one at a time.', ''],
      ['You hide an organisation instead of deleting it', 'It leaves your lists but keeps all its data, so you can change your mind.', '22 Dec 2026'],
      ['The arrows skip All organisations', 'You rarely need it, so it\'s only in the list and doesn\'t get in the way of switching.', '31 Dec 2026'],
      ['Each has its own colour, shown as a dot', 'When you\'re viewing everything together, you can still tell what belongs where.', ''],
    ],
    know: ['The database checks who you are on every request, so nobody can see an organisation they aren\'t in.', 'Switching organisation keeps you on the same tab.'],
  },
  features: {
    idea: 'A list of what Endometer can do, and a place to say what it should do next.',
    flow: ['New', 'Planned', 'Done'],
    decisions: [
      ['Every feature can be rated and given notes', 'It shows what\'s worth improving, and what could go.', '24 Dec 2026'],
      ['Requests live beside the features', 'So ideas aren\'t lost in chats.', '24 Dec 2026'],
    ],
    know: ['Your ratings and requests are private to you.'],
  },
  changelog: {
    idea: 'What changed and when, in plain words.',
    decisions: [
      ['It\'s written for a person, not a developer', 'You should be able to tell what\'s different without asking.', ''],
    ],
    know: ['For why something works the way it does, press the title of its section, like you just did here.'],
  },
}
