-- Features: your ratings and notes, your feature requests, and Claude chats started from them.
-- Run after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.

-- Star ratings (0 to 5) and notes on the features listed in src/lib/features.js.
create table if not exists public.feature_feedback (
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  feature_id text not null check (length(feature_id) between 1 and 60),
  rating smallint check (rating between 0 and 5),   -- empty means not rated, which isn't the same as 0
  notes text,
  updated_at timestamptz not null default now(),
  primary key (user_id, feature_id)
);

-- Ideas for Endometer.
create table if not exists public.feature_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  title text not null check (length(trim(title)) between 1 and 200),
  details text,
  status text not null default 'new' check (status in ('new', 'planned', 'done')),
  created_at timestamptz not null default now()
);
create index if not exists feature_requests_user_idx on public.feature_requests (user_id, created_at desc);

-- Claude Code chats started from a request. Only used once docs/claude-chats.md has been followed.
create table if not exists public.claude_chats (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.feature_requests (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  message text check (length(message) <= 5000),
  url text not null check (url like 'https://claude.ai/%'),
  created_at timestamptz not null default now()
);
create index if not exists claude_chats_request_idx on public.claude_chats (request_id, created_at desc);

-- Each person sees and changes only their own.
alter table public.feature_feedback enable row level security;
alter table public.feature_requests enable row level security;
alter table public.claude_chats enable row level security;

drop policy if exists "own feature_feedback" on public.feature_feedback;
create policy "own feature_feedback" on public.feature_feedback for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own feature_requests" on public.feature_requests;
create policy "own feature_requests" on public.feature_requests for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own claude_chats" on public.claude_chats;
create policy "own claude_chats" on public.claude_chats for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.feature_requests f where f.id = request_id and f.user_id = auth.uid()));

grant select, insert, update, delete on public.feature_feedback, public.feature_requests to authenticated;
grant select, insert, delete on public.claude_chats to authenticated;

-- Let the app see the new tables straight away.
notify pgrst, 'reload schema';
