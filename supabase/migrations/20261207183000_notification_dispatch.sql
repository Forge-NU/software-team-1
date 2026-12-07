
-- B-24: Select eligible notification recipients and enforce cooldown.

create function public.claim_saved_spot_notifications(
  p_post_id bigint
)
returns table (
  recipient_id uuid,
  expo_push_token text
)
language sql
security definer
set search_path = ''
as $$
  with eligible as (
    select
      s.user_id,
      p.location_id
    from public.post p
    join public.saved_spot s
      on s.location_id = p.location_id
    join public.user_preferences pref
      on pref.user_id = s.user_id
    where p.post_id = p_post_id
      and pref.notify_saved_updates = true
      and s.user_id <> p.user_id
      and exists (
        select 1
        from public.push_token t
        where t.user_id = s.user_id
      )
  ),
  claimed as (
    insert into public.saved_spot_notification_log as log (
      user_id,
      location_id,
      last_notified_at
    )
    select
      e.user_id,
      e.location_id,
      now()
    from eligible e
    on conflict (user_id, location_id)
    do update
      set last_notified_at = now()
      where log.last_notified_at
        <= now() - interval '30 minutes'
    returning log.user_id
  )
  select
    c.user_id,
    t.expo_push_token
  from claimed c
  join lateral (
    select pt.expo_push_token
    from public.push_token pt
    where pt.user_id = c.user_id
    order by pt.updated_at desc, pt.expo_push_token
    limit 1
  ) t on true;
$$;

-- Only the backend can claim notification recipients.
revoke all on function
  public.claim_saved_spot_notifications(bigint)
  from public, anon, authenticated;

grant execute on function
  public.claim_saved_spot_notifications(bigint)
  to service_role;
