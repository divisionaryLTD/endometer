-- Chats in the Claude app: lets a chat save its own link on the inbox row it came from (see docs/inbox-chats.md).
-- Run in the ENDOMETER project, after the chat beta SQL: SQL Editor → New query → paste → Run. Safe to run again.

-- Claude runs this through your Supabase connector, so there's nobody signed in and p_user says whose chat it is.
-- No app login can run it. A row with a chat already has its link swapped. Any other becomes a chat.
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
  else update public.inbox_chats x set url = link, updated_at = now() where x.inbox_id = i.id;
  end if;
  return 'Linked';
end $$;
revoke all on function public.link_claude_chat(uuid, text, uuid) from public, anon, authenticated;
