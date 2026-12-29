-- Bank feed: real balances and transactions in Money, read through Lunch Flow (see docs/bank-feed.md and api/bank.js).
-- Run in the ENDOMETER project, after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.

-- Rows the bank vouches for: a connected account, a transaction it added, or something you entered that was matched to one.
alter table public.money add column if not exists from_bank text check (from_bank in ('account', 'added', 'matched'));

-- An account at the bank. It's kept when you disconnect, so connecting again carries on without duplicates.
create table if not exists public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete cascade,
  money_id uuid unique references public.money (id) on delete set null,   -- its row under Accounts in Money
  external_id text not null unique,             -- Lunch Flow's id for it
  name text not null,
  institution text,
  linked boolean not null default true,
  from_on date not null default current_date,   -- nothing before this day is brought in
  synced_at timestamptz,                        -- the last time it updated without a problem
  problem text,                                 -- why the last update failed, in plain words
  created_at timestamptz not null default now()
);

-- Every transaction the bank has sent. One stays here after its Money row is removed, so it never comes back.
create table if not exists public.bank_transactions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.bank_accounts (id) on delete cascade,
  external_id text not null,
  day date not null,
  amount numeric(12, 2) not null,               -- below zero is money out
  title text not null,
  sorted boolean not null default false,        -- false = might be something you already entered: waiting for you to say
  money_id uuid references public.money (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (account_id, external_id)
);
create index if not exists bank_transactions_day_idx on public.bank_transactions (account_id, day);
create index if not exists bank_transactions_money_idx on public.bank_transactions (money_id);

-- You can only see and change these in organisations you're a member of.
alter table public.bank_accounts enable row level security;
alter table public.bank_transactions enable row level security;
drop policy if exists "bank_accounts: members all" on public.bank_accounts;
create policy "bank_accounts: members all" on public.bank_accounts for all to authenticated
  using (public.is_member(org_id)) with check (public.is_member(org_id));
drop policy if exists "bank_transactions: members all" on public.bank_transactions;
create policy "bank_transactions: members all" on public.bank_transactions for all to authenticated
  using (exists (select 1 from public.bank_accounts a where a.id = account_id and public.is_member(a.org_id)))
  with check (exists (select 1 from public.bank_accounts a where a.id = account_id and public.is_member(a.org_id)));
revoke all on public.bank_accounts, public.bank_transactions from anon;
grant select, insert, update, delete on public.bank_accounts, public.bank_transactions to authenticated;

-- The functions below run as the signed-in person, so the rules above apply inside them too.

-- What a bank transaction might already be: the same amount, the same way, around the same day, in any organisation.
create or replace function public.bank_candidates(p_day date, p_amount numeric) returns setof public.money
language sql stable set search_path = public as $$
  select m.* from money m
  where m.kind = case when p_amount < 0 then 'bill' else 'owed' end
    and m.amount = abs(p_amount) and m.from_bank is null
    and case when m.done then abs(coalesce(m.done_on, m.updated_at::date) - p_day) <= 7
             else m.due is null or abs(m.due - p_day) <= 10 end
  order by abs(coalesce(m.done_on, m.due, p_day) - p_day), m.created_at
$$;

-- Adds a bank transaction to Money as its own row.
create or replace function public.bank_keep(p_tx uuid) returns void
language plpgsql set search_path = public as $$
declare t bank_transactions; o uuid; m uuid;
begin
  select * into t from bank_transactions where id = p_tx and not sorted for update;
  if not found then return; end if;
  select org_id into o from bank_accounts where id = t.account_id;
  insert into money (org_id, kind, title, amount, done, done_on, from_bank)
    values (o, case when t.amount < 0 then 'bill' else 'owed' end, t.title, abs(t.amount), true, t.day, 'added') returning id into m;
  update bank_transactions set sorted = true, money_id = m where id = t.id;
end $$;

-- Adds everything waiting that can't be something you already entered. The rest wait for you.
create or replace function public.bank_sort() returns void
language plpgsql set search_path = public as $$
declare t record;
begin
  for t in select x.id, x.day, x.amount from bank_transactions x join bank_accounts a on a.id = x.account_id
           where not x.sorted and a.linked order by x.day loop
    if not exists (select 1 from bank_candidates(t.day, t.amount)) then perform bank_keep(t.id); end if;
  end loop;
end $$;

-- Says a bank transaction is a bill or payment you'd already entered. That one is settled with the bank's date
-- and amount, a repeating one books the next in, and the transaction's own row goes, so nothing counts twice.
create or replace function public.bank_match(p_tx uuid, p_money uuid) returns void
language plpgsql set search_path = public as $$
declare t bank_transactions; m public.money; old public.money; -- money alone is a built-in type
begin
  select * into t from bank_transactions where id = p_tx for update;
  if not found then raise exception 'That transaction isn''t there any more.'; end if;
  select * into m from money where id = p_money for update;
  if not found or m.from_bank is not null or m.kind <> (case when t.amount < 0 then 'bill' else 'owed' end) then
    raise exception 'That can''t be matched. Reload the page and try again.';
  end if;
  select * into old from money where id = t.money_id;
  if old.from_bank = 'matched' then raise exception 'That one is already matched.'; end if;
  if not m.done and m.repeat <> 'once' then
    insert into money (org_id, kind, title, amount, subscription, budget_id, repeat, due)
      values (m.org_id, m.kind, m.title, m.amount, m.subscription, m.budget_id, m.repeat,
        (coalesce(m.due, t.day) + case m.repeat when 'weekly' then interval '7 days' when 'monthly' then interval '1 month' else interval '1 year' end)::date);
  end if;
  update money set done = true, done_on = t.day, amount = abs(t.amount), from_bank = 'matched', updated_at = now() where id = m.id;
  update bank_transactions set sorted = true, money_id = m.id where id = t.id;
  delete from money where id = old.id and from_bank = 'added';
  perform bank_sort();
end $$;

-- What's waiting for you, with what each one might be.
create or replace function public.bank_waiting() returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(w order by w.day desc, w.id), '[]') from (
    select t.id, t.day, t.amount, t.title, a.org_id, a.name as account,
      (select jsonb_agg(jsonb_build_object('id', c.id, 'org_id', c.org_id, 'title', c.title, 'done', c.done, 'day', case when c.done then coalesce(c.done_on, c.updated_at::date) else c.due end))
         from bank_candidates(t.day, t.amount) c) as might_be
    from bank_transactions t join bank_accounts a on a.id = t.account_id
    where not t.sorted and a.linked) w
  where w.might_be is not null
$$;

-- Connects an account, or changes one that's connected. p_money is the Money account it takes over (empty = a new one).
create or replace function public.bank_link(p_external text, p_name text, p_institution text, p_org uuid, p_money uuid, p_from date) returns uuid
language plpgsql set search_path = public as $$
declare a bank_accounts; m uuid := p_money;
begin
  if not is_member(p_org) then raise exception 'Choose an organisation first.'; end if;
  if m is not null and not exists (select 1 from money where id = m and kind = 'account') then raise exception 'That account isn''t in Money any more.'; end if;
  select * into a from bank_accounts where external_id = p_external for update;
  -- Banks and Lunch Flow can give an account a new id when it's connected again. Picking the same Money account carries on from before.
  if a.id is null and m is not null then select * into a from bank_accounts where money_id = m and not linked for update; end if;
  m := coalesce(m, a.money_id);
  if m is null then
    insert into money (org_id, kind, title, amount, from_bank) values (p_org, 'account', p_name, 0, 'account') returning id into m;
  else
    update bank_accounts set money_id = null where money_id = m and not linked and id is distinct from a.id;
    update money set org_id = p_org, from_bank = 'account' where id = m;
  end if;
  if a.id is null then
    insert into bank_accounts (org_id, money_id, external_id, name, institution, from_on)
      values (p_org, m, p_external, p_name, p_institution, p_from) returning id into a.id;
  else
    update bank_accounts set org_id = p_org, money_id = m, external_id = p_external, name = p_name, institution = p_institution, linked = true, problem = null,
      from_on = least(from_on, p_from), synced_at = case when p_from < from_on then null else synced_at end where id = a.id;
  end if;
  return a.id;
end $$;

-- Stops an account updating. Its balance goes back to being typed in, and everything already brought in stays.
create or replace function public.bank_unlink(p_account uuid) returns void
language plpgsql set search_path = public as $$
begin
  update money set from_bank = null where id = (select money_id from bank_accounts where id = p_account);
  update bank_accounts set linked = false, problem = null where id = p_account;
end $$;

-- Saves what the bank sent: the balance, and p_txs as [{ id, day, amount, title }], holding every transaction for each day it covers.
create or replace function public.bank_sync(p_account uuid, p_balance numeric, p_txs jsonb) returns void
language plpgsql set search_path = public as $$
declare a bank_accounts; x record; was uuid;
begin
  -- Locked, so two devices updating at once take turns.
  select * into a from bank_accounts where id = p_account and linked for update;
  if not found then return; end if;
  for x in select r.id, r.day, r.amount, r.title from jsonb_to_recordset(p_txs) as r(id text, day date, amount numeric, title text)
           where r.day >= a.from_on and r.amount <> 0 loop
    if exists (select 1 from bank_transactions where account_id = a.id and external_id = x.id) then continue; end if;
    -- The same transaction can come back with a new id. If an identical one has gone from the bank's list, this is it.
    select t.id into was from bank_transactions t
      where t.account_id = a.id and t.day = x.day and t.amount = round(x.amount, 2) and t.title = x.title
        and not exists (select 1 from jsonb_to_recordset(p_txs) as y(id text) where y.id = t.external_id) limit 1;
    if was is not null then update bank_transactions set external_id = x.id where id = was;
    else insert into bank_transactions (account_id, external_id, day, amount, title) values (a.id, x.id, x.day, x.amount, x.title);
    end if;
  end loop;
  if a.money_id is null then
    insert into money (org_id, kind, title, amount, from_bank) values (a.org_id, 'account', a.name, 0, 'account') returning id into a.money_id;
  end if;
  update money set amount = p_balance, from_bank = 'account', updated_at = now() where id = a.money_id;
  update bank_accounts set money_id = a.money_id, synced_at = now(), problem = null where id = a.id;
  perform bank_sort();
end $$;

do $$
declare f text;
begin
  foreach f in array array['bank_candidates(date, numeric)', 'bank_keep(uuid)', 'bank_sort()', 'bank_match(uuid, uuid)', 'bank_waiting()',
    'bank_link(text, text, text, uuid, uuid, date)', 'bank_unlink(uuid)', 'bank_sync(uuid, numeric, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
