# Your mailbox in Comms: setup

Reads and sends your Microsoft 365 email in Comms → Mail. Email stays in Microsoft, so Outlook carries on working and shows the same thing. This is separate from `messages.md`, which is chats by text and email from the inbox.

## 1. Supabase

SQL Editor → run `supabase/migrations/20270102120000_mail.sql`.

## 2. Microsoft

Sign in to https://entra.microsoft.com with the account that looks after your Microsoft 365. If you bought it from GoDaddy, that's your email address and its password, as an admin.

1. **Entra ID → App registrations → New registration**.
   - Name: `Endometer`
   - Who can use it: **this organisation only** (single tenant)
   - Redirect URI: choose **Web**, then `https://www.endometer.com/more/comms`. Keep the `www`, with nothing after `comms`.
   - Press **Register**.
2. On **Overview**, copy the **Application (client) ID** and the **Directory (tenant) ID**.
3. **Certificates & secrets → New client secret**. Choose the longest time it offers. Copy the **Value** straight away, as it's only shown once. The Secret ID isn't used.
4. **API permissions → Add a permission → Microsoft Graph → Delegated permissions**. Tick `Mail.ReadWrite`, `Mail.Send`, `User.Read` and `offline_access`, and add them. If there's a **Grant admin consent** button, press it. Choose Delegated, never Application: that would open every mailbox in the organisation.

## 3. Vercel

In the Endometer project: Settings → Environment Variables. Add these for **Production** only, then redeploy:

- `MICROSOFT_CLIENT_ID`
- `MICROSOFT_TENANT_ID`
- `MICROSOFT_CLIENT_SECRET`, the Value (**Sensitive**)

`AGENT_ALLOWED_EMAILS` says who can use it, the same list as agents.

## 4. Connect

Open Comms → Mail, press **Connect to Microsoft**, and sign in with the mailbox you want.

Never put the secret in GitHub or in a chat.

## How it behaves

- Endometer doesn't save your emails. They're read from Microsoft as you look. What it keeps is the address, a locked sign-in, conversations you've stopped waiting on, and any task you make.
- Claude and agents can't see your mail. They can see a task you make from an email, as they can any task.
- **People, Receipts, Everything else** go by the sender's address, the subject, Microsoft's own sorting and whether it has an unsubscribe link. Anyone you've written to in the last 8 weeks is always People.
- **Waiting** is conversations where you wrote last, 1 to 30 days ago.
- Pictures from outside stay hidden until you press Show pictures, as they can tell the sender you've opened the email.
- Archive and Delete move an email to those folders in Microsoft, and can be undone.
- Files you attach can be up to 3 MB in all.
- New email is checked for every minute while Mail is open. There are no notifications for it yet.
- The client secret runs out on the date Microsoft shows. Before then, make a new one, put it in Vercel, redeploy, and connect again.
