-- The learner's time zone, stored by the server with its history.
-- PROPOSAL ONLY: not applied anywhere. See ../README.md.
--
-- Local-time achievements (nightOwl, earlyBird, newYear, anniversary,
-- aroundTheClock) need the learner's zone. A zone sent with each request
-- can be switched freely to farm them, so instead:
--   - one row per period: (zone, effective_from, effective_to);
--   - a change starts NOW and is never backdated: past reviews keep the zone
--     that was in effect when they happened;
--   - after the first registration, at most one change per 7 days;
--   - names must be ones Postgres knows (pg_timezone_names), ≤ 64 chars;
--   - reviews before the first registration have no known zone: they prove
--     nothing local-time (reported, never guessed).
-- The zone itself is still the learner's choice (it can't be verified); the
-- rules above make it consistent and costly to game, which is what the
-- 'time_zone' trust gate waits for.

create table if not exists public.learner_time_zones (
  user_id uuid not null references auth.users (id) on delete cascade,
  time_zone text not null check (char_length(time_zone) between 1 and 64),
  effective_from timestamptz not null default now(),
  effective_to timestamptz,
  primary key (user_id, effective_from),
  check (effective_to is null or effective_to > effective_from)
);
-- One current zone per learner.
create unique index if not exists learner_time_zones_current_idx on public.learner_time_zones (user_id) where effective_to is null;

alter table public.learner_time_zones enable row level security;
revoke all on public.learner_time_zones from public, anon, authenticated, service_role;
grant select on public.learner_time_zones to service_role;

-- set_my_time_zone: the only writer. Returns {status: 'set' | 'unchanged' |
-- 'cooldown', time_zone, effective_from, next_change_at}.
create or replace function public.set_my_time_zone(p_tz text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
-- The 7-day cooldown is timestamptz arithmetic: pinned to UTC so a session
-- zone (PostgREST's Prefer: timezone) can't shorten it across a DST change.
set timezone = 'UTC'
as $$
declare
  me uuid := auth.uid();
  cur public.learner_time_zones;
  v_now timestamptz := now();
begin
  if me is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if p_tz is null or char_length(p_tz) > 64 or not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = p_tz) then
    raise exception 'time_zone_invalid' using errcode = '22023';
  end if;

  -- One change per learner at a time.
  perform pg_advisory_xact_lock(hashtextextended('set_my_time_zone:' || me::text, 0));
  select * into cur from public.learner_time_zones z where z.user_id = me and z.effective_to is null;

  if found and cur.time_zone = p_tz then
    return jsonb_build_object('status', 'unchanged', 'time_zone', cur.time_zone, 'effective_from', cur.effective_from,
                              'next_change_at', cur.effective_from + interval '7 days');
  end if;
  if found and cur.effective_from > v_now - interval '7 days' then
    return jsonb_build_object('status', 'cooldown', 'time_zone', cur.time_zone, 'effective_from', cur.effective_from,
                              'next_change_at', cur.effective_from + interval '7 days');
  end if;

  if found then
    update public.learner_time_zones set effective_to = v_now where user_id = me and effective_from = cur.effective_from;
  end if;
  insert into public.learner_time_zones (user_id, time_zone, effective_from) values (me, p_tz, v_now);
  return jsonb_build_object('status', 'set', 'time_zone', p_tz, 'effective_from', v_now, 'next_change_at', v_now + interval '7 days');
end;
$$;

revoke all on function public.set_my_time_zone(text) from public, anon;
grant execute on function public.set_my_time_zone(text) to authenticated;
