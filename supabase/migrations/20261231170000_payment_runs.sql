-- Payment Run: the order you plan to pay things in, a month at a time.
-- Run in the ENDOMETER project, after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.

-- One row a month ('2027-01'), and one called 'settings' for your overdrafts, spare money and everyday spending.
create table if not exists public.payment_runs (
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  month text not null check (month = 'settings' or month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  plan jsonb not null default '{}' check (jsonb_typeof(plan) = 'object' and length(plan::text) < 60000),
  updated_at timestamptz not null default now(),
  primary key (user_id, month)
);

-- It's your own plan: nobody else in an organisation can see or change it.
alter table public.payment_runs enable row level security;
drop policy if exists "own payment runs" on public.payment_runs;
create policy "own payment runs" on public.payment_runs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.payment_runs from anon, authenticated;
grant select, insert, update, delete on public.payment_runs to authenticated;

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
