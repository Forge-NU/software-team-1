-- Private profiles: a user can make their profile private. Everyone signed in still sees their name,
-- picture and About Me, but their posts, post count and friends list are only visible to the user and
-- their friends (you added them and they added you back). To become a friend, a stranger sends a request,
-- which the existing follow flow already does. Public profiles (the default) work as before.
-- 1. users.is_private, which users can change on their own row.
-- 2. can_view_profile(): the one rule every function below uses.
-- 3. get_user_profile returns is_private and can_view_content, and hides the counts when locked.
-- 4. get_user_check_ins, get_friends and the profile's feed (get_campus_feed with p_author_id) return nothing when locked.
-- The main feed and spot pages are unchanged: they show check-ins about places, not profiles.
-- Built on 20261210120000_anonymous_posts.sql and 20261206120000_profile_pictures.sql (get_friends).
-- get_user_profile gets new columns, so it's dropped and re-created; the others keep their signatures.

alter table public.users add column is_private boolean not null default false;
grant select (is_private), update (is_private) on table public.users to authenticated;

-- True when you may see this user's posts and friends: the profile is public, it's yours, or you're friends.
create function public.can_view_profile(p_user_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(
    (select not u.is_private from public.users u where u.user_id = p_user_id)
      or public.friend_status(p_user_id) in ('self', 'friends'),
    false
  );
$$;

revoke execute on function public.can_view_profile(uuid) from public, anon;
grant execute on function public.can_view_profile(uuid) to authenticated;

-- Profiles -----------------------------------------------------------------------------------------

drop function public.get_user_profile(uuid);

-- What another user's profile shows. friend_count and update_count are null while can_view_content is false.
create function public.get_user_profile(p_user_id uuid)
returns table (
  user_id uuid,
  name text,
  avatar_path text,
  created_at timestamptz,
  friend_count integer,
  update_count integer,
  status text,
  bio text,
  is_private boolean,
  can_view_content boolean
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
    case when v.ok then public.friend_count(u.user_id) end,
    case when v.ok then (
      select count(*) from public.post p
      where p.user_id = u.user_id and public.can_see_author(p.user_id, p.is_anonymous)
    )::integer end,
    public.friend_status(u.user_id),
    u.bio,
    u.is_private,
    v.ok
  from public.users u
  cross join lateral (select public.can_view_profile(u.user_id) as ok) v
  where u.user_id = p_user_id
    and (select auth.uid()) is not null;
$$;

revoke execute on function public.get_user_profile(uuid) from public, anon;
grant execute on function public.get_user_profile(uuid) to authenticated;

-- Same as before, but a private profile's friends are only listed to the user and their friends.
create or replace function public.get_friends(p_user_id uuid)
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
    and public.can_view_profile(p_user_id)
  order by greatest(a.created_at, b.created_at) desc, u.user_id;
$$;

-- Same as before, but a private profile's posts are only listed to the user and their friends.
create or replace function public.get_user_check_ins(
  p_user_id uuid,
  p_cursor_created_at timestamptz default null,
  p_cursor_post_id bigint default null,
  p_limit integer default 20
)
returns table (
  post_id bigint,
  location_id bigint,
  location_name text,
  crowd_level_id smallint,
  noise_level_id smallint,
  created_at timestamptz,
  photo_count integer,
  vote_score integer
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
  if (select auth.uid()) is null then
    raise exception 'Sign in to see check-ins.' using errcode = '42501';
  end if;
  if p_user_id is null then
    raise exception 'Invalid p_user_id: must not be null.';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'Invalid p_limit: %. Must be between 1 and 100.', p_limit;
  end if;
  if num_nulls(p_cursor_created_at, p_cursor_post_id) not in (0, 2) then
    raise exception 'Invalid cursor: p_cursor_created_at and p_cursor_post_id must be set together.';
  end if;
  if not public.can_view_profile(p_user_id) then
    return;
  end if;

  select array_agg(x.post_id order by x.created_at desc, x.post_id desc)
  into v_ids
  from (
    select p.post_id, p.created_at
    from public.post p
    where p.user_id = p_user_id
      and public.can_see_author(p.user_id, p.is_anonymous)
      and (p_cursor_post_id is null
           or (p.created_at, p.post_id) < (p_cursor_created_at, p_cursor_post_id))
    order by p.created_at desc, p.post_id desc
    limit p_limit
  ) x;

  return query
  select
    p.post_id,
    p.location_id,
    l.name,
    p.crowd_level_id,
    p.noise_level_id,
    p.created_at,
    (select count(*) from public.post_photo pp where pp.post_id = p.post_id)::integer,
    coalesce(vs.vote_score, 0)
  from unnest(v_ids) with ordinality as ids(id, ord)
  join public.post p on p.post_id = ids.id
  join public.location l on l.location_id = p.location_id
  left join public.vote_summaries(v_ids) vs on vs.post_id = p.post_id
  order by ids.ord;
end;
$$;

-- The profile's feed ---------------------------------------------------------------------------------

-- Same as before, but a private author's posts are only listed on their profile to the user and their friends.
create or replace function public.get_campus_feed(
  p_before_created_at timestamptz default null,
  p_before_post_id bigint default null,
  p_limit integer default 20,
  p_saved_only boolean default false,
  p_friends_only boolean default false,
  p_author_id uuid default null
)
returns table (
  post_id bigint,
  location_id bigint,
  location_name text,
  user_id uuid,
  author_name text,
  author_avatar_path text,
  is_anonymous boolean,
  crowd_level_id smallint,
  crowd_level text,
  noise_level_id smallint,
  noise_level text,
  caption text,
  created_at timestamptz,
  photo_path text,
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
  with page as (
    select
      p.post_id as f_post_id,
      p.location_id as f_location_id,
      l.name as f_location_name,
      p.user_id as f_user_id,
      u.name as f_author_name,
      u.avatar_path as f_author_avatar_path,
      p.is_anonymous as f_is_anonymous,
      public.can_see_author(p.user_id, p.is_anonymous) as f_can_see,
      p.crowd_level_id as f_crowd_level_id,
      cl.label as f_crowd_level,
      p.noise_level_id as f_noise_level_id,
      nl.label as f_noise_level,
      p.caption as f_caption,
      p.created_at as f_created_at,
      ph.storage_path as f_photo_path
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
    -- Someone's profile never lists their anonymous posts unless you're allowed to see the author,
    -- or any of a private profile's posts unless you're friends.
    where (p_author_id is null
           or (p.user_id = p_author_id
               and public.can_see_author(p.user_id, p.is_anonymous)
               and public.can_view_profile(p.user_id)))
      and (p_before_post_id is null
           or (p.created_at, p.post_id) < (p_before_created_at, p_before_post_id))
      and (v_saved_location_ids is null or p.location_id = any (v_saved_location_ids))
      -- Friends only: you added the author and they added you back.
      and (not coalesce(p_friends_only, false) or (
        exists (
          select 1 from public.follow mine
          where mine.follower_id = (select auth.uid()) and mine.following_id = p.user_id
        )
        and exists (
          select 1 from public.follow theirs
          where theirs.follower_id = p.user_id and theirs.following_id = (select auth.uid())
        )
      ))
    order by p.created_at desc, p.post_id desc
    limit p_limit
  )
  select
    pg.f_post_id,
    pg.f_location_id,
    pg.f_location_name,
    case when pg.f_can_see then pg.f_user_id end,
    case when pg.f_can_see then pg.f_author_name end,
    case when pg.f_can_see then pg.f_author_avatar_path end,
    pg.f_is_anonymous,
    pg.f_crowd_level_id,
    pg.f_crowd_level,
    pg.f_noise_level_id,
    pg.f_noise_level,
    pg.f_caption,
    pg.f_created_at,
    pg.f_photo_path,
    coalesce(vs.upvotes, 0),
    coalesce(vs.downvotes, 0),
    coalesce(vs.vote_score, 0),
    vs.my_vote
  from page pg
  -- Votes for just this page's posts, counted the same way as on Spot Detail.
  left join public.vote_summaries((select array_agg(x.f_post_id) from page x)) vs
    on vs.post_id = pg.f_post_id
  order by pg.f_created_at desc, pg.f_post_id desc;
end;
$$;
