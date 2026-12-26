-- Pomundo: photos in the messages between the family, a trainer and a client. A photo lives for 7 days.
-- Run it after 20261226120000_messages.sql. Keeps all existing data. Can be run again.
-- Before this file replace the code of the Edge Function `reminders`: it is what deletes the files (see README).
-- At the end it must show: message_photos: ok
begin;

do $$
begin
  if to_regprocedure('public.conversation_state(text)') is null then
    raise exception 'Run 20261226120000_messages.sql first. Nothing was changed.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- The files are in the Storage, in a bucket nobody can open without the check below. The name of a file is the id of
-- its message. The app makes the photo smaller before it is sent, so a bigger file does not come from the app.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('message-photos', 'message-photos', false, 1048576, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.photo_life()
returns interval
language sql immutable set search_path = ''
as $$ select interval '7 days' $$;

-- The size of the photo in pixels, so that the screen keeps the place for it: {"width": 1280, "height": 960}.
-- It stays after the file is gone, and the message says that the photo has expired.
alter table private.messages add column if not exists photo jsonb;
alter table private.messages drop constraint if exists messages_check;
alter table private.messages drop constraint if exists messages_not_empty;
alter table private.messages add constraint messages_not_empty
  check (text is not null or offer is not null or photo is not null);

-- The id in the name of a file. null = the name was not given by the app.
create or replace function private.photo_message(p_name text)
returns uuid
language sql immutable set search_path = ''
as $$
  select case when p_name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$' then left(p_name, 36)::uuid end;
$$;

-- The right to put one file into the bucket. Taken before the file is sent, so that the limit cannot be passed.
create table if not exists private.photo_tickets (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists photo_tickets_user_idx on private.photo_tickets (user_id);

-- When the old files were last deleted. While nobody deletes them, no new ones are taken.
create table if not exists private.photo_cleaning (
  id boolean primary key default true check (id),
  done_at timestamptz
);
insert into private.photo_cleaning (id) values (true) on conflict do nothing;

alter table private.photo_tickets enable row level security;
alter table private.photo_cleaning enable row level security;
revoke all on private.photo_tickets, private.photo_cleaning from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Who may do what with a file. Nobody may replace or delete one: there are no rules for that.
-- ---------------------------------------------------------------------------
create or replace function private.may_send_photo(p_name text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from private.photo_tickets t
     where t.id::text || '.jpg' = p_name and t.user_id = (select auth.uid()) and t.created_at > now() - interval '15 minutes'
  );
$$;

-- The author sees their photo also after leaving the family.
create or replace function private.may_see_photo(p_name text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from private.messages m
     where m.id = private.photo_message(p_name) and m.photo is not null
       and m.created_at > now() - private.photo_life()
       and (m.author_id = (select auth.uid())
            or exists (select 1 from private.conversations_of((select auth.uid())) c
                        where c.conversation = m.conversation and m.created_at >= c.since))
  );
$$;

drop policy if exists "message photos: send" on storage.objects;
create policy "message photos: send" on storage.objects for insert to authenticated
  with check (bucket_id = 'message-photos' and private.may_send_photo(name));
drop policy if exists "message photos: see" on storage.objects;
create policy "message photos: see" on storage.objects for select to authenticated
  using (bucket_id = 'message-photos' and private.may_see_photo(name));

-- ---------------------------------------------------------------------------
-- Sending: the ticket, then the file, then the message.
-- ---------------------------------------------------------------------------
create or replace function public.take_photo_ticket(p_id uuid, p_conversation text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  today date := (now() at time zone 'utc')::date;
  spent integer;
begin
  if not exists (select 1 from private.conversations_of(auth.uid()) c where c.conversation = p_conversation) then
    raise exception 'no such conversation' using errcode = 'PT404';
  end if;
  -- Without the Edge Function the photos would stay for ever.
  if not exists (select 1 from private.photo_cleaning c where c.done_at > now() - interval '1 day') then
    raise exception 'nobody deletes the old photos' using errcode = 'PT503';
  end if;
  -- The same photo is sent again after a failure.
  update private.photo_tickets t set created_at = now() where t.id = p_id and t.user_id = auth.uid();
  if found or exists (select 1 from private.messages m where m.id = p_id) then
    return;
  end if;
  insert into private.request_counts as c (user_id, kind, day, used) values (auth.uid(), 'photo', today, 1)
  on conflict (user_id, kind, day) do update set used = c.used + 1 where c.used < 30
  returning c.used into spent;
  if spent is null then
    raise exception 'too many photos today' using errcode = 'PT429';
  end if;
  insert into private.photo_tickets (id, user_id) values (p_id, auth.uid());
end;
$$;

create or replace function public.send_photo(
  p_id uuid, p_conversation text, p_width integer, p_height integer, p_text text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  -- The answer to the first try was lost on the way.
  if exists (select 1 from private.messages m where m.id = p_id and m.author_id = auth.uid()) then
    return;
  end if;
  delete from private.photo_tickets t where t.id = p_id and t.user_id = auth.uid();
  if not found or not exists (
    select 1 from storage.objects o where o.bucket_id = 'message-photos' and o.name = p_id::text || '.jpg'
  ) then
    raise exception 'the file is not there' using errcode = 'PT409';
  end if;
  if p_width is null or p_height is null or least(p_width, p_height) < 1 or greatest(p_width, p_height) > 10000 then
    raise exception 'wrong size' using errcode = '22023';
  end if;
  insert into private.messages (id, household_id, trainer_id, client_id, author_id, text, photo)
  select p_id, c.household_id, c.trainer_id, c.client_id, auth.uid(), nullif(trim(p_text), ''),
         jsonb_build_object('width', p_width, 'height', p_height)
    from private.conversations_of(auth.uid()) c where c.conversation = p_conversation;
  if not found then
    raise exception 'no such conversation' using errcode = 'PT404';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Deleting. SQL cannot delete a file, only the Storage API can, so the Edge Function asks for the names and does it.
-- A file goes when it is 7 days old or when its message is gone: deleted, or with the conversation or the account.
-- A file younger than an hour may still be waiting for its message.
-- ---------------------------------------------------------------------------
create or replace function public.photos_to_delete()
returns table (name text)
language sql stable security definer set search_path = ''
as $$
  select o.name from storage.objects o
   where o.bucket_id = 'message-photos'
     and not exists (select 1 from private.messages m
                      where m.id = private.photo_message(o.name) and m.photo is not null
                        and m.created_at > now() - private.photo_life())
     and not exists (select 1 from private.photo_tickets t
                      where t.id = private.photo_message(o.name) and t.created_at > now() - interval '1 hour')
   order by o.created_at
   limit 500;
$$;

-- Called when photos_to_delete() has nothing more to give.
create or replace function public.photos_deleted()
returns void
language sql security definer set search_path = ''
as $$
  delete from private.photo_tickets where created_at < now() - interval '1 hour';
  update private.photo_cleaning set done_at = now() where id;
$$;

create or replace function private.call_photo_cleaning()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  config private.push_config;
begin
  select * into config from private.push_config;
  -- Empty until somebody turns notifications on in the app. Until then photos cannot be sent either.
  if config.project_url is null then
    return;
  end if;
  perform net.http_post(
    url := config.project_url || '/functions/v1/reminders',
    body := '{"action": "photos"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', config.cron_secret)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Reading: the functions of 20261226120000_messages.sql, now with the photo.
-- ---------------------------------------------------------------------------
drop function if exists public.conversations();
create or replace function public.conversations()
returns table (
  conversation text, kind text, person_id uuid, name text, people jsonb,
  last_text text, last_offer text, last_photo boolean, last_author uuid, last_at timestamptz, unread integer
)
language sql stable security definer set search_path = ''
as $$
  select c.conversation,
         case when c.household_id is not null then 'family'
              when c.trainer_id = (select auth.uid()) then 'client' else 'trainer' end,
         other.user_id, other.display_name, family.people,
         left(last.text, 200), left(last.offer ->> 'name', 200), last.photo is not null, last.author_id, last.created_at,
         (select count(*)::integer from (
            select 1 from private.messages m
             where m.conversation = c.conversation and m.created_at >= c.since
               and m.author_id <> (select auth.uid())
               and m.created_at > coalesce(r.read_at, '-infinity')
             limit 100) fresh)
    from private.conversations_of((select auth.uid())) c
    left join private.message_reads r on r.user_id = (select auth.uid()) and r.conversation = c.conversation
    left join public.profiles other
      on other.user_id = case when c.trainer_id = (select auth.uid()) then c.client_id else c.trainer_id end
    left join lateral (
      select jsonb_agg(jsonb_build_object('id', p.user_id, 'name', p.display_name) order by h.created_at, p.user_id) as people
        from public.household_members h join public.profiles p on p.user_id = h.user_id
       where h.household_id = c.household_id
    ) family on true
    left join lateral (
      select m.* from private.messages m
       where m.conversation = c.conversation and m.created_at >= c.since
       order by m.created_at desc, m.id desc limit 1
    ) last on true
   order by last.created_at desc nulls last, c.since;
$$;

drop function if exists public.read_messages(text, timestamptz);
create or replace function public.read_messages(p_conversation text, p_before timestamptz default null)
returns table (
  id uuid, author_id uuid, author_name text, text text, offer jsonb, photo jsonb, created_at timestamptz, accepted jsonb
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (select 1 from private.conversations_of(auth.uid()) c where c.conversation = p_conversation) then
    raise exception 'no such conversation' using errcode = 'PT404';
  end if;
  return query
  select m.id, m.author_id, p.display_name, m.text, m.offer,
         m.photo || jsonb_build_object('until', m.created_at + private.photo_life()), m.created_at,
         coalesce((select jsonb_agg(jsonb_build_object('id', a.user_id, 'name', q.display_name) order by a.created_at)
                     from private.offer_accepts a join public.profiles q on q.user_id = a.user_id
                    where a.message_id = m.id), '[]')
    from private.conversations_of(auth.uid()) c
    join private.messages m on m.conversation = c.conversation and m.created_at >= c.since
    join public.profiles p on p.user_id = m.author_id
   where c.conversation = p_conversation and (p_before is null or m.created_at < p_before)
   order by m.created_at desc, m.id desc
   limit 50;
end;
$$;

drop function if exists public.message_push(uuid);
create or replace function public.message_push(p_id uuid)
returns table (user_id uuid, locale text, author text, is_offer boolean, is_photo boolean, conversation text)
language sql stable security definer set search_path = ''
as $$
  select p.user_id, p.locale, left(a.display_name, 60), m.offer is not null, m.photo is not null, m.conversation
    from private.messages m
    join public.profiles a on a.user_id = m.author_id
    join public.profiles p on p.user_id <> m.author_id and (
      p.user_id in (m.trainer_id, m.client_id)
      or exists (select 1 from public.household_members h where h.household_id = m.household_id and h.user_id = p.user_id)
    )
    left join public.reminder_settings s on s.user_id = p.user_id
   where m.id = p_id
     and m.created_at > now() - interval '10 minutes'
     and coalesce(s.messages, true)
     and exists (select 1 from public.push_subscriptions d where d.user_id = p.user_id);
$$;

-- The files are added by the app: SQL cannot read them.
create or replace function public.export_my_data()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  home uuid;
  answer jsonb;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select default_household_id into home from public.profiles where user_id = me;
  if not public.is_household_member(home) then
    home := null;
  end if;

  select jsonb_build_object('app', 'Pomona', 'exported_at', now(), 'account', (
    select jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at, 'name_from_google',
             u.raw_user_meta_data ->> 'full_name', 'privacy_version', a.privacy_version,
             'privacy_accepted_at', a.privacy_accepted_at)
      from auth.users u left join private.accounts a on a.user_id = u.id where u.id = me
  )) into answer;

  answer := answer || jsonb_build_object(
    'profile', (select to_jsonb(t) from public.profiles t where t.user_id = me),
    'meals', (select jsonb_agg(to_jsonb(t) order by t.position) from public.meal_slots t where t.user_id = me),
    'diary', (select jsonb_agg(to_jsonb(t) || jsonb_build_object('food', f.name, 'recipe', r.name)
                               order by t.entry_date, t.created_at)
                from public.diary_entries t
                left join public.foods f on f.id = t.food_id
                left join public.recipes r on r.id = t.recipe_id
               where t.user_id = me),
    'foods', (select jsonb_agg(to_jsonb(t) order by t.created_at) from public.foods t where t.owner_id = me),
    'recipes', (select jsonb_agg(to_jsonb(t) || jsonb_build_object('items', (
                         select jsonb_agg(jsonb_build_object('food', f.name, 'grams', i.grams) order by i.position)
                           from public.recipe_items i join public.foods f on f.id = i.food_id where i.recipe_id = t.id
                       )) order by t.created_at) from public.recipes t where t.owner_id = me),
    'weight', (select jsonb_agg(to_jsonb(t) order by t.entry_date) from public.weight_entries t where t.user_id = me),
    'measurements', (select jsonb_agg(to_jsonb(t) order by t.entry_date) from public.body_measurements t where t.user_id = me),
    'water', (select jsonb_agg(to_jsonb(t) order by t.created_at) from public.water_entries t where t.user_id = me),
    'templates', (select jsonb_agg(to_jsonb(t) order by t.created_at) from public.meal_templates t where t.user_id = me),
    'planned_meals', (select jsonb_agg(to_jsonb(t) order by t.plan_date) from public.planned_meals t where t.user_id = me)
  );

  answer := answer || jsonb_build_object(
    'invitation', (select jsonb_build_object('note', t.note, 'email', t.email, 'used_at', t.used_at)
                     from private.signup_invites t where t.used_by = me limit 1),
    'family', (select jsonb_agg(jsonb_build_object('name', p.display_name, 'role', m.role, 'you', m.user_id = me,
                                                   'since', m.created_at) order by m.created_at)
                 from public.household_members m join public.profiles p on p.user_id = m.user_id
                where m.household_id = home),
    'trainers_and_clients', (select jsonb_agg(jsonb_build_object('trainer', a.display_name, 'client', b.display_name,
                                                                 'since', t.created_at) order by t.created_at)
                               from public.trainer_clients t
                               join public.profiles a on a.user_id = t.trainer_id
                               join public.profiles b on b.user_id = t.client_id
                              where me in (t.trainer_id, t.client_id)),
    'messages', (select jsonb_agg(jsonb_build_object('id', t.id, 'conversation', t.conversation, 'author', p.display_name,
                                                     'you', t.author_id = me, 'text', t.text, 'offer', t.offer, 'photo', t.photo,
                                                     'created_at', t.created_at) order by t.created_at)
                   from (select * from private.visible_messages(me)
                         union -- also what the caller wrote to a family they have left since
                         select * from private.messages where author_id = me) t
                   join public.profiles p on p.user_id = t.author_id),
    'accepted_offers', (select jsonb_agg(jsonb_build_object('message', t.message_id, 'at', t.created_at)
                                         order by t.created_at)
                          from private.offer_accepts t where t.user_id = me),
    'codes', (select jsonb_agg(jsonb_build_object('for', t.kind, 'expires_at', t.expires_at) order by t.expires_at)
                from public.invites t where t.created_by = me),
    -- The stock and the shopping list are shared by the family, the moves are the caller's own.
    'stock', (select jsonb_agg(to_jsonb(t) || jsonb_build_object('food', f.name) order by f.name)
                from public.pantry_items t join public.foods f on f.id = t.food_id where t.household_id = home),
    'stock_moves', (select jsonb_agg(to_jsonb(t) order by t.created_at) from public.pantry_moves t where t.user_id = me),
    'reservations', (select jsonb_agg(to_jsonb(t) order by t.created_at) from public.pantry_reservations t where t.user_id = me),
    'shopping_list', (select jsonb_agg(to_jsonb(t) order by t.created_at) from public.shopping_list t where t.household_id = home),
    'trainer_plans', (select jsonb_agg(to_jsonb(t) order by t.plan_date, t.position) from public.plan_items t
                       where me in (t.trainer_id, t.client_id)),
    'reminders', (select to_jsonb(t) from public.reminder_settings t where t.user_id = me),
    'notification_devices', (select jsonb_agg(jsonb_build_object('endpoint', t.endpoint, 'created_at', t.created_at))
                               from public.push_subscriptions t where t.user_id = me),
    'ai_usage', (select jsonb_agg(to_jsonb(t) order by t.day) from public.ai_usage t where t.user_id = me),
    'ai_connection', (select jsonb_build_object('provider', t.provider, 'model', t.model, 'key_ends_with', t.key_hint)
                        from public.ai_connections t where t.user_id = me),
    'problem_reports', (select jsonb_agg(to_jsonb(t) order by t.created_at) from public.problem_reports t where t.user_id = me),
    'request_counts', (select jsonb_agg(to_jsonb(t) order by t.day) from private.request_counts t where t.user_id = me)
  );
  return answer;
end;
$$;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
revoke execute on function
  private.photo_life(), private.photo_message(text), private.call_photo_cleaning(),
  private.may_send_photo(text), private.may_see_photo(text)
from public, anon, authenticated;
-- For the rules of the bucket. The API does not show this schema.
grant execute on function private.may_send_photo(text), private.may_see_photo(text) to authenticated;
revoke execute on function
  public.conversations(), public.read_messages(text, timestamptz), public.message_push(uuid),
  public.take_photo_ticket(uuid, text), public.send_photo(uuid, text, integer, integer, text),
  public.photos_to_delete(), public.photos_deleted()
from public, anon, authenticated;
grant execute on function
  public.conversations(), public.read_messages(text, timestamptz),
  public.take_photo_ticket(uuid, text), public.send_photo(uuid, text, integer, integer, text)
to authenticated;
grant execute on function public.message_push(uuid), public.photos_to_delete(), public.photos_deleted() to service_role;

select cron.schedule('pomona-photos', '32 * * * *', 'select private.call_photo_cleaning()');

commit;

-- The first call now: after its answer photos can be sent.
select private.call_photo_cleaning();

notify pgrst, 'reload schema';

select 'message_photos: ok' as result;
