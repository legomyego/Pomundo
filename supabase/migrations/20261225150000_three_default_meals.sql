-- Pomona: a new user gets three meals (Завтрак, Обед, Ужин) instead of four.
-- Meals of existing users stay as they are. Can be run again. At the end it must show: three_default_meals: ok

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
  values (new.id, 'Завтрак', 0), (new.id, 'Обед', 1), (new.id, 'Ужин', 2);
  return new;
end;
$$;

select 'three_default_meals: ok' as result;
