-- Organisation icons, and hiding organisations.
-- Run after the earlier migrations: SQL Editor → New query → paste → Run. Safe to run again.

alter table public.organisations add column if not exists hidden boolean not null default false;
-- The icon is a small square PNG (128 × 128), stored as a data URL.
alter table public.organisations add column if not exists icon text;

alter table public.organisations drop constraint if exists organisations_icon_check;
alter table public.organisations add constraint organisations_icon_check
  check (icon is null or (icon like 'data:image/png;base64,%' and length(icon) <= 200000));

-- Let the app see the new columns straight away.
notify pgrst, 'reload schema';
