-- 0010: recipes people offer for Explore, and the admins who decide about them. Re-runnable.
--
-- A submission is a copy of the recipe as its author saw it in the preview. It reaches others only after an admin
-- published it. Nobody reads the tables directly: the functions below leave out who wrote a recipe.
-- Admins are added by hand in the SQL editor; no function can do it.

create table if not exists public.app_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
revoke all on public.app_admins from anon, authenticated;

create table if not exists public.shared_recipes (
  id uuid primary key,
  -- the family's recipe it was copied from (which may be gone by now)
  recipe_id uuid not null,
  author uuid not null references auth.users(id) on delete cascade,
  byline text check (char_length(byline) between 1 and 30), -- null: anonymous
  content jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'published', 'returned')),
  reason text check (char_length(reason) between 1 and 300),
  -- goes up with every change: a decision only counts for the version that was looked at
  version int not null default 1,
  created_at timestamptz not null default now(),
  submitted_at timestamptz not null default now(),
  published_at timestamptz,
  unique (author, recipe_id)
);
create index if not exists shared_recipes_status_idx on public.shared_recipes (status, submitted_at);
create index if not exists shared_recipes_recipe_idx on public.shared_recipes (recipe_id);
alter table public.shared_recipes enable row level security;
revoke all on public.shared_recipes from anon, authenticated;

create table if not exists public.shared_reports (
  shared_id uuid not null references public.shared_recipes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 300),
  created_at timestamptz not null default now(),
  primary key (shared_id, user_id)
);
alter table public.shared_reports enable row level security;
revoke all on public.shared_reports from anon, authenticated;

-- Only what a recipe consists of, within reason; anything else in the JSON is dropped.
create or replace function public.ct_shared_content(p jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  lines jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' or pg_column_size(p) > 40000
    or jsonb_typeof(p->'title') is distinct from 'string' or char_length(btrim(p->>'title')) not between 1 and 80
    or jsonb_typeof(p->'servings') is distinct from 'number'
    or coalesce(jsonb_typeof(p->'minutes'), 'null') not in ('number', 'null')
    or jsonb_typeof(p->'tags') is distinct from 'array'
    or jsonb_typeof(p->'ingredients') is distinct from 'array'
    or jsonb_typeof(p->'steps') is distinct from 'array' then
    raise exception 'not a recipe' using errcode = '22023';
  end if;
  if (p->>'servings')::numeric not between 1 and 50 or (p->>'minutes')::numeric not between 1 and 10000
    or jsonb_array_length(p->'tags') > 30
    or jsonb_array_length(p->'ingredients') not between 1 and 60
    or jsonb_array_length(p->'steps') not between 1 and 60
    or exists (select 1 from jsonb_array_elements(p->'tags') x where jsonb_typeof(x) <> 'string' or char_length(x #>> '{}') > 60)
    or exists (select 1 from jsonb_array_elements(p->'steps') x where jsonb_typeof(x) <> 'string' or char_length(x #>> '{}') not between 1 and 2000)
    or exists (select 1 from jsonb_array_elements(p->'ingredients') x where jsonb_typeof(x) <> 'object'
      or jsonb_typeof(x->'name') is distinct from 'string' or char_length(x->>'name') not between 1 and 80
      or coalesce(jsonb_typeof(x->'key'), 'null') not in ('string', 'null') or char_length(x->>'key') > 60
      or jsonb_typeof(x->'unit') is distinct from 'string' or char_length(x->>'unit') > 20
      or coalesce(jsonb_typeof(x->'qty'), 'null') not in ('number', 'null')) then
    raise exception 'not a recipe' using errcode = '22023';
  end if;
  select jsonb_agg(jsonb_build_object('key', x->'key', 'name', x->'name', 'qty', x->'qty', 'unit', x->'unit')
      || case when x->'optional' = 'true'::jsonb then '{"optional": true}'::jsonb else '{}'::jsonb end order by n)
    into lines from jsonb_array_elements(p->'ingredients') with ordinality t(x, n);
  return jsonb_build_object('title', btrim(p->>'title'), 'servings', round((p->>'servings')::numeric), 'minutes', p->'minutes',
    'tags', p->'tags', 'ingredients', lines, 'steps', p->'steps');
end $$;

create or replace function public.is_app_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_admins where user_id = auth.uid());
$$;

create or replace function public.ct_check_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_app_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
end $$;

-- Offer a recipe, or offer it again after changing it: it waits for an admin either way.
create or replace function public.share_recipe(p_id uuid, p_recipe uuid, p_byline text, p_content jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  body jsonb := public.ct_shared_content(p_content);
  who text := nullif(btrim(coalesce(p_byline, '')), '');
begin
  if auth.uid() is null or not exists (
    select 1 from public.recipes r where r.id = p_recipe and public.is_family_member(r.family_id)
  ) then
    raise exception 'not your recipe' using errcode = '42501';
  end if;
  -- one after the other, or two members could both offer it, and the limit could be passed
  perform pg_advisory_xact_lock(hashtextextended('share:' || p_recipe::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('share:' || auth.uid()::text, 0));
  if exists (select 1 from public.shared_recipes where recipe_id = p_recipe and author <> auth.uid() and status <> 'returned') then
    raise exception 'already shared by the family' using errcode = '23505';
  end if;
  if (select count(*) from public.shared_recipes where author = auth.uid() and status = 'pending' and recipe_id <> p_recipe) >= 20 then
    raise exception 'too many waiting' using errcode = '54000';
  end if;
  insert into public.shared_recipes as s (id, recipe_id, author, byline, content)
    values (p_id, p_recipe, auth.uid(), who, body)
    on conflict (author, recipe_id) do update
      set byline = excluded.byline, content = excluded.content, status = 'pending', reason = null,
          version = s.version + 1, submitted_at = now();
end $$;

-- Taking it back deletes it, waiting or published. Copies families made of it are theirs and stay.
create or replace function public.unshare_recipe(p_id uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.shared_recipes where id = p_id and author = auth.uid();
$$;

-- What became of my own.
create or replace function public.my_shared_recipes() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'recipe_id', recipe_id, 'byline', byline, 'content', content,
      'status', status, 'reason', reason, 'submitted_at', submitted_at) order by submitted_at desc), '[]'::jsonb)
  from public.shared_recipes where author = auth.uid();
$$;

-- What everybody sees. `recipe_id` only says which of the reader's own family's recipes it is, and is null otherwise.
create or replace function public.explore_recipes() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'byline', s.byline, 'content', s.content,
      'recipe_id', (select r.id from public.recipes r where r.id = s.recipe_id and public.is_family_member(r.family_id)))
      order by s.published_at desc), '[]'::jsonb)
  from (select * from public.shared_recipes where status = 'published' order by published_at desc limit 500) s;
$$;

create or replace function public.report_recipe(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (select 1 from public.family_members where user_id = auth.uid()) then
    raise exception 'join a family first' using errcode = '42501';
  end if;
  if (select count(*) from public.shared_reports where user_id = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too many reports today' using errcode = '54000';
  end if;
  insert into public.shared_reports (shared_id, user_id, reason)
    select id, auth.uid(), btrim(p_reason) from public.shared_recipes where id = p_id and status = 'published'
    on conflict (shared_id, user_id) do update set reason = excluded.reason, created_at = now();
end $$;

-- How much there is to do; null for everybody who is not an admin.
create or replace function public.admin_waiting() returns int
language sql stable security definer set search_path = public as $$
  select case when public.is_app_admin() then
    (select count(*)::int from public.shared_recipes s
      where s.status = 'pending' or (s.status = 'published' and exists (select 1 from public.shared_reports r where r.shared_id = s.id)))
  end;
$$;

create or replace function public.admin_shared_recipes() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.ct_check_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'byline', s.byline, 'content', s.content, 'status', s.status,
      'version', s.version, 'submitted_at', s.submitted_at,
      'reports', (select coalesce(jsonb_agg(r.reason order by r.created_at), '[]'::jsonb) from public.shared_reports r where r.shared_id = s.id))
      order by s.submitted_at), '[]'::jsonb)
    from public.shared_recipes s where s.status in ('pending', 'published'));
end $$;

-- Publish (as it is, or with corrections in p_content) or send back with a reason. False: it changed, or was taken
-- back, or another admin was first; nothing happened, and it has to be looked at again.
create or replace function public.review_recipe(p_id uuid, p_version int, p_publish boolean, p_reason text default null, p_content jsonb default null)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  why text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  perform public.ct_check_admin();
  if p_publish is null or (not p_publish and why is null) then
    raise exception 'say why' using errcode = '22023';
  end if;
  update public.shared_recipes
    set status = case when p_publish then 'published' else 'returned' end,
        reason = why,
        content = case when p_content is null then content else public.ct_shared_content(p_content) end,
        published_at = case when p_publish then coalesce(published_at, now()) end,
        version = version + 1
    where id = p_id and version = p_version and status in ('pending', 'published');
  if not found then
    return false;
  end if;
  delete from public.shared_reports where shared_id = p_id; -- dealt with
  return true;
end $$;

do $$
declare
  f text;
begin
  foreach f in array array['ct_shared_content(jsonb)', 'ct_check_admin()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['is_app_admin()', 'share_recipe(uuid, uuid, text, jsonb)', 'unshare_recipe(uuid)', 'my_shared_recipes()',
    'explore_recipes()', 'report_recipe(uuid, text)', 'admin_waiting()', 'admin_shared_recipes()',
    'review_recipe(uuid, int, boolean, text, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
