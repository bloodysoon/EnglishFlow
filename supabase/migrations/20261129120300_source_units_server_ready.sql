-- Marks the eight units these sources prove as server-computed, so
-- achievement_grant may store them. PROPOSAL ONLY. Run after the
-- achievements proposal's catalog seed and 20261129120200.
--
-- masteryOnSchedule, masteryNoForget, whirlwind, friendInviter, friendWelcome:
--   grantable at once (server-written evidence).
-- newYear, anniversary, aroundTheClock: trust_source 'time_zone' (from the
--   seed), so achievement_grant still refuses them until the time-zone trust
--   gate is opened by a later migration (see README, rollout).
-- Before shipping, set the same readiness in the app catalog (catalog.ts).

select set_config('achievements.maintenance', 'on', false);

update public.achievement_catalog set readiness = 'server'
where id in ('badge:masteryOnSchedule', 'badge:masteryNoForget', 'badge:whirlwind', 'badge:friendInviter',
             'badge:friendWelcome', 'badge:newYear', 'badge:anniversary', 'badge:aroundTheClock');

do $$
begin
  if (select count(*) from public.achievement_catalog
      where readiness = 'server' and id in ('badge:masteryOnSchedule', 'badge:masteryNoForget', 'badge:whirlwind', 'badge:friendInviter',
                                            'badge:friendWelcome', 'badge:newYear', 'badge:anniversary', 'badge:aroundTheClock')) <> 8 then
    raise exception 'expected 8 server-ready source units';
  end if;
  if (select count(*) from public.achievement_catalog where id in ('badge:newYear', 'badge:anniversary', 'badge:aroundTheClock') and trust_source = 'time_zone') <> 3 then
    raise exception 'local-time units must stay behind the time_zone gate';
  end if;
end $$;

select set_config('achievements.maintenance', '', false);
