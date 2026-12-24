-- Pomona: push reminders about shopping.
-- Safe to run again. Existing tables and data are not changed.
-- After this file deploy the Edge Function supabase/functions/reminders (see README).

begin;

create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------------------
-- When to remind. No row = never.
-- ---------------------------------------------------------------------------
create table if not exists public.reminder_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  enabled boolean not null default true,
  weekday smallint check (weekday between 1 and 7), -- 1 = Monday, null = every day
  hour smallint not null default 10 check (hour between 0 and 23),
  timezone text not null default 'Europe/Riga',
  last_checked date, -- the user's local date; stops a second reminder on the same day
  updated_at timestamptz not null default now()
);

-- Browsers that agreed to notifications.
create table if not exists public.push_subscriptions (
  endpoint text primary key check (endpoint like 'https://%' and length(endpoint) < 2000),
  user_id uuid not null references auth.users (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.reminder_settings enable row level security;
alter table public.push_subscriptions enable row level security;

drop policy if exists "own reminder settings" on public.reminder_settings;
create policy "own reminder settings" on public.reminder_settings
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
drop policy if exists "own push subscriptions read" on public.push_subscriptions;
create policy "own push subscriptions read" on public.push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "own push subscriptions delete" on public.push_subscriptions;
create policy "own push subscriptions delete" on public.push_subscriptions
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.reminder_settings, public.push_subscriptions from anon, authenticated;
grant select on public.reminder_settings to authenticated;
grant insert (user_id, enabled, weekday, hour, timezone), update (user_id, enabled, weekday, hour, timezone)
  on public.reminder_settings to authenticated;
grant select, delete on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.reminder_settings, public.push_subscriptions to service_role;

-- A browser belongs to whoever signed in there last.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end;
$$;

-- ---------------------------------------------------------------------------
-- Keys of the sender. Made by the Edge Function on its first call, never leave the server.
-- ---------------------------------------------------------------------------
create table if not exists private.push_config (
  id boolean primary key default true check (id),
  project_url text,
  vapid_public text,
  vapid_private text,
  cron_secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into private.push_config (id) values (true) on conflict do nothing;

-- Returns the saved configuration; the arguments only fill in what is still missing.
create or replace function public.push_config(
  p_project_url text default null, p_vapid_public text default null, p_vapid_private text default null
)
returns table (vapid_public text, vapid_private text, cron_secret text)
language plpgsql security definer set search_path = ''
as $$
begin
  update private.push_config c
     set project_url = coalesce(p_project_url, c.project_url),
         -- The two keys are a pair: both or none.
         vapid_private = case when c.vapid_public is null then p_vapid_private else c.vapid_private end,
         vapid_public = coalesce(c.vapid_public, p_vapid_public);
  return query select c.vapid_public, c.vapid_private, c.cron_secret from private.push_config c;
end;
$$;

-- ---------------------------------------------------------------------------
-- Who has to be reminded now, and about what. Each user is checked once a day,
-- in the chosen hour or up to two hours later if a run was missed.
-- ---------------------------------------------------------------------------
create or replace function public.take_due_reminders()
returns table (user_id uuid, locale text, low_foods text[], other_count integer)
language plpgsql security definer set search_path = ''
as $$
begin
  return query
  with due as (
    update public.reminder_settings s
       set last_checked = (now() at time zone s.timezone)::date
     where s.enabled
       and s.timezone in (select name from pg_catalog.pg_timezone_names)
       and s.last_checked is distinct from (now() at time zone s.timezone)::date
       and (s.weekday is null or s.weekday = extract(isodow from now() at time zone s.timezone))
       and extract(hour from now() at time zone s.timezone) between s.hour and s.hour + 2
    returning s.user_id
  )
  select p.user_id, p.locale, coalesce(low.names, '{}'), coalesce(list.n, 0)::integer
    from due
    join public.profiles p on p.user_id = due.user_id
    join public.household_members m on m.user_id = p.user_id and m.household_id = p.default_household_id
    left join lateral (
      -- The same rule as lowThreshold() in src/lib/pantry/stock.ts.
      select array_agg(f.name order by f.name) as names
        from public.pantry_items i
        join public.foods f on f.id = i.food_id
       where i.household_id = p.default_household_id
         and i.low_threshold_grams is distinct from 0
         and i.grams_left <= coalesce(i.low_threshold_grams, i.package_grams * 0.2, 0)
    ) low on true
    left join lateral (
      select count(*) as n
        from public.shopping_list l
       where l.household_id = p.default_household_id
         and not l.done
         and not exists (
           select 1 from public.pantry_items i
            where i.household_id = l.household_id and i.food_id = l.food_id
              and i.low_threshold_grams is distinct from 0
              and i.grams_left <= coalesce(i.low_threshold_grams, i.package_grams * 0.2, 0)
         )
    ) list on true
   where low.names is not null or list.n > 0;
end;
$$;

revoke execute on function
  public.save_push_subscription(text, text, text), public.push_config(text, text, text), public.take_due_reminders()
from public, anon, authenticated;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;
grant execute on function public.push_config(text, text, text), public.take_due_reminders() to service_role;

commit;

-- ---------------------------------------------------------------------------
-- Every hour the database calls the Edge Function.
-- ---------------------------------------------------------------------------
create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function private.call_reminders()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  config private.push_config;
begin
  select * into config from private.push_config;
  -- Empty until somebody turns reminders on in the app.
  if config.project_url is null then
    return;
  end if;
  perform net.http_post(
    url := config.project_url || '/functions/v1/reminders',
    body := '{"action": "send"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', config.cron_secret)
  );
end;
$$;

-- The same name replaces the older schedule, so there is always one.
select cron.schedule('pomona-reminders', '2 * * * *', 'select private.call_reminders()');

notify pgrst, 'reload schema';

select 'reminders: ok' as result;
