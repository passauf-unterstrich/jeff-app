-- Database behaviour tests. Each block raises on failure.
insert into auth.users values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, false), set_config('role', 'authenticated', false) $$;
create function pg_temp.check(ok boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then raise exception 'FAILED: %', msg; end if; end $$;

-- profile is created with the user
select pg_temp.check((select count(*) = 2 from public.profiles), 'profiles created by trigger');

-- user A: pantry + shopping
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.pantry_items (name, tracking, quantity, unit, location) values ('Eier', 'exact', 2, 'Stück', 'fridge');
insert into public.pantry_items (name, tracking, level) values ('Olivenöl', 'basic', 'out');
insert into public.shopping_items (name, amount, category, checked, stock_tracking, stock_quantity, stock_unit, stock_location)
  values ('eier ', '6er', 'chilled', true, 'exact', 6, 'Stück', 'fridge'),
         ('Bananen', '3', 'produce', true, 'exact', 3, 'Stück', 'counter'),
         ('Olivenöl', '1 Flasche', 'bakery_dry', true, 'basic', null, '', 'pantry'),
         ('Küchenpapier', '1', 'household', true, null, null, '', 'pantry'),
         ('Ingwer', '1 Stück', 'produce', false, 'exact', 1, 'Stück', 'fridge');

-- check constraint: exact needs quantity
do $$ begin
  insert into public.pantry_items (name, tracking) values ('Kaputt', 'exact');
  raise exception 'FAILED: exact without quantity accepted';
exception when check_violation then null; end $$;

-- user B sees nothing of A and cannot touch it
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) = 0 from public.pantry_items), 'RLS hides pantry of other user');
select pg_temp.check((select count(*) = 0 from public.shopping_items), 'RLS hides shopping of other user');
update public.pantry_items set quantity = 99;
select pg_temp.check((select jsonb_array_length(public.checkout()) = 0), 'B checkout does not touch A');
do $$ begin
  insert into public.pantry_items (user_id, name, tracking, level)
    values ('00000000-0000-0000-0000-00000000000a', 'Fremd', 'basic', 'ok');
  raise exception 'FAILED: inserted row for other user';
exception when insufficient_privilege then null; end $$;

-- B cannot link a shopping item to A's pantry row (composite FK)
do $$ declare a_item uuid; begin
  reset role; select id into a_item from public.pantry_items where name = 'Eier';
  perform set_config('role', 'authenticated', false);
  insert into public.shopping_items (name, pantry_item_id) values ('x', a_item);
  raise exception 'FAILED: cross-user link accepted';
exception when foreign_key_violation then null; end $$;

-- A checks out: ticked items move, unticked stays, double tap is a no-op
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select jsonb_array_length(public.checkout()) = 4), 'four items bought');
select pg_temp.check((select quantity = 8 from public.pantry_items where name = 'Eier'), 'eggs added (2+6), matched case-insensitively');
select pg_temp.check((select quantity = 3 and location = 'counter' from public.pantry_items where name = 'Bananen'), 'bananas created');
select pg_temp.check((select level = 'ok' and quantity is null from public.pantry_items where name = 'Olivenöl'), 'oil back to ok');
select pg_temp.check((select count(*) = 0 from public.pantry_items where name = 'Küchenpapier'), 'household item not in pantry');
select pg_temp.check((select count(*) = 1 from public.shopping_items), 'unbought item stays on list');
select pg_temp.check((select jsonb_array_length(public.checkout()) = 0), 'second checkout is a no-op');
select pg_temp.check((select quantity = 8 from public.pantry_items where name = 'Eier'), 'no double booking');

-- recipes: one active at a time, new one retires the old
insert into public.recipes (title, content) values ('Rezept 1', '{}');
insert into public.recipes (title, content) values ('Rezept 2', '{}');
select pg_temp.check((select status = 'discarded' from public.recipes where title = 'Rezept 1'), 'old recipe discarded');
select pg_temp.check((select status = 'active' from public.recipes where title = 'Rezept 2'), 'new recipe active');

-- finish cooking with reviewed usages and leftovers
do $$ declare r uuid; eggs uuid; m1 uuid; m2 uuid; begin
  select id into r from public.recipes where title = 'Rezept 2';
  select id into eggs from public.pantry_items where name = 'Eier';
  m1 := public.finish_cooking(r, jsonb_build_array(jsonb_build_object('pantry_item_id', eggs, 'quantity', 3)),
        '[{"name":"Rösti","quantity":1,"unit":"Portion","location":"fridge"}]', 'dinner');
  m2 := public.finish_cooking(r, jsonb_build_array(jsonb_build_object('pantry_item_id', eggs, 'quantity', 3)), '[]', 'dinner');
  perform pg_temp.check(m1 = m2, 'finish is idempotent');
  perform pg_temp.check((select quantity = 5 from public.pantry_items where id = eggs), 'eggs deducted once');
  perform pg_temp.check((select is_leftover from public.pantry_items where name = 'Rösti'), 'leftover stored');
  perform pg_temp.check((select status = 'cooked' from public.recipes where id = r), 'recipe cooked');
  perform pg_temp.check((select count(*) = 1 from public.meals), 'meal logged');
end $$;

-- deduction never goes negative; leftovers vanish at zero
insert into public.recipes (title, content) values ('Rezept 3', '{}');
do $$ declare r uuid; eggs uuid; roesti uuid; begin
  select id into r from public.recipes where title = 'Rezept 3';
  select id into eggs from public.pantry_items where name = 'Eier';
  select id into roesti from public.pantry_items where name = 'Rösti';
  perform public.finish_cooking(r, jsonb_build_array(
    jsonb_build_object('pantry_item_id', eggs, 'quantity', 50),
    jsonb_build_object('pantry_item_id', roesti, 'quantity', 1)));
  perform pg_temp.check((select quantity = 0 and level = 'out' from public.pantry_items where id = eggs), 'clamped at zero');
  perform pg_temp.check((select count(*) = 0 from public.pantry_items where id = roesti), 'eaten leftover removed');
end $$;

-- anon has no access at all
reset role;
set role anon;
do $$ begin
  perform 1 from public.pantry_items;
  raise exception 'FAILED: anon can read';
exception when insufficient_privilege then null; end $$;
reset role;
