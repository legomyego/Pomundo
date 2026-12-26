-- Pomundo: the Edge Function `reminders` failed on Supabase with "UPDATE requires a WHERE clause" (code 21000).
-- The API there refuses an UPDATE or a DELETE without WHERE, inside functions too.
-- Run it after 20261223180000_reminders.sql. Keeps all existing data. Can be run again.
-- At the end it must show: push_config_where: ok

-- As before, only with WHERE. The table has one row.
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
         vapid_public = coalesce(c.vapid_public, p_vapid_public)
   where c.id;
  return query select c.vapid_public, c.vapid_private, c.cron_secret from private.push_config c;
end;
$$;
revoke execute on function public.push_config(text, text, text) from public, anon, authenticated;
grant execute on function public.push_config(text, text, text) to service_role;

notify pgrst, 'reload schema';

select 'push_config_where: ok' as result;
