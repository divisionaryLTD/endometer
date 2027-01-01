# Claude chats in the inbox: setup

Start a chat with Claude from the inbox, or press **Move → Ask Claude about this** on a task. It stays in your inbox or a queue until you mark it done. These are Endometer's own chats: they don't appear in the Claude app.

## 1. Supabase

SQL Editor → run `supabase/migrations/20270101210000_inbox_chats.sql`.

## 2. Vercel

Chats use the same key and the same list of people as agents, so if agents work there's nothing to add. If not, follow steps 2 and 3 of [agents.md](agents.md).

Optional, in Settings → Environment Variables, for **Production** only, then redeploy:

- `CHAT_WEEKLY_LIMIT_PENCE`: no more replies once the last 7 days have cost this much. It's 500 (£5) if you leave it out. Agents have their own limit, so neither can stop the other.
- `CHAT_MODEL`: `claude-sonnet-5-6` if you leave it out. `claude-haiku-5-5` costs less, `claude-opus-5-6` more.

## How it behaves

- Replies are paid for from your Claude API credit, not your Claude subscription.
- Claude only sees the chat's own organisation: its tasks, projects and Status. It can't see Money, other organisations or the internet. What it reads is sent to Claude to work on.
- It can't change anything. It can suggest tasks, which are only added if you tick them and press the button.
- Your chats are private to you, even in an organisation you share.
- Claude carries on replying if you leave the page. You'll see New reply in the list.
- Removing a chat deletes what was said, and can't be undone. Marking it done keeps it: put it back to carry on.
- A chat never sets off an automation.
- Costs are worked out from Claude's dollar prices, so the limit is close rather than exact.
