-- Cooktell schema: families share one inventory, shopping list and recipe book.
-- Run once in Supabase → SQL Editor (or `supabase db push`).
-- Every table is protected by row level security: you only see rows of families you belong to.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  invite_code text not null unique,
  settings jsonb not null default '{}'::jsonb,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid default auth.uid()
);

create table if not exists public.family_members (
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 40),
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (family_id, user_id)
);
create index if not exists family_members_user_idx on public.family_members(user_id);

create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  ingredient_key text,
  quantity numeric not null default 0 check (quantity >= 0),
  unit text not null default 'pcs',
  location text not null default 'fridge' check (location in ('fridge', 'freezer', 'pantry')),
  expires_on date,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid default auth.uid()
);
create index if not exists inventory_items_family_idx on public.inventory_items(family_id);

create table if not exists public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  ingredient_key text,
  quantity numeric check (quantity is null or quantity >= 0),
  unit text,
  checked boolean not null default false,
  checked_by uuid,
  source text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid default auth.uid()
);
create index if not exists shopping_items_family_idx on public.shopping_items(family_id);

create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  servings int not null default 2 check (servings between 1 and 50),
  minutes int,
  tags jsonb not null default '[]'::jsonb,
  ingredients jsonb not null default '[]'::jsonb,
  steps jsonb not null default '[]'::jsonb,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid default auth.uid()
);
create index if not exists recipes_family_idx on public.recipes(family_id);

create table if not exists public.cook_log (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  recipe_id text not null,
  recipe_title text not null,
  servings int not null default 2,
  cooked_by uuid default auth.uid(),
  cooked_at timestamptz not null default now()
);
create index if not exists cook_log_family_idx on public.cook_log(family_id, cooked_at desc);

-- ---------------------------------------------------------------------------
-- updated_at / updated_by bookkeeping (clients order realtime echoes by updated_at)
-- ---------------------------------------------------------------------------

create or replace function public.ct_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  return new;
end $$;

create or replace function public.ct_touch_shopping() returns trigger
language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  if new.checked and (tg_op = 'INSERT' or not old.checked) then
    new.checked_by := auth.uid();
  elsif not new.checked then
    new.checked_by := null;
  end if;
  return new;
end $$;

drop trigger if exists families_touch on public.families;
create trigger families_touch before insert or update on public.families
  for each row execute function public.ct_touch();
drop trigger if exists inventory_touch on public.inventory_items;
create trigger inventory_touch before insert or update on public.inventory_items
  for each row execute function public.ct_touch();
drop trigger if exists recipes_touch on public.recipes;
create trigger recipes_touch before insert or update on public.recipes
  for each row execute function public.ct_touch();
drop trigger if exists shopping_touch on public.shopping_items;
create trigger shopping_touch before insert or update on public.shopping_items
  for each row execute function public.ct_touch_shopping();

-- ---------------------------------------------------------------------------
-- Membership helper + row level security
-- ---------------------------------------------------------------------------

create or replace function public.is_family_member(fid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.family_members where family_id = fid and user_id = auth.uid());
$$;

alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.inventory_items enable row level security;
alter table public.shopping_items enable row level security;
alter table public.recipes enable row level security;
alter table public.cook_log enable row level security;

drop policy if exists families_select on public.families;
create policy families_select on public.families for select to authenticated using (public.is_family_member(id));
drop policy if exists families_update on public.families;
create policy families_update on public.families for update to authenticated
  using (public.is_family_member(id)) with check (public.is_family_member(id));

drop policy if exists members_select on public.family_members;
create policy members_select on public.family_members for select to authenticated using (public.is_family_member(family_id));
drop policy if exists members_update_self on public.family_members;
create policy members_update_self on public.family_members for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists members_leave on public.family_members;
create policy members_leave on public.family_members for delete to authenticated using (user_id = auth.uid());

drop policy if exists inventory_all on public.inventory_items;
create policy inventory_all on public.inventory_items for all to authenticated
  using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
drop policy if exists shopping_all on public.shopping_items;
create policy shopping_all on public.shopping_items for all to authenticated
  using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
drop policy if exists recipes_all on public.recipes;
create policy recipes_all on public.recipes for all to authenticated
  using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
drop policy if exists cook_log_select on public.cook_log;
create policy cook_log_select on public.cook_log for select to authenticated using (public.is_family_member(family_id));
drop policy if exists cook_log_insert on public.cook_log;
create policy cook_log_insert on public.cook_log for insert to authenticated with check (public.is_family_member(family_id));

-- ---------------------------------------------------------------------------
-- Family lifecycle RPCs
-- ---------------------------------------------------------------------------

create or replace function public.ct_new_invite_code() returns text
language plpgsql volatile as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- no 0/O/1/I
  code text;
begin
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.families where invite_code = code);
  end loop;
  return code;
end $$;

create or replace function public.create_family(p_name text, p_display_name text default '')
returns public.families
language plpgsql security definer set search_path = public as $$
declare
  fam public.families;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  insert into public.families (name, invite_code, settings)
    values (coalesce(nullif(trim(p_name), ''), '我家'), public.ct_new_invite_code(), '{"assumeStaples": true}'::jsonb)
    returning * into fam;
  insert into public.family_members (family_id, user_id, display_name, role)
    values (fam.id, auth.uid(), coalesce(p_display_name, ''), 'owner');
  return fam;
end $$;

create or replace function public.join_family(p_code text, p_display_name text default '')
returns public.families
language plpgsql security definer set search_path = public as $$
declare
  fam public.families;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  select * into fam from public.families where invite_code = upper(trim(p_code));
  if fam.id is null then
    raise exception 'invalid invite code' using errcode = 'P0002';
  end if;
  insert into public.family_members (family_id, user_id, display_name, role)
    values (fam.id, auth.uid(), coalesce(p_display_name, ''), 'member')
    on conflict (family_id, user_id) do update
      set display_name = case when excluded.display_name <> '' then excluded.display_name else family_members.display_name end;
  return fam;
end $$;

create or replace function public.rotate_invite_code(p_family uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare
  code text;
begin
  if not public.is_family_member(p_family) then
    raise exception 'not a member of this family' using errcode = '42501';
  end if;
  code := public.ct_new_invite_code();
  update public.families set invite_code = code where id = p_family;
  return code;
end $$;

-- ---------------------------------------------------------------------------
-- Atomic quantity changes (two phones tapping at once add up instead of overwriting)
-- ---------------------------------------------------------------------------

create or replace function public.bump_inventory(p_id uuid, p_delta numeric)
returns public.inventory_items
language sql security invoker set search_path = public as $$
  update public.inventory_items set quantity = greatest(quantity + p_delta, 0) where id = p_id returning *;
$$;

create or replace function public.bump_shopping(p_id uuid, p_delta numeric)
returns public.shopping_items
language sql security invoker set search_path = public as $$
  update public.shopping_items set quantity = greatest(coalesce(quantity, 0) + p_delta, 0) where id = p_id returning *;
$$;

-- Items entering the inventory (bought from the shopping list, or added by hand).
-- p_ops: [{shopping_id?, inventory_id?, add, expires_on?, item: {id, name, ingredient_key, quantity, unit, location, expires_on}}]
-- A shopping row is deleted in the same transaction; if it was already gone (someone else stocked it), the op is skipped.
create or replace function public.intake_items(p_family uuid, p_ops jsonb)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  op jsonb;
  v_shop uuid;
  v_row public.inventory_items;
  v_rows jsonb := '[]'::jsonb;
  v_deleted jsonb := '[]'::jsonb;
begin
  if not public.is_family_member(p_family) then
    raise exception 'not a member of this family' using errcode = '42501';
  end if;
  for op in select value from jsonb_array_elements(coalesce(p_ops, '[]'::jsonb)) loop
    v_row := null;
    if coalesce(op->>'shopping_id', '') <> '' then
      v_shop := null;
      delete from public.shopping_items
        where id = (op->>'shopping_id')::uuid and family_id = p_family
        returning id into v_shop;
      if v_shop is null then
        continue;
      end if;
      v_deleted := v_deleted || to_jsonb(v_shop);
    end if;

    if coalesce(op->>'inventory_id', '') <> '' then
      update public.inventory_items i
        set quantity = i.quantity + coalesce((op->>'add')::numeric, 0),
            expires_on = case when i.quantity <= 0 and op ? 'expires_on'
                              then nullif(op->>'expires_on', '')::date else i.expires_on end
        where i.id = (op->>'inventory_id')::uuid and i.family_id = p_family
        returning i.* into v_row;
    end if;

    if v_row.id is null and op ? 'item' then
      insert into public.inventory_items as i (id, family_id, name, ingredient_key, quantity, unit, location, expires_on)
        values (
          coalesce(nullif(op->'item'->>'id', '')::uuid, gen_random_uuid()),
          p_family,
          op->'item'->>'name',
          nullif(op->'item'->>'ingredient_key', ''),
          coalesce((op->'item'->>'quantity')::numeric, 0),
          coalesce(nullif(op->'item'->>'unit', ''), 'pcs'),
          coalesce(nullif(op->'item'->>'location', ''), 'fridge'),
          nullif(op->'item'->>'expires_on', '')::date
        )
        on conflict (id) do update set quantity = i.quantity + excluded.quantity
        returning i.* into v_row;
    end if;

    if v_row.id is not null then
      v_rows := v_rows || to_jsonb(v_row);
    end if;
  end loop;
  return jsonb_build_object('inventory', v_rows, 'deleted_shopping', v_deleted);
end $$;

-- "做完了": deduct ingredients and log the meal.
-- p_deductions: [{inventory_id, amount}] amounts in each item's own unit.
create or replace function public.cook_recipe(p_family uuid, p_recipe_id text, p_title text, p_servings int, p_deductions jsonb)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  d jsonb;
  v_row public.inventory_items;
  v_rows jsonb := '[]'::jsonb;
begin
  if not public.is_family_member(p_family) then
    raise exception 'not a member of this family' using errcode = '42501';
  end if;
  for d in select value from jsonb_array_elements(coalesce(p_deductions, '[]'::jsonb)) loop
    v_row := null;
    update public.inventory_items i
      set quantity = greatest(i.quantity - coalesce((d->>'amount')::numeric, 0), 0)
      where i.id = (d->>'inventory_id')::uuid and i.family_id = p_family
      returning i.* into v_row;
    if v_row.id is not null then
      v_rows := v_rows || to_jsonb(v_row);
    end if;
  end loop;
  insert into public.cook_log (family_id, recipe_id, recipe_title, servings)
    values (p_family, p_recipe_id, p_title, coalesce(p_servings, 2));
  return v_rows;
end $$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

grant usage on schema public to authenticated;
grant select, update on public.families to authenticated;
grant select, update, delete on public.family_members to authenticated;
grant select, insert, update, delete on public.inventory_items, public.shopping_items, public.recipes to authenticated;
grant select, insert on public.cook_log to authenticated;

revoke all on function public.ct_new_invite_code() from public;
revoke all on function public.create_family(text, text) from public;
revoke all on function public.join_family(text, text) from public;
revoke all on function public.rotate_invite_code(uuid) from public;
revoke all on function public.bump_inventory(uuid, numeric) from public;
revoke all on function public.bump_shopping(uuid, numeric) from public;
revoke all on function public.intake_items(uuid, jsonb) from public;
revoke all on function public.cook_recipe(uuid, text, text, int, jsonb) from public;
grant execute on function public.is_family_member(uuid) to authenticated;
grant execute on function public.create_family(text, text) to authenticated;
grant execute on function public.join_family(text, text) to authenticated;
grant execute on function public.rotate_invite_code(uuid) to authenticated;
grant execute on function public.bump_inventory(uuid, numeric) to authenticated;
grant execute on function public.bump_shopping(uuid, numeric) to authenticated;
grant execute on function public.intake_items(uuid, jsonb) to authenticated;
grant execute on function public.cook_recipe(uuid, text, text, int, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: stream row changes of these tables to subscribed clients (RLS still applies)
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['families', 'family_members', 'inventory_items', 'shopping_items', 'recipes'] loop
      if not exists (
        select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
