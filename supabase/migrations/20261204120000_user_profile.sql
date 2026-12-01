-- Another learner's profile (mobile app). Run after 20261203120000_known_goal.sql.
--
--   profiles.last_seen_at  bumped by touch_presence() while the app is open
--   user_profile(username) who they are to me, and what I may see:
--     stats + activity days  friends, or anyone while their profile is public
--     online / last seen     friends only
--   Someone who blocked me reads as a private stranger (kind 'none', nothing
--   shown): I must not learn I was blocked, as with friend_request.

alter table public.profiles add column if not exists last_seen_at timestamptz;

-- At most one write a minute per learner, however often the app calls it.
create or replace function public.touch_presence()
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.profiles
  set last_seen_at = now()
  where id = auth.uid()
    and (last_seen_at is null or last_seen_at < now() - interval '1 minute');
$$;

-- kind: 'self' | 'friend' | 'incoming' | 'outgoing' | 'blocked' (I blocked them) | 'none'.
-- days: [{day, reviews}] per UTC day over the last 53 weeks, as my_statistics counts them.
create or replace function public.user_profile(p_username text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  p public.profiles;
  f public.friendships;
  rel text := 'none';
  visible boolean;
begin
  if me is null then return null; end if;
  select * into p from public.profiles where username = lower(p_username);
  if not found then return null; end if;

  if p.id = me then
    rel := 'self';
  else
    select * into f from public.friendships
    where (requester = me and addressee = p.id) or (requester = p.id and addressee = me);
    if found then
      rel := case
        when f.status = 'accepted' then 'friend'
        when f.status = 'blocked' and f.requester = me then 'blocked'
        when f.status = 'blocked' then 'hidden'
        when f.requester = me then 'outgoing'
        else 'incoming'
      end;
    end if;
  end if;

  visible := rel in ('self', 'friend') or (p.is_public and rel in ('none', 'incoming', 'outgoing'));

  return jsonb_build_object(
    'user_id', p.id,
    'username', p.username,
    'kind', case when rel = 'hidden' then 'none' else rel end,
    'stats', case when visible then p.public_stats end,
    'online', case when rel = 'friend' then coalesce(p.last_seen_at > now() - interval '5 minutes', false) end,
    'last_seen_at', case when rel = 'friend' then p.last_seen_at end,
    'days', case when visible then coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'reviews', d.reviews) order by d.day)
      from (
        select (x.created_at at time zone 'utc')::date as day, count(*)::integer as reviews
        from public.xp_events x
        where x.user_id = p.id
          and x.reason in ('review_remembered', 'review_forgot')
          and x.created_at >= current_date - 371
        group by 1
      ) d
    ), '[]'::jsonb) end
  );
end;
$$;

revoke all on function public.touch_presence() from public, anon;
revoke all on function public.user_profile(text) from public, anon;
grant execute on function public.touch_presence() to authenticated;
grant execute on function public.user_profile(text) to authenticated;
