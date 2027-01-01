-- Chat with people by text and email from the inbox: an inbox row can hold a conversation with someone (see docs/messages.md, api/message.js and api/message-in.js).
-- Run in the ENDOMETER project, after the chat summaries SQL: SQL Editor → New query → paste → Run. Safe to run again.

do $$ begin
  if to_regclass('public.organisations') is null then raise exception 'This looks like the wrong project. Run it in the ENDOMETER project.'; end if;
  if to_regprocedure('public.notify_tell(uuid, text, text, text, text[], text, text, text, text, uuid, integer, boolean)') is null then raise exception 'Run supabase/migrations/20261230210000_cards.sql first, then this one again.'; end if;
end $$;

-- A row in the inbox or a queue that's a conversation with someone. Removing the row removes it.
create table if not exists public.message_chats (
  inbox_id uuid primary key references public.inbox (id) on delete cascade,
  org_id uuid not null references public.organisations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  name text not null check (length(name) between 1 and 120),
  phone text check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  email text check (length(email) <= 254 and email ~ '^[^@\s<>,;"]+@[^@\s<>,;"]+\.[^@\s<>,;"]+$'),
  channel text not null default 'text' check (channel in ('text', 'email')),      -- the one last used
  code text not null unique default replace(gen_random_uuid()::text, '-', ''),    -- in the address their email replies go to, which is how one finds its way back here
  unread boolean not null default false,         -- they've replied since you last looked
  failed boolean not null default false,         -- the last thing you sent didn't get there
  last text,                                     -- the start of the newest message, for the list
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists message_chats_user_idx on public.message_chats (user_id, updated_at desc);
create index if not exists message_chats_phone_idx on public.message_chats (phone) where phone is not null;

create table if not exists public.message_lines (
  id uuid primary key default gen_random_uuid(),
  inbox_id uuid not null references public.message_chats (inbox_id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  theirs boolean not null default false,
  channel text not null check (channel in ('text', 'email')),
  address text not null,                         -- the number or email address it went to, or came from
  subject text,
  body text not null default '' check (length(body) <= 60000),
  original text,                                 -- a reply by email before the quoted part was taken off, if there was one
  files jsonb not null default '[]',             -- yours: { path or url, name, type, size }. Theirs: { mail, id, name, type, size }, kept by Resend
  status text not null default 'sending' check (status in ('sending', 'sent', 'delivered', 'failed', 'received')),
  problem text,                                  -- why it failed
  provider_id text,                              -- Twilio's or Resend's id
  mail_ref text,                                 -- an email's Message-ID, so yours lands in the same thread
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists message_lines_idx on public.message_lines (inbox_id, created_at);
create unique index if not exists message_lines_provider_idx on public.message_lines (user_id, provider_id) where provider_id is not null;

-- Replies arrive while nobody is signed in, so the server proves itself with a key. It's worked out from the Twilio and Resend keys in Vercel,
-- saved (scrambled) as you open the inbox, and can only ever add to the conversations of whoever saved it.
create table if not exists public.message_hooks (
  user_id uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  key text not null check (key ~ '^[0-9a-f]{64}$')
);

alter table public.message_chats enable row level security;
alter table public.message_lines enable row level security;
alter table public.message_hooks enable row level security;
drop policy if exists "own message chats" on public.message_chats;
create policy "own message chats" on public.message_chats for all to authenticated
  using (user_id = (select auth.uid()) and public.is_member(org_id))
  with check (user_id = (select auth.uid()) and public.is_member(org_id) and exists (select 1 from public.inbox i where i.id = inbox_id and i.org_id = message_chats.org_id));
drop policy if exists "own message lines" on public.message_lines;
create policy "own message lines" on public.message_lines for all to authenticated
  using (user_id = (select auth.uid()) and exists (select 1 from public.message_chats c where c.inbox_id = message_lines.inbox_id))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.message_chats c where c.inbox_id = message_lines.inbox_id));
drop policy if exists "own message hook" on public.message_hooks;
create policy "own message hook" on public.message_hooks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.message_chats, public.message_lines, public.message_hooks from anon, authenticated;
grant select, insert, update on public.message_chats, public.message_lines, public.message_hooks to authenticated;

-- ================================================================ what you do. These run as you, so the rules above apply inside them too

-- Makes a row that's already in the inbox a conversation with someone.
create or replace function public.start_message_chat(p_row uuid, p_name text, p_phone text, p_email text, p_channel text) returns public.message_chats language plpgsql set search_path = '' as $$
declare i public.inbox; c public.message_chats;
begin
  select * into i from public.inbox x where x.id = p_row and not x.done;
  if i.id is null then raise exception 'That''s no longer in your inbox.'; end if;
  if i.run_id is not null or i.about is not null or exists (select 1 from public.inbox_chats y where y.inbox_id = i.id) or exists (select 1 from public.agent_runs r where r.inbox_id = i.id) then
    raise exception 'That one is already something else, so it can''t be a chat.';
  end if;
  insert into public.message_chats (inbox_id, org_id, name, phone, email, channel)
    values (i.id, i.org_id, left(btrim(p_name), 120), nullif(btrim(p_phone), ''), nullif(lower(btrim(p_email)), ''), p_channel) returning * into c;
  update public.inbox x set by_agent = true where x.id = i.id; -- so a conversation never sets off an automation
  return c;
end $$;

-- Saves what you're about to send, and gives back what the server needs to send it.
create or replace function public.message_out(p_row uuid, p_channel text, p_subject text, p_body text, p_files jsonb default '[]') returns jsonb language plpgsql set search_path = '' as $$
declare c public.message_chats; l public.message_lines; dest text; said text := btrim(coalesce(p_body, '')); files jsonb := coalesce(p_files, '[]');
begin
  select * into c from public.message_chats x where x.inbox_id = p_row for update;
  if c.inbox_id is null then raise exception 'That chat no longer exists.'; end if;
  dest := case p_channel when 'text' then c.phone when 'email' then c.email end;
  if dest is null then raise exception '%', case p_channel when 'text' then 'Add their mobile number first.' else 'Add their email address first.' end; end if;
  if said = '' and jsonb_array_length(files) = 0 then raise exception 'Write a message first.'; end if;
  insert into public.message_lines (inbox_id, channel, address, subject, body, files)
    values (p_row, p_channel, dest, case when p_channel = 'email' then left(btrim(p_subject), 200) end, said, files) returning * into l;
  update public.message_chats x set channel = p_channel, failed = false, unread = false, updated_at = now(),
    last = 'You: ' || coalesce(nullif(left(said, 195), ''), files -> 0 ->> 'name') where x.inbox_id = p_row;
  return jsonb_build_object('id', l.id, 'to', dest, 'code', c.code, 'org', (select o.name from public.organisations o where o.id = c.org_id),
    'thread', (select m.mail_ref from public.message_lines m where m.inbox_id = p_row and m.theirs and m.mail_ref is not null order by m.created_at desc limit 1));
end $$;

-- What came of sending it. Twilio can say it was delivered before this runs, which this leaves alone.
create or replace function public.message_sent(p_id uuid, p_provider text, p_problem text default null) returns void language plpgsql set search_path = '' as $$
declare box uuid;
begin
  update public.message_lines m set provider_id = coalesce(p_provider, m.provider_id), problem = coalesce(left(p_problem, 500), m.problem),
    status = case when p_problem is not null then 'failed' when m.status = 'sending' then 'sent' else m.status end where m.id = p_id returning m.inbox_id into box;
  update public.message_chats x set failed = x.failed or p_problem is not null, updated_at = clock_timestamp() where x.inbox_id = box;
end $$;

-- You've seen it, so its card can go too.
create or replace function public.message_read(p_row uuid) returns void language plpgsql set search_path = '' as $$
begin
  update public.message_chats x set unread = false, failed = false where x.inbox_id = p_row;
  update public.notifications n set dismissed_at = now() where n.ref = 'message:' || p_row and n.dismissed_at is null;
end $$;

-- ================================================================ what they do

-- Used by /api/message-in only: it has to give the key. p is { kind: 'text', from, body, id }, { kind: 'email', code, from, name, subject, body, original, files, id, ref }
-- or { kind: 'status', line or id, status, problem }. Null if the key is wrong.
create or replace function public.message_in(p_key text, p jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare us uuid[]; c public.message_chats; l public.message_lines; u uuid; o uuid; box uuid; who text; kind text := p ->> 'kind'; sender text := p ->> 'from'; said text := left(btrim(coalesce(p ->> 'body', '')), 60000);
begin
  select array_agg(h.user_id) into us from public.message_hooks h where h.key = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex');
  if us is null then return null; end if;

  if kind = 'status' then
    update public.message_lines m set status = p ->> 'status', problem = left(p ->> 'problem', 500)
      where m.user_id = any (us) and not m.theirs and (m.id::text = p ->> 'line' or m.provider_id = p ->> 'id') and m.status <> 'failed' and m.status <> p ->> 'status' and p ->> 'status' in ('delivered', 'failed')
      returning * into l;
    if l.id is null then return 'Nothing to change'; end if;
    update public.message_chats x set failed = x.failed or l.status = 'failed', updated_at = clock_timestamp() where x.inbox_id = l.inbox_id returning * into c;
    if l.status = 'failed' then
      perform public.notify_tell(c.user_id, 'messages', 'bad', 'message:' || c.inbox_id, '{}', 'Your message to ' || c.name || ' didn''t arrive', l.problem, '/inbox?chat=' || c.inbox_id, 'Open chat', c.org_id, 43200, true);
    end if;
    return 'Saved';
  end if;
  if kind is null or kind not in ('text', 'email') or coalesce(sender, '') = '' then return 'Nothing to save'; end if;
  perform pg_advisory_xact_lock(hashtext('message_in')); -- one at a time, so two from someone new don't make two rows
  if exists (select 1 from public.message_lines m where m.user_id = any (us) and m.provider_id = p ->> 'id') then return 'Already saved'; end if;

  -- An email reply carries its chat's code. A text goes to the chat that last texted that number, or the newest one with it.
  if kind = 'email' then select * into c from public.message_chats x where x.user_id = any (us) and x.code = p ->> 'code';
  else
    select x.* into c from public.message_chats x where x.user_id = any (us) and (x.phone = sender or (x.phone is null and exists (select 1 from public.message_lines m where m.inbox_id = x.inbox_id and m.theirs and m.address = sender))) -- a short code can't be replied to, so it's never saved as their number
      order by (select max(m.created_at) from public.message_lines m where m.inbox_id = x.inbox_id and m.channel = 'text') desc nulls last, x.created_at desc limit 1;
  end if;

  u := c.user_id;
  if u is null then
    -- From someone new, or the chat has been removed. It gets a row of its own, in the organisation you last messaged from, or your first one.
    select x.user_id, x.org_id into u, o from public.message_chats x where x.user_id = any (us) order by x.updated_at desc limit 1;
    if u is null then select m.user_id, m.org_id into u, o from public.org_members m join public.organisations g on g.id = m.org_id where m.user_id = any (us) order by g.hidden, g.created_at limit 1; end if;
    if u is null then return 'Nowhere to put it'; end if;
  end if;
  -- As that person, for anything that goes by who's signed in.
  perform set_config('request.jwt.claim.sub', u::text, true), set_config('request.jwt.claims', jsonb_build_object('sub', u, 'role', 'authenticated')::text, true);
  if c.inbox_id is null then
    who := left(coalesce(nullif(btrim(p ->> 'name'), ''), sender), 80);
    insert into public.inbox (org_id, title, bucket, by_agent) values (o, who, 'attention', true) returning id into box;
    insert into public.message_chats (inbox_id, org_id, user_id, code, name, phone, email, channel) -- it takes on the code of the one removed, so their next reply lands here too
      values (box, o, u, case when kind = 'email' and p ->> 'code' ~ '^[0-9a-f]{32}$' then p ->> 'code' else replace(gen_random_uuid()::text, '-', '') end, who, case when kind = 'text' and sender ~ '^\+[1-9][0-9]{7,14}$' then sender end, case when kind = 'email' then lower(sender) end, kind) returning * into c;
  end if;

  insert into public.message_lines (inbox_id, user_id, theirs, channel, address, subject, body, original, files, status, provider_id, mail_ref)
    values (c.inbox_id, u, true, kind, left(sender, 254), left(p ->> 'subject', 300), said, left(p ->> 'original', 60000), coalesce(p -> 'files', '[]'), 'received', p ->> 'id', left(p ->> 'ref', 500));
  update public.message_chats x set unread = true, channel = kind, updated_at = clock_timestamp(),
    last = coalesce(nullif(left(regexp_replace(said, '\s+', ' ', 'g'), 200), ''), p -> 'files' -> 0 ->> 'name', 'Sent something with no words') where x.inbox_id = c.inbox_id returning * into c;
  update public.inbox i set done = false, updated_at = now() where i.id = c.inbox_id and i.done; -- a reply brings a finished one back
  perform public.notify_tell(u, 'messages', 'plain', 'message:' || c.inbox_id, '{}', c.name || case kind when 'text' then ' texted you' else ' emailed you' end, c.last, '/inbox?chat=' || c.inbox_id, 'Reply', c.org_id, 43200, true);
  return 'Saved';
end $$;

-- Your devices are told about replies unless you switch it off.
alter table public.notify_prefs add column if not exists messages boolean not null default true;

do $$
declare f text;
begin
  foreach f in array array['start_message_chat(uuid, text, text, text, text)', 'message_out(uuid, text, text, text, jsonb)', 'message_sent(uuid, text, text)', 'message_read(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on function public.message_in(text, jsonb) from public, authenticated;
grant execute on function public.message_in(text, jsonb) to anon; -- the server has no sign-in, so the key is what lets it in

-- Pictures in texts. UK numbers can't send pictures, so the text has a link, which has to open for whoever gets it. The name can't be guessed, and nobody can list them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('message-photos', 'message-photos', true, 10485760, array['image/jpeg', 'image/png', 'image/gif', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "own message photos: read" on storage.objects;
create policy "own message photos: read" on storage.objects for select to authenticated using (bucket_id = 'message-photos' and owner_id = (select auth.uid())::text);
drop policy if exists "own message photos: add" on storage.objects;
create policy "own message photos: add" on storage.objects for insert to authenticated with check (bucket_id = 'message-photos' and owner_id = (select auth.uid())::text);
drop policy if exists "own message photos: remove" on storage.objects;
create policy "own message photos: remove" on storage.objects for delete to authenticated using (bucket_id = 'message-photos' and owner_id = (select auth.uid())::text);

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
