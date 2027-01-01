-- Chats in the Claude app: Claude saves a summary of where each one is up to for its inbox row, and a copy of what was said to read here (see docs/inbox-chats.md).
-- Run in the ENDOMETER project, after the chat in app SQL: SQL Editor → New query → paste → Run. Safe to run again.
-- It replaces link_claude_chat() from the chat in app SQL, so if you ever run that one again, run this one after it.

-- As before, but a row that's given a different chat loses the old one's summary and copy. The chat itself stays in Claude.
create or replace function public.link_claude_chat(p_row uuid, p_chat text, p_user uuid) returns text language plpgsql set search_path = '' as $$
declare i public.inbox; c public.inbox_chats; id text := btrim(coalesce(p_chat, '')); link text;
begin
  if id ~ '^(cse|session)_[A-Za-z0-9]{10,60}$' then link := 'https://claude.ai/code/' || id;
  elsif id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then link := 'https://claude.ai/chat/' || id;
  else raise exception 'That isn''t a chat ID. It starts with cse_ or session_, or is a UUID.'; end if;
  select * into i from public.inbox x where x.id = p_row for update;
  if i.id is null or not exists (select 1 from public.org_members m where m.org_id = i.org_id and m.user_id = p_user) then raise exception 'That''s no longer in the inbox.'; end if;
  select * into c from public.inbox_chats x where x.inbox_id = i.id;
  if c.inbox_id is null then
    if i.run_id is not null or i.about is not null or exists (select 1 from public.agent_runs r where r.inbox_id = i.id) then
      raise exception 'Endometer added that one, so it can''t be a chat.';
    end if;
    insert into public.inbox_chats (inbox_id, org_id, user_id, url, in_claude) values (i.id, i.org_id, p_user, link, true);
    update public.inbox x set by_agent = true where x.id = i.id; -- so a chat never sets off an automation
  elsif c.user_id <> p_user then raise exception 'Someone else has a chat on that one.';
  else
    if c.in_claude and c.url is distinct from link then delete from public.inbox_chat_messages m where m.inbox_id = i.id; end if;
    update public.inbox_chats x set url = link, last = case when x.in_claude and x.url is distinct from link then null else x.last end, updated_at = now() where x.inbox_id = i.id;
  end if;
  return 'Linked';
end $$;

-- Claude runs this as it finishes each reply. It goes by the chat, not the row, so one that's been replaced can't change anything.
-- Saving the same thing twice keeps one copy.
create or replace function public.note_claude_chat(p_chat text, p_user uuid, p_summary text, p_me text default null, p_reply text default null) returns text language plpgsql set search_path = '' as $$
declare said text := left(btrim(regexp_replace(coalesce(p_summary, ''), '\s+', ' ', 'g')), 200);
  me text := left(btrim(coalesce(p_me, '')), 60000); reply text := left(btrim(coalesce(p_reply, '')), 60000); box uuid;
begin
  if said = '' then raise exception 'Write a summary.'; end if;
  update public.inbox_chats x set last = said, updated_at = now()
    where x.in_claude and x.user_id = p_user and x.url in ('https://claude.ai/code/' || btrim(p_chat), 'https://claude.ai/chat/' || btrim(p_chat))
    returning x.inbox_id into box;
  if box is null then return 'This chat is no longer on an inbox row, so there''s no need to save any more.'; end if;
  if reply <> '' and reply is distinct from (select m.body from public.inbox_chat_messages m where m.inbox_id = box and m.by_claude order by m.created_at desc limit 1) then
    if me <> '' then insert into public.inbox_chat_messages (inbox_id, user_id, body) values (box, p_user, me); end if;
    insert into public.inbox_chat_messages (inbox_id, user_id, by_claude, body) values (box, p_user, true, reply);
  end if;
  return 'Saved';
end $$;

revoke all on function public.link_claude_chat(uuid, text, uuid), public.note_claude_chat(text, uuid, text, text, text) from public, anon, authenticated;
