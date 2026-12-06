-- Profile redesign (#139): an editable About Me, and the stats shown on Profile.

-- About Me. Null means the user hasn't written one; the app saves an empty bio as null.
alter table public.users
  add column bio text check (bio is null or char_length(bio) <= 160);

-- Like name, it's public profile information: any signed-in user can read it,
-- and the existing "Users can update their own profile" policy limits updates to your own row.
grant select (bio) on table public.users to authenticated;
grant update (bio) on table public.users to authenticated;

-- The signed-in user's check-in count and the total vote score across their check-ins.
-- Runs as the owner so it can count other users' votes, like vote_summaries.
create function public.get_my_profile_stats()
returns table (check_in_count integer, upvote_total integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Sign in to see your stats.' using errcode = '42501';
  end if;

  return query
  select
    (select count(*) from public.post p where p.user_id = v_uid)::integer,
    (select coalesce(sum(v.value), 0)
     from public.vote v
     join public.post p on p.post_id = v.post_id
     where p.user_id = v_uid)::integer;
end;
$$;

revoke execute on function public.get_my_profile_stats() from public, anon;
grant execute on function public.get_my_profile_stats() to authenticated;
