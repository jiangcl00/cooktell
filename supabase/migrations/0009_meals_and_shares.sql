-- 0009: a planned dish can say which meal it is for, and how much of it each person ate.
-- `shares` maps a person to a percentage of the dish; whoever is not in it shares the rest equally. A person is a
-- member's user id, 'p:3' for the third of the household when they have no account, or 'g:1' for the first guest. Null in either column: nothing was ever said.
-- Nothing already stored changes. Re-runnable.

alter table public.meal_plans add column if not exists meal text check (meal is null or meal in ('breakfast', 'lunch', 'dinner', 'snack'));
alter table public.meal_plans add column if not exists shares jsonb check (shares is null or (jsonb_typeof(shares) = 'object' and pg_column_size(shares) < 4000));

-- One person's share; null takes it back. On its own, so that two people filling in theirs do not undo each other.
create or replace function public.set_plan_share(p_plan uuid, p_who text, p_pct int)
returns setof public.meal_plans
language plpgsql security invoker set search_path = public as $$
begin
  if p_who is null or char_length(p_who) not between 1 and 40 or p_pct not between 0 and 100 then
    raise exception 'not a share' using errcode = '22023';
  end if;
  return query update public.meal_plans m
    set shares = case when p_pct is null then coalesce(m.shares, '{}'::jsonb) - p_who
                      else coalesce(m.shares, '{}'::jsonb) || jsonb_build_object(p_who, p_pct) end
    where m.id = p_plan
    returning m.*;
end $$;

revoke all on function public.set_plan_share(uuid, text, int) from public, anon;
grant execute on function public.set_plan_share(uuid, text, int) to authenticated;

notify pgrst, 'reload schema';
