-- Default daily targets (from the "Дневник питания" sheet).
-- Run after you have signed in once, so that your profile row exists.
-- Only fills profiles that have no targets yet.
update public.profiles
   set kcal_target      = 2190,
       protein_target_g = 170,
       fat_target_g     = 65,
       carbs_target_g   = 230
 where kcal_target is null;
