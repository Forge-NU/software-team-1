
-- B-23: Store thumbnail paths alongside original photos.
alter table public.post_photo
  add column thumbnail_path text;

-- Create a post with its original photos and thumbnails.
create function public.create_post_with_thumbnails(
  p_location_id bigint,
  p_seating_id bigint,
  p_crowd_level_id smallint,
  p_noise_level_id smallint,
  p_wifi_mbps real,
  p_caption text,
  p_photo_paths text[],
  p_thumbnail_paths text[]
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
    or cardinality(p_photo_paths) is distinct from
       cardinality(p_thumbnail_paths) then
    raise exception 'Each photo needs a thumbnail'
      using errcode = '23514';
  end if;

  -- Check that thumbnail paths belong to the signed-in user.
  if exists (
    select 1
    from unnest(p_thumbnail_paths) as t(path)
    where path is null
      or path = ''
      or strpos(path, '..') > 0
      or coalesce((storage.foldername(path))[1], '')
         is distinct from v_uid::text
  ) then
    raise exception 'Thumbnail must be uploaded to your folder'
      using errcode = '42501';
  end if;

  -- Check that each thumbnail matches its original photo.
  if exists (
    select 1
    from unnest(p_photo_paths, p_thumbnail_paths)
      as t(photo_path, thumbnail_path)
    where thumbnail_path is distinct from
      regexp_replace(photo_path, '\.[^.]+$', '-thumb.jpg')
  ) then
    raise exception 'Thumbnail does not match its photo'
      using errcode = '23514';
  end if;

  -- Check that thumbnails have already been uploaded.
  if exists (
    select 1
    from unnest(p_thumbnail_paths) as t(path)
    where not exists (
      select 1
      from storage.objects o
      where o.bucket_id = 'post-photos'
        and o.name = path
    )
  ) then
    raise exception 'Thumbnail has not been uploaded'
      using errcode = '23503';
  end if;

  -- Reuse the existing post creation function.
  v_post_id := public.create_post(
    p_location_id,
    p_seating_id,
    p_crowd_level_id,
    p_noise_level_id,
    p_wifi_mbps,
    p_caption,
    p_photo_paths
  );

  -- Match each original photo with its thumbnail.
  update public.post_photo as pp
  set thumbnail_path = t.thumbnail_path
  from unnest(p_photo_paths, p_thumbnail_paths)
    as t(photo_path, thumbnail_path)
  where pp.post_id = v_post_id
    and pp.storage_path = t.photo_path;

  return v_post_id;
end;
$$;

revoke execute on function public.create_post_with_thumbnails(
  bigint, bigint, smallint, smallint, real, text, text[], text[]
) from public, anon;

grant execute on function public.create_post_with_thumbnails(
  bigint, bigint, smallint, smallint, real, text, text[], text[]
) to authenticated;
