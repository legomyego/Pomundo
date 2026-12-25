-- Pomona: the log of errors and of what people report from the profile.
-- Keeps all existing data. Can be run again. At the end it must show: problem_reports: ok
begin;

-- ---------------------------------------------------------------------------
-- Read it in the dashboard: Table Editor > problem_reports. The app can only add to it.
-- ---------------------------------------------------------------------------
create table if not exists public.problem_reports (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Made by the browser. The same error on the same day and device has the same id.
  id uuid not null,
  source text not null check (length(source) <= 20), -- 'message' = written by a person, otherwise where the error came from
  message text not null check (length(message) <= 2000),
  screen text not null default '' check (length(screen) <= 300),
  details text not null default '' check (length(details) <= 4000), -- places in the code
  app_version text not null default '' check (length(app_version) <= 40),
  device text not null default '' check (length(device) <= 400),
  times integer not null default 1 check (times > 0),
  happened_at timestamptz not null default now(), -- the last time, by the clock of the device
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists problem_reports_created_idx on public.problem_reports (created_at desc);

alter table public.problem_reports enable row level security; -- no policies: nobody reads it through the API
revoke all on public.problem_reports from anon, authenticated;
grant select, delete on public.problem_reports to service_role;

-- Adds up to 20 reports of the signed-in user, at most 200 new ones a day. What is over the limit is dropped silently.
create or replace function public.report_problems(p_problems jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  room integer;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select 200 - count(*) into room from public.problem_reports r
   where r.user_id = auth.uid() and r.created_at > now() - interval '1 day';

  insert into public.problem_reports as r
    (user_id, id, source, message, screen, details, app_version, device, times, happened_at)
  select auth.uid(), p.id, left(coalesce(p.source, ''), 20), left(coalesce(p.message, ''), 2000),
         left(coalesce(p.screen, ''), 300), left(coalesce(p.details, ''), 4000), left(coalesce(p.version, ''), 40),
         left(coalesce(p.device, ''), 400), least(greatest(coalesce(p.times, 1), 1), 10000),
         least(coalesce(p.at, now()), now())
    from (
      select distinct on (q.id) q.*
        from jsonb_to_recordset(p_problems) as q (
          id uuid, source text, message text, screen text, details text, version text, device text,
          times integer, at timestamptz
        )
       where q.id is not null
    ) p
   where room > 0 or exists (select 1 from public.problem_reports e where e.user_id = auth.uid() and e.id = p.id)
   limit 20
  on conflict (user_id, id) do update
    set times = least(r.times + excluded.times, 1000000),
        happened_at = greatest(r.happened_at, excluded.happened_at)
    where r.source <> 'message'; -- a message sent twice is still one message
end;
$$;

revoke execute on function public.report_problems(jsonb) from public, anon;
grant execute on function public.report_problems(jsonb) to authenticated;

commit;

-- ---------------------------------------------------------------------------
-- Every night what is older than 30 days is deleted.
-- ---------------------------------------------------------------------------
create extension if not exists pg_cron;
-- The same name replaces the older schedule, so there is always one.
select cron.schedule(
  'pomona-old-problems', '17 3 * * *',
  $$delete from public.problem_reports where created_at < now() - interval '30 days'$$
);

notify pgrst, 'reload schema';

select 'problem_reports: ok' as result;
