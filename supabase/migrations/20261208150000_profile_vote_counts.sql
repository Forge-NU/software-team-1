-- Profile shows upvotes and downvotes as separate stats instead of one net score.
-- Replaces get_my_profile_stats from 20261204120000_profile_bio_and_stats.sql. Its return columns
-- change, so it has to be dropped and created again.

drop function public.get_my_profile_stats();

-- The signed-in user's check-in count, and how many upvotes and downvotes their check-ins have.
-- Runs as the owner so it can count other users' votes, like vote_summaries.
create function public.get_my_profile_stats()
returns table (check_in_count integer, upvote_total integer, downvote_total integer)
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
    v.upvotes::integer,
    v.downvotes::integer
  from (
    select
      count(*) filter (where vo.value = 1)  as upvotes,
      count(*) filter (where vo.value = -1) as downvotes
    from public.vote vo
    join public.post p on p.post_id = vo.post_id
    where p.user_id = v_uid
  ) v;
end;
$$;

revoke execute on function public.get_my_profile_stats() from public, anon;
grant execute on function public.get_my_profile_stats() to authenticated;
