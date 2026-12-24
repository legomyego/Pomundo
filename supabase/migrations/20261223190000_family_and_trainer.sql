-- Pomona: families (one stock for several people) and trainers (meal plans for clients).
-- Keeps all existing data. Can be run again. At the end it must show: family_and_trainer: ok
begin;

create schema if not exists private; -- not reachable through the API

-- ---------------------------------------------------------------------------
-- Invitations: one person makes a code, the other one types it in the app.
-- Nobody reads the table directly, only the functions below do.
-- ---------------------------------------------------------------------------
create table if not exists public.invites (
  code text primary key default upper(left(replace(gen_random_uuid()::text, '-', ''), 10)),
  kind text not null check (kind in ('household', 'trainer')),
  created_by uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days'
);
alter table public.invites enable row level security;
revoke all on public.invites from anon, authenticated;
grant select, insert, update, delete on public.invites to service_role;

-- One code of a kind per person: a new one replaces the old one.
create or replace function public.create_invite(p_kind text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  new_code text;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  delete from public.invites where (created_by = auth.uid() and kind = p_kind) or expires_at < now();
  insert into public.invites (kind, created_by) values (p_kind, auth.uid()) returning code into new_code;
  return new_code;
end;
$$;

-- Returns who made the code and uses it up. Fails with PT404 when there is no such code.
create or replace function private.use_invite(p_code text, p_kind text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  author uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  delete from public.invites
   where code = upper(regexp_replace(p_code, '[^0-9a-zA-Z]', '', 'g'))
     and kind = p_kind and expires_at > now() and created_by <> auth.uid()
  returning created_by into author;
  if author is null then
    raise exception 'no such invitation' using errcode = 'PT404';
  end if;
  return author;
end;
$$;

-- ---------------------------------------------------------------------------
-- Family
-- ---------------------------------------------------------------------------

-- The household of a profile must be one the user is in.
drop policy if exists "own profile update" on public.profiles;
create policy "own profile update" on public.profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (default_household_id is null or public.is_household_member(default_household_id))
  );

-- Takes a person out of the household. The stock stays with those who are left.
create or replace function private.leave(p_user uuid, p_household uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.pantry_reservations r
   using public.pantry_items i
   where i.id = r.pantry_item_id and i.household_id = p_household and r.user_id = p_user;
  delete from public.household_members where household_id = p_household and user_id = p_user;
  -- Somebody has to be the owner: the one who has been there the longest.
  if not exists (select 1 from public.household_members where household_id = p_household and role = 'owner') then
    update public.household_members set role = 'owner'
     where household_id = p_household
       and user_id = (select m.user_id from public.household_members m
                       where m.household_id = p_household order by m.created_at, m.user_id limit 1);
  end if;
end;
$$;

-- Joins the household of whoever made the code. If the caller lived alone, their stock
-- and shopping list come along; the same food becomes one item with the amounts added up.
create or replace function public.join_household(p_code text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  author uuid := private.use_invite(p_code, 'household');
  old_home uuid;
  new_home uuid;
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
      create temporary table same_food on commit drop as
        select o.id as old_id, n.id as new_id, o.grams_left
          from public.pantry_items o
          join public.pantry_items n on n.food_id = o.food_id and n.household_id = new_home
         where o.household_id = old_home;
      update public.pantry_items i set grams_left = i.grams_left + s.grams_left
        from same_food s where i.id = s.new_id;
      update public.pantry_moves m set pantry_item_id = s.new_id from same_food s where m.pantry_item_id = s.old_id;
      update public.pantry_reservations r set pantry_item_id = s.new_id
        from same_food s where r.pantry_item_id = s.old_id;
      delete from public.pantry_items i using same_food s where i.id = s.old_id;
      drop table same_food;
      update public.pantry_items set household_id = new_home where household_id = old_home;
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
  select default_household_id into home from public.profiles where user_id = leaver;
  if leaver <> auth.uid() and not exists (
    select 1 from public.household_members where household_id = home and user_id = auth.uid() and role = 'owner'
  ) then
    raise exception 'only the owner can do this' using errcode = '42501';
  end if;
  if not exists (select 1 from public.household_members where household_id = home and user_id <> leaver) then
    return; -- Lives alone already.
  end if;
  perform private.leave(leaver, home);
  insert into public.households default values returning id into new_home;
  insert into public.household_members (household_id, user_id, role) values (new_home, leaver, 'owner');
  update public.profiles set default_household_id = new_home where user_id = leaver;
end;
$$;

-- Who is in the caller's household. Other data of the profiles stays private.
create or replace function public.household_people()
returns table (user_id uuid, name text, role public.household_role)
language sql stable security definer set search_path = ''
as $$
  select p.user_id, p.display_name, m.role
    from public.profiles me
    join public.household_members m on m.household_id = me.default_household_id
    join public.profiles p on p.user_id = m.user_id
   where me.user_id = (select auth.uid()) and public.is_household_member(me.default_household_id)
   order by m.created_at, p.user_id;
$$;

-- Products set aside for a dish. The label is there because recipes are private to their owner.
alter table public.pantry_reservations add column if not exists label text;
create index if not exists pantry_reservations_item_idx on public.pantry_reservations (pantry_item_id);
-- Anybody at home may use up or cancel what another one has set aside.
drop policy if exists "household reservations" on public.pantry_reservations;
create policy "household reservations" on public.pantry_reservations
  for all to authenticated
  using (exists (select 1 from public.pantry_items p
                  where p.id = pantry_item_id and public.is_household_member(p.household_id)))
  with check (
    exists (select 1 from public.pantry_items p
             where p.id = pantry_item_id
               and public.is_household_member(p.household_id)
               and exists (select 1 from public.household_members m
                            where m.household_id = p.household_id and m.user_id = pantry_reservations.user_id))
  );

-- ---------------------------------------------------------------------------
-- Trainer
-- The client agrees by typing the trainer's code, and either of them can end it.
-- ---------------------------------------------------------------------------
create table if not exists public.trainer_clients (
  trainer_id uuid not null references auth.users (id) on delete cascade,
  client_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (trainer_id, client_id),
  check (trainer_id <> client_id)
);
create index if not exists trainer_clients_client_idx on public.trainer_clients (client_id);
alter table public.trainer_clients enable row level security;
drop policy if exists "trainer and client read" on public.trainer_clients;
create policy "trainer and client read" on public.trainer_clients
  for select to authenticated using ((select auth.uid()) in (trainer_id, client_id));
drop policy if exists "trainer and client end" on public.trainer_clients;
create policy "trainer and client end" on public.trainer_clients
  for delete to authenticated using ((select auth.uid()) in (trainer_id, client_id));

create or replace function public.accept_trainer(p_code text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.trainer_clients (trainer_id, client_id)
  values (private.use_invite(p_code, 'trainer'), auth.uid())
  on conflict do nothing;
end;
$$;

-- One line of a plan: a food, a dish of the trainer or just a text. КБЖУ is stored as planned.
create table if not exists public.plan_items (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null default auth.uid(),
  client_id uuid not null,
  plan_date date not null,
  meal text not null check (length(trim(meal)) > 0), -- matched with the client's own meals by name
  position integer not null default 0,
  name text not null check (length(trim(name)) > 0),
  food_id uuid references public.foods (id) on delete set null,
  recipe_id uuid references public.recipes (id) on delete set null,
  grams numeric(8, 2) check (grams > 0),
  state public.food_state,
  kcal numeric(7, 2) not null check (kcal >= 0),
  protein numeric(6, 2) not null default 0 check (protein >= 0),
  fat numeric(6, 2) not null default 0 check (fat >= 0),
  carbs numeric(6, 2) not null default 0 check (carbs >= 0),
  eaten boolean not null default false, -- the client put it into the diary
  created_at timestamptz not null default now(),
  -- The plan goes away together with the agreement.
  foreign key (trainer_id, client_id) references public.trainer_clients (trainer_id, client_id) on delete cascade
);
create index if not exists plan_items_client_idx on public.plan_items (client_id, plan_date);
create index if not exists plan_items_trainer_idx on public.plan_items (trainer_id, client_id, plan_date);
alter table public.plan_items enable row level security;
drop policy if exists "trainer writes plans" on public.plan_items;
create policy "trainer writes plans" on public.plan_items
  for all to authenticated
  using (trainer_id = (select auth.uid()))
  with check (
    trainer_id = (select auth.uid())
    -- Only the trainer's own dishes and foods the trainer may see.
    and (recipe_id is null or exists (select 1 from public.recipes r where r.id = recipe_id))
    and (food_id is null or exists (select 1 from public.foods f where f.id = food_id))
  );
drop policy if exists "client reads plan" on public.plan_items;
create policy "client reads plan" on public.plan_items
  for select to authenticated using (client_id = (select auth.uid()));

revoke all on public.trainer_clients, public.plan_items from anon, authenticated;
grant select, delete on public.trainer_clients to authenticated;
grant select, insert, update, delete on public.plan_items to authenticated;
grant select, insert, update, delete on public.trainer_clients, public.plan_items to service_role;

-- The client may change nothing in a plan but this mark.
create or replace function public.mark_plan_items(p_ids uuid[], p_eaten boolean)
returns void
language sql security definer set search_path = ''
as $$
  update public.plan_items set eaten = p_eaten where id = any (p_ids) and client_id = (select auth.uid());
$$;

-- People on both sides of the agreements of the caller. Targets and meal names are shown to the trainer only.
create or replace function public.trainer_people()
returns table (
  user_id uuid, name text, is_client boolean, meals text[],
  kcal_target integer, protein_target_g numeric, fat_target_g numeric, carbs_target_g numeric
)
language sql stable security definer set search_path = ''
as $$
  select p.user_id, p.display_name, true,
         array(select s.name from public.meal_slots s where s.user_id = p.user_id order by s.position, s.created_at),
         p.kcal_target, p.protein_target_g, p.fat_target_g, p.carbs_target_g
    from public.trainer_clients t join public.profiles p on p.user_id = t.client_id
   where t.trainer_id = (select auth.uid())
  union all
  select p.user_id, p.display_name, false, null, null, null, null, null
    from public.trainer_clients t join public.profiles p on p.user_id = t.trainer_id
   where t.client_id = (select auth.uid());
$$;

-- What a client ate, as totals of the days: the single entries stay private.
create or replace function public.client_days(p_client uuid, p_from date, p_to date)
returns table (day date, kcal numeric, protein numeric, fat numeric, carbs numeric)
language sql stable security definer set search_path = ''
as $$
  select e.entry_date, sum(e.kcal), sum(e.protein), sum(e.fat), sum(e.carbs)
    from public.diary_entries e
   where e.user_id = p_client and e.entry_date between p_from and p_to
     and exists (select 1 from public.trainer_clients t
                  where t.trainer_id = (select auth.uid()) and t.client_id = p_client)
   group by e.entry_date;
$$;

-- The dishes in the plans of the caller, with what they are made of.
create or replace function public.plan_recipes()
returns table (id uuid, name text, servings numeric, total_grams numeric, notes text, created_at timestamptz, items jsonb)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.name, r.servings, r.total_grams, r.notes, r.created_at,
         coalesce((select jsonb_agg(jsonb_build_object('food_id', i.food_id, 'grams', i.grams) order by i.position)
                     from public.recipe_items i where i.recipe_id = r.id), '[]')
    from public.recipes r
   where r.owner_id <> (select auth.uid())
     and exists (select 1 from public.plan_items p
                  where p.recipe_id = r.id and p.trainer_id = r.owner_id and p.client_id = (select auth.uid()));
$$;

-- ---------------------------------------------------------------------------
-- Foods of other people that the caller meets: in the shared stock and shopping list, in the own
-- diary and recipes (they must stay readable after leaving the family), and in the trainer's plans.
-- ---------------------------------------------------------------------------
create or replace function public.used_foods()
returns setof public.foods
language sql stable security definer set search_path = ''
as $$
  with used as (
    select i.food_id from public.pantry_items i
      join public.household_members m on m.household_id = i.household_id where m.user_id = (select auth.uid())
    union
    select s.food_id from public.shopping_list s
      join public.household_members m on m.household_id = s.household_id where m.user_id = (select auth.uid())
    union
    select e.food_id from public.diary_entries e where e.user_id = (select auth.uid())
    union
    select i.food_id from public.recipe_items i
      join public.recipes r on r.id = i.recipe_id where r.owner_id = (select auth.uid())
    union
    select p.food_id from public.plan_items p where p.client_id = (select auth.uid())
    union
    select i.food_id from public.plan_items p
      join public.recipes r on r.id = p.recipe_id and r.owner_id = p.trainer_id
      join public.recipe_items i on i.recipe_id = r.id
     where p.client_id = (select auth.uid())
  )
  select f.* from public.foods f
   where f.id in (select food_id from used) and f.owner_id <> (select auth.uid())
   order by f.id;
$$;

revoke execute on function private.use_invite(text, text), private.leave(uuid, uuid) from public, anon, authenticated;
revoke execute on function
  public.create_invite(text), public.join_household(text), public.leave_household(uuid), public.household_people(),
  public.accept_trainer(text), public.mark_plan_items(uuid[], boolean), public.trainer_people(),
  public.client_days(uuid, date, date), public.plan_recipes(), public.used_foods()
from public, anon, authenticated;
grant execute on function
  public.create_invite(text), public.join_household(text), public.leave_household(uuid), public.household_people(),
  public.accept_trainer(text), public.mark_plan_items(uuid[], boolean), public.trainer_people(),
  public.client_days(uuid, date, date), public.plan_recipes(), public.used_foods()
to authenticated;

commit;

notify pgrst, 'reload schema';

select 'family_and_trainer: ok' as result;
