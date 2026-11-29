-- my_time_zone(): the learner's own current time zone, so the apps can register one only when none is stored and
-- never change it silently (learner_time_zones itself stays private). PROPOSAL ONLY. Run after 20261129120000.
--
-- Returns null when no zone is registered, else {time_zone, next_change_at, can_change}: the same 7-day rule as
-- set_my_time_zone (a change is refused while effective_from > now() - 7 days), computed on the server clock in
-- UTC. Read-only (stable), scoped to auth.uid(), no parameters; no history, no other learner, no write.

create or replace function public.my_time_zone()
returns jsonb
language sql
stable
security definer
set search_path = ''
-- The cooldown is timestamptz arithmetic: pinned to UTC like set_my_time_zone, so a session zone
-- (PostgREST's Prefer: timezone) can't move it.
set timezone = 'UTC'
as $$
  select jsonb_build_object(
    'time_zone', z.time_zone,
    'next_change_at', z.effective_from + interval '7 days',
    'can_change', z.effective_from + interval '7 days' <= now()
  )
  from public.learner_time_zones z
  where z.user_id = auth.uid() and z.effective_to is null;
$$;

revoke all on function public.my_time_zone() from public, anon;
grant execute on function public.my_time_zone() to authenticated;
