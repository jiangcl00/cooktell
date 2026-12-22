-- Cooktell 0005: feedback from inside the app.
--
-- Signed-in family members send feedback through send_feedback() and can read back only their own, with its
-- status and the reply. The review script (scripts/feedback.mjs) reads the inbox with a separate token that can do
-- nothing else: only the token's SHA-256 is stored here, and it is added by hand (never committed).
--
-- Run after 0004. Safe to re-run, followed by 0006.

create table if not exists public.feedback (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('bug', 'idea', 'other')),
  body text not null check (char_length(body) between 1 and 2000),
  context jsonb not null default '{}'::jsonb check (pg_column_size(context) < 2000),
  status text not null default 'new' check (status in ('new', 'planned', 'done', 'declined')),
  reply text check (char_length(reply) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists feedback_user_idx on public.feedback (user_id, created_at desc);
create index if not exists feedback_status_idx on public.feedback (status, created_at);

alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;
grant select on public.feedback to authenticated;
drop policy if exists feedback_select_own on public.feedback;
create policy feedback_select_own on public.feedback for select to authenticated using (user_id = auth.uid());

-- token hashes of the review script; nobody can reach this table through the API
create table if not exists public.feedback_readers (
  token_sha256 text primary key,
  created_at timestamptz not null default now()
);
alter table public.feedback_readers enable row level security;
revoke all on public.feedback_readers from anon, authenticated;

-- The id is made on the device, so a queued message that is sent twice lands once.
create or replace function public.send_feedback(p_id uuid, p_kind text, p_body text, p_context jsonb default '{}'::jsonb)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (select 1 from public.family_members where user_id = auth.uid()) then
    raise exception 'join a family first' using errcode = '42501';
  end if;
  if exists (select 1 from public.feedback where id = p_id) then
    return;
  end if;
  if (select count(*) from public.feedback where user_id = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too much feedback today, please try again tomorrow';
  end if;
  insert into public.feedback (id, user_id, kind, body, context)
    values (p_id, auth.uid(), p_kind, btrim(p_body), coalesce(p_context, '{}'::jsonb))
    on conflict (id) do nothing;
end $$;

create or replace function public.ct_check_reader(p_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_token is null or not exists (
    select 1 from public.feedback_readers where token_sha256 = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
  ) then
    raise exception 'bad reader token' using errcode = '42501';
  end if;
end $$;

-- What the review script sees: the message, and a short tag instead of who sent it.
drop function if exists public.feedback_inbox(text, boolean); -- 0006 returns one more column
create or replace function public.feedback_inbox(p_token text, p_all boolean default false)
returns table (id uuid, kind text, body text, context jsonb, status text, reply text, sender text, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  perform public.ct_check_reader(p_token);
  return query
    select f.id, f.kind, f.body, f.context, f.status, f.reply, left(md5(f.user_id::text), 6), f.created_at
    from public.feedback f
    where p_all or f.status in ('new', 'planned')
    order by f.created_at
    limit 200;
end $$;

create or replace function public.feedback_answer(p_token text, p_id uuid, p_status text, p_reply text default null)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform public.ct_check_reader(p_token);
  update public.feedback set status = p_status, reply = coalesce(p_reply, reply), updated_at = now() where id = p_id;
  return found;
end $$;

revoke all on function public.send_feedback(uuid, text, text, jsonb) from public, anon;
revoke all on function public.ct_check_reader(text) from public, anon, authenticated;
revoke all on function public.feedback_inbox(text, boolean) from public;
revoke all on function public.feedback_answer(text, uuid, text, text) from public;
grant execute on function public.send_feedback(uuid, text, text, jsonb) to authenticated;
grant execute on function public.feedback_inbox(text, boolean) to anon;
grant execute on function public.feedback_answer(text, uuid, text, text) to anon;
