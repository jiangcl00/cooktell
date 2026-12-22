-- Cooktell 0003: meal plan ("本周菜单") and cooking history in the app.
--
--  - meal_plans: which dish the family intends to cook on which day. Shared and synced like the shopping list.
--  - cook_recipe now records the meal under a client-chosen id (the op id) and returns that log row, so the app can
--    show "last cooked" straight away and a replay never logs a meal twice.
--
-- Run after 0002. Safe to re-run.

create table if not exists public.meal_plans (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  day date not null,
  recipe_id text not null check (char_length(recipe_id) between 1 and 80),
  servings int not null default 2 check (servings between 1 and 50),
  done boolean not null default false,
  note text check (note is null or char_length(note) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid default auth.uid()
);
create index if not exists meal_plans_family_day on public.meal_plans (family_id, day);

drop trigger if exists meal_plans_touch on public.meal_plans;
create trigger meal_plans_touch before insert or update on public.meal_plans
  for each row execute function public.ct_touch();

alter table public.meal_plans enable row level security;
drop policy if exists meal_plans_all on public.meal_plans;
create policy meal_plans_all on public.meal_plans for all to authenticated
  using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
grant select, insert, update, delete on public.meal_plans to authenticated;

-- "做完了": deduct ingredients and log the meal (same arguments as 0002).
-- The log row gets p_op as its id. Returns {inventory: [rows], log: row}.
create or replace function public.cook_recipe(p_family uuid, p_recipe_id text, p_title text, p_servings int, p_deductions jsonb, p_op uuid)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  d jsonb;
  v_row public.inventory_items;
  v_rows jsonb := '[]'::jsonb;
  v_log public.cook_log;
begin
  if not public.is_family_member(p_family) then
    raise exception 'not a member of this family' using errcode = '42501';
  end if;
  if not public.ct_claim_op(p_op, p_family) then
    select coalesce(jsonb_agg(to_jsonb(i)), '[]'::jsonb) into v_rows
      from public.inventory_items i
      where i.family_id = p_family
        and i.id in (select (o.v->>'inventory_id')::uuid from jsonb_array_elements(coalesce(p_deductions, '[]'::jsonb)) as o(v));
    select * into v_log from public.cook_log where id = p_op and family_id = p_family;
    return jsonb_build_object('inventory', v_rows, 'log', to_jsonb(v_log), 'duplicate', true);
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
  insert into public.cook_log (id, family_id, recipe_id, recipe_title, servings)
    values (coalesce(p_op, gen_random_uuid()), p_family, p_recipe_id, p_title, coalesce(p_servings, 2))
    returning * into v_log;
  return jsonb_build_object('inventory', v_rows, 'log', to_jsonb(v_log));
end $$;

revoke all on function public.cook_recipe(uuid, text, text, int, jsonb, uuid) from public;
grant execute on function public.cook_recipe(uuid, text, text, int, jsonb, uuid) to authenticated;

-- Realtime for the new table and the cooking history
do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['meal_plans', 'cook_log'] loop
      if not exists (
        select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
