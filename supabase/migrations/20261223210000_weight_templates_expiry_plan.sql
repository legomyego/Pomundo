-- Pomona: weight log, templates, best-before dates, plan of dishes for the week.
-- Run it after 20261223180000_reminders.sql and 20261223190000_family_and_trainer.sql.
-- Keeps all existing data. Can be run again. At the end it must show: weight_templates_expiry_plan: ok
begin;

do $$
begin
  if to_regclass('public.reminder_settings') is null then
    raise exception 'Run 20261223180000_reminders.sql first. Nothing was changed.';
  end if;
  if to_regclass('public.plan_items') is null then
    raise exception 'Run 20261223190000_family_and_trainer.sql first. Nothing was changed.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Weight log: one weighing a day. Only the owner sees it, neither the family nor a trainer.
-- ---------------------------------------------------------------------------
create table if not exists public.weight_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  entry_date date not null,
  kg numeric(5, 2) not null check (kg > 0),
  created_at timestamptz not null default now(),
  unique (user_id, entry_date)
);
alter table public.weight_entries enable row level security;
drop policy if exists "own weight" on public.weight_entries;
create policy "own weight" on public.weight_entries
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Templates of a meal or a whole day. Items are copies of diary entries with their КБЖУ.
-- ---------------------------------------------------------------------------
create table if not exists public.meal_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('meal', 'day')),
  name text not null check (length(trim(name)) > 0),
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  created_at timestamptz not null default now()
);
create index if not exists meal_templates_user_idx on public.meal_templates (user_id);
alter table public.meal_templates enable row level security;
drop policy if exists "own templates" on public.meal_templates;
create policy "own templates" on public.meal_templates
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- What the user is going to eat. The shopping list is counted from it in the app.
-- ---------------------------------------------------------------------------
create table if not exists public.planned_meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_date date not null,
  meal_slot_id uuid not null references public.meal_slots (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  food_id uuid references public.foods (id) on delete set null,
  recipe_id uuid references public.recipes (id) on delete set null,
  grams numeric(8, 2) not null check (grams > 0),
  state public.food_state,
  kcal numeric(7, 2) not null check (kcal >= 0),
  protein numeric(6, 2) not null default 0 check (protein >= 0),
  fat numeric(6, 2) not null default 0 check (fat >= 0),
  carbs numeric(6, 2) not null default 0 check (carbs >= 0),
  buy text not null default 'portion' check (buy in ('portion', 'dish', 'none')), -- what to buy the products for
  eaten boolean not null default false, -- it is in the diary
  created_at timestamptz not null default now()
);
create index if not exists planned_meals_user_idx on public.planned_meals (user_id, plan_date);
alter table public.planned_meals enable row level security;
drop policy if exists "own planned meals" on public.planned_meals;
create policy "own planned meals" on public.planned_meals
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.meal_slots s where s.id = meal_slot_id and s.user_id = (select auth.uid()))
  );

revoke all on public.weight_entries, public.meal_templates, public.planned_meals from anon, authenticated;
grant select, insert, update, delete on public.weight_entries, public.meal_templates, public.planned_meals
to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Best-before dates of the stock: [{"date": "2026-12-25" or null, "floor": 150}, ...], the earliest first.
-- A batch is what lies above its floor: it is eaten up when grams_left comes down to it.
-- The same rule as in src/lib/pantry/expiry.ts.
-- ---------------------------------------------------------------------------
alter table public.pantry_items add column if not exists batches jsonb not null default '[]';
alter table public.pantry_items drop constraint if exists pantry_items_batches_array;
alter table public.pantry_items add constraint pantry_items_batches_array check (jsonb_typeof(batches) = 'array');

-- Reminders two days before the date and on the day itself, in the hour chosen for reminders, every day of the week.
alter table public.reminder_settings add column if not exists last_expiry_check date;

create or replace function public.take_due_expiry()
returns table (user_id uuid, locale text, foods text[])
language plpgsql security definer set search_path = ''
as $$
begin
  return query
  with due as (
    update public.reminder_settings s
       set last_expiry_check = (now() at time zone s.timezone)::date
     where s.enabled
       and s.timezone in (select name from pg_catalog.pg_timezone_names)
       and s.last_expiry_check is distinct from (now() at time zone s.timezone)::date
       and extract(hour from now() at time zone s.timezone) between s.hour and s.hour + 2
    returning s.user_id, s.last_expiry_check as today
  )
  select p.user_id, p.locale, array_agg(f.name order by f.name)
    from due
    join public.profiles p on p.user_id = due.user_id
    join public.household_members m on m.user_id = p.user_id and m.household_id = p.default_household_id
    join public.pantry_items i on i.household_id = p.default_household_id and i.grams_left > 0
    join public.foods f on f.id = i.food_id
   where (
     select b.value ->> 'date'
       from jsonb_array_elements(i.batches) with ordinality b (value, n)
      where i.grams_left > case when jsonb_typeof(b.value -> 'floor') = 'number' then (b.value ->> 'floor')::numeric else 0 end
      order by b.n
      limit 1
   ) in (to_char(due.today, 'YYYY-MM-DD'), to_char(due.today + 2, 'YYYY-MM-DD'))
   group by p.user_id, p.locale;
end;
$$;
revoke execute on function public.take_due_expiry() from public, anon, authenticated;
grant execute on function public.take_due_expiry() to service_role;

commit;

notify pgrst, 'reload schema';

select 'weight_templates_expiry_plan: ok' as result;
