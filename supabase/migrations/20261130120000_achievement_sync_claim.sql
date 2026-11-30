-- achievements-sync throttle, BEFORE any read. PROPOSAL ONLY: not applied anywhere (Stage 12.18F).
-- Run after the deployed chain (through 20261129120400).
--
-- achievement_grant's 5 s throttle (20261127120000) only skips the write pass: by then the Edge Function
-- has already made all its reads, so repeated taps, app resumes or a replayed JWT each cost a full set of
-- reads. achievement_sync_claim is called first and lets one sync per learner start per 60 s:
--   - atomic: one INSERT … ON CONFLICT DO UPDATE … WHERE; concurrent claims for the same learner
--     serialize on the row, and the losers see the winner's attempt_at (READ COMMITTED re-check);
--   - time-bounded: a sync that fails after claiming never blocks longer than the window;
--   - service role only; learners can't call it, read it or reset it.
-- achievement_grant and its own throttle are unchanged (defence in depth).

alter table public.achievement_sync_state add column if not exists attempt_at timestamptz;

create or replace function public.achievement_sync_claim(p_user uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_at timestamptz;
begin
  if p_user is null or not exists (select 1 from auth.users u where u.id = p_user) then
    raise exception 'achievement_unknown_user' using errcode = '22023';
  end if;

  insert into public.achievement_sync_state as s (user_id, last_sync_at, syncs, attempt_at)
  values (p_user, '-infinity', 0, now())
  on conflict (user_id) do update set attempt_at = excluded.attempt_at
    where s.attempt_at is null or s.attempt_at <= now() - interval '60 seconds';
  if found then
    return jsonb_build_object('claimed', true, 'retry_after', 0);
  end if;

  select s.attempt_at into v_at from public.achievement_sync_state s where s.user_id = p_user;
  return jsonb_build_object(
    'claimed', false,
    'retry_after', greatest(1, ceil(extract(epoch from (v_at + interval '60 seconds' - now()))))::integer
  );
end;
$$;

revoke all on function public.achievement_sync_claim(uuid) from public, anon, authenticated;
grant execute on function public.achievement_sync_claim(uuid) to service_role;
