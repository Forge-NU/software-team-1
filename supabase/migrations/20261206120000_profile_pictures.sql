-- Profile pictures (#141): an avatar for each user, shown wherever they post or appear.

-- The avatar's path in the avatars bucket. Null means no picture; the app shows the initial.
-- The path must be in the user's own folder, so nobody can point their avatar at someone else's file.
alter table public.users
  add column avatar_path text check (avatar_path is null or avatar_path like user_id::text || '/%');

-- Public profile information, like name and bio: any signed-in user can read it, and the existing
-- "Users can update their own profile" policy limits updates to your own row.
grant select (avatar_path) on table public.users to authenticated;
grant update (avatar_path) on table public.users to authenticated;

-- Public bucket: avatars appear on every feed card, so they use stable public URLs that cache
-- well instead of signed URLs. Each upload gets a new random filename, so the URL changes with the picture.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
);

-- Public reads go through the public URL. This lets owners list and remove their own files.
create policy "Users can read their own avatars"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can upload avatars to their own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can update their own avatars"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can delete their own avatars"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- The RPCs below return people, so they now return each person's avatar too.
-- A return type can't change in place, so each is dropped and recreated unchanged except for the new column.

drop function public.get_campus_feed(timestamptz, bigint, integer, boolean);

create function public.get_campus_feed(
  p_before_created_at timestamptz default null,
  p_before_post_id bigint default null,
  p_limit integer default 20,
  p_saved_only boolean default false
)
returns table (
  post_id bigint,
  location_id bigint,
  location_name text,
  user_id uuid,
  author_name text,
  author_avatar_path text,
  crowd_level_id smallint,
  crowd_level text,
  noise_level_id smallint,
  noise_level text,
  caption text,
  created_at timestamptz,
  photo_path text
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_saved_location_ids bigint[];
begin
  -- Validate p_limit input
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'Invalid p_limit: %. Must be between 1 and 100.', p_limit;
  end if;
  -- Validate cursor input: both parts are set or neither is
  if num_nulls(p_before_created_at, p_before_post_id) not in (0, 2) then
    raise exception 'Invalid cursor: p_before_created_at and p_before_post_id must be set together.';
  end if;

  -- Only checks saved spots (B-6) when asked.
  if p_saved_only then
    select coalesce(array_agg(s.location_id), '{}')
    into v_saved_location_ids
    from public.saved_spot s
    where s.user_id = (select auth.uid());
  end if;

  return query
  select
    p.post_id,
    p.location_id,
    l.name,
    p.user_id,
    u.name,
    u.avatar_path,
    p.crowd_level_id,
    cl.label,
    p.noise_level_id,
    nl.label,
    p.caption,
    p.created_at,
    ph.storage_path
  from public.post p
  join public.location l on l.location_id = p.location_id
  join public.users u on u.user_id = p.user_id
  join public.crowd_level cl on cl.crowd_level_id = p.crowd_level_id
  left join public.noise_level nl on nl.noise_level_id = p.noise_level_id
  -- Each post's first photo. Posts without a photo are skipped.
  join lateral (
    select pp.storage_path
    from public.post_photo pp
    where pp.post_id = p.post_id
    order by pp.created_at, pp.photo_id
    limit 1
  ) ph on true
  where (p_before_post_id is null
         or (p.created_at, p.post_id) < (p_before_created_at, p_before_post_id))
    and (v_saved_location_ids is null or p.location_id = any (v_saved_location_ids))
  order by p.created_at desc, p.post_id desc
  limit p_limit;
end;
$$;

drop function public.get_location_posts(bigint, boolean, smallint[], timestamptz, bigint, integer);

create function public.get_location_posts(
  p_location_id bigint,
  p_oldest_first boolean default false,
  p_crowd_level_ids smallint[] default null,
  p_cursor_created_at timestamptz default null,
  p_cursor_post_id bigint default null,
  p_limit integer default 20
)
returns table (
  post_id bigint,
  user_id uuid,
  location_id bigint,
  seating_id bigint,
  crowd_level_id smallint,
  noise_level_id smallint,
  wifi_mbps real,
  caption text,
  created_at timestamptz,
  author_name text,
  author_avatar_path text,
  photo_id bigint,
  photo_path text,
  photo_created_at timestamptz,
  upvotes integer,
  downvotes integer,
  vote_score integer,
  my_vote smallint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_ids bigint[];
begin
  -- Validate input
  if p_location_id is null then
    raise exception 'Invalid p_location_id: must not be null.';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'Invalid p_limit: %. Must be between 1 and 100.', p_limit;
  end if;
  if num_nulls(p_cursor_created_at, p_cursor_post_id) not in (0, 2) then
    raise exception 'Invalid cursor: p_cursor_created_at and p_cursor_post_id must be set together.';
  end if;

  -- Pick this page's posts in order, starting after the cursor.
  if coalesce(p_oldest_first, false) then
    select array_agg(x.post_id order by x.created_at, x.post_id)
    into v_ids
    from (
      select p.post_id, p.created_at
      from public.post p
      where p.location_id = p_location_id
        and (p_crowd_level_ids is null or p.crowd_level_id = any (p_crowd_level_ids))
        and (p_cursor_post_id is null
             or (p.created_at, p.post_id) > (p_cursor_created_at, p_cursor_post_id))
      order by p.created_at, p.post_id
      limit p_limit
    ) x;
  else
    select array_agg(x.post_id order by x.created_at desc, x.post_id desc)
    into v_ids
    from (
      select p.post_id, p.created_at
      from public.post p
      where p.location_id = p_location_id
        and (p_crowd_level_ids is null or p.crowd_level_id = any (p_crowd_level_ids))
        and (p_cursor_post_id is null
             or (p.created_at, p.post_id) < (p_cursor_created_at, p_cursor_post_id))
      order by p.created_at desc, p.post_id desc
      limit p_limit
    ) x;
  end if;

  return query
  select
    p.post_id,
    p.user_id,
    p.location_id,
    p.seating_id,
    p.crowd_level_id,
    p.noise_level_id,
    p.wifi_mbps,
    p.caption,
    p.created_at,
    u.name,
    u.avatar_path,
    ph.photo_id,
    ph.storage_path,
    ph.created_at,
    coalesce(vs.upvotes, 0),
    coalesce(vs.downvotes, 0),
    coalesce(vs.vote_score, 0),
    vs.my_vote
  from unnest(v_ids) with ordinality as ids(id, ord)
  join public.post p on p.post_id = ids.id
  join public.users u on u.user_id = p.user_id
  -- Only the first photo. The photo strip loads the rest.
  left join lateral (
    select pp.photo_id, pp.storage_path, pp.created_at
    from public.post_photo pp
    where pp.post_id = p.post_id
    order by pp.created_at, pp.photo_id
    limit 1
  ) ph on true
  left join public.vote_summaries(v_ids) vs on vs.post_id = p.post_id
  order by ids.ord;
end;
$$;

drop function public.search_users(text, integer);

-- People whose name contains the query, best matches first. Never includes the caller.
-- Queries shorter than 2 characters return nothing.
create function public.search_users(p_query text, p_limit integer default 20)
returns table (user_id uuid, name text, avatar_path text, status text)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  q text := btrim(coalesce(p_query, ''));
  escaped text;
begin
  if v_uid is null then
    raise exception 'Sign in to search for people.' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'Invalid p_limit: %. Must be between 1 and 50.', p_limit;
  end if;
  if length(q) > 100 then
    raise exception 'Invalid query: must be at most 100 characters.';
  end if;
  if length(q) < 2 then
    return;
  end if;

  -- Match LIKE wildcards literally
  escaped := replace(replace(replace(lower(q), '\', '\\'), '%', '\%'), '_', '\_');

  return query
  select u.user_id, u.name, u.avatar_path, public.friend_status(u.user_id)
  from public.users u
  where u.user_id <> v_uid
    and lower(u.name) like '%' || escaped || '%'
  order by
    -- 1 = the name starts with the query, 2 = a later word does, 3 = it's in the middle
    case
      when lower(u.name) like escaped || '%' then 1
      when lower(u.name) like '% ' || escaped || '%' then 2
      else 3
    end,
    u.name,
    u.user_id
  limit p_limit;
end;
$$;

drop function public.get_user_profile(uuid);

-- What another user's profile shows. No row when the user doesn't exist.
create function public.get_user_profile(p_user_id uuid)
returns table (
  user_id uuid,
  name text,
  avatar_path text,
  created_at timestamptz,
  friend_count integer,
  update_count integer,
  status text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    u.user_id,
    u.name,
    u.avatar_path,
    u.created_at,
    public.friend_count(u.user_id),
    (select count(*) from public.post p where p.user_id = u.user_id)::integer,
    public.friend_status(u.user_id)
  from public.users u
  where u.user_id = p_user_id
    and (select auth.uid()) is not null;
$$;

drop function public.get_friend_requests();

-- People who added the caller and haven't been added back, newest first.
create function public.get_friend_requests()
returns table (user_id uuid, name text, avatar_path text, status text)
language sql
stable
security invoker
set search_path = ''
as $$
  select u.user_id, u.name, u.avatar_path, 'incoming'
  from public.follow f
  join public.users u on u.user_id = f.follower_id
  where f.following_id = (select auth.uid())
    and not exists (
      select 1 from public.follow back
      where back.follower_id = f.following_id and back.following_id = f.follower_id
    )
  order by f.created_at desc, u.user_id;
$$;

drop function public.get_friends(uuid);

-- A user's friends, most recently friended first, with the caller's relationship to each.
create function public.get_friends(p_user_id uuid)
returns table (user_id uuid, name text, avatar_path text, status text)
language sql
stable
security invoker
set search_path = ''
as $$
  select u.user_id, u.name, u.avatar_path, public.friend_status(u.user_id)
  from public.follow a
  join public.follow b on b.follower_id = a.following_id and b.following_id = a.follower_id
  join public.users u on u.user_id = a.following_id
  where a.follower_id = p_user_id
    and (select auth.uid()) is not null
  order by greatest(a.created_at, b.created_at) desc, u.user_id;
$$;

-- Only signed-in users can call these.
revoke execute on function public.get_campus_feed(timestamptz, bigint, integer, boolean) from public, anon;
grant execute on function public.get_campus_feed(timestamptz, bigint, integer, boolean) to authenticated;
revoke execute on function public.get_location_posts(bigint, boolean, smallint[], timestamptz, bigint, integer) from public, anon;
grant execute on function public.get_location_posts(bigint, boolean, smallint[], timestamptz, bigint, integer) to authenticated;
revoke execute on function public.search_users(text, integer) from public, anon;
grant execute on function public.search_users(text, integer) to authenticated;
revoke execute on function public.get_user_profile(uuid) from public, anon;
grant execute on function public.get_user_profile(uuid) to authenticated;
revoke execute on function public.get_friend_requests() from public, anon;
grant execute on function public.get_friend_requests() to authenticated;
revoke execute on function public.get_friends(uuid) from public, anon;
grant execute on function public.get_friends(uuid) to authenticated;
