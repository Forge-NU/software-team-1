-- Revamped user profile: shows the person's About Me and their posts as feed cards.
-- 1. get_user_profile also returns bio (readable by any signed-in user, same as the rest of public.users).
-- 2. get_campus_feed gets p_author_id, which keeps only that user's posts, so their profile can reuse the
--    feed's card data (crowd, noise, photo, votes). Null (the default) leaves the feed unchanged.
-- Built on 20261206120000_profile_pictures.sql and 20261207130000_feed_friends_only.sql. New columns and
-- parameters change the signatures, so both functions are dropped and re-created; grants are re-applied.

drop function public.get_user_profile(uuid);

create function public.get_user_profile(p_user_id uuid)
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
    (select count(*) from public.post p where p.user_id = u.user_id)::integer,
    public.friend_status(u.user_id),
    u.bio
  from public.users u
  where u.user_id = p_user_id
    and (select auth.uid()) is not null;
$$;

revoke execute on function public.get_user_profile(uuid) from public, anon;
grant execute on function public.get_user_profile(uuid) to authenticated;

drop function public.get_campus_feed(timestamptz, bigint, integer, boolean, boolean);

-- Returns one page of the feed.
-- First page: leave the cursor null. Next page: pass the time and id of the last post you got.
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
    where (p_author_id is null or p.user_id = p_author_id)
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
    pg.f_user_id,
    pg.f_author_name,
    pg.f_author_avatar_path,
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

-- Only signed-in users can read the feed.
revoke execute on function public.get_campus_feed(timestamptz, bigint, integer, boolean, boolean, uuid) from public, anon;
grant execute on function public.get_campus_feed(timestamptz, bigint, integer, boolean, boolean, uuid) to authenticated;
