
-- B-24: Push notifications for saved spots.

-- Stores registered Expo push tokens for each user.
create table public.push_token (
  user_id uuid not null default auth.uid()
    references public.users (user_id) on delete cascade,
  expo_push_token text not null,
  platform text not null
    check (platform in ('ios', 'android')),
  updated_at timestamptz not null default now(),

  primary key (user_id, expo_push_token),
  unique (expo_push_token)
);

-- Users may only access their own push tokens.
alter table public.push_token enable row level security;

create policy "Users can read their own push tokens"
  on public.push_token
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Users can register their own push tokens"
  on public.push_token
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "Users can update their own push tokens"
  on public.push_token
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users can remove their own push tokens"
  on public.push_token
  for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.push_token from anon, authenticated;

grant select, insert, update, delete
  on public.push_token to authenticated;

grant select, insert, update, delete
  on public.push_token to service_role;

-- Tracks notification cooldowns for each user and saved spot.
create table public.saved_spot_notification_log (
  user_id uuid not null
    references public.users (user_id) on delete cascade,
  location_id bigint not null
    references public.location (location_id) on delete cascade,
  last_notified_at timestamptz not null default now(),

  primary key (user_id, location_id)
);

-- Only the backend should access notification logs.
alter table public.saved_spot_notification_log
  enable row level security;

revoke all on public.saved_spot_notification_log
  from public, anon, authenticated;
grant select, insert, update, delete
  on public.saved_spot_notification_log to service_role;

