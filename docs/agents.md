# Agents: setup

Agents look things up and get things ready in Endometer, using Claude. Each one works in modes, and a mode sets what it's told, what it can use, how far it can go alone, and its limits.

## 1. Supabase

SQL Editor → run `supabase/migrations/20261230120000_agents.sql`, then `supabase/migrations/20261230190000_agents_background.sql`. If you ever run the processes SQL or the first of these again, run the ones after it again too.

## 2. Claude

Make a key at https://platform.claude.com and add some credit. This is separate from a Claude subscription, and runs are paid for from it. Setting a monthly spend limit there too is a good idea.

## 3. Vercel

In the Endometer project: Settings → Environment Variables. Add these for **Production** only, then redeploy:

- `ANTHROPIC_API_KEY`: the key from step 2. Mark it **Sensitive**.
- `AGENT_ALLOWED_EMAILS`: the email you sign in to Endometer with.
- `AGENT_WEEKLY_LIMIT_PENCE` (optional): no new runs once the last 7 days have cost this much. It's 500 (£5) if you leave it out.
- `AGENT_MODEL` (optional): `claude-sonnet-5-6` if you leave it out. `claude-haiku-5-5` costs less, `claude-opus-5-6` more.

Never put `VITE_` in front of these, and never put the key in GitHub, which is public.

## 4. Endometer

More → Agents & automations → add **Finance, ready made** to an organisation, then open it and press **Run in Watch**.

## How it behaves

- An agent only sees its own organisation, and only what its mode lets it use.
- What it reads is sent to Claude to work on. For Finance that includes transactions and balances, but never your bank login or account numbers.
- **Read only** can't change anything. **Suggest** and **Act with approval** wait for you in the inbox: Suggest starts with nothing ticked, Act with approval with everything ticked. **Act alone** makes the change and tells you afterwards.
- It can put spending under a budget, and add or move tasks. It can't move money, delete anything or send email. Email drafts open in your own email app.
- The database checks every change against the mode again before making it.
- Runs and automations carry on while Endometer is closed. The database checks once a minute and calls the server, which works with your own access and nothing more. There's nothing extra to set up in Vercel.
- A run finishes in one of three ways: nothing new (a green card), something worth knowing (a black card with the insight as its headline, up to one a run), or something for you to decide (an amber card, and it lands in your inbox).
- If a background run needs you, it lands in your inbox. You also get a notification, if they're on in More → Notifications.
- The bank feed updates in the background too, about every six hours, so a morning run isn't looking at old transactions.
- Each mode remembers what it has told you, what you said no to and your notes, for 60 days. It only brings you what's new, and mentions something old again only if it's serious and still not sorted after a week. **Start fresh** in the mode makes it forget. Steps of a process always report in full.
- A run stops at its limit of steps or pence, or after about four and a half minutes. It can go slightly over its pence, as the last step is only counted once it's done. Costs are worked out from Claude's dollar prices, so they're close rather than exact.
- Something an agent added never sets off another automation.
