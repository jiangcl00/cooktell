-- 0012: what goes wrong on people's phones reaches the admins, and everybody can delete their own account.
-- Re-runnable. Run after 0011.

-- ---- errors -----------------------------------------------------------------------------------------------------

-- One row per thing that went wrong on one device (`times`: it happened more than once before it could be sent).
-- The app takes e-mail addresses, codes and names out before it sends anything.
create table if not exists public.app_errors (
  id uuid primary key,
  -- the same place and the same words, whatever the numbers in them: one problem
  fingerprint text not null,
  place text not null check (char_length(place) between 1 and 80),
  level text not null check (level in ('crash', 'error', 'network')),
  message text not null check (char_length(message) <= 500),
  stack text check (char_length(stack) <= 3000),
  context jsonb not null default '{}'::jsonb check (pg_column_size(context) < 2000),
  times int not null default 1 check (times between 1 and 100000),
  -- only to tell one person's trouble from everybody's; gone with the account
  user_id uuid references auth.users(id) on delete set null,
  happened_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists app_errors_problem_idx on public.app_errors (fingerprint, created_at desc);
create index if not exists app_errors_created_idx on public.app_errors (created_at);
create index if not exists app_errors_user_idx on public.app_errors (user_id, created_at) where user_id is not null;
alter table public.app_errors enable row level security;
revoke all on public.app_errors from anon, authenticated;

-- a problem somebody has dealt with, up to the report they had seen; a later one brings it back
create table if not exists public.app_errors_handled (
  fingerprint text primary key,
  handled_at timestamptz not null
);
alter table public.app_errors_handled enable row level security;
revoke all on public.app_errors_handled from anon, authenticated;

-- Also for people who are not signed in: signing in is one of the things that go wrong. The ids are made on the
-- device, so a batch that is sent twice lands once. What makes no sense is skipped, and nothing is ever refused: the
-- app could do nothing about it. The limits keep a stranger from filling the database.
create or replace function public.report_errors(p_items jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  x jsonb;
  room int;
begin
  if jsonb_typeof(p_items) is distinct from 'array' then
    return;
  end if;
  delete from public.app_errors where created_at < now() - interval '90 days';
  if auth.uid() is null then
    select 500 - count(*) into room from public.app_errors where user_id is null and created_at > now() - interval '1 day';
  else
    select 200 - count(*) into room from public.app_errors where user_id = auth.uid() and created_at > now() - interval '1 day';
  end if;
  for x in select value from jsonb_array_elements(p_items) limit least(greatest(room, 0), 50) loop
    begin
      insert into public.app_errors (id, fingerprint, place, level, message, stack, context, times, user_id, happened_at)
        values (
          (x->>'id')::uuid,
          md5((x->>'place') || E'\n' || regexp_replace(coalesce(x->>'message', ''), '[0-9]+', '#', 'g')),
          x->>'place',
          x->>'level',
          left(coalesce(x->>'message', ''), 500),
          left(x->>'stack', 3000),
          case when jsonb_typeof(x->'context') = 'object' then x->'context' else '{}'::jsonb end,
          least(greatest(coalesce((x->>'times')::int, 1), 1), 100000),
          auth.uid(),
          -- the clock of a phone may be wrong
          least(greatest(coalesce((x->>'at')::timestamptz, now()), now() - interval '30 days'), now())
        )
        on conflict (id) do nothing;
    exception when data_exception or integrity_constraint_violation then
      null;
    end;
  end loop;
end $$;

-- Every problem of the last 90 days with its latest report. `people`: signed-in ones only.
create or replace function public.ct_error_problems() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(p) order by p.open desc, p.last_at desc), '[]'::jsonb) from (
    select g.fingerprint, l.place, l.level, l.message, l.stack, l.context, g.times, g.people, g.first_at, g.last_at,
      g.last_received, h.handled_at, h.handled_at is null or g.last_received > h.handled_at as open
    from (
      select fingerprint, sum(times)::int times, count(distinct user_id)::int people, min(happened_at) first_at,
        max(happened_at) last_at, max(created_at) last_received
      from public.app_errors group by fingerprint
    ) g
    cross join lateral (
      select * from public.app_errors e where e.fingerprint = g.fingerprint order by e.created_at desc, e.id limit 1
    ) l
    left join public.app_errors_handled h on h.fingerprint = g.fingerprint
    order by open desc, g.last_at desc
    limit 200
  ) p;
$$;

create or replace function public.ct_error_handled(p_fingerprint text, p_seen timestamptz) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.app_errors where fingerprint = p_fingerprint) then
    return false;
  end if;
  if p_seen is null then
    delete from public.app_errors_handled where fingerprint = p_fingerprint;
  else
    insert into public.app_errors_handled (fingerprint, handled_at) values (p_fingerprint, p_seen)
      on conflict (fingerprint) do update set handled_at = excluded.handled_at;
  end if;
  return true;
end $$;

-- for the admins, in the app. `p_seen`: last_received of what they looked at; null takes it back
create or replace function public.admin_errors() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.ct_check_admin();
  return public.ct_error_problems();
end $$;

create or replace function public.admin_error_handled(p_fingerprint text, p_seen timestamptz) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform public.ct_check_admin();
  return public.ct_error_handled(p_fingerprint, p_seen);
end $$;

-- How many problems are open; null for everybody who is not an admin. Bad connections are not counted.
create or replace function public.admin_errors_open() returns int
language sql stable security definer set search_path = public as $$
  select case when public.is_app_admin() then (
    select count(*)::int from (
      select e.fingerprint from public.app_errors e
        left join public.app_errors_handled h on h.fingerprint = e.fingerprint
        where e.level <> 'network' and (h.handled_at is null or e.created_at > h.handled_at)
        group by e.fingerprint
    ) o
  ) end;
$$;

-- for the review script, with the token it reads the feedback with
create or replace function public.error_inbox(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.ct_check_reader(p_token);
  return public.ct_error_problems();
end $$;

create or replace function public.error_answer(p_token text, p_fingerprint text, p_seen timestamptz) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform public.ct_check_reader(p_token);
  return public.ct_error_handled(p_fingerprint, p_seen);
end $$;

-- ---- accounts ---------------------------------------------------------------------------------------------------

-- Deletes whoever is signed in, for good: the account with its e-mail address, the families nobody else is in with all
-- that is in them, feedback with its pictures, and recipes offered for Explore. What a family shares with others stays
-- with them; the next member becomes its owner (0008).
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  mine uuid[];
begin
  if me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  -- two members deleting at the same moment must not both believe that the other one stays
  select array_agg(id) into mine from (
    select f.id from public.families f
      where exists (select 1 from public.family_members m where m.family_id = f.id and m.user_id = me)
      order by f.id for update
  ) x;
  delete from public.families f
    where f.id = any (mine) and not exists (select 1 from public.family_members m where m.family_id = f.id and m.user_id <> me);
  update public.families f set settings = f.settings #- array['personal', me::text]
    where f.id = any (mine) and f.settings->'personal' ? me::text;
  delete from public.family_members where user_id = me;
  delete from public.client_ops where user_id = me;
  delete from auth.users where id = me;
end $$;

do $$
declare
  f text;
begin
  foreach f in array array['ct_error_problems()', 'ct_error_handled(text, timestamptz)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['admin_errors()', 'admin_error_handled(text, timestamptz)', 'admin_errors_open()', 'delete_my_account()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['report_errors(jsonb)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
  foreach f in array array['error_inbox(text)', 'error_answer(text, text, timestamptz)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
