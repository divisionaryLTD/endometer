# Bank feed: setup

Puts your real balance and transactions in Money. Endometer reads them through Lunch Flow, a paid service with access to UK banks. It's read-only.

## 1. Lunch Flow

1. Sign up at https://www.lunchflow.app and connect your bank. Your bank asks you to approve access, and will ask again every so often.
2. Go to **Destinations**, add an **API** destination and copy its key. It's shown once.

## 2. Supabase

SQL Editor → run `supabase/migrations/20261229230000_bank_feed.sql`.

## 3. Vercel

In the Endometer project: Settings → Environment Variables. Add these for **Production** only, then redeploy:

- `LUNCHFLOW_API_KEY`: the key from step 1. Mark it **Sensitive**.
- `BANK_ALLOWED_EMAILS`: the email you sign in to Endometer with.

Never put `VITE_` in front of either, and never put the key in GitHub, which is public.

## 4. Endometer

More → Integrations → choose the organisation and start date for each account, then **Connect**. If you already type that account's balance into Money, pick it under **In Money** so it isn't counted twice.

## How it behaves

- Accounts update when you open the dashboard, if it's been over three hours. While Endometer is closed they update about every six hours, once the agents background SQL has been run. **Update** does it straight away, but Lunch Flow only has what it last fetched from the bank.
- Pending payments are left out until the bank confirms them.
- A transaction with the same amount as a bill or payment you entered, around the same day, waits under **Already entered?** in Money.
- For a bill whose amount changes, use **Match to a bill** beside the transaction.
- Removing a bank transaction from Money keeps it out for good.
- If Lunch Flow gives the account a new id after you reconnect it, disconnect it in Endometer, then connect the new one and pick the same account under **In Money**.
