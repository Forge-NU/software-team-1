-- Anonymous posts: the author can hide who posted. Everyone sees the post, but only the author and
-- their friends (you added them and they added you back, as in the friends migration) see the name.
-- 1. post.is_anonymous, set by create_post_with_thumbnails (new optional p_anonymous).
-- 2. can_see_author(): the one rule every function below uses.
-- 3. get_campus_feed and get_location_posts blank user_id, author_name and author_avatar_path when you
--    can't see the author, and return is_anonymous so the app can label it.
-- 4. get_user_check_ins and get_user_profile leave anonymous posts out of someone else's profile, so a
--    stranger can't find them by opening a profile (or by comparing post counts).
-- Built on 20261208160000_user_profile_bio_and_posts.sql (feed), 20261206120000_profile_pictures.sql
-- (get_location_posts), 20261205120000_friends.sql (get_user_check_ins) and 20261130183124_b23_photo_thumbnails.sql.
-- Changed return columns change signatures, so those functions are dropped and re-created; grants re-applied.

alter table public.post add column is_anonymous boolean not null default false;

-- True when you may see who wrote a post: it isn't anonymous, it's yours, or the author is your friend.
create function public.can_see_author(p_author_id uuid, p_is_anonymous boolean)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select not p_is_anonymous
    or p_author_id = (select auth.uid())
    or public.friend_status(p_author_id) = 'friends';
$$;

revoke execute on function public.can_see_author(uuid, boolean) from public, anon;
grant execute on function public.can_see_author(uuid, boolean) to authenticated;

-- Posting: same as before plus p_anonymous. A new parameter changes the signature, so drop and re-create.
drop function public.create_post_with_thumbnails(bigint, bigint, smallint, smallint, real, text, text[], text[]);

create function public.create_post_with_thumbnails(
  p_location_id bigint,
  p_seating_id bigint,
  p_crowd_level_id smallint,
  p_noise_level_id smallint,
  p_wifi_mbps real,
  p_caption text,
  p_photo_paths text[],
  p_thumbnail_paths text[],
  p_anonymous boolean default false
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_post_id bigint;
begin
  if v_uid is null then
    raise exception 'Sign in to post' using errcode = '42501';
  end if;

  -- Every original photo must have a thumbnail.
  if coalesce(cardinality(p_photo_paths), 0) < 1
    or cardinality(p_photo_paths) is distinct from cardinality(p_thumbnail_paths) then
    raise exception 'Each photo needs a thumbnail' using errcode = '23514';
  end if;

  -- Check that thumbnail paths belong to the signed-in user.
  if exists (
    select 1
    from unnest(p_thumbnail_paths) as t(path)
    where path is null
      or path = ''
      or strpos(path, '..') > 0
      or coalesce((storage.foldername(path))[1], '') is distinct from v_uid::text
  ) then
    raise exception 'Thumbnail must be uploaded to your folder' using errcode = '42501';
  end if;

  -- Check that each thumbnail matches its original photo.
  if exists (
    select 1
    from unnest(p_photo_paths, p_thumbnail_paths) as t(photo_path, thumbnail_path)
    where thumbnail_path is distinct from regexp_replace(photo_path, '\.[^.]+$', '-thumb.jpg')
  ) then
    raise exception 'Thumbnail does not match its photo' using errcode = '23514';
  end if;

  -- Check that thumbnails have already been uploaded.
  if exists (
    select 1
    from unnest(p_thumbnail_paths) as t(path)
    where not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'post-photos' and o.name = path
    )
  ) then
    raise exception 'Thumbnail has not been uploaded' using errcode = '23503';
  end if;

  -- Reuse the existing post creation function.
  v_post_id := public.create_post(
    p_location_id, p_seating_id, p_crowd_level_id, p_noise_level_id,
    p_wifi_mbps, p_caption, p_photo_paths
  );

  -- Match each original photo with its thumbnail.
  update public.post_photo as pp
  set thumbnail_path = t.thumbnail_path
  from unnest(p_photo_paths, p_thumbnail_paths) as t(photo_path, thumbnail_path)
  where pp.post_id = v_post_id
    and pp.storage_path = t.photo_path;

  if coalesce(p_anonymous, false) then
    update public.post set is_anonymous = true where post_id = v_post_id;
  end if;

  return v_post_id;
end;
$$;

revoke execute on function public.create_post_with_thumbnails(
  bigint, bigint, smallint, smallint, real, text, text[], text[], boolean
) from public, anon;
grant execute on function public.create_post_with_thumbnails(
  bigint, bigint, smallint, smallint, real, text, text[], text[], boolean
) to authenticated;

-- Feed ---------------------------------------------------------------------------------------------

drop function public.get_campus_feed(timestamptz, bigint, integer, boolean, boolean, uuid);

-- Returns one page of the feed.
-- First page: leave the cursor null. Next page: pass the time and id of the last post you got.
-- user_id, author_name and author_avatar_path are null on anonymous posts you can't see the author of.
create function public.get_campus_feed(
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
    -- Someone's profile never lists their anonymous posts unless you're allowed to see the author.
    where (p_author_id is null
           or (p.user_id = p_author_id and public.can_see_author(p.user_id, p.is_anonymous)))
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

revoke execute on function public.get_campus_feed(timestamptz, bigint, integer, boolean, boolean, uuid) from public, anon;
grant execute on function public.get_campus_feed(timestamptz, bigint, integer, boolean, boolean, uuid) to authenticated;

-- Posts at a spot ------------------------------------------------------------------------------------

drop function public.get_location_posts(bigint, boolean, smallint[], timestamptz, bigint, integer);

-- One page of posts at a spot. user_id, author_name and author_avatar_path are null on anonymous posts
-- you can't see the author of.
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
  is_anonymous boolean,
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
    case when v.can_see then p.user_id end,
    p.location_id,
    p.seating_id,
    p.crowd_level_id,
    p.noise_level_id,
    p.wifi_mbps,
    p.caption,
    p.created_at,
    case when v.can_see then u.name end,
    case when v.can_see then u.avatar_path end,
    p.is_anonymous,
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
  cross join lateral (select public.can_see_author(p.user_id, p.is_anonymous) as can_see) v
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

revoke execute on function public.get_location_posts(bigint, boolean, smallint[], timestamptz, bigint, integer) from public, anon;
grant execute on function public.get_location_posts(bigint, boolean, smallint[], timestamptz, bigint, integer) to authenticated;

-- Profiles -----------------------------------------------------------------------------------------

-- Same as before, but another user's anonymous posts only count when you can see the author.
create or replace function public.get_user_profile(p_user_id uuid)
returns table (
  user_id uuid,
  name text,
  avatar_path text,
  created_at timestamptz,
  friend_count integer,
  update_count integer,
  status text,
  bio text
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
    (select count(*) from public.post p
     where p.user_id = u.user_id and public.can_see_author(p.user_id, p.is_anonymous))::integer,
    public.friend_status(u.user_id),
    u.bio
  from public.users u
  where u.user_id = p_user_id
    and (select auth.uid()) is not null;
$$;

-- Same as before, but another user's anonymous posts are left out unless you can see the author.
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

-- Photo strip -----------------------------------------------------------------------------------------

-- Newest photos at a spot, with the author blanked on anonymous posts you can't see the author of.
-- The app used to read this straight from post_photo and post, which would expose the author.
create function public.get_recent_photos(p_location_id bigint, p_limit integer default 20)
returns table (
  photo_id bigint,
  post_id bigint,
  storage_path text,
  created_at timestamptz,
  caption text,
  author_name text,
  author_avatar_path text
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in to see photos.' using errcode = '42501';
  end if;
  if p_location_id is null then
    raise exception 'Invalid p_location_id: must not be null.';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'Invalid p_limit: %. Must be between 1 and 100.', p_limit;
  end if;

  return query
  select
    pp.photo_id,
    pp.post_id,
    pp.storage_path,
    pp.created_at,
    p.caption,
    case when public.can_see_author(p.user_id, p.is_anonymous) then u.name end,
    case when public.can_see_author(p.user_id, p.is_anonymous) then u.avatar_path end
  from public.post_photo pp
  join public.post p on p.post_id = pp.post_id
  join public.users u on u.user_id = p.user_id
  where p.location_id = p_location_id
  order by pp.created_at desc, pp.photo_id desc
  limit p_limit;
end;
$$;

revoke execute on function public.get_recent_photos(bigint, integer) from public, anon;
grant execute on function public.get_recent_photos(bigint, integer) to authenticated;
