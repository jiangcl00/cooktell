-- Cooktell 0002: offline write queue.
--
-- A phone that was offline (supermarket basement…) keeps its changes in a local queue and replays them when it is
-- back. Every queued change carries the op id it was created with. The quantity-changing RPCs record that id in
-- client_ops and skip an op they have already applied, so a change whose response got lost, or that is replayed by
-- two tabs, still lands exactly once. (Plain inserts/updates/deletes are idempotent by themselves: inserts use
-- client-generated ids with ON CONFLICT DO NOTHING.)
--
-- Run after 0001. Safe to re-run.

create table if not exists public.client_ops (
  op_id uuid primary key,
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists client_ops_family_created on public.client_ops (family_id, created_at);
alter table public.client_ops enable row level security;
-- no policies on purpose: rows are only written through ct_claim_op()
revoke all on public.client_ops from anon, authenticated;

-- true  → first time this op is seen (it is now recorded; rolled back with the caller if the caller fails)
-- false → already applied earlier
create or replace function public.ct_claim_op(p_op uuid, p_family uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_op is null then
    return true;
  end if;
  if not public.is_family_member(p_family) then
    raise exception 'not a member of this family' using errcode = '42501';
  end if;
  insert into public.client_ops (op_id, family_id, user_id) values (p_op, p_family, auth.uid())
    on conflict (op_id) do nothing;
  if not found then
    return false;
  end if;
  -- queued changes never wait for months: keep the table small
  delete from public.client_ops where family_id = p_family and created_at < now() - interval '90 days';
  return true;
end $$;

-- ---------------------------------------------------------------------------
-- The quantity RPCs from 0001, now with an op id (the old signatures are replaced)
-- ---------------------------------------------------------------------------

drop function if exists public.bump_inventory(uuid, numeric);
create or replace function public.bump_inventory(p_id uuid, p_delta numeric, p_op uuid)
returns public.inventory_items
language plpgsql security invoker set search_path = public as $$
declare
  v_row public.inventory_items;
begin
  select * into v_row from public.inventory_items where id = p_id;
  if v_row.id is null then
    return null; -- deleted meanwhile, or not visible to this user
  end if;
  if not public.ct_claim_op(p_op, v_row.family_id) then
    return v_row; -- replay of an op that already landed: report the current row
  end if;
  update public.inventory_items set quantity = greatest(quantity + p_delta, 0) where id = p_id returning * into v_row;
  return v_row;
end $$;

drop function if exists public.bump_shopping(uuid, numeric);
create or replace function public.bump_shopping(p_id uuid, p_delta numeric, p_op uuid)
returns public.shopping_items
language plpgsql security invoker set search_path = public as $$
declare
  v_row public.shopping_items;
begin
  select * into v_row from public.shopping_items where id = p_id;
  if v_row.id is null then
    return null;
  end if;
  if not public.ct_claim_op(p_op, v_row.family_id) then
    return v_row;
  end if;
  update public.shopping_items set quantity = greatest(coalesce(quantity, 0) + p_delta, 0) where id = p_id returning * into v_row;
  return v_row;
end $$;

-- Same contract as 0001 (see there); a replayed op returns the current state of the rows it touched.
drop function if exists public.intake_items(uuid, jsonb);
create or replace function public.intake_items(p_family uuid, p_ops jsonb, p_op uuid)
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
  if not public.ct_claim_op(p_op, p_family) then
    select coalesce(jsonb_agg(to_jsonb(i)), '[]'::jsonb) into v_rows
      from public.inventory_items i
      where i.family_id = p_family
        and i.id in (
          select nullif(o.v->>'inventory_id', '')::uuid from jsonb_array_elements(coalesce(p_ops, '[]'::jsonb)) as o(v)
          union
          select nullif(o.v->'item'->>'id', '')::uuid from jsonb_array_elements(coalesce(p_ops, '[]'::jsonb)) as o(v)
        );
    return jsonb_build_object('inventory', v_rows, 'deleted_shopping', '[]'::jsonb, 'duplicate', true);
  end if;

  for op in select value from jsonb_array_elements(coalesce(p_ops, '[]'::jsonb)) loop
    v_row := null;
    if coalesce(op->>'shopping_id', '') <> '' then
      v_shop := null;
      delete from public.shopping_items
        where id = (op->>'shopping_id')::uuid and family_id = p_family
        returning id into v_shop;
      if v_shop is null then
        continue; -- someone else already stocked it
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

drop function if exists public.cook_recipe(uuid, text, text, int, jsonb);
create or replace function public.cook_recipe(p_family uuid, p_recipe_id text, p_title text, p_servings int, p_deductions jsonb, p_op uuid)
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
  if not public.ct_claim_op(p_op, p_family) then
    select coalesce(jsonb_agg(to_jsonb(i)), '[]'::jsonb) into v_rows
      from public.inventory_items i
      where i.family_id = p_family
        and i.id in (select (o.v->>'inventory_id')::uuid from jsonb_array_elements(coalesce(p_deductions, '[]'::jsonb)) as o(v));
    return v_rows;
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

revoke all on function public.ct_claim_op(uuid, uuid) from public;
revoke all on function public.bump_inventory(uuid, numeric, uuid) from public;
revoke all on function public.bump_shopping(uuid, numeric, uuid) from public;
revoke all on function public.intake_items(uuid, jsonb, uuid) from public;
revoke all on function public.cook_recipe(uuid, text, text, int, jsonb, uuid) from public;
grant execute on function public.ct_claim_op(uuid, uuid) to authenticated;
grant execute on function public.bump_inventory(uuid, numeric, uuid) to authenticated;
grant execute on function public.bump_shopping(uuid, numeric, uuid) to authenticated;
grant execute on function public.intake_items(uuid, jsonb, uuid) to authenticated;
grant execute on function public.cook_recipe(uuid, text, text, int, jsonb, uuid) to authenticated;
