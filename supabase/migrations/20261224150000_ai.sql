-- Pomona: how many free AI requests everyone has left today, and the user's own AI.
-- Keeps all existing data. Can be run again. At the end it must show: ai: ok
begin;

create schema if not exists private; -- not reachable through the API

-- ---------------------------------------------------------------------------
-- Free requests. The day is in UTC, because Cloudflare gives new free capacity at 00:00 UTC.
-- Users can see their own rows, but only the functions below change them.
-- ---------------------------------------------------------------------------
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  used integer not null default 0 check (used >= 0),
  given_back integer not null default 0 check (given_back >= 0),
  primary key (user_id, day)
);
alter table public.ai_usage enable row level security;
drop policy if exists "own ai usage" on public.ai_usage;
create policy "own ai usage" on public.ai_usage
  for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.ai_usage from anon, authenticated;
grant select on public.ai_usage to authenticated;
grant select, insert, update, delete on public.ai_usage to service_role;

-- The one place with the limit. A subscription would raise it here.
create or replace function private.ai_daily_limit(p_user uuid)
returns integer
language sql stable set search_path = ''
as $$ select 20 $$;

create or replace function public.ai_status()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  max_requests integer := private.ai_daily_limit(auth.uid());
  spent integer;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select u.used into spent from public.ai_usage u
   where u.user_id = auth.uid() and u.day = (now() at time zone 'utc')::date;
  return jsonb_build_object('left', greatest(max_requests - coalesce(spent, 0), 0), 'limit', max_requests);
end;
$$;

-- Takes one request. ok = false when there are none left. Safe when two come at the same time.
create or replace function public.ai_take()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  max_requests integer := private.ai_daily_limit(auth.uid());
  spent integer;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if max_requests > 0 then
    insert into public.ai_usage as u (user_id, day, used)
    values (auth.uid(), (now() at time zone 'utc')::date, 1)
    on conflict (user_id, day) do update set used = u.used + 1 where u.used < max_requests
    returning u.used into spent;
  end if;
  return jsonb_build_object(
    'ok', spent is not null, 'left', greatest(max_requests - coalesce(spent, max_requests), 0), 'limit', max_requests
  );
end;
$$;

-- Gives back a request that failed through no fault of the user. At most 10 a day, so that calling it
-- by hand does not make the limit endless.
create or replace function public.ai_give_back()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  update public.ai_usage u
     set used = u.used - 1, given_back = u.given_back + 1
   where u.user_id = auth.uid() and u.day = (now() at time zone 'utc')::date and u.used > 0 and u.given_back < 10;
  return public.ai_status();
end;
$$;

revoke execute on function private.ai_daily_limit(uuid) from public, anon, authenticated;
revoke execute on function public.ai_status(), public.ai_take(), public.ai_give_back() from public, anon;
grant execute on function public.ai_status(), public.ai_take(), public.ai_give_back() to authenticated;

-- ---------------------------------------------------------------------------
-- The user's own AI. The key is encrypted by the app's server before it gets here,
-- so neither the database nor the browser can read it.
-- ---------------------------------------------------------------------------
create table if not exists public.ai_connections (
  user_id uuid primary key references auth.users (id) on delete cascade,
  provider text not null check (provider in ('openrouter', 'openai', 'anthropic')),
  model text not null check (length(model) between 1 and 100),
  encrypted_key text not null check (length(encrypted_key) <= 2000),
  -- The last characters of the key, to recognise it.
  key_hint text not null check (length(key_hint) <= 8),
  updated_at timestamptz not null default now()
);
alter table public.ai_connections enable row level security;
drop policy if exists "own ai connection" on public.ai_connections;
create policy "own ai connection" on public.ai_connections
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke all on public.ai_connections from anon, authenticated;
grant select, insert, update, delete on public.ai_connections to authenticated, service_role;

commit;

notify pgrst, 'reload schema';

select 'ai: ok' as result;
