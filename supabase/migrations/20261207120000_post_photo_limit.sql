
-- Check-ins can have several photos. Cap how many one post can have, tunable in backend_settings
-- (the app's MAX_CHECK_IN_PHOTOS matches the default).

insert into public.backend_settings (key, value, description) values
  ('post_max_photos', '5', 'Maximum photos on one post');

create function public.enforce_post_photo_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max int := coalesce(nullif(public.backend_setting('post_max_photos'), '')::int, 5);
begin
  if (select count(*) from public.post_photo where post_id = new.post_id) > v_max then
    raise exception 'A post can have at most % photos', v_max using errcode = '23514';
  end if;
  return null;
end;
$$;

-- After insert, so it counts every photo create_post adds in one statement.
create trigger post_photo_limit
  after insert on public.post_photo
  for each row
  execute function public.enforce_post_photo_limit();

revoke execute on function public.enforce_post_photo_limit() from public, anon, authenticated;
