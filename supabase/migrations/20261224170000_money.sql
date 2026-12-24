-- Money: accounts, bills, subscriptions, money owed to you, transactions and budgets, shown on the Dashboard.
-- Run in the ENDOMETER project, after the earlier migrations: SQL Editor → New query → paste → Run.
-- Safe to run again, including if you ran an earlier version of this file.

create table if not exists public.money (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,
  kind text not null,                           -- account, bill (money out), owed (money in) or budget (a monthly limit)
  title text not null check (length(trim(title)) > 0),
  amount numeric(12, 2) not null default 0,     -- pounds; an account can be below zero
  due date,                                     -- when a bill leaves, or when you expect to be paid
  repeat text not null default 'once',
  done boolean not null default false,          -- paid or received: it's now a transaction
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind = 'account' or amount >= 0)
);
alter table public.money add column if not exists done_on date;     -- the day it was paid or received
alter table public.money add column if not exists subscription boolean not null default false;
update public.money set done_on = updated_at::date where done and done_on is null;
-- Which budget a bill counts towards. Deleting a budget keeps the bills.
alter table public.money add column if not exists budget_id uuid references public.money (id) on delete set null;
alter table public.money drop constraint if exists money_kind_check;
alter table public.money add constraint money_kind_check check (kind in ('account', 'bill', 'owed', 'budget'));
alter table public.money drop constraint if exists money_repeat_check;
alter table public.money add constraint money_repeat_check check (repeat in ('once', 'weekly', 'monthly', 'yearly'));
create index if not exists money_org_idx on public.money (org_id);
create index if not exists money_budget_idx on public.money (budget_id);

-- Same rule as every other table: only members of the organisation can see or change its money.
alter table public.money enable row level security;
drop policy if exists "money: members all" on public.money;
create policy "money: members all" on public.money for all to authenticated
  using (public.is_member(org_id)) with check (public.is_member(org_id));
grant select, insert, update, delete on public.money to authenticated;

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
