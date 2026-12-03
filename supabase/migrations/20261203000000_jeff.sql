-- Jeff · database schema
-- Every table is private to its owner via row level security (RLS).
-- The browser and the chat connector both act with the signed-in user's token,
-- so no service-role key is ever needed.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- profile
-- Free-text knowledge the coach should always have: kitchen equipment,
-- taste, constraints (e.g. lactose), routines.
create table public.profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  kitchen text not null default '' check (char_length(kitchen) <= 4000),
  preferences text not null default '' check (char_length(preferences) <= 4000),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- pantry
-- exact: counted items (eggs, bananas, leftovers) with quantity + unit.
-- basic: hard-to-measure staples (salt, oil, rice) with a level only.
create table public.pantry_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  tracking text not null check (tracking in ('exact', 'basic')),
  quantity numeric(10, 2) check (quantity >= 0),
  unit text not null default '' check (char_length(unit) <= 20),
  level text not null default 'ok' check (level in ('ok', 'low', 'out')),
  location text not null default 'pantry' check (location in ('fridge', 'freezer', 'pantry', 'counter')),
  best_before date,
  is_leftover boolean not null default false,
  note text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check ((tracking = 'exact') = (quantity is not null))
);
create unique index pantry_items_user_name_idx on public.pantry_items (user_id, lower(btrim(name)));

-- ---------------------------------------------------------------- shopping
-- One rolling list per user. Bought items move into the pantry at checkout
-- and leave the list; everything not bought simply stays for next time.
create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  amount text not null default '' check (char_length(amount) <= 40),
  category text not null default 'other' check (
    category in ('produce', 'bakery_dry', 'chilled', 'meat_cheese', 'frozen', 'drinks_snacks', 'household', 'other')
  ),
  note text not null default '' check (char_length(note) <= 200),
  storage_tip text not null default '' check (char_length(storage_tip) <= 300),
  checked boolean not null default false,
  -- What lands in the pantry at checkout. household items (paper towels) skip the pantry.
  pantry_item_id uuid,
  stock_tracking text check (stock_tracking in ('exact', 'basic')),
  stock_quantity numeric(10, 2) check (stock_quantity > 0),
  stock_unit text not null default '' check (char_length(stock_unit) <= 20),
  stock_location text not null default 'pantry' check (stock_location in ('fridge', 'freezer', 'pantry', 'counter')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (pantry_item_id, user_id) references public.pantry_items (id, user_id) on delete set null (pantry_item_id),
  check (stock_tracking is distinct from 'exact' or stock_quantity is not null)
);
create index shopping_items_user_idx on public.shopping_items (user_id, category, created_at);

-- ---------------------------------------------------------------- recipes
-- content is the structured recipe written by the coach (validated by the
-- app before it is stored); progress holds ticked step / prep ids.
create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  status text not null default 'active' check (status in ('active', 'cooked', 'discarded')),
  servings smallint not null default 1 check (servings between 1 and 12),
  total_minutes smallint check (total_minutes between 1 and 600),
  content jsonb not null check (jsonb_typeof(content) = 'object' and pg_column_size(content) < 200000),
  progress jsonb not null default '{}' check (jsonb_typeof(progress) = 'object' and pg_column_size(progress) < 20000),
  is_favorite boolean not null default false,
  created_at timestamptz not null default now(),
  cooked_at timestamptz,
  unique (id, user_id)
);
create unique index recipes_one_active_idx on public.recipes (user_id) where status = 'active';
create index recipes_user_created_idx on public.recipes (user_id, created_at desc);

-- ---------------------------------------------------------------- meals
-- What was eaten (cooked with Jeff or not) and how it felt afterwards.
create table public.meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recipe_id uuid,
  eaten_at timestamptz not null default now(),
  meal_type text not null default 'other' check (meal_type in ('breakfast', 'lunch', 'dinner', 'snack', 'other')),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  notes text not null default '' check (char_length(notes) <= 500),
  contains_lactose boolean,
  feeling smallint check (feeling between 1 and 5),
  feeling_note text not null default '' check (char_length(feeling_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (recipe_id, user_id) references public.recipes (id, user_id) on delete set null (recipe_id)
);
create index meals_user_eaten_idx on public.meals (user_id, eaten_at desc);

-- ---------------------------------------------------------------- triggers
create function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create trigger touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger touch before update on public.pantry_items for each row execute function public.touch_updated_at();
create trigger touch before update on public.shopping_items for each row execute function public.touch_updated_at();
create trigger touch before update on public.meals for each row execute function public.touch_updated_at();

-- A new active recipe replaces the previous one (never deletes or cooks it).
create function public.retire_active_recipe() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.status = 'active' then
    update public.recipes set status = 'discarded'
    where user_id = new.user_id and status = 'active' and id <> new.id;
  end if;
  return new;
end $$;
create trigger retire_active before insert or update of status on public.recipes
for each row execute function public.retire_active_recipe();

create function public.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
revoke execute on function public.create_profile() from public, anon, authenticated;
create trigger create_profile after insert on auth.users for each row execute function public.create_profile();

-- ---------------------------------------------------------------- RLS
alter table public.profiles enable row level security;
alter table public.pantry_items enable row level security;
alter table public.shopping_items enable row level security;
alter table public.recipes enable row level security;
alter table public.meals enable row level security;

create policy own on public.profiles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own on public.pantry_items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own on public.shopping_items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own on public.recipes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own on public.meals for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.profiles, public.pantry_items, public.shopping_items, public.recipes, public.meals from anon, public;
grant select, insert, update, delete on public.pantry_items, public.shopping_items, public.recipes, public.meals to authenticated;
grant select, insert, update on public.profiles to authenticated;

-- ---------------------------------------------------------------- checkout
-- Moves every ticked shopping item into the pantry, atomically and only once:
-- the bought rows are deleted in the same transaction, so a double tap is a no-op.
-- Returns the bought items with their storage tips.
create function public.checkout() returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  item public.shopping_items;
  target uuid;
  bought jsonb := '[]';
begin
  if uid is null then raise exception 'not authenticated'; end if;

  for item in
    select * from public.shopping_items
    where user_id = uid and checked
    order by created_at
    for update
  loop
    if item.stock_tracking is not null then
      target := item.pantry_item_id;
      if target is null then
        select id into target from public.pantry_items
        where user_id = uid and lower(btrim(name)) = lower(btrim(item.name));
      end if;

      if target is null then
        insert into public.pantry_items (user_id, name, tracking, quantity, unit, level, location)
        values (uid, btrim(item.name), item.stock_tracking,
                case when item.stock_tracking = 'exact' then item.stock_quantity end,
                item.stock_unit, 'ok', item.stock_location);
      else
        update public.pantry_items p set
          level = 'ok',
          -- add when units agree; otherwise trust the new purchase as the count
          quantity = case
            when p.tracking = 'basic' then null
            when item.stock_quantity is null then p.quantity
            when p.unit = item.stock_unit then p.quantity + item.stock_quantity
            else item.stock_quantity end,
          unit = case when p.tracking = 'exact' and item.stock_quantity is not null then item.stock_unit else p.unit end
        where p.id = target and p.user_id = uid;
      end if;
    end if;

    bought := bought || jsonb_build_object('name', item.name, 'storage_tip', item.storage_tip);
    delete from public.shopping_items where id = item.id;
  end loop;

  return bought;
end $$;

-- ---------------------------------------------------------------- finish cooking
-- Called after the user reviewed what was really used. Deducts exactly the
-- confirmed quantities, stores leftovers, logs the meal, marks the recipe cooked.
-- Idempotent: a recipe that is no longer active cannot be finished twice.
create function public.finish_cooking(
  p_recipe_id uuid,
  p_usages jsonb default '[]',   -- [{ "pantry_item_id": uuid, "quantity": number }]
  p_leftovers jsonb default '[]', -- [{ "name", "quantity", "unit", "location", "best_before" }]
  p_meal_type text default 'other'
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  r public.recipes;
  u jsonb;
  l jsonb;
  meal_id uuid;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if jsonb_typeof(p_usages) <> 'array' or jsonb_typeof(p_leftovers) <> 'array'
     or jsonb_array_length(p_usages) > 100 or jsonb_array_length(p_leftovers) > 20 then
    raise exception 'invalid payload';
  end if;

  select * into r from public.recipes where id = p_recipe_id and user_id = uid for update;
  if not found then raise exception 'recipe not found'; end if;
  if r.status = 'cooked' then
    select id into meal_id from public.meals where recipe_id = r.id and user_id = uid order by created_at limit 1;
    return meal_id;
  end if;

  for u in select * from jsonb_array_elements(p_usages) loop
    if (u ->> 'quantity')::numeric <= 0 then continue; end if;
    update public.pantry_items set
      quantity = greatest(0, quantity - (u ->> 'quantity')::numeric),
      level = case when quantity - (u ->> 'quantity')::numeric <= 0 then 'out' else 'ok' end
    where id = (u ->> 'pantry_item_id')::uuid and user_id = uid and tracking = 'exact';
  end loop;
  -- used-up leftovers disappear; regular items stay at 0 so they can be re-bought
  delete from public.pantry_items where user_id = uid and is_leftover and quantity = 0;

  for l in select * from jsonb_array_elements(p_leftovers) loop
    insert into public.pantry_items (user_id, name, tracking, quantity, unit, location, best_before, is_leftover)
    values (uid, btrim(l ->> 'name'), 'exact', greatest(0, (l ->> 'quantity')::numeric), coalesce(l ->> 'unit', 'Portion'),
            coalesce(l ->> 'location', 'fridge'), nullif(l ->> 'best_before', '')::date, true)
    on conflict (user_id, lower(btrim(name))) do update
      set quantity = public.pantry_items.quantity + excluded.quantity,
          best_before = excluded.best_before, level = 'ok';
  end loop;

  update public.recipes set status = 'cooked', cooked_at = now() where id = r.id;

  insert into public.meals (user_id, recipe_id, meal_type, title)
  values (uid, r.id, coalesce(nullif(p_meal_type, ''), 'other'), r.title)
  returning id into meal_id;
  return meal_id;
end $$;

revoke execute on function public.checkout() from public, anon;
revoke execute on function public.finish_cooking(uuid, jsonb, jsonb, text) from public, anon;
grant execute on function public.checkout() to authenticated;
grant execute on function public.finish_cooking(uuid, jsonb, jsonb, text) to authenticated;

-- ---------------------------------------------------------------- realtime
-- The app refreshes live when the chat writes something.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.pantry_items, public.shopping_items, public.recipes, public.meals, public.profiles;
  end if;
end $$;
