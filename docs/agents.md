# Agents: setup

Agents look things up and get things ready in Endometer, using Claude. Each one works in modes, and a mode sets what it's told, what it can use, how far it can go alone, and its limits.

## 1. Supabase

SQL Editor → run `supabase/migrations/20261230120000_agents.sql`. If you ever run the processes SQL again, run this one after it.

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
- Runs and automations only start while Endometer is open somewhere. An automation that came due while it was closed runs once when you next open it.
- A run stops at its limit of steps or pence, or after about four and a half minutes. It can go slightly over its pence, as the last step is only counted once it's done. Costs are worked out from Claude's dollar prices, so they're close rather than exact.
- Something an agent added never sets off another automation.
