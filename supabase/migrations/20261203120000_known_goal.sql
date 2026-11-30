-- A daily goal for words marked "I already know", next to daily_goal (new words). Learners set it in Settings;
-- the dashboard compares it with today's word_known events. Same range as daily_goal.
alter table public.profiles
  add column if not exists known_goal smallint not null default 10;

alter table public.profiles drop constraint if exists profiles_known_goal_check;
alter table public.profiles
  add constraint profiles_known_goal_check check (known_goal between 1 and 100);
