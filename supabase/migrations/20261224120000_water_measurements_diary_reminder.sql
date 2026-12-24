-- Pomona: water, body measurements, evening reminder about an empty diary.
-- Run it after 20261223180000_reminders.sql. Keeps all existing data. Can be run again.
-- At the end it must show: water_measurements_diary_reminder: ok
begin;

do $$
begin
  if to_regclass('public.reminder_settings') is null then
    raise exception 'Run 20261223180000_reminders.sql first. Nothing was changed.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Water: a row for every glass, so that glasses written down on two devices add up.
-- ---------------------------------------------------------------------------
create table if not exists public.water_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  entry_date date not null,
  ml integer not null check (ml > 0 and ml <= 5000),
  created_at timestamptz not null default now()
);
create index if not exists water_entries_user_idx on public.water_entries (user_id, entry_date);
alter table public.water_entries enable row level security;
drop policy if exists "own water" on public.water_entries;
create policy "own water" on public.water_entries
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- null = the usual goal, see src/lib/body/water.ts.
alter table public.profiles add column if not exists water_goal_ml integer;
alter table public.profiles drop constraint if exists profiles_water_goal_ml_check;
alter table public.profiles add constraint profiles_water_goal_ml_check check (water_goal_ml between 500 and 10000);

-- ---------------------------------------------------------------------------
-- Measurements in centimetres, one row a day. Only the owner sees them, like the weight.
-- ---------------------------------------------------------------------------
create table if not exists public.body_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  entry_date date not null,
  waist numeric(5, 1) check (waist > 0),
  chest numeric(5, 1) check (chest > 0),
  hips numeric(5, 1) check (hips > 0),
  thigh numeric(5, 1) check (thigh > 0),
  arm numeric(5, 1) check (arm > 0),
  created_at timestamptz not null default now(),
  unique (user_id, entry_date),
  constraint body_measurements_not_empty check (coalesce(waist, chest, hips, thigh, arm) is not null)
);
alter table public.body_measurements enable row level security;
drop policy if exists "own measurements" on public.body_measurements;
create policy "own measurements" on public.body_measurements
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.water_entries, public.body_measurements from anon, authenticated;
grant select, insert, update, delete on public.water_entries, public.body_measurements to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Evening reminder: nothing is in the diary for today. null = off.
-- It is a part of the reminders, so it comes only when they are turned on in the app.
-- ---------------------------------------------------------------------------
alter table public.reminder_settings add column if not exists diary_hour smallint default 20
  check (diary_hour between 0 and 23);
alter table public.reminder_settings add column if not exists last_diary_check date;
grant insert (diary_hour), update (diary_hour) on public.reminder_settings to authenticated;

create or replace function public.take_due_diary()
returns table (user_id uuid, locale text)
language plpgsql security definer set search_path = ''
as $$
begin
  return query
  with due as (
    update public.reminder_settings s
       set last_diary_check = (now() at time zone s.timezone)::date
     where s.enabled
       and s.timezone in (select name from pg_catalog.pg_timezone_names)
       and s.last_diary_check is distinct from (now() at time zone s.timezone)::date
       and extract(hour from now() at time zone s.timezone) between s.diary_hour and s.diary_hour + 2
    returning s.user_id, s.last_diary_check as today
  )
  select p.user_id, p.locale
    from due
    join public.profiles p on p.user_id = due.user_id
   where not exists (
     select 1 from public.diary_entries e where e.user_id = due.user_id and e.entry_date = due.today
   );
end;
$$;
revoke execute on function public.take_due_diary() from public, anon, authenticated;
grant execute on function public.take_due_diary() to service_role;

commit;

notify pgrst, 'reload schema';

select 'water_measurements_diary_reminder: ok' as result;
