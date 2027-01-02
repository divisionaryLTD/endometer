# Endometer

One place for everything personal and business: a dashboard of where everything stands, an inbox of the major things that need doing, and room to grow.
React (Vite) on Vercel, with Supabase for sign-in and data. Same stack as Dialbase.

## What's in it

**Organisations.** Each business or part of life is an organisation, such as Easy Repair, Zensite, Dialbase, Endometer or Personal. On first sign-in you pick the ones to start with. The selector under the logo shows **All organisations** together or focuses on one; its arrows only go through single organisations. Everything you add belongs to an organisation, and each has its own colour. Manage them in More → Settings (or **Manage organisations** in the selector): add, rename, recolour, upload an icon, or hide one. Hidden organisations leave the selector, lists and dashboard, but keep all their data.

The navigation has three sections (Dashboard, Inbox and More), the same on desktop (sidebar) and mobile (bottom bar, with the E logo).

**Dashboard.** The title is Today, with the date. The arrows and dots switch between three panels (swiping and the left/right arrow keys work too, and it remembers the last one):
- **Overview:** needs you, waiting on others, money to sort, done, items in progress, and the next three things that need you.
- **Schedule:** a sample day until Outlook is connected.
- **Pinned:** the dashboard's own set of sections, always opening on **Money** (Overview: free to spend, this month's in and out with any surplus or shortfall, bills and subscriptions, owed to you, accounts. Transactions: everything paid and received, by month. Subscriptions: every subscription and bill found in your payments, a tile a month, worked out in `src/lib/recurring.js`; the rows you show or hide are saved on your account as `sub_rows`, and how often you've said one is paid as `sub_often`. Payment Run: the month's payments in order with the balance after each, worked out in `src/lib/paymentRun.js`. Budget: monthly limits, with what's spent, due and left. Scenarios: the months ahead if nothing changes, against up to three versions of your own, worked out in `src/lib/scenarios.js` from Payment Run's sums), then **Status**, **Tracking**, **Performance**, and pinned Apps and Artifacts. Balances are typed in by hand, or come from your bank once it's connected in More → Integrations.
  - **Status:** the components of each organisation, with a status and progress worked out from its cards (done out of all), or set by hand with Manually give %. The overall bar is their average. Opening one shows its details and activity, and its tasks under Backlog (left out of the progress), Now, Next, Later (NNL) and Done, where ticked tasks go; drag tasks between columns.
  - **Tracking:** log habits (yes or no) and numbers for any day, each with a daily, weekly or monthly target. Daily ones can be due on chosen days only. Some targets count themselves for their organisation: inbox zero reached (or every organisation you haven't hidden, in All organisations, with the times it was cleared, noted by the database in `inbox_zeros`), inbox things finished, items finished, launches gone live, money received, 75% or more of the day's Schedule ticked off (worked out in `src/lib/schedule.js`), changelog entries added (the same for every organisation). Changing a target only affects today onwards, and stopping one keeps its past days.
  - **Performance:** a day, week, month and year calendar. A day is good when 75% or more of its daily targets were hit, okay from 50%, and off below that. Weekly and monthly targets are shown separately and don't change a day's rating. The sums live in `src/lib/tracking.js`. Inbox things and items count on the day they were last changed after being finished, so deleting a finished one takes it off that day.

**Inbox.** The main inbox, where things land, plus your queues. A queue is an ordered list with the next one up highlighted. Waiting and Money are built in (they can be hidden, not deleted), and you can add your own for one organisation or all. Queues can be kept together in **groups**: each group belongs to one organisation and holds only its queues. Switch between **Tabs** and **Side by side**. Move things by dragging or with the Move menu. A row can also be a **Chat** with someone by text and email, whose replies come back to it: setup is in `docs/messages.md`. Or it can be a **Claude chat**: started from the add box, or on a task with Ask Claude about this. Claude sees that organisation's tasks, projects and Status, can search the web and read attached files, and can suggest tasks to add. The **beta switch** at the top makes new chats real ones on your Claude account instead, in a window over the inbox, or in the Claude app. Setup is in `docs/inbox-chats.md`. **Settings** there (also in More → Settings) has the view and where chats open, saved on each device.

**More.** A hub of sections:
- **Admin:** todos (the Todo items, tick to finish), Money totals, Plans & travel (a placeholder for now), and your organisations.
- **Comms:** your Microsoft 365 mailbox (`src/components/Mail.jsx`, setup in `docs/mail.md`), who you're waiting on and reply times (`MailWaiting.jsx`), and every conversation by text and email, finished ones too (`src/components/Comms.jsx`, also in the dashboard's Pinned panel). Each is a row in the inbox.
- **Artifacts:** save links to experiments, hosted pages and artifacts, mark them Keep or Experiment, pin them, open them on the go.
- **Apps:** a launcher for apps inside Endometer. The list lives in `src/lib/apps.js`. Pin an app to the menu, where it sits under a Pinned heading below More (on a computer only; the phone bottom bar always has three sections), or to the dashboard's Pinned panel. Pins are saved on your Supabase account (`app_pins` in the user's metadata), so they follow you across devices.
  - **Launch:** plan and track sites, pages and content going live. Set a go-live date and repeat it weekly or monthly; pressing **Go live** books the next one in.
- **Items:** todos, projects and processes on a board from Backlog to In progress, On hold and Done. Open a project to see its tasks: they live in the inbox and queues, and each can be linked to one project or none.
- **Settings:** organisations (add, rename, colour, icon, hide), Day/Night, your account, and resetting demo data.
- **Features:** everything Endometer does (the list lives in `src/lib/features.js`), with your 0 to 5 star ratings and notes. A second tab holds your feature requests, marked New, Planned or Done. Requests can also start a Claude Code chat once that's set up: see `docs/claude-chats.md`.
- **Changelog:** every change, newest first. Add a line to `src/lib/changelog.js` with each change.
- **Integrations:** the bank feed. Connects accounts from Lunch Flow, so Money has the real balance and transactions. Anything that looks like a bill you've already entered waits to be matched. Setup is in `docs/bank-feed.md`.
- **Agents & automations:** assistants that work in modes. A mode sets an agent's instructions, what it can use, how far it can go alone and its limits. Run one yourself, give it a step of a process, or start it with an automation. Anything that needs you lands in the inbox, and Activity keeps a record. Setup is in `docs/agents.md`.
- **Cards:** something starting, finishing or breaking shows as a card in the corner (`src/components/Cards.jsx`, `src/lib/cards.js`). The logo opens a panel with all of them, beside a **Today** tab (`src/components/Today.jsx`): quick capture, today's Schedule, a few widgets, your todos, notes by day, and the inbox with one queue. The database makes them, with triggers on agent runs, process runs and bank accounts in `supabase/migrations/20261230210000_cards.sql`. If one needs you, a task lands in the inbox and ticks itself off once it's sorted.
- **Notifications:** turn them on for each device (Mac Dock app, browser or phone), and choose what shows in the corner, goes in your inbox or reaches your devices. Every minute the database checks what's due and calls `api/push.js`, which delivers it. The words and rules are in `notify_collect()` in `supabase/migrations/20261230210000_cards.sql`.
- Analytics, Calendar & travel, Documents, Notes & ideas and Tools & calculators show as coming soon. The list lives in `src/pages/more/sections.js`.

**Insights.** Press a section's title to see the thinking behind it: the idea, how things move through it, its numbers, the decisions made and why, and what's worth knowing. It's all in `src/lib/insights.js`. When a change alters how a section works, or settles something, update its entry there too, and give a new section one.

**Day and Night.** The moon/sun button in the sidebar (top bar on mobile).

Without Supabase keys the app runs in **demo mode**: sample data, kept in that browser only.

## Run it locally

```bash
npm install
cp .env.example .env.local   # then fill in the two Supabase values (or leave them out for demo mode)
npm run dev
```

## Put it live on endometer.com

### 1. Supabase (database and logins)

1. Create a project at supabase.com. Pick the **London (eu-west-2)** region.
2. **SQL Editor → New query**, paste all of `supabase/migrations/20261221000000_init.sql`, and **Run**. It creates the tables and the rules that let each user see only their own organisations' data. It's safe to run again.
   Then do the same with `supabase/migrations/20261221120000_launches.sql` (the Launch app's table), then `supabase/migrations/20261222090000_org_icons_hidden.sql` (organisation icons and hiding), then `supabase/migrations/20261224000000_features.sql` (feature ratings and requests), then `supabase/migrations/20261224150000_queues.sql` (queues), then `supabase/migrations/20261224170000_money.sql` (Money), then `supabase/migrations/20261224200000_notifications.sql` (notifications), then `supabase/migrations/20261224200000_tracking.sql` (Tracking and Performance), then `supabase/migrations/20261224210000_components.sql` (Status), then `supabase/migrations/20261225100000_component_in_progress.sql` (the In progress status), then `supabase/migrations/20261228210000_component_issue.sql` (the Issue status), then `supabase/migrations/20261228220000_component_warning.sql` (the Warning status), then `supabase/migrations/20261228230000_component_manual_progress.sql` (progress from cards, or given by hand), then `supabase/migrations/20261228240000_component_backlog.sql` (the Backlog column), then `supabase/migrations/20261229100000_project_tasks.sql` (tasks in projects), then `supabase/migrations/20261229110000_processes.sql` (processes), then `supabase/migrations/20261229190000_events.sql` (the calendar), then `supabase/migrations/20261229200000_events_missed.sql` (marking events as didn't happen), then `supabase/migrations/20261229210000_routine.sql` (the daily routine and ticking off), then `supabase/migrations/20261229220000_roadmap.sql` (the roadmap and project dates), then `supabase/migrations/20261229230000_bank_feed.sql` (the bank feed), then `supabase/migrations/20261230120000_agents.sql` (agents), then `supabase/migrations/20261230190000_agents_background.sql` (agents while Endometer is closed), then `supabase/migrations/20261230210000_cards.sql` (notifications in the app), then `supabase/migrations/20261230220000_cards_amber.sql` (amber cards), then `supabase/migrations/20261230230000_agent_insights.sql` (what agents notice), then `supabase/migrations/20261230240000_tracking_changelog.sql` (counting changelog entries in Tracking), then `supabase/migrations/20261230250000_inbox_zero.sql` (inbox zero in Tracking), then `supabase/migrations/20261230260000_inbox_zero_per_org.sql` (inbox zero for each organisation as well as all of them), then `supabase/migrations/20261231150000_queue_groups.sql` (queue groups), then `supabase/migrations/20261231170000_payment_runs.sql` (Payment Run), then `supabase/migrations/20261231190000_tracking_schedule.sql` (the Schedule target), then `supabase/migrations/20270101190000_day_notes.sql` (notes in Today), then `supabase/migrations/20270101210000_inbox_chats.sql` (Claude chats in the inbox), then `supabase/migrations/20270101230000_chat_beta.sql` (files in chats, and chats in Claude), then `supabase/migrations/20270102000000_chat_in_app.sql` (chats in the Claude app), then `supabase/migrations/20270102010000_chat_summaries.sql` (summaries and copies of them), then `supabase/migrations/20270102020000_messages.sql` (chat by text and email), then `supabase/migrations/20270102030000_email_sender_name.sql` (the name on an organisation's emails), then `supabase/migrations/20270102120000_mail.sql` (your mailbox in Comms).
3. **Authentication → URL Configuration:**
   - Site URL: `https://endometer.com`
   - Redirect URLs: add `https://endometer.com/**` and `http://localhost:5173/**`
4. **Project Settings → API:** copy the **Project URL** and the **anon public** key for step 2.
5. For launch: once your account exists, go to **Authentication → Sign In / Providers** and turn off "Allow new users to sign up", so strangers can't create accounts. Endometer is personal.

### 2. Vercel (hosting)

1. Put this folder in the GitHub repo (`divisionaryLTD/endometer`), then in Vercel: **Add New → Project → import the repo**. Vercel detects Vite. Leave the build settings as they are.
2. Before deploying, open **Environment Variables** and add:
   - `VITE_SUPABASE_URL` = the Project URL
   - `VITE_SUPABASE_ANON_KEY` = the anon public key
3. **Deploy.** You'll get a `*.vercel.app` address to test on.

### 3. The domain

1. In the Vercel project: **Settings → Domains → Add** `endometer.com`. Let it add `www.endometer.com` as a redirect too.
2. At the registrar where endometer.com is managed, add the records Vercel's domain card shows:
   - an **A** record for `@` (usually `76.76.21.21`, but copy the value on your card)
   - a **CNAME** for `www` pointing to the target on your card.
   Delete any old A or AAAA records on `@` first. Leave MX records alone so email keeps working.
3. Wait for the domain card to go green (minutes to a few hours). Vercel adds HTTPS automatically.

### 4. On your phone

Open endometer.com, then **Share → Add to Home Screen** (iPhone) or **⋮ → Install app** (Android). It opens full screen with the E icon.

## Data model

- `organisations` (name, sender (the name on its emails, if it's different), colour, icon as a small PNG data URL, hidden) and `org_members` (owner, admin or member). New organisations are created with `create_organisation()`, which makes you the owner.
- `inbox`: title, note, due (free text), bucket (`attention`, `waiting`, `money`), done, queue_id (empty = the inbox, or Waiting/Money by its bucket), position, project_id (the `items` row of type `project` it's for, in the same organisation; empty = no project), run_id and step_no (set on a step of a process run).
- `inbox_chats`: inbox_id (the row it's on), status (`idle`, `replying`, `failed`), problem, unread, last, stop, url (its chat on claude.ai) and in_claude (it opens there). `inbox_chat_messages`: by_claude, body, tasks (ones Claude suggested, and your answer), files (kept in the private `chat-files` storage bucket), sources. `inbox_chat_spend`: what each reply cost. They belong to you, and are changed by the functions in the chats SQL.
- `mail_accounts`: the connected mailbox's address and its locked sign-in. `mail_quiet`: conversations you've stopped waiting on. They belong to you. No emails are saved.
- `message_chats`: inbox_id (the row it's on), name, phone, email, channel (last used), code (in the address email replies go to), unread, failed, last. `message_lines`: theirs, channel, address, subject, body, original, files, status, problem. `message_hooks`: the scrambled key that lets the server add replies. They belong to you.
- `queues`: name, org_id (empty = all organisations), bucket (only on the built-in Waiting and Money), hidden, position. They belong to you.
- `items`: title, type (`todo`, `project`, `process`), status (`backlog`, `progress`, `hold`, `done`).
- `events`: title, start_on, end_on (the last day), start_time and end_time (empty = all day), repeat (`once`, `weekly`, `fortnightly`, `monthly`, `yearly`), repeat_until, skips (start dates taken out of a repeating event), missed (start dates that didn't happen), color (empty = the organisation's), notes.
- `routine`: title, at_time (empty = any time), days (Monday = 1), start_on, ended_on (the first day it no longer shows; the day after start_on for a one-off).
- `schedule_ticks`: day, and the routine_id or event_id ticked off on it.
- `roadmap`: title, start_on, end_on (empty = a milestone; both empty = no date yet), lane (`now`, `next`, `later`; empty = worked out from its dates), done, color, notes. `items` also has start_on and end_on, used by projects.
- `process_steps`: process_id (an `items` row of type `process`), title, queue_id and bucket (where it lands), position.
- `process_runs`: process_id, number, steps (its own copy, so changing the blueprint never changes a run already going), step (the one it has reached), status (`running`, `done`, `stopped`). Started with `start_process()`. A trigger on `inbox` brings in the next step when one is finished.
- `links`: title, url, status (`keep`, `experiment`), pinned.
- `launches`: title, kind (`site`, `page`, `content`), url, go_live (date), repeat (`once`, `weekly`, `monthly`), live, live_on (date).
- `money`: kind (`account`, `bill`, `owed`, `budget`), title, amount (pounds), due, repeat (`once`, `weekly`, `monthly`, `yearly`), subscription, done, done_on, budget_id (the `budget` row a bill counts towards; a budget's amount is its monthly limit). A `bill` or `owed` row that's done is a transaction.
- `bank_accounts`: money_id (its `money` account row), external_id (Lunch Flow's id), linked, from_on, synced_at, problem. `bank_transactions`: everything the bank has sent, with the `money` row each became or was matched to. `money.from_bank` (`account`, `added`, `matched`) marks rows the bank vouches for.
- `payment_runs`: month (`2027-01`, or `settings`), plan (days moved, order, what's in or left out, money planned; or your overdrafts, spare money, everyday spending, usual money in, chosen accounts and scenarios). It belongs to you.
- `trackers`: title, kind (`check`, `count`, or one that counts itself: `inbox`, `items`, `launches`, `money_in`, `changelog`, `inbox_zero`, `schedule`), unit, target, period (`day`, `week`, `month`), days (when a daily one is due, Monday = 1), history (earlier targets), start_on, ended_on.
- `tracker_logs`: tracker_id, day, amount. Several in a day add up.
- `feature_feedback`: your rating (0 to 5) and notes on each feature.
- `feature_requests`: title, details, status (`new`, `planned`, `done`).
- `claude_chats`: links to Claude chats started from a request.
- `agents`: title, about, paused. `agent_modes`: agent_id, title, instructions, level (`read`, `suggest`, `approve`, `alone`), tools, max_steps, max_pence, next_id (the mode it may ask to change to).
- `agent_runs`: agent_id, mode (its own copy), inbox_id (the step it's doing, or where it needs you), status (`queued`, `running`, `waiting`, `done`, `limit`, `failed`, `closed`), summary, log, actions, steps, pence. Changed only by the functions in the agents SQL.
- `notifications`: kind (`busy`, `good`, `warn`, `bad`, `plain`), ref (what it's about, so a card changes in place), title, body, url, go (its button), at, dismissed_at. They belong to you. `inbox.about` marks a task Endometer added, so it can tick it off. `notify_prefs` holds your choices.
- `agent_automations`: kind (`transaction`, `inbox`, `daily`, `weekly`, `monthly`), at_time, day, mode_id or process_id, enabled. `process_steps.mode_id` is the agent that does a step (empty = you).

The three Features tables and your queues belong to you, and only you can see them. Every other row belongs to an organisation. Row level security is on for every table: you only see and change data in organisations you're a member of. "All organisations" simply lists everything you can see.

## Project layout

- `src/lib/api.js`: all data access (Supabase, or demo mode in the browser).
- `src/lib/useList.js`: loads a table for the chosen organisation, with add, update and remove.
- `src/lib/useQueues.js`: your queues, and which one each inbox row is in.
- `src/lib/useProjects.js`: projects, and linking tasks to them.
- `src/lib/useProcesses.js`: processes, their steps and runs.
- `src/lib/agents.js`: agents, and starting their runs while the app is open. `src/lib/agentModes.js`: levels, tools and ready-made agents. `api/agent.js`: does a run with Claude.
- `src/lib/chats.js`: Claude chats in the inbox. `api/chat.js`: writes Claude's replies. `api/_claude.js`: asking Claude and its prices, shared with agents. `api/claude-inbox.js`: starts a chat on your Claude account (`api/_routine.js`, shared with Send to Claude). `src/lib/claudeApp.js`: opens the Claude app with a message. `src/components/ClaudeCopy.jsx`: the copy of one, to read. `src/lib/inboxPrefs.js`: how the inbox looks on this device.
- `api/mail.js`: your mailbox, through Microsoft Graph (`api/_graph.js`). `src/lib/mailSort.js`: works out kinds, waiting and reply times. `src/components/EmailBody.jsx`: shows an email safely sealed off.
- `src/lib/messages.js`: chats with people. `api/message.js`: sends texts and emails. `api/message-in.js`: takes in replies from Twilio and Resend. `api/_messages.js`: talking to both.
- `src/App.jsx`: sign-in, organisations, theme, and the sidebar/bottom bar.
- `src/pages/`: Dashboard, Inbox, More, and `more/` for each section.
- `public/`: logo, favicon (the E from the wordmark), app icons and web manifest.

## Next steps

- Connect Outlook (Microsoft Graph) for the Schedule panel and mail into the inbox.
- Analytics: time and money across organisations.
- Processes: steps that do something without an agent, and steps that only carry on if something is true. Agents: send email once Outlook is connected.
- Bring the artifacts and items from the demo into your live account (the demo keeps them in the browser only).
