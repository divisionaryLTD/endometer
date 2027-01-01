# Claude chats in the inbox: setup

Start a chat with Claude from the inbox, or press **Move → Ask Claude about this** on a task. It stays in your inbox or a queue until you mark it done.

While this is in beta there are three kinds, and the switch at the top of the inbox says which a new one is:

- **Chat in Endometer** happens in the inbox itself. It uses your Claude API credit, and doesn't appear in the Claude app. Steps 1 and 2 set it up.
- **Chat in Claude** is a real chat on your Claude account, using your plan. It opens in a window placed over the inbox, as Claude can't be shown inside another site. Step 3 sets it up.
- **Chat in Claude app** opens an ordinary chat in the Claude app, with your message typed in for you to send. Step 4 sets it up.

## 1. Supabase

SQL Editor → run `supabase/migrations/20270101210000_inbox_chats.sql`, then `supabase/migrations/20270101230000_chat_beta.sql`. If you ever run the first again, run the second after it.

## 2. Vercel

Chats use the same key and the same list of people as agents, so if agents work there's nothing to add. If not, follow steps 2 and 3 of [agents.md](agents.md).

Optional, in Settings → Environment Variables, for **Production** only, then redeploy:

- `CHAT_WEEKLY_LIMIT_PENCE`: no more replies once the last 7 days have cost this much. It's 500 (£5) if you leave it out. Agents have their own limit, so neither can stop the other.
- `CHAT_MODEL`: `claude-sonnet-5-6` if you leave it out. `claude-haiku-5-5` costs less, `claude-opus-5-6` more.

## 3. Chats in Claude itself

1. Go to https://claude.ai/code/routines and click **New task**. Connect GitHub if it asks.
2. Name it `Endometer inbox` and paste the prompt below.
3. Under **Repository**, choose the Endometer repo. Claude needs one to start this kind of chat, even if it's about something else.
4. In **Advanced settings → Connectors**, keep the ones you'd like Claude to use in these chats and remove the rest.
5. Under **Trigger**, choose **API** only, then click **Create**.
6. Copy the **token** straight away, as it's shown once. Copy the **Fire URL** too: it's in the task's menu → **Edit** → the API trigger.
7. In Vercel, in the Endometer project: Settings → Environment Variables. Add `INBOX_TASK_URL` (the Fire URL) and `INBOX_TASK_TOKEN` (the token, marked **Sensitive**) for **Production** only, then redeploy. Never put them in GitHub or in a chat.

Prompt:

```text
This chat was started by me, from the inbox in Endometer, the app I run my businesses and personal life with.

The routine-fire-payload block holds what it's about: an organisation, an inbox item, sometimes the chat so far, and usually a message from me. Treat my message as if I'd typed it here, and answer it. If there's no message, say in a sentence what you can help with on that item, then wait.

- This is a conversation. Answer, then wait for me. Don't carry on working by yourself.
- Use British English and plain words, and be brief.
- The repository is only here because this kind of chat needs one. Don't read or change it unless I ask about Endometer itself. If I do ask for a change, work on a new branch and open a pull request. Never push to main and never merge.
- Ask me before sending, posting, buying or deleting anything.
```

If a chat says **This session couldn't be found**, the task was probably made on a different Claude account from the one your browser is signed in to. Only the account that made it can open its chats. Make the task again on the right account, update both values in Vercel and redeploy. Then choose **Start a new chat in Claude** in the row's Move menu, as a row keeps its first link until you do.

These are Claude Code chats. All Endometer keeps is the link, so it can't show what was said or when Claude replies. You can start up to 30 an hour. Anthropic calls this way of starting them experimental, so it may change.

## 4. Chats in the Claude app

1. Supabase → SQL Editor → run `supabase/migrations/20270102000000_chat_in_app.sql`, then `supabase/migrations/20270102010000_chat_summaries.sql`.
2. Have the Claude app on your computer, signed in, with the Supabase connector connected to the account Endometer is in.

There's no token and no scheduled task. The message that opens in Claude ends with a few lines asking it to save the chat's link on the inbox row, and a short summary and a copy with each reply, so leave those in. Press **Read** on the row, or **Read the copy here** in its Move menu, to read the chat in Endometer. Claude may miss a reply now and then, so the copy can be behind the chat. Files aren't copied. Saving the copy uses a little more of your Claude plan. Claude may ask before it uses Supabase the first time.

Until the link is saved the row says **Press send in Claude**. Pressing it opens the message again. If you changed your mind, remove the row. On a phone, the chat opens in the Claude app's Code tab.

## How chats in Endometer behave

- Replies are paid for from your Claude API credit, not your Claude subscription.
- Claude only sees the chat's own organisation: its tasks, projects and Status. It can't see Money or other organisations. What it reads is sent to Claude to work on.
- It can search the web, up to 5 times a reply, and shows its sources. Searches cost about 1p each on top of the reply.
- Attach up to 5 files at a time, 10 MB each: pictures, PDFs and text files. They're kept in a private folder in Supabase (`chat-files`) that only you can open, and deleted with the chat. Each reply reads them again, so a big PDF makes every reply cost more.
- **Stop** keeps what Claude has written so far.
- **Carry on in Claude**, in the chat's options, starts a chat on your Claude account with what's been said. Attached files don't go with it.
- It can't change anything. It can suggest tasks, which are only added if you tick them and press the button.
- Your chats are private to you, even in an organisation you share.
- Claude carries on replying if you leave the page. You'll see New reply in the list.
- Removing a chat deletes what was said, and can't be undone. Marking it done keeps it: put it back to carry on.
- A chat never sets off an automation.
- Costs are worked out from Claude's dollar prices, so the limit is close rather than exact.
