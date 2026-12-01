-- The learner's English level (CEFR), set in onboarding or Settings on web and mobile. New Words /
-- Discover on "All levels" draw mostly words at this level and some either side. Null = not sure
-- (or never chosen): the beginner mix. Learners update their own row under the existing
-- "Users can update own profile" policy, like translation_language and the goals.
-- Rollback: alter table public.profiles drop column if exists english_level;
alter table public.profiles
  add column if not exists english_level text;

alter table public.profiles drop constraint if exists profiles_english_level_check;
alter table public.profiles
  add constraint profiles_english_level_check check (english_level is null or english_level in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2'));
