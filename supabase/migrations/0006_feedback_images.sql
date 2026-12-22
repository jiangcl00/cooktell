-- Cooktell 0006: pictures with feedback.
--
-- Up to 3 pictures per message, shrunk to JPEG on the device (which also drops where a photo was taken).
-- Nobody can read them through the API except the review script, and they are deleted once the message is
-- done or declined.
--
-- Run after 0005. Safe to re-run.

create table if not exists public.feedback_images (
  feedback_id uuid not null references public.feedback(id) on delete cascade,
  n int not null check (n between 1 and 3),
  jpeg bytea not null check (octet_length(jpeg) between 4 and 400000 and substring(jpeg from 1 for 3) = '\xffd8ff'::bytea),
  primary key (feedback_id, n)
);
alter table public.feedback_images enable row level security;
revoke all on public.feedback_images from anon, authenticated;

-- same as in 0005, plus the pictures (base64); apps that send none keep working
drop function if exists public.send_feedback(uuid, text, text, jsonb);
create or replace function public.send_feedback(
  p_id uuid, p_kind text, p_body text, p_context jsonb default '{}'::jsonb, p_images text[] default '{}'
) returns void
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
  if coalesce(cardinality(p_images), 0) > 3 then
    raise exception 'at most 3 pictures';
  end if;
  insert into public.feedback (id, user_id, kind, body, context)
    values (p_id, auth.uid(), p_kind, btrim(p_body), coalesce(p_context, '{}'::jsonb))
    on conflict (id) do nothing;
  if not found then
    return;
  end if;
  insert into public.feedback_images (feedback_id, n, jpeg)
    select p_id, i.n, decode(i.b64, 'base64') from unnest(p_images) with ordinality as i(b64, n);
end $$;

drop function if exists public.feedback_inbox(text, boolean);
create or replace function public.feedback_inbox(p_token text, p_all boolean default false)
returns table (id uuid, kind text, body text, context jsonb, status text, reply text, sender text, created_at timestamptz, images int)
language plpgsql security definer set search_path = public as $$
begin
  perform public.ct_check_reader(p_token);
  return query
    select f.id, f.kind, f.body, f.context, f.status, f.reply, left(md5(f.user_id::text), 6), f.created_at,
           (select count(*)::int from public.feedback_images g where g.feedback_id = f.id)
    from public.feedback f
    where p_all or f.status in ('new', 'planned')
    order by f.created_at
    limit 200;
end $$;

create or replace function public.feedback_pictures(p_token text, p_id uuid)
returns table (n int, b64 text)
language plpgsql security definer set search_path = public as $$
begin
  perform public.ct_check_reader(p_token);
  return query select g.n, encode(g.jpeg, 'base64') from public.feedback_images g where g.feedback_id = p_id order by g.n;
end $$;

create or replace function public.feedback_answer(p_token text, p_id uuid, p_status text, p_reply text default null)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_found boolean;
begin
  perform public.ct_check_reader(p_token);
  update public.feedback set status = p_status, reply = coalesce(p_reply, reply), updated_at = now() where id = p_id;
  v_found := found;
  if p_status in ('done', 'declined') then
    delete from public.feedback_images where feedback_id = p_id;
  end if;
  return v_found;
end $$;

revoke all on function public.send_feedback(uuid, text, text, jsonb, text[]) from public, anon;
revoke all on function public.feedback_inbox(text, boolean) from public;
revoke all on function public.feedback_pictures(text, uuid) from public;
grant execute on function public.send_feedback(uuid, text, text, jsonb, text[]) to authenticated;
grant execute on function public.feedback_inbox(text, boolean) to anon;
grant execute on function public.feedback_pictures(text, uuid) to anon;
