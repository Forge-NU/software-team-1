-- B-27: drop the unused reviews schema. Check-in posts replaced reviews and the app never
-- shipped them. public.follow stays: the Friends feature (20261205120000_friends.sql) uses it.
--
-- The review-photos storage bucket is not deleted here; remove it from the dashboard.

-- ---------------------------------------------------------------------------
-- Flags: posts, photos and users only
-- ---------------------------------------------------------------------------

-- open_flags reads flag.review_id, so it has to go before the column does.
drop view public.open_flags;

delete from public.flag where review_id is not null;

alter table public.flag drop constraint flag_exactly_one_target_check;
-- Also drops flag_review_id_idx, flag_user_review_unique and flag_review_id_fkey.
alter table public.flag drop column review_id;

alter table public.flag
  add constraint flag_exactly_one_target_check
  check (num_nonnulls(photo_id, reported_user_id, post_id) = 1);

-- Same as 20261110010000_abuse_controls.sql, without review_id.
-- security_invoker keeps flag RLS: reporters see own rows; admins see all.
create view public.open_flags
with (security_invoker = true) as
select
  f.flag_id,
  f.user_id as reporter_id,
  f.photo_id,
  f.reported_user_id,
  f.post_id,
  f.reason,
  f.status,
  (
    select count(*)::int
    from public.flag f2
    where f2.status = 'pending'
      and f2.photo_id is not distinct from f.photo_id
      and f2.reported_user_id is not distinct from f.reported_user_id
      and f2.post_id is not distinct from f.post_id
  ) as report_count
from public.flag f
where f.status = 'pending';

revoke all on public.open_flags from public, anon;
grant select on public.open_flags to authenticated;

-- ---------------------------------------------------------------------------
-- orphaned_photos: post-photos only
-- ---------------------------------------------------------------------------

create or replace function public.orphaned_photos(
  min_age interval default interval '24 hours',
  max_rows integer default 1000
)
returns table (bucket_id text, name text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if min_age is null or min_age <= interval '0' then
    raise exception 'min_age must be a positive interval, got %', min_age using errcode = '22023';
  end if;
  if max_rows is null or max_rows < 1 then
    raise exception 'max_rows must be at least 1, got %', max_rows using errcode = '22023';
  end if;

  return query
    select o.bucket_id, o.name, o.created_at
    from storage.objects o
    where o.created_at < now() - min_age
      and o.bucket_id = 'post-photos'
      and not exists (select 1 from public.post_photo p where p.storage_path = o.name)
    order by o.created_at
    limit max_rows;
end;
$$;

revoke all on function public.orphaned_photos(interval, integer) from public, anon, authenticated;
grant execute on function public.orphaned_photos(interval, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Reviews, review photos and overall ratings
-- ---------------------------------------------------------------------------

drop function public.attach_review_photos(bigint, text[]);

drop policy "Signed-in users can read review photos" on storage.objects;
drop policy "Users can upload review photos to their own folder" on storage.objects;
drop policy "Users can update their own review photos" on storage.objects;
drop policy "Users can delete their own review photos" on storage.objects;

drop table public.review_photo;
-- Also drops the on_review_change trigger.
drop table public.review;
drop function public.handle_review_change();
drop function public.refresh_overall_ratings(bigint);
drop table public.overall_ratings;
