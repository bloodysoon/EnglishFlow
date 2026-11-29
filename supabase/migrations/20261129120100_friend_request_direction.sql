-- Who sent and who accepted each friend request, for friendInviter and
-- friendWelcome. PROPOSAL ONLY: not applied anywhere. See ../README.md.
--
-- friendships.requester is the sender and the addressee is the one who
-- accepts, in both acceptance paths (friend_accept, and friend_request when
-- the other side had already asked). The trigger that logs accepted
-- friendships into friend_events now also records each side's role. The
-- acceptance time stays new.updated_at, set to now() by those functions.
-- Friendship behaviour is unchanged: same trigger, same rows, one more column.
--
-- History: rows logged before this migration have role NULL (unknown). The
-- one place direction is still recorded is a friendship that is still
-- accepted (its requester column); those rows are filled when the event
-- matches it exactly (same pair, same acceptance time). Ended friendships stay
-- unknown: never guessed.

alter table public.friend_events
  add column if not exists role text check (role in ('inviter', 'accepter'));

create or replace function public.log_friendship_accepted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'accepted' and (tg_op = 'INSERT' or old.status <> 'accepted') then
    insert into public.friend_events (user_id, friend_id, friend_username, created_at, role)
    select me, them, p.username, new.updated_at, role
    from (values (new.requester, new.addressee, 'inviter'), (new.addressee, new.requester, 'accepter')) as pair (me, them, role)
    join public.profiles p on p.id = pair.them;
  end if;
  return new;
end;
$$;
revoke all on function public.log_friendship_accepted() from public;

-- Evidence-based backfill: still-accepted friendships, exact matches only.
update public.friend_events e
set role = case when e.user_id = f.requester then 'inviter' else 'accepter' end
from public.friendships f
where e.role is null
  and f.status = 'accepted'
  and e.created_at = f.updated_at
  and ((e.user_id = f.requester and e.friend_id = f.addressee) or (e.user_id = f.addressee and e.friend_id = f.requester));

-- A recorded role is history: nobody (service role included) rewrites it.
create or replace function public.friend_events_role_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.role is not null and new.role is distinct from old.role then
    raise exception 'friend_events_role_permanent' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.friend_events_role_guard() from public, anon, authenticated;

drop trigger if exists friend_events_role_guard on public.friend_events;
create trigger friend_events_role_guard before update on public.friend_events
  for each row execute function public.friend_events_role_guard();
