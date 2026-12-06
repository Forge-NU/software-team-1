-- Friends: search for people, view their profile, add them.
-- Uses public.follow: a row (A, B) means "A added B". Two people are friends once
-- both have added each other; a one-way add is a pending request.

-- Declining a request deletes the other person's row, so let users remove adds aimed at them.
create policy "Users can remove people who added them" on public.follow
  for delete to authenticated using (following_id = (select auth.uid()));

-- Keeps partial name matches ("ma" -> "Maya") fast in search_users.
create index users_name_trgm_idx on public.users using gin (lower(name) extensions.gin_trgm_ops);

-- How many friends (mutual adds) a user has.
create function public.friend_count(p_user_id uuid)
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::integer
  from public.follow a
  join public.follow b on b.follower_id = a.following_id and b.following_id = a.follower_id
  where a.follower_id = p_user_id;
$$;

-- The caller's relationship to a user: 'self', 'friends', 'requested' (the caller added them),
-- 'incoming' (they added the caller) or 'none'. Null when signed out.
create function public.friend_status(p_user_id uuid)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when me.id is null then null
    when p_user_id = me.id then 'self'
    when added_them and added_me then 'friends'
    when added_them then 'requested'
    when added_me then 'incoming'
    else 'none'
  end
  from (select (select auth.uid()) as id) me
  cross join lateral (
    select
      exists (select 1 from public.follow f where f.follower_id = me.id and f.following_id = p_user_id) as added_them,
      exists (select 1 from public.follow f where f.follower_id = p_user_id and f.following_id = me.id) as added_me
  ) rel;
$$;

-- People whose name contains the query, best matches first. Never includes the caller.
-- Queries shorter than 2 characters return nothing.
create function public.search_users(p_query text, p_limit integer default 20)
returns table (user_id uuid, name text, status text)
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
  select u.user_id, u.name, public.friend_status(u.user_id)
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

-- What another user's profile shows. No row when the user doesn't exist.
create function public.get_user_profile(p_user_id uuid)
returns table (
  user_id uuid,
  name text,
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
    u.created_at,
    public.friend_count(u.user_id),
    (select count(*) from public.post p where p.user_id = u.user_id)::integer,
    public.friend_status(u.user_id)
  from public.users u
  where u.user_id = p_user_id
    and (select auth.uid()) is not null;
$$;

-- People who added the caller and haven't been added back, newest first.
create function public.get_friend_requests()
returns table (user_id uuid, name text, status text)
language sql
stable
security invoker
set search_path = ''
as $$
  select u.user_id, u.name, 'incoming'
  from public.follow f
  join public.users u on u.user_id = f.follower_id
  where f.following_id = (select auth.uid())
    and not exists (
      select 1 from public.follow back
      where back.follower_id = f.following_id and back.following_id = f.follower_id
    )
  order by f.created_at desc, u.user_id;
$$;

-- A user's friends, most recently friended first, with the caller's relationship to each.
create function public.get_friends(p_user_id uuid)
returns table (user_id uuid, name text, status text)
language sql
stable
security invoker
set search_path = ''
as $$
  select u.user_id, u.name, public.friend_status(u.user_id)
  from public.follow a
  join public.follow b on b.follower_id = a.following_id and b.following_id = a.follower_id
  join public.users u on u.user_id = a.following_id
  where a.follower_id = p_user_id
    and (select auth.uid()) is not null
  order by greatest(a.created_at, b.created_at) desc, u.user_id;
$$;

-- One page of any user's posts, newest first. Same shape and paging as get_my_check_ins.
create function public.get_user_check_ins(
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

-- Only signed-in users can call these.
revoke execute on function public.friend_count(uuid) from public, anon;
grant execute on function public.friend_count(uuid) to authenticated;
revoke execute on function public.friend_status(uuid) from public, anon;
grant execute on function public.friend_status(uuid) to authenticated;
revoke execute on function public.search_users(text, integer) from public, anon;
grant execute on function public.search_users(text, integer) to authenticated;
revoke execute on function public.get_user_profile(uuid) from public, anon;
grant execute on function public.get_user_profile(uuid) to authenticated;
revoke execute on function public.get_friend_requests() from public, anon;
grant execute on function public.get_friend_requests() to authenticated;
revoke execute on function public.get_friends(uuid) from public, anon;
grant execute on function public.get_friends(uuid) to authenticated;
revoke execute on function public.get_user_check_ins(uuid, timestamptz, bigint, integer) from public, anon;
grant execute on function public.get_user_check_ins(uuid, timestamptz, bigint, integer) to authenticated;
