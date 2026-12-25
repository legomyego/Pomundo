-- Pomona: fixes after the review of 2026-12-25: family, deletion of an account, reminders, limits of sizes.
-- Run it after all the earlier files. Keeps all existing data. Can be run again.
-- At the end it must show: review_fixes: ok
begin;

do $$
begin
  if to_regclass('private.signup_invites') is null then
    raise exception 'Run the earlier migrations first. Nothing was changed.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Family. Nobody can be without a home or hide it from the owner.
-- ---------------------------------------------------------------------------
update public.profiles p
   set default_household_id = (select m.household_id from public.household_members m
                                where m.user_id = p.user_id order by m.created_at limit 1)
 where p.default_household_id is null;

drop policy if exists "own profile update" on public.profiles;
create policy "own profile update" on public.profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.is_household_member(default_household_id));

-- Without an argument the caller leaves. The owner can also remove somebody else.
-- Whoever leaves starts with an empty stock of their own.
create or replace function public.leave_household(p_user uuid default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  leaver uuid := coalesce(p_user, auth.uid());
  home uuid;
  new_home uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if leaver = auth.uid() then
    select default_household_id into home from public.profiles where user_id = leaver;
  else
    -- The home of the owner, not of the one who is removed: that one could point somewhere else.
    select o.household_id into home
      from public.household_members o
      join public.household_members m on m.household_id = o.household_id and m.user_id = leaver
     where o.user_id = auth.uid() and o.role = 'owner'
     limit 1;
    if home is null then
      raise exception 'only the owner can do this' using errcode = '42501';
    end if;
  end if;
  if not exists (select 1 from public.household_members where household_id = home and user_id <> leaver) then
    return; -- Lives alone already.
  end if;
  perform private.leave(leaver, home);
  select m.household_id into new_home from public.household_members m
   where m.user_id = leaver order by m.created_at limit 1;
  if new_home is null then
    insert into public.households default values returning id into new_home;
    insert into public.household_members (household_id, user_id, role) values (new_home, leaver, 'owner');
  end if;
  update public.profiles set default_household_id = new_home where user_id = leaver;
end;
$$;

-- What the dates of a stock item mean in grams. The same rule as parts() in src/lib/pantry/expiry.ts.
create or replace function private.stock_parts(p_grams numeric, p_batches jsonb)
returns table (best_before text, grams numeric)
language plpgsql immutable set search_path = ''
as $$
declare
  batch jsonb;
  bottom numeric;
  level numeric := p_grams;
begin
  for batch in select b.value from jsonb_array_elements(p_batches) with ordinality b (value, n) order by b.n loop
    bottom := case when jsonb_typeof(batch -> 'floor') = 'number' then (batch ->> 'floor')::numeric else 0 end;
    if level > bottom then
      best_before := batch ->> 'date';
      grams := level - bottom;
      return next;
      level := bottom;
    end if;
  end loop;
  if level > 0 then
    best_before := null;
    grams := level;
    return next;
  end if;
end;
$$;

-- The dates of two stock items of one food put together. The same rule as toBatches() there.
create or replace function private.merged_batches(p_grams numeric, p_batches jsonb, p_grams2 numeric, p_batches2 jsonb)
returns jsonb
language sql immutable set search_path = ''
as $$
  with parts as (
    select * from private.stock_parts(p_grams, p_batches)
    union all
    select * from private.stock_parts(p_grams2, p_batches2)
  ), layers as (
    select best_before, sum(grams) as grams from parts group by best_before
  ), placed as (
    select best_before,
           coalesce(sum(grams) over (order by best_before nulls last
                                     rows between 1 following and unbounded following), 0) as bottom
      from layers
  )
  select case when bool_or(best_before is not null)
              then jsonb_agg(jsonb_build_object('date', best_before, 'floor', bottom) order by best_before nulls last)
              else '[]'::jsonb end
    from placed;
$$;

-- Joins the household of whoever made the code. If the caller lived alone, their stock
-- and shopping list come along; the same product becomes one item with the amounts and dates put together.
create or replace function public.join_household(p_code text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  author uuid := private.use_invite(p_code, 'household');
  old_home uuid;
  new_home uuid;
  mine public.pantry_items;
  theirs public.pantry_items;
begin
  select default_household_id into new_home from public.profiles where user_id = author;
  select default_household_id into old_home from public.profiles where user_id = auth.uid() for update;
  if new_home is null then
    raise exception 'no such invitation' using errcode = 'PT404';
  end if;
  if new_home is not distinct from old_home then
    return;
  end if;

  if old_home is not null then
    if exists (select 1 from public.household_members where household_id = old_home and user_id <> auth.uid()) then
      perform private.leave(auth.uid(), old_home);
    else
      for mine in select * from public.pantry_items where household_id = old_home loop
        -- The same food, or the same product saved by both under its barcode.
        select i.* into theirs
          from public.pantry_items i
          join public.foods f on f.id = i.food_id
          join public.foods g on g.id = mine.food_id
         where i.household_id = new_home and (i.food_id = mine.food_id or f.barcode = g.barcode)
         order by (i.food_id = mine.food_id) desc, i.created_at
         limit 1;
        if found then
          update public.pantry_items
             set grams_left = theirs.grams_left + mine.grams_left,
                 batches = coalesce(
                   private.merged_batches(theirs.grams_left, theirs.batches, mine.grams_left, mine.batches), '[]'),
                 package_grams = coalesce(theirs.package_grams, mine.package_grams)
           where id = theirs.id;
          update public.pantry_moves set pantry_item_id = theirs.id where pantry_item_id = mine.id;
          update public.pantry_reservations set pantry_item_id = theirs.id where pantry_item_id = mine.id;
          delete from public.pantry_items where id = mine.id;
        else
          update public.pantry_items set household_id = new_home where id = mine.id;
        end if;
      end loop;
      update public.shopping_list set household_id = new_home where household_id = old_home;
    end if;
  end if;

  insert into public.household_members (household_id, user_id) values (new_home, auth.uid()) on conflict do nothing;
  update public.profiles set default_household_id = new_home where user_id = auth.uid();
  -- Nobody is left in the old one and nothing is in it.
  delete from public.households h
   where h.id = old_home and not exists (select 1 from public.household_members m
                                          where m.household_id = h.id and m.user_id <> auth.uid());
end;
$$;

-- ---------------------------------------------------------------------------
-- Deletion and export of an account.
-- ---------------------------------------------------------------------------
-- The history and the prices of the shared stock stay with the family, without the person.
alter table public.pantry_moves alter column user_id drop not null;
alter table public.pantry_moves drop constraint if exists pantry_moves_user_id_fkey;
alter table public.pantry_moves add constraint pantry_moves_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete set null;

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

  -- A food in the stock, on the shopping list or in a recipe of somebody else becomes theirs: only its name and КБЖУ, nothing personal.
  update public.foods f set owner_id = heir.user_id
    from (
      select distinct on (used.food_id) used.food_id, used.user_id
        from (
          select i.food_id, m.user_id from public.pantry_items i
            join public.household_members m on m.household_id = i.household_id and m.role = 'owner'
          union all
          select s.food_id, m.user_id from public.shopping_list s
            join public.household_members m on m.household_id = s.household_id and m.role = 'owner'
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
-- Reminders. Only the push services of the browsers: the same list as in supabase/functions/reminders.
-- ---------------------------------------------------------------------------
create or replace function private.is_push_address(p_endpoint text)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_endpoint ~ ('^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com'
    || '|[a-zA-Z0-9.-]+\.push\.apple\.com|[a-zA-Z0-9.-]+\.notify\.windows\.com)/[!-~]*$');
$$;
delete from public.push_subscriptions where not private.is_push_address(endpoint);

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not private.is_push_address(p_endpoint) or length(p_p256dh) > 200 or length(p_auth) > 100 then
    raise exception 'not a push address' using errcode = '22023';
  end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
  -- Nobody has that many devices: the oldest ones are browsers that are gone.
  delete from public.push_subscriptions
   where user_id = auth.uid()
     and endpoint in (select s.endpoint from public.push_subscriptions s where s.user_id = auth.uid()
                       order by (s.endpoint = p_endpoint) desc, s.created_at desc offset 10);
end;
$$;

-- ---------------------------------------------------------------------------
-- The browser makes the ids of these rows from the user and the day, so the family and the trainer could guess
-- them. An id now belongs to its user, and nobody can take somebody else's.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['weight_entries', 'body_measurements'] loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_pkey');
    execute format('alter table public.%I add constraint %I primary key (user_id, id)', t, t || '_pkey');
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Sizes. Far above what a person types, but one account can no longer fill the database with a few rows.
-- "not valid": rows that are already there are left alone.
-- ---------------------------------------------------------------------------
do $$
declare
  rule record;
begin
  for rule in
    select * from (values
      ('profiles', 'length(display_name) <= 200'),
      ('foods', 'length(name) <= 500 and length(brand) <= 500 and length(barcode) <= 50 and length(source_ref) <= 200'),
      ('recipes', 'length(name) <= 500 and length(notes) <= 50000'),
      ('meal_slots', 'length(name) <= 200'),
      ('diary_entries', 'length(note) <= 5000 and length(source_text) <= 10000'),
      ('pantry_items', 'length(batches::text) <= 20000'),
      ('pantry_reservations', 'length(label) <= 500'),
      ('shopping_list', 'length(text) <= 1000'),
      ('meal_templates', 'length(name) <= 500 and length(items::text) <= 200000'),
      ('planned_meals', 'length(name) <= 500'),
      ('plan_items', 'length(name) <= 5000 and length(meal) <= 200')
    ) v (tab, rule)
  loop
    execute format('alter table public.%I drop constraint if exists %I', rule.tab, rule.tab || '_size');
    execute format('alter table public.%I add constraint %I check (%s) not valid', rule.tab, rule.tab || '_size', rule.rule);
  end loop;
end;
$$;

-- Early accounts got the whole address as the name, and the family and the trainer see the name.
update public.profiles set display_name = split_part(display_name, '@', 1)
 where display_name like '%_@_%' and split_part(display_name, '@', 1) <> '';

revoke execute on function private.stock_parts(numeric, jsonb),
  private.merged_batches(numeric, jsonb, numeric, jsonb), private.is_push_address(text)
from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';

select 'review_fixes: ok' as result;
