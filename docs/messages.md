# Chat with people by text and email: setup

In the inbox, choose **Chat** in the add box to text or email someone. Replies come back to the same row. Texts go through Twilio and email through Resend, the same two services as Easy Repair's admin panel. Set up either or both.

## 1. Supabase

SQL Editor → run `supabase/migrations/20270102020000_messages.sql`.

## 2. Texts

Endometer needs a number of its own. Don't use Easy Repair's chat number: a number sends its replies to one place, so Easy Repair would stop getting them.

1. In Twilio, buy a UK mobile number that can send and receive SMS.
2. Open the number. Under **A message comes in**, choose **Webhook**, `https://www.endometer.com/api/message-in`, **HTTP POST**. Keep the `www`.
3. In Vercel, in the Endometer project: Settings → Environment Variables. Add these for **Production** only:
   - `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` (the token marked **Sensitive**)
   - `TWILIO_CHAT_NUMBER`, the new number, like `+447…`

## 3. Email

1. In Resend, add a domain just for this, like `mail.endometer.com`, and turn on **receiving** for it. Add the DNS records it shows where endometer.com is managed. Use a subdomain, so your normal email isn't affected.
2. In Resend → Webhooks, add `https://www.endometer.com/api/message-in` with the events `email.received`, `email.delivered`, `email.bounced`, `email.failed` and `email.suppressed`. Copy its signing secret.
3. In Vercel, add these for **Production** only:
   - `RESEND_API_KEY` (**Sensitive**), with full access, as it has to read replies
   - `RESEND_INBOUND_SECRET`, the signing secret (**Sensitive**)
   - `MESSAGE_EMAIL_DOMAIN`, like `mail.endometer.com`
   - `MESSAGE_EMAIL_FROM`, only if you want emails to come from your own address, like `you@yourbusiness.co.uk`. Without it they come from `chat@` the domain above

To use your own address, add its domain to Resend as well, for **sending only**. Never turn on receiving for a domain that already has a mailbox, or add Resend's receiving MX record to it: your normal email would stop arriving.

## 4. Finish

`AGENT_ALLOWED_EMAILS` says who can use it, the same list as agents and Claude chats. Redeploy, then **open the inbox once**: that's what lets replies in. Do the same if you ever change a Twilio or Resend key. Text or email yourself to try it, and reply.

Never put the keys in GitHub or in a chat.

## How it behaves

- Every organisation texts from the one number. Emails show the organisation's name, or the one you give it in More → Settings → Edit → **Name on emails** (run `supabase/migrations/20270102030000_email_sender_name.sql` first).
- Cmd or Ctrl + Enter sends. Enter starts a new line.
- Under each message it says Sent, Delivered or Not sent, and why.
- UK numbers can't send pictures, so a photo in a text goes as a link. Anyone with the link can open it. Files on an email are attached, up to 25 MB.
- If someone texts a picture, the chat says so, and you open it in Twilio.
- A reply to a chat you've marked done brings it back. A text from a number you've never messaged starts a new chat, in the organisation you last messaged from.
- Email only lands here if it's a reply to one you sent from Endometer. It isn't a mailbox.
- What people attach to an email is kept by Resend, for as long as your plan keeps it. Save anything you need.
- Claude and agents see a chat's name, as they do any inbox row, but not what was said.
- Removing a chat deletes what was said, and can't be undone.
- If Endometer shares a Resend account with Easy Repair, a reply from someone with an open job there is also filed on that job.
- Twilio and Resend charge for what's sent. There's no limit in Endometer, so set a spending alert in Twilio.
