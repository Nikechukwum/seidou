-- Run once in the Supabase SQL editor on a database that already has
-- landwars_ability_interactions.sql. Shortens the Shield/Mirror reaction window
-- from 5s to 3s = introduction (1s) + growth (2s), so Divide, Swap, Steal and
-- Freeze land as the fruit finishes growing instead of ~2s later.
-- Keep in step with REACTION_WINDOW_S in lib/abilityInteractions.ts.
create or replace function public.reaction_window_s()
returns int
language sql
stable
as $$
  select 3;
$$;
