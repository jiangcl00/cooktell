-- 0011: authors hear what became of the recipes they shared: published, sent back, and how many families added them.
-- Re-runnable.

-- what the author was told last; null: nothing yet
alter table public.shared_recipes add column if not exists told_status text;
alter table public.shared_recipes add column if not exists told_at timestamptz;
alter table public.shared_recipes add column if not exists told_families int not null default 0;

-- a family's copy keeps where it came from in its note
create index if not exists recipes_shared_note_idx on public.recipes (note) where note like 'shared:%';

-- In how many families, the author's own aside, the recipe is right now.
create or replace function public.ct_shared_families(p_id uuid, p_author uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(distinct r.family_id)::int from public.recipes r
  where r.note like 'shared:%' and r.note = 'shared:' || p_id::text
    and not exists (select 1 from public.family_members m where m.family_id = r.family_id and m.user_id = p_author);
$$;
revoke all on function public.ct_shared_families(uuid, uuid) from public, anon, authenticated;

-- What became of my own. `told` is false while the author has not seen the decision. Only a number of families, never which.
create or replace function public.my_shared_recipes() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'recipe_id', recipe_id, 'byline', byline, 'content', content,
      'status', status, 'reason', reason, 'submitted_at', submitted_at,
      'families', public.ct_shared_families(id, author), 'told_families', told_families,
      'told', status = 'pending' or (told_status is not distinct from status and told_at >= submitted_at)) order by submitted_at desc), '[]'::jsonb)
  from public.shared_recipes where author = auth.uid();
$$;

-- The author has seen this much: [{"id", "status", "families"}]. A decision made since then is still news.
create or replace function public.shared_told(p_seen jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if jsonb_typeof(p_seen) is distinct from 'array' or jsonb_array_length(p_seen) > 200 then
    raise exception 'not a list' using errcode = '22023';
  end if;
  update public.shared_recipes s
    set told_status = s.status, told_at = now(), told_families = greatest(s.told_families, x.families)
    from jsonb_to_recordset(p_seen) as x(id uuid, status text, families int)
    where s.id = x.id and s.author = auth.uid() and s.status = x.status and x.families between 0 and 1000000;
end $$;
revoke all on function public.shared_told(jsonb) from public, anon;
grant execute on function public.shared_told(jsonb) to authenticated;

notify pgrst, 'reload schema';
