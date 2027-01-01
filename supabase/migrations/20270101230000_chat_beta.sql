-- Chat beta: files, sources and a stop button for chats in Endometer, and chats that open in Claude itself (see docs/inbox-chats.md).
-- Run in the ENDOMETER project, after the inbox chats SQL: SQL Editor → New query → paste → Run. Safe to run again.
-- It replaces ask_inbox_chat() and answer_inbox_chat() from the inbox chats SQL, so if you ever run that one again, run this one after it.

alter table public.inbox_chats add column if not exists url text check (url ~ '^https://claude\.ai/');   -- its chat on claude.ai, if it has one
alter table public.inbox_chats add column if not exists in_claude boolean not null default false;         -- it opens there, not in Endometer
alter table public.inbox_chats add column if not exists stop boolean not null default false;              -- you pressed Stop: api/chat.js looks for this while it's replying

alter table public.inbox_chat_messages add column if not exists files jsonb not null default '[]';        -- what you attached: [{ path, name, type, size }]
alter table public.inbox_chat_messages add column if not exists sources jsonb not null default '[]';      -- web pages Claude quoted: [{ url, title }]
alter table public.inbox_chat_messages drop constraint if exists inbox_chat_messages_body_check;
alter table public.inbox_chat_messages add constraint inbox_chat_messages_body_check
  check (length(body) <= 60000 and (length(body) > 0 or jsonb_array_length(files) > 0));

-- As before, but with files, and it clears an old Stop. Dropped first, so there's only ever one of each.
drop function if exists public.ask_inbox_chat(uuid, text);
create or replace function public.ask_inbox_chat(p_row uuid, p_body text default null, p_files jsonb default '[]') returns public.inbox_chats language plpgsql set search_path = '' as $$
declare c public.inbox_chats; said text := btrim(coalesce(p_body, '')); files jsonb := coalesce(p_files, '[]');
begin
  select * into c from public.inbox_chats x where x.inbox_id = p_row for update;
  if c.inbox_id is null then raise exception 'That chat no longer exists.'; end if;
  if c.status = 'replying' and c.asked_at > now() - interval '5 minutes' then return null; end if;
  if jsonb_array_length(files) > 5 then raise exception 'Attach up to 5 files at a time.'; end if;
  if said <> '' or jsonb_array_length(files) > 0 then
    insert into public.inbox_chat_messages (inbox_id, body, files) values (p_row, left(said, 10000), files);
  elsif coalesce((select m.by_claude from public.inbox_chat_messages m where m.inbox_id = p_row order by m.created_at desc limit 1), true) then
    raise exception 'Write a message first.';
  end if;
  update public.inbox_chats x set status = 'replying', asked_at = now(), problem = null, unread = false, stop = false,
    last = coalesce(nullif(left(said, 200), ''), case when jsonb_array_length(files) > 0 then files -> 0 ->> 'name' end, x.last), updated_at = now()
    where x.inbox_id = p_row returning * into c;
  return c;
end $$;

drop function if exists public.answer_inbox_chat(uuid, timestamptz, text, jsonb, numeric, text);
create or replace function public.answer_inbox_chat(p_row uuid, p_asked timestamptz, p_body text, p_tasks jsonb, p_pence numeric, p_problem text default null, p_sources jsonb default '[]')
returns void language plpgsql set search_path = '' as $$
declare c public.inbox_chats;
begin
  if p_pence > 0 then insert into public.inbox_chat_spend (pence) values (p_pence); end if;
  select * into c from public.inbox_chats x where x.inbox_id = p_row and x.status = 'replying' and x.asked_at = p_asked for update;
  if c.inbox_id is null then return; end if;
  if p_problem is not null then
    update public.inbox_chats x set status = 'failed', problem = left(p_problem, 500), unread = true, stop = false, updated_at = now() where x.inbox_id = p_row;
    return;
  end if;
  insert into public.inbox_chat_messages (inbox_id, by_claude, body, tasks, sources) values (p_row, true, left(p_body, 60000), coalesce(p_tasks, '[]'), coalesce(p_sources, '[]'));
  update public.inbox_chats x set status = 'idle', problem = null, unread = true, stop = false, last = left(btrim(p_body), 200), updated_at = now() where x.inbox_id = p_row;
end $$;

do $$
declare f text;
begin
  foreach f in array array['ask_inbox_chat(uuid, text, jsonb)', 'answer_inbox_chat(uuid, timestamptz, text, jsonb, numeric, text, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- A private place for what you attach. Each person's files are in a folder named after them, which only they can open.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-files', 'chat-files', false, 10485760, array['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf', 'text/plain'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "own chat files: read" on storage.objects;
create policy "own chat files: read" on storage.objects for select to authenticated using (bucket_id = 'chat-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "own chat files: add" on storage.objects;
create policy "own chat files: add" on storage.objects for insert to authenticated with check (bucket_id = 'chat-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "own chat files: remove" on storage.objects;
create policy "own chat files: remove" on storage.objects for delete to authenticated using (bucket_id = 'chat-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Let the app see the changes straight away.
notify pgrst, 'reload schema';
