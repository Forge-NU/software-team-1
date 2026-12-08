-- B-23: orphaned_photos must not treat thumbnails as orphans.
--
-- Thumbnails live in post-photos next to their originals but are recorded in
-- post_photo.thumbnail_path, not storage_path. The previous definition
-- (20261206221000_drop_reviews.sql) only checked storage_path, so every
-- thumbnail older than min_age was returned and deleted by cleanup-orphaned-photos.
--
-- A thumbnail whose post is deleted still becomes an orphan, since its row goes too.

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
      and not exists (select 1 from public.post_photo p where p.thumbnail_path = o.name)
    order by o.created_at
    limit max_rows;
end;
$$;

revoke all on function public.orphaned_photos(interval, integer) from public, anon, authenticated;
grant execute on function public.orphaned_photos(interval, integer) to service_role;
