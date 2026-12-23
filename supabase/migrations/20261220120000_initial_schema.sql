-- Pomona: initial schema (stage 1).
-- Nutrition values are stored per 100 g; quantities are stored in grams.
-- Pantry belongs to a household (MVP: every user gets a household of one),
-- diary, goals and recipes are personal. Everything is protected by RLS.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.food_state as enum ('raw', 'dry', 'cooked');
create type public.food_source as enum ('off', 'usda', 'user', 'import');
create type public.household_role as enum ('owner', 'member');
create type public.pantry_move_reason as enum ('purchase', 'eaten', 'discarded', 'adjustment');
create type public.sex as enum ('male', 'female');
create type public.activity_level as enum ('sedentary', 'light', 'moderate', 'active', 'very_active');
create type public.weight_goal as enum ('lose', 'maintain', 'gain');

-- ---------------------------------------------------------------------------
-- Households (shared pantry; stage 5 adds more members)
-- ---------------------------------------------------------------------------
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Дом',
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.household_role not null default 'member',
  created_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index household_members_user_idx on public.household_members (user_id);

-- ---------------------------------------------------------------------------
-- Profiles and daily targets
-- ---------------------------------------------------------------------------
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  locale text not null default 'ru',
  sex public.sex,
  birth_date date,
  height_cm numeric(5, 1) check (height_cm > 0),
  weight_kg numeric(5, 1) check (weight_kg > 0),
  activity public.activity_level,
  goal public.weight_goal,
  kcal_target integer check (kcal_target > 0),
  protein_target_g numeric(6, 1) check (protein_target_g >= 0),
  fat_target_g numeric(6, 1) check (fat_target_g >= 0),
  carbs_target_g numeric(6, 1) check (carbs_target_g >= 0),
  default_household_id uuid references public.households (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Foods: shared (owner_id is null, imported from OFF/USDA) and user-owned
-- ---------------------------------------------------------------------------
create table public.foods (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id) on delete cascade, -- null = shared
  name text not null,
  brand text,
  barcode text,
  state public.food_state, -- raw / dry / cooked, null = not applicable
  kcal numeric(7, 2) not null check (kcal >= 0),
  protein numeric(6, 2) not null default 0 check (protein >= 0),
  fat numeric(6, 2) not null default 0 check (fat >= 0),
  carbs numeric(6, 2) not null default 0 check (carbs >= 0),
  fiber numeric(6, 2) check (fiber >= 0),
  sugar numeric(6, 2) check (sugar >= 0),
  salt numeric(6, 2) check (salt >= 0),
  piece_grams numeric(7, 2) check (piece_grams > 0), -- weight of one piece
  package_grams numeric(8, 2) check (package_grams > 0),
  source public.food_source not null default 'user',
  source_ref text, -- OFF code / USDA fdcId
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index foods_barcode_idx on public.foods (barcode) where barcode is not null;
create index foods_owner_idx on public.foods (owner_id);
create index foods_name_idx on public.foods using gin (to_tsvector('simple', name));
create unique index foods_shared_source_uidx on public.foods (source, source_ref)
  where owner_id is null and source_ref is not null;

-- ---------------------------------------------------------------------------
-- Recipes (personal)
-- ---------------------------------------------------------------------------
create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  servings numeric(5, 2) not null default 1 check (servings > 0),
  total_grams numeric(8, 2) check (total_grams > 0), -- cooked weight of the whole dish
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index recipes_owner_idx on public.recipes (owner_id);

create table public.recipe_items (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  food_id uuid not null references public.foods (id) on delete restrict,
  grams numeric(8, 2) not null check (grams > 0),
  position integer not null default 0
);
create index recipe_items_recipe_idx on public.recipe_items (recipe_id);

-- ---------------------------------------------------------------------------
-- Meal slots: the user's own list of meals (add, rename, delete, reorder).
-- New users get Завтрак, Обед, Ужин, Перекус.
-- ---------------------------------------------------------------------------
create table public.meal_slots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index meal_slots_user_idx on public.meal_slots (user_id, position);

-- ---------------------------------------------------------------------------
-- Diary
-- An entry is a food + grams, a recipe + grams, or a quick total (only kcal/macros).
-- kcal..carbs are always filled: a snapshot for food/recipe entries, the
-- typed numbers for quick entries. Day totals never depend on later food edits.
-- ---------------------------------------------------------------------------
create table public.diary_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  entry_date date not null,
  meal_slot_id uuid not null references public.meal_slots (id) on delete cascade, -- deleting a meal deletes its entries
  food_id uuid references public.foods (id) on delete set null,
  recipe_id uuid references public.recipes (id) on delete set null,
  grams numeric(8, 2) check (grams > 0),
  state public.food_state, -- weight the user typed: raw / dry / cooked
  kcal numeric(7, 2) not null check (kcal >= 0),
  protein numeric(6, 2) not null default 0 check (protein >= 0),
  fat numeric(6, 2) not null default 0 check (fat >= 0),
  carbs numeric(6, 2) not null default 0 check (carbs >= 0),
  note text, -- free text, e.g. a quick entry label
  from_pantry boolean not null default false,
  source_text text, -- original text from the spreadsheet import
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint diary_entry_food_or_recipe check (not (food_id is not null and recipe_id is not null)),
  constraint diary_entry_grams_with_item check ((food_id is null and recipe_id is null) or grams is not null)
);
create index diary_entries_user_date_idx on public.diary_entries (user_id, entry_date);

-- ---------------------------------------------------------------------------
-- Pantry (household)
-- grams_left changes only through pantry_moves (trigger below).
-- ---------------------------------------------------------------------------
create table public.pantry_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  food_id uuid not null references public.foods (id) on delete restrict,
  grams_left numeric(9, 2) not null default 0 check (grams_left >= 0),
  package_grams numeric(8, 2) check (package_grams > 0),
  low_threshold_grams numeric(8, 2) check (low_threshold_grams >= 0), -- null = 20% of package
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, food_id)
);

create table public.pantry_moves (
  id uuid primary key default gen_random_uuid(),
  pantry_item_id uuid not null references public.pantry_items (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade, -- who took it
  delta_grams numeric(9, 2) not null check (delta_grams <> 0),
  reason public.pantry_move_reason not null,
  diary_entry_id uuid references public.diary_entries (id) on delete set null,
  price_cents integer check (price_cents >= 0), -- optional package price at purchase
  created_at timestamptz not null default now()
);
create index pantry_moves_item_idx on public.pantry_moves (pantry_item_id, created_at);

-- Products set aside for a planned dish (stage 5, table ready now).
create table public.pantry_reservations (
  id uuid primary key default gen_random_uuid(),
  pantry_item_id uuid not null references public.pantry_items (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  grams numeric(8, 2) not null check (grams > 0),
  recipe_id uuid references public.recipes (id) on delete set null,
  planned_for date,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Shopping list (household)
-- ---------------------------------------------------------------------------
create table public.shopping_list (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  food_id uuid references public.foods (id) on delete set null,
  text text,
  qty_grams numeric(8, 2) check (qty_grams > 0),
  done boolean not null default false,
  auto_added boolean not null default false, -- added because stock went below threshold
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shopping_item_food_or_text check (food_id is not null or text is not null)
);
create index shopping_list_household_idx on public.shopping_list (household_id, done);

-- ---------------------------------------------------------------------------
-- Helpers and triggers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger foods_updated_at before update on public.foods
  for each row execute function public.set_updated_at();
create trigger recipes_updated_at before update on public.recipes
  for each row execute function public.set_updated_at();
create trigger meal_slots_updated_at before update on public.meal_slots
  for each row execute function public.set_updated_at();
create trigger diary_entries_updated_at before update on public.diary_entries
  for each row execute function public.set_updated_at();
create trigger pantry_items_updated_at before update on public.pantry_items
  for each row execute function public.set_updated_at();
create trigger shopping_list_updated_at before update on public.shopping_list
  for each row execute function public.set_updated_at();

-- Membership check used by RLS. security definer avoids recursive RLS on household_members.
create or replace function public.is_household_member(hid uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = hid and m.user_id = (select auth.uid())
  );
$$;

-- Apply a pantry move to the stock.
create or replace function public.apply_pantry_move()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.pantry_items
     set grams_left = greatest(grams_left + new.delta_grams, 0)
   where id = new.pantry_item_id;
  return new;
end;
$$;

create trigger pantry_moves_apply after insert on public.pantry_moves
  for each row execute function public.apply_pantry_move();

-- New user: profile + a household of one.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  hid uuid;
begin
  insert into public.households default values returning id into hid;
  insert into public.household_members (household_id, user_id, role) values (hid, new.id, 'owner');
  insert into public.profiles (user_id, display_name, default_household_id)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.email), hid);
  insert into public.meal_slots (user_id, name, position)
  values (new.id, 'Завтрак', 0), (new.id, 'Обед', 1), (new.id, 'Ужин', 2), (new.id, 'Перекус', 3);
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.profiles enable row level security;
alter table public.foods enable row level security;
alter table public.recipes enable row level security;
alter table public.recipe_items enable row level security;
alter table public.meal_slots enable row level security;
alter table public.diary_entries enable row level security;
alter table public.pantry_items enable row level security;
alter table public.pantry_moves enable row level security;
alter table public.pantry_reservations enable row level security;
alter table public.shopping_list enable row level security;

-- households / members: visible to members; created by the signup trigger.
create policy "members read household" on public.households
  for select to authenticated using (public.is_household_member(id));
create policy "members update household" on public.households
  for update to authenticated using (public.is_household_member(id));
create policy "members read membership" on public.household_members
  for select to authenticated using (public.is_household_member(household_id));

-- profiles: own row only.
create policy "own profile read" on public.profiles
  for select to authenticated using (user_id = (select auth.uid()));
create policy "own profile update" on public.profiles
  for update to authenticated using (user_id = (select auth.uid()));

-- foods: shared foods readable by all signed-in users; own foods fully editable.
-- Shared foods are written by import jobs with the service role (bypasses RLS).
create policy "read shared and own foods" on public.foods
  for select to authenticated using (owner_id is null or owner_id = (select auth.uid()));
create policy "insert own foods" on public.foods
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "update own foods" on public.foods
  for update to authenticated using (owner_id = (select auth.uid()));
create policy "delete own foods" on public.foods
  for delete to authenticated using (owner_id = (select auth.uid()));

-- recipes: own only.
create policy "own recipes" on public.recipes
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy "own recipe items" on public.recipe_items
  for all to authenticated
  using (exists (select 1 from public.recipes r where r.id = recipe_id and r.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.recipes r where r.id = recipe_id and r.owner_id = (select auth.uid())));

-- meal slots and diary: own only.
create policy "own meal slots" on public.meal_slots
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "own diary" on public.diary_entries
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.meal_slots s where s.id = meal_slot_id and s.user_id = (select auth.uid()))
  );

-- pantry, moves, reservations, shopping list: household members.
create policy "household pantry" on public.pantry_items
  for all to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
create policy "household pantry moves read" on public.pantry_moves
  for select to authenticated
  using (exists (select 1 from public.pantry_items p where p.id = pantry_item_id and public.is_household_member(p.household_id)));
create policy "household pantry moves insert" on public.pantry_moves
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.pantry_items p where p.id = pantry_item_id and public.is_household_member(p.household_id))
  );
create policy "household reservations" on public.pantry_reservations
  for all to authenticated
  using (exists (select 1 from public.pantry_items p where p.id = pantry_item_id and public.is_household_member(p.household_id)))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.pantry_items p where p.id = pantry_item_id and public.is_household_member(p.household_id))
  );
create policy "household shopping list" on public.shopping_list
  for all to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

-- ---------------------------------------------------------------------------
-- API grants
-- New Supabase projects do not expose new tables to the Data API by default, so
-- access is granted explicitly, only for what the policies above allow.
-- Not signed in (anon): no access to any table.
-- ---------------------------------------------------------------------------
revoke all on
  public.households, public.household_members, public.profiles, public.foods,
  public.recipes, public.recipe_items, public.meal_slots, public.diary_entries,
  public.pantry_items, public.pantry_moves, public.pantry_reservations, public.shopping_list
from anon, authenticated;

grant select, update on public.households, public.profiles to authenticated;
grant select on public.household_members to authenticated;
grant select, insert on public.pantry_moves to authenticated;
grant select, insert, update, delete on
  public.foods, public.recipes, public.recipe_items, public.meal_slots, public.diary_entries,
  public.pantry_items, public.pantry_reservations, public.shopping_list
to authenticated;

grant select, insert, update, delete on
  public.households, public.household_members, public.profiles, public.foods,
  public.recipes, public.recipe_items, public.meal_slots, public.diary_entries,
  public.pantry_items, public.pantry_moves, public.pantry_reservations, public.shopping_list
to service_role;

-- Functions are executable by everyone by default. Triggers do not need it;
-- the membership check is called by the policies on behalf of signed-in users.
revoke execute on function
  public.set_updated_at(), public.apply_pantry_move(), public.handle_new_user(), public.is_household_member(uuid)
from public, anon, authenticated;
grant execute on function public.is_household_member(uuid) to authenticated, service_role;
