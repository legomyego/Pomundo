-- Pomundo: messages between the family, a trainer and a client, with offers of food in them.
-- Run it after all the earlier files. Keeps all existing data. Can be run again.
-- After this file replace the code of the Edge Function `reminders` (see README).
-- At the end it must show: messages: ok
begin;

do $$
begin
  if to_regprocedure('private.is_push_address(text)') is null then
    raise exception 'Run the earlier migrations first. Nothing was changed.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- A conversation is not a row of its own: it exists while the family or the agreement with a trainer does.
-- Its key is 'h:<household>' or 't:<trainer>:<client>'. The tables are not reachable through the API,
-- everything goes through the functions below, and each of them checks that the caller takes part.
-- ---------------------------------------------------------------------------
create table if not exists private.messages (
  id uuid primary key, -- made by the browser, so that sending again does not repeat the message
  household_id uuid references public.households (id) on delete cascade,
  trainer_id uuid,
  client_id uuid,
  conversation text not null generated always as (
    case when household_id is not null then 'h:' || household_id::text
         else 't:' || trainer_id::text || ':' || client_id::text end
  ) stored,
  author_id uuid not null references auth.users (id) on delete cascade,
  text text check (length(trim(text)) > 0 and length(text) <= 4000),
  -- A copy of a food, a meal or a recipe: src/lib/talk/offer.ts. It does not change with the original.
  offer jsonb check (jsonb_typeof(offer) = 'object' and length(offer::text) <= 60000),
  created_at timestamptz not null default clock_timestamp(),
  check (text is not null or offer is not null),
  check ((household_id is not null) = (trainer_id is null) and (trainer_id is null) = (client_id is null)),
  -- The messages go away together with the agreement.
  foreign key (trainer_id, client_id) references public.trainer_clients (trainer_id, client_id) on delete cascade
);
create index if not exists messages_conversation_idx on private.messages (conversation, created_at desc);
create index if not exists messages_author_idx on private.messages (author_id);
create index if not exists messages_household_idx on private.messages (household_id);
create index if not exists messages_agreement_idx on private.messages (trainer_id, client_id);

-- Who has used an offer. What they did with it is not stored.
create table if not exists private.offer_accepts (
  message_id uuid not null references private.messages (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
create index if not exists offer_accepts_user_idx on private.offer_accepts (user_id);

create table if not exists private.message_reads (
  user_id uuid not null references auth.users (id) on delete cascade,
  conversation text not null,
  read_at timestamptz not null,
  primary key (user_id, conversation)
);

alter table private.messages enable row level security;
alter table private.offer_accepts enable row level security;
alter table private.message_reads enable row level security;
revoke all on private.messages, private.offer_accepts, private.message_reads from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The conversations of a person. `since` = when they came: what was written before stays unseen.
-- ---------------------------------------------------------------------------
create or replace function private.conversations_of(p_user uuid)
returns table (conversation text, household_id uuid, trainer_id uuid, client_id uuid, since timestamptz)
language sql stable security definer set search_path = ''
as $$
  select 'h:' || m.household_id::text, m.household_id, null::uuid, null::uuid, m.created_at
    from public.household_members m
   where m.user_id = p_user
     and exists (select 1 from public.household_members o
                  where o.household_id = m.household_id and o.user_id <> p_user)
  union all
  select 't:' || t.trainer_id::text || ':' || t.client_id::text, null, t.trainer_id, t.client_id, t.created_at
    from public.trainer_clients t
   where p_user in (t.trainer_id, t.client_id);
$$;

-- The messages a person may see.
create or replace function private.visible_messages(p_user uuid)
returns setof private.messages
language sql stable security definer set search_path = ''
as $$
  select m.* from private.conversations_of(p_user) c
    join private.messages m on m.conversation = c.conversation and m.created_at >= c.since;
$$;

create or replace function public.conversations()
returns table (
  conversation text, kind text, person_id uuid, name text, people jsonb,
  last_text text, last_offer text, last_author uuid, last_at timestamptz, unread integer
)
language sql stable security definer set search_path = ''
as $$
  select c.conversation,
         case when c.household_id is not null then 'family'
              when c.trainer_id = (select auth.uid()) then 'client' else 'trainer' end,
         other.user_id, other.display_name, family.people,
         left(last.text, 200), left(last.offer ->> 'name', 200), last.author_id, last.created_at,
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

-- The latest messages, or those before `p_before`. The newest come first.
create or replace function public.read_messages(p_conversation text, p_before timestamptz default null)
returns table (
  id uuid, author_id uuid, author_name text, text text, offer jsonb, created_at timestamptz, accepted jsonb
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (select 1 from private.conversations_of(auth.uid()) c where c.conversation = p_conversation) then
    raise exception 'no such conversation' using errcode = 'PT404';
  end if;
  return query
  select m.id, m.author_id, p.display_name, m.text, m.offer, m.created_at,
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

-- Changes with every message, deletion and accepted offer. The open conversation asks for it every few seconds and
-- reads the messages only when it is another one, so that the same offers are not sent again and again.
create or replace function public.conversation_state(p_conversation text)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  place record;
  answer text;
begin
  select * into place from private.conversations_of(auth.uid()) c where c.conversation = p_conversation;
  if not found then
    raise exception 'no such conversation' using errcode = 'PT404';
  end if;
  select concat_ws('|', count(distinct m.id), max(m.created_at), count(a.user_id), max(a.created_at)) into answer
    from private.messages m left join private.offer_accepts a on a.message_id = m.id
   where m.conversation = p_conversation and m.created_at >= place.since;
  return answer;
end;
$$;

-- ---------------------------------------------------------------------------
-- Writing
-- ---------------------------------------------------------------------------
create or replace function public.send_message(
  p_id uuid, p_conversation text, p_text text default null, p_offer jsonb default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  today date := (now() at time zone 'utc')::date;
  spent integer;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- The answer to the first try was lost on the way.
  if exists (select 1 from private.messages m where m.id = p_id and m.author_id = auth.uid()) then
    return;
  end if;
  -- Offers are much bigger than words, so there are fewer of them.
  insert into private.request_counts as c (user_id, kind, day, used)
  values (auth.uid(), case when p_offer is null then 'message' else 'offer' end, today, 1)
  on conflict (user_id, kind, day) do update set used = c.used + 1
   where c.used < case when p_offer is null then 500 else 100 end
  returning c.used into spent;
  if spent is null then
    raise exception 'too many messages today' using errcode = 'PT429';
  end if;
  insert into private.messages (id, household_id, trainer_id, client_id, author_id, text, offer)
  select p_id, c.household_id, c.trainer_id, c.client_id, auth.uid(), nullif(trim(p_text), ''), p_offer
    from private.conversations_of(auth.uid()) c where c.conversation = p_conversation;
  if not found then
    raise exception 'no such conversation' using errcode = 'PT404';
  end if;
end;
$$;

create or replace function public.delete_message(p_id uuid)
returns void
language sql security definer set search_path = ''
as $$
  delete from private.messages where id = p_id and author_id = (select auth.uid());
$$;

-- The time of the last message that was on the screen, not of the call: a newer one stays unread.
create or replace function public.mark_read(p_conversation text, p_until timestamptz)
returns void
language sql security definer set search_path = ''
as $$
  insert into private.message_reads as r (user_id, conversation, read_at)
  select (select auth.uid()), c.conversation, least(p_until, now())
    from private.conversations_of((select auth.uid())) c where c.conversation = p_conversation
  on conflict (user_id, conversation) do update set read_at = greatest(r.read_at, excluded.read_at);
$$;

create or replace function public.accept_offer(p_id uuid, p_accepted boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_accepted then
    insert into private.offer_accepts (message_id, user_id)
    select m.id, auth.uid() from private.visible_messages(auth.uid()) m
     where m.id = p_id and m.offer is not null and m.author_id <> auth.uid()
    on conflict do nothing;
  else
    delete from private.offer_accepts where message_id = p_id and user_id = auth.uid();
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Notifications. The database calls the Edge Function for each message, the function asks whom to tell.
-- ---------------------------------------------------------------------------
alter table public.reminder_settings add column if not exists messages boolean not null default true;
grant insert (messages), update (messages) on public.reminder_settings to authenticated;

create or replace function public.message_push(p_id uuid)
returns table (user_id uuid, locale text, author text, is_offer boolean, conversation text)
language sql stable security definer set search_path = ''
as $$
  select p.user_id, p.locale, left(a.display_name, 60), m.offer is not null, m.conversation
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

create or replace function private.announce_message()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  config private.push_config;
begin
  select * into config from private.push_config;
  -- Empty until somebody turns notifications on in the app.
  if config.project_url is not null then
    perform net.http_post(
      url := config.project_url || '/functions/v1/reminders',
      body := jsonb_build_object('action', 'message', 'id', new.id),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', config.cron_secret)
    );
  end if;
  return new;
exception when others then
  raise warning 'the message was not announced: %', sqlerrm;
  return new; -- A message without a notification is better than none.
end;
$$;
drop trigger if exists announce_message on private.messages;
create trigger announce_message after insert on private.messages
  for each row execute function private.announce_message();

-- ---------------------------------------------------------------------------
-- The export with the messages. The deletion of an account takes them away by itself.
-- ---------------------------------------------------------------------------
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
    'messages', (select jsonb_agg(jsonb_build_object('conversation', t.conversation, 'author', p.display_name,
                                                     'you', t.author_id = me, 'text', t.text, 'offer', t.offer,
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
revoke execute on function private.conversations_of(uuid), private.visible_messages(uuid), private.announce_message()
from public, anon, authenticated;
revoke execute on function
  public.conversations(), public.conversation_state(text), public.read_messages(text, timestamptz),
  public.send_message(uuid, text, text, jsonb),
  public.delete_message(uuid), public.mark_read(text, timestamptz), public.accept_offer(uuid, boolean),
  public.message_push(uuid)
from public, anon, authenticated;
grant execute on function
  public.conversations(), public.conversation_state(text), public.read_messages(text, timestamptz),
  public.send_message(uuid, text, text, jsonb),
  public.delete_message(uuid), public.mark_read(text, timestamptz), public.accept_offer(uuid, boolean)
to authenticated;
grant execute on function public.message_push(uuid) to service_role;

commit;

notify pgrst, 'reload schema';

select 'messages: ok' as result;
