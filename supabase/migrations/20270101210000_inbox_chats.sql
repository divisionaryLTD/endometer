-- Claude chats in the inbox: an inbox row can hold a chat with Claude (see docs/inbox-chats.md and api/chat.js).
-- Run in the ENDOMETER project, after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.

-- A row in the inbox or a queue with a chat on it. Removing the row removes its chat.
create table if not exists public.inbox_chats (
  inbox_id uuid primary key references public.inbox (id) on delete cascade,
  org_id uuid not null references public.organisations (id) on delete cascade,   -- Claude only sees this organisation
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  status text not null default 'idle' check (status in ('idle', 'replying', 'failed')),
  asked_at timestamptz,                          -- when Claude was last asked, so one that never answered can be tried again
  problem text,                                  -- why the last reply failed
  unread boolean not null default false,         -- Claude has replied since you last looked
  last text,                                     -- the start of the newest message, for the list
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists inbox_chats_user_idx on public.inbox_chats (user_id);

create table if not exists public.inbox_chat_messages (
  id uuid primary key default gen_random_uuid(),
  inbox_id uuid not null references public.inbox_chats (inbox_id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  by_claude boolean not null default false,
  body text not null check (length(body) between 1 and 20000),
  tasks jsonb not null default '[]',             -- tasks Claude suggests: [{ title, note, due, state }]. state is 'added' or 'no' once you've answered
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists inbox_chat_messages_idx on public.inbox_chat_messages (inbox_id, created_at);

-- What each reply cost, kept apart so deleting a chat doesn't change what's been spent this week.
create table if not exists public.inbox_chat_spend (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  pence numeric(8, 2) not null check (pence >= 0),   -- about, worked out from Claude's dollar prices
  created_at timestamptz not null default now()
);
create index if not exists inbox_chat_spend_idx on public.inbox_chat_spend (user_id, created_at desc);

-- Your chats are yours: nobody else in an organisation can see them.
alter table public.inbox_chats enable row level security;
alter table public.inbox_chat_messages enable row level security;
alter table public.inbox_chat_spend enable row level security;
drop policy if exists "own inbox chats" on public.inbox_chats;
create policy "own inbox chats" on public.inbox_chats for all to authenticated
  using (user_id = (select auth.uid()) and public.is_member(org_id))
  with check (user_id = (select auth.uid()) and public.is_member(org_id) and exists (select 1 from public.inbox i where i.id = inbox_id and i.org_id = inbox_chats.org_id));
drop policy if exists "own inbox chat messages" on public.inbox_chat_messages;
create policy "own inbox chat messages" on public.inbox_chat_messages for all to authenticated
  using (user_id = (select auth.uid()) and exists (select 1 from public.inbox_chats c where c.inbox_id = inbox_chat_messages.inbox_id))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.inbox_chats c where c.inbox_id = inbox_chat_messages.inbox_id));
drop policy if exists "own inbox chat spend" on public.inbox_chat_spend;
create policy "own inbox chat spend" on public.inbox_chat_spend for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.inbox_chats, public.inbox_chat_messages, public.inbox_chat_spend from anon, authenticated;
grant select, insert, update on public.inbox_chats, public.inbox_chat_messages to authenticated;
grant select, insert on public.inbox_chat_spend to authenticated; -- added to, never changed

-- The functions below run as the signed-in person, so the rules above apply inside them too.

-- Puts a chat on a row that's already in the inbox. Asking again just gives back the chat it has.
create or replace function public.start_inbox_chat(p_row uuid) returns public.inbox_chats language plpgsql set search_path = '' as $$
declare i public.inbox; c public.inbox_chats;
begin
  select * into i from public.inbox x where x.id = p_row and not x.done;
  if i.id is null then raise exception 'That''s no longer in your inbox.'; end if;
  if i.run_id is not null or i.about is not null or exists (select 1 from public.agent_runs r where r.inbox_id = i.id) then
    raise exception 'Endometer added that one, so it can''t be a chat.';
  end if;
  insert into public.inbox_chats (inbox_id, org_id) values (i.id, i.org_id) on conflict (inbox_id) do nothing;
  select * into c from public.inbox_chats x where x.inbox_id = i.id;
  if c.inbox_id is null then raise exception 'Someone else has a chat on that one.'; end if;
  update public.inbox x set by_agent = true where x.id = i.id; -- so a chat never sets off an automation
  return c;
end $$;

-- Saves what you said and takes the chat's turn, so Claude only ever writes one reply at a time. With no words, it tries the last message again.
-- Null if Claude is already replying.
create or replace function public.ask_inbox_chat(p_row uuid, p_body text default null) returns public.inbox_chats language plpgsql set search_path = '' as $$
declare c public.inbox_chats; said text := nullif(btrim(p_body), '');
begin
  select * into c from public.inbox_chats x where x.inbox_id = p_row for update;
  if c.inbox_id is null then raise exception 'That chat no longer exists.'; end if;
  if c.status = 'replying' and c.asked_at > now() - interval '5 minutes' then return null; end if;
  if said is not null then
    insert into public.inbox_chat_messages (inbox_id, body) values (p_row, left(said, 10000));
  elsif coalesce((select m.by_claude from public.inbox_chat_messages m where m.inbox_id = p_row order by m.created_at desc limit 1), true) then
    raise exception 'Write a message first.';
  end if;
  update public.inbox_chats x set status = 'replying', asked_at = now(), problem = null, unread = false, last = coalesce(left(said, 200), x.last), updated_at = now()
    where x.inbox_id = p_row returning * into c;
  return c;
end $$;

-- Saves Claude's reply, or why there isn't one, and what it cost. The cost counts even if the chat has been removed meanwhile.
-- p_asked is when the question was asked: an answer that comes back after it's been asked again is dropped.
create or replace function public.answer_inbox_chat(p_row uuid, p_asked timestamptz, p_body text, p_tasks jsonb, p_pence numeric, p_problem text default null)
returns void language plpgsql set search_path = '' as $$
declare c public.inbox_chats;
begin
  if p_pence > 0 then insert into public.inbox_chat_spend (pence) values (p_pence); end if;
  select * into c from public.inbox_chats x where x.inbox_id = p_row and x.status = 'replying' and x.asked_at = p_asked for update;
  if c.inbox_id is null then return; end if;
  if p_problem is not null then
    update public.inbox_chats x set status = 'failed', problem = left(p_problem, 500), unread = true, updated_at = now() where x.inbox_id = p_row;
    return;
  end if;
  insert into public.inbox_chat_messages (inbox_id, by_claude, body, tasks) values (p_row, true, left(p_body, 20000), coalesce(p_tasks, '[]'));
  update public.inbox_chats x set status = 'idle', problem = null, unread = true, last = left(btrim(p_body), 200), updated_at = now() where x.inbox_id = p_row;
end $$;

-- Adds the suggested tasks you ticked (their places in the list, from 0) to the top of the inbox. Each suggestion is only ever answered once.
create or replace function public.add_chat_tasks(p_message uuid, p_picks int[]) returns public.inbox_chat_messages language plpgsql set search_path = '' as $$
declare m public.inbox_chat_messages; org uuid; x jsonb; n int := 0; list jsonb := '[]'; top double precision := extract(epoch from clock_timestamp());
begin
  select * into m from public.inbox_chat_messages y where y.id = p_message and y.by_claude for update;
  if m.id is null then raise exception 'That chat no longer exists.'; end if;
  if jsonb_path_exists(m.tasks, '$[*].state') then raise exception 'You''ve already added those.'; end if;
  select c.org_id into org from public.inbox_chats c where c.inbox_id = m.inbox_id;
  for x in select * from jsonb_array_elements(m.tasks) loop
    if n = any (p_picks) then
      insert into public.inbox (org_id, title, note, due, by_agent, position) values (org, x ->> 'title', x ->> 'note', x ->> 'due', true, top - n * 0.01);
    end if;
    list := list || jsonb_build_array(x || jsonb_build_object('state', case when n = any (p_picks) then 'added' else 'no' end));
    n := n + 1;
  end loop;
  update public.inbox_chat_messages y set tasks = list where y.id = m.id returning * into m;
  return m;
end $$;

-- What chats have cost in the last 7 days, in pence.
create or replace function public.inbox_chat_week() returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum(s.pence), 0) from public.inbox_chat_spend s where s.created_at > now() - interval '7 days'
$$;

do $$
declare f text;
begin
  foreach f in array array['inbox_chat_week()', 'start_inbox_chat(uuid)', 'ask_inbox_chat(uuid, text)', 'answer_inbox_chat(uuid, timestamptz, text, jsonb, numeric, text)', 'add_chat_tasks(uuid, int[])'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
