-- Feed toggle (All posts / Friends' posts): get_campus_feed gets p_friends_only, which keeps only posts
-- by people you're friends with (you added them and they added you back, as in the friends migration).
-- Your own posts aren't included, since you aren't your own friend.
-- Built on the version in 20261206140000_feed_votes.sql. A new parameter changes the signature,
-- so the old function is dropped and re-created; grants are re-applied below.

drop function public.get_campus_feed(timestamptz, bigint, integer, boolean);

-- Returns one page of the feed.
-- First page: leave the cursor null. Next page: pass the time and id of the last post you got.
create function public.get_campus_feed(
  p_before_created_at timestamptz default null,
  p_before_post_id bigint default null,
  p_limit integer default 20,
  p_saved_only boolean default false,
  p_friends_only boolean default false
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
    where (p_before_post_id is null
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
revoke execute on function public.get_campus_feed(timestamptz, bigint, integer, boolean, boolean) from public, anon;
grant execute on function public.get_campus_feed(timestamptz, bigint, integer, boolean, boolean) to authenticated;
