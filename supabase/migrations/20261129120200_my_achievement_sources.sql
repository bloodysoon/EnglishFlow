-- my_achievement_sources(): the facts behind the last eight catalog units
-- (masteryOnSchedule, masteryNoForget, whirlwind, newYear, anniversary,
-- aroundTheClock, friendInviter, friendWelcome) plus nightOwl / earlyBird from
-- the stored zone history. PROPOSAL ONLY. Run after 20261129120000/120100.
--
-- Security definer (it reads the private zone history and the account's
-- creation time from auth.users, which the editable profile can't fake),
-- scoped to auth.uid(), no parameters, counts and flags only: no words,
-- usernames, ids or timestamps of other learners. It decides nothing:
-- achievements-sync turns these facts into ids, achievement_grant checks them.
--
-- Evidence (all server-written, never by learners):
--   xp_events      reviews (review_remembered/forgot), word_mastered, server clock
--   user_words     introduced_on (set by introduce_new_words)
--   auth.users     created_at
--   learner_time_zones   zone periods (local time is only known from the first one)
--   friend_events  role (NULL = unknown direction)

create or replace function public.my_achievement_sources()
returns jsonb
language sql
stable
security definer
set search_path = ''
-- The anniversary's "+ 1 year 1 day" is timestamptz arithmetic: pinned to UTC
-- so a session zone (PostgREST's Prefer: timezone) can't move it.
set timezone = 'UTC'
as $$
with me as (
  select u.id, u.created_at from auth.users u where u.id = auth.uid()
),
events as (
  select x.word_id, x.reason, x.created_at
  from public.xp_events x
  where x.user_id = (select id from me)
),
reviews as (
  select e.created_at from events e where e.reason in ('review_remembered', 'review_forgot')
),
words as (
  -- Per word: first mastery, first lapse, and first mastery on/after the day it was started.
  select e.word_id,
         min(e.created_at) filter (where e.reason = 'word_mastered') as first_mastered,
         min(e.created_at) filter (where e.reason = 'review_forgot') as first_forgot,
         min(e.created_at) filter (where e.reason = 'word_mastered' and (e.created_at at time zone 'utc')::date >= uw.introduced_on) as mastered_after_start,
         uw.introduced_on
  from events e
  left join public.user_words uw on uw.user_id = (select id from me) and uw.word_id = e.word_id
  where e.word_id is not null
  group by e.word_id, uw.introduced_on
),
zones as (
  select z.time_zone, z.effective_from, z.effective_to
  from public.learner_time_zones z
  where z.user_id = (select id from me)
),
zoned as (
  -- Each review in the zone in effect when it happened; none before the first zone.
  select r.created_at at time zone z.time_zone as local_at,
         ((select created_at from me) at time zone z.time_zone + interval '1 year')::date as anniversary
  from reviews r
  join zones z on r.created_at >= z.effective_from and (z.effective_to is null or r.created_at < z.effective_to)
),
friends as (
  select fe.role, coalesce(fe.friend_id::text, 'name:' || fe.friend_username) as friend
  from public.friend_events fe
  where fe.user_id = (select id from me)
)
select jsonb_build_object(
  'version', 1,
  -- Mastery (masteryOnSchedule, masteryNoForget)
  'mastered_words', (select count(*) from words where first_mastered is not null),
  'mastered_unlinked', (select count(*) from events where reason = 'word_mastered' and word_id is null),
  'mastered_without_start', (select count(*) from words where first_mastered is not null and introduced_on is null),
  'on_schedule_best_days', (select min((mastered_after_start at time zone 'utc')::date - introduced_on) from words),
  'no_forget_words', (select count(*) from words where first_mastered is not null and (first_forgot is null or first_forgot > first_mastered)),
  -- Whirlwind: the most reviews within any 10 minutes (inclusive).
  'whirlwind_best', coalesce((select max(n) from (
      select count(*) over (order by created_at range between current row and interval '10 minutes' following) as n from reviews
    ) w), 0),
  -- Local time (nightOwl, earlyBird, newYear, aroundTheClock, anniversary)
  'zone_registered', exists (select 1 from zones),
  'unzoned_reviews', (select count(*) from reviews r where not exists (select 1 from zones z where r.created_at >= z.effective_from)),
  'night_reviews', (select count(*) from zoned where extract(hour from local_at) < 5),
  'early_reviews', (select count(*) from zoned where extract(hour from local_at) between 5 and 6),
  'new_year_reviews', (select count(*) from zoned where extract(month from local_at) = 1 and extract(day from local_at) = 1),
  'local_hours', (select count(distinct extract(hour from local_at)) from zoned),
  'anniversary_reviews', (select count(*) from zoned where local_at::date = anniversary),
  -- Passed in every time zone, and whether a zone was known for that whole day.
  'anniversary_due', (select now() >= created_at + interval '1 year 1 day' from me),
  'anniversary_zone_known', coalesce((select min(effective_from) <= (select created_at from me) + interval '1 year' - interval '1 day' from zones), false),
  -- Friend request direction (friendInviter, friendWelcome)
  'invited_friends', (select count(distinct friend) from friends where role = 'inviter'),
  'accepted_friends', (select count(distinct friend) from friends where role = 'accepter'),
  'unknown_direction_friends', (select count(distinct friend) from friends where role is null)
)
from (select 1) one
where exists (select 1 from me);
$$;

revoke all on function public.my_achievement_sources() from public, anon;
grant execute on function public.my_achievement_sources() to authenticated, service_role;
