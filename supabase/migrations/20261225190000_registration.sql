-- Pomona: registration by invitation, consent, export and deletion of one's data, daily limits of requests.
-- Run it after all the earlier files. Keeps all existing data. Can be run again.
-- At the end it must show: registration: ok, and the address of the administrator.
begin;

do $$
begin
  if to_regclass('public.problem_reports') is null or to_regclass('public.ai_usage') is null
     or to_regclass('public.body_measurements') is null or to_regclass('public.planned_meals') is null then
    raise exception 'Run the earlier migrations first. Nothing was changed.';
  end if;
end;
$$;

create schema if not exists private; -- not reachable through the API

-- ---------------------------------------------------------------------------
-- The administrator: the only one who can invite. It is the first user of the project.
-- ---------------------------------------------------------------------------
create table if not exists private.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
insert into private.admins (user_id)
select u.id from auth.users u
 where not exists (select 1 from private.admins)
 order by u.created_at, u.id limit 1;

create or replace function private.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from private.admins where user_id = (select auth.uid())) $$;

-- ---------------------------------------------------------------------------
-- What everybody has agreed to and whether the first setup is over.
-- ---------------------------------------------------------------------------
create table if not exists private.accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  setup_done_at timestamptz,
  privacy_version text, -- of the policy in src/content/privacy
  privacy_accepted_at timestamptz
);

-- Those who were here before have set everything up already. They are still asked for the consent.
do $$
begin
  if not exists (select 1 from private.accounts) then
    insert into private.accounts (user_id, setup_done_at) select id, now() from auth.users;
  end if;
end;
$$;

create or replace function public.account_status()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  account private.accounts;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into account from private.accounts where user_id = auth.uid();
  return jsonb_build_object(
    'admin', private.is_admin(),
    'setupDone', account.setup_done_at is not null,
    'privacyVersion', account.privacy_version
  );
end;
$$;

create or replace function public.accept_privacy(p_version text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_version is null or length(p_version) not between 1 and 40 then
    raise exception 'no version' using errcode = '22023';
  end if;
  insert into private.accounts as a (user_id, privacy_version, privacy_accepted_at)
  values (auth.uid(), p_version, now())
  on conflict (user_id) do update
    set privacy_version = excluded.privacy_version, privacy_accepted_at = excluded.privacy_accepted_at
    where a.privacy_version is distinct from excluded.privacy_version;
end;
$$;

create or replace function public.finish_setup()
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  insert into private.accounts as a (user_id, setup_done_at) values (auth.uid(), now())
  on conflict (user_id) do update set setup_done_at = coalesce(a.setup_done_at, excluded.setup_done_at);
end;
$$;

-- ---------------------------------------------------------------------------
-- Invitations to register. The administrator sends a link with a code, the guest types the address of their
-- Google account there, and only this address can register.
-- ---------------------------------------------------------------------------
create table if not exists private.signup_invites (
  code text primary key default upper(left(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 20)),
  note text not null check (length(note) between 1 and 60), -- whom it is for, seen by the administrator only
  email text, -- as private.mail_key() gives it, null = the link has not been used yet
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  used_by uuid references auth.users (id) on delete cascade,
  used_at timestamptz
);

-- One mailbox, one text: Gmail ignores dots and everything after a plus.
create or replace function private.mail_key(p_email text)
returns text
language sql immutable set search_path = ''
as $$
  select case
    when split_part(mail, '@', 2) in ('gmail.com', 'googlemail.com')
      then replace(split_part(split_part(mail, '@', 1), '+', 1), '.', '') || '@gmail.com'
    else mail
  end
  from (select lower(trim(p_email)) as mail) m
$$;

create or replace function public.create_signup_invite(p_note text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  new_code text;
begin
  if not private.is_admin() then
    raise exception 'only the administrator can do this' using errcode = '42501';
  end if;
  delete from private.signup_invites where used_at is null and expires_at < now();
  insert into private.signup_invites (note) values (trim(p_note)) returning code into new_code;
  return new_code;
end;
$$;

create or replace function public.signup_invites()
returns table (code text, note text, email text, created_at timestamptz, expires_at timestamptz, used_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select i.code, i.note, i.email, i.created_at, i.expires_at, i.used_at
    from private.signup_invites i
   where private.is_admin() and (i.used_at is not null or i.expires_at > now())
   order by i.created_at desc;
$$;

-- An invitation that has been used stays: it says who the person is.
create or replace function public.delete_signup_invite(p_code text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'only the administrator can do this' using errcode = '42501';
  end if;
  delete from private.signup_invites where code = p_code and used_at is null;
end;
$$;

-- Called by a guest who has no account yet. The address can be corrected until the registration.
create or replace function public.claim_signup_invite(p_code text, p_email text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_email is null or length(p_email) > 254 or trim(p_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'not an address' using errcode = '22023';
  end if;
  update private.signup_invites
     set email = private.mail_key(p_email)
   where code = upper(regexp_replace(p_code, '[^0-9a-zA-Z]', '', 'g')) and used_at is null and expires_at > now();
  if not found then
    raise exception 'no such invitation' using errcode = 'PT404';
  end if;
end;
$$;

-- Runs inside the registration itself, so nobody gets in past it, whichever way they came: an error here
-- cancels the new user. The very first user of an empty project becomes the administrator.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  hid uuid;
  invitation text;
begin
  if not exists (select 1 from auth.users u where u.id <> new.id) then
    insert into private.admins (user_id) values (new.id);
  else
    -- Google has checked the address. A password registration proves nothing until the letter is answered.
    if new.raw_app_meta_data ->> 'provider' = 'google' then
      select i.code into invitation from private.signup_invites i
       where i.email = private.mail_key(new.email) and i.used_at is null and i.expires_at > now()
       order by i.expires_at limit 1 for update;
    end if;
    if invitation is null then
      raise exception 'signup_not_invited';
    end if;
    update private.signup_invites set used_by = new.id, used_at = now() where code = invitation;
  end if;

  insert into public.households default values returning id into hid;
  insert into public.household_members (household_id, user_id, role) values (hid, new.id, 'owner');
  insert into public.profiles (user_id, display_name, default_household_id)
  values (
    new.id,
    coalesce(
      nullif(left(trim(new.raw_user_meta_data ->> 'full_name'), 60), ''),
      split_part(new.email, '@', 1) -- the family and the trainer see the name, not the address
    ),
    hid
  );
  insert into public.meal_slots (user_id, name, position)
  values (new.id, 'Завтрак', 0), (new.id, 'Обед', 1), (new.id, 'Ужин', 2);
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Daily limits of what our server fetches from other sites for a person. The day is in UTC.
-- ---------------------------------------------------------------------------
create table if not exists private.request_counts (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  day date not null,
  used integer not null default 0,
  primary key (user_id, kind, day)
);

-- Takes one request. false = none left for today.
create or replace function public.take_request(p_kind text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  max_requests integer := case p_kind
    when 'recipe_page' then 40
    when 'barcode' then 200
    when 'food_name' then 60
  end;
  today date := (now() at time zone 'utc')::date;
  spent integer;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if max_requests is null then
    raise exception 'unknown kind' using errcode = '22023';
  end if;
  delete from private.request_counts where user_id = auth.uid() and day < today - 7;
  insert into private.request_counts as c (user_id, kind, day, used) values (auth.uid(), p_kind, today, 1)
  on conflict (user_id, kind, day) do update set used = c.used + 1 where c.used < max_requests
  returning c.used into spent;
  return spent is not null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Everything the database has about the caller.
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
-- Deletes the caller with everything they have. What the family uses together stays with the family.
-- ---------------------------------------------------------------------------
create or replace function public.delete_my_account()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- Without the administrator nobody could be invited any more. This account is deleted in the dashboard.
  if private.is_admin() then
    raise exception 'the administrator cannot be deleted here' using errcode = '42501';
  end if;

  -- Homes where nobody else lives go with the stock and the shopping list.
  delete from public.households h
   where exists (select 1 from public.household_members m where m.household_id = h.id and m.user_id = me)
     and not exists (select 1 from public.household_members m where m.household_id = h.id and m.user_id <> me);
  perform private.leave(me, m.household_id) from public.household_members m where m.user_id = me;
  delete from public.recipes where owner_id = me;

  -- A food in the stock or in a recipe of somebody else becomes theirs: only its name and КБЖУ, nothing personal.
  update public.foods f set owner_id = heir.user_id
    from (
      select distinct on (used.food_id) used.food_id, used.user_id
        from (
          select i.food_id, m.user_id from public.pantry_items i
            join public.household_members m on m.household_id = i.household_id and m.role = 'owner'
          union all
          select i.food_id, r.owner_id from public.recipe_items i join public.recipes r on r.id = i.recipe_id
        ) used
       where used.user_id <> me
       order by used.food_id, used.user_id
    ) heir
   where f.id = heir.food_id and f.owner_id = me;

  delete from auth.users where id = me; -- the rest goes with it
end;
$$;

-- ---------------------------------------------------------------------------
-- Access. The tables above are in a schema the API does not show, and have no grants at all.
-- ---------------------------------------------------------------------------
alter table private.admins enable row level security;
alter table private.accounts enable row level security;
alter table private.signup_invites enable row level security;
alter table private.request_counts enable row level security;
revoke all on schema private from public, anon, authenticated;
revoke all on private.admins, private.accounts, private.signup_invites, private.request_counts
from public, anon, authenticated;

revoke execute on function private.is_admin(), private.mail_key(text), private.call_reminders()
from public, anon, authenticated;
revoke execute on function
  public.handle_new_user(), public.account_status(), public.accept_privacy(text), public.finish_setup(),
  public.create_signup_invite(text), public.signup_invites(), public.delete_signup_invite(text),
  public.claim_signup_invite(text, text), public.take_request(text), public.export_my_data(),
  public.delete_my_account()
from public, anon, authenticated;
grant execute on function
  public.account_status(), public.accept_privacy(text), public.finish_setup(),
  public.create_signup_invite(text), public.signup_invites(), public.delete_signup_invite(text),
  public.take_request(text), public.export_my_data(), public.delete_my_account()
to authenticated;
-- The only function for people without an account.
grant execute on function public.claim_signup_invite(text, text) to anon, authenticated;

commit;

notify pgrst, 'reload schema';

select 'registration: ok' as result,
       (select u.email from private.admins a join auth.users u on u.id = a.user_id limit 1) as administrator;
