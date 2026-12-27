-- 0008: whoever created a family can remove members from it. Re-runnable.

-- Members could change every column of their own row through the API, so anyone could make themselves the owner, or
-- move their row (back) into a family whose id they know. Only the display name is theirs to change.
revoke update on public.family_members from authenticated;
grant update (display_name) on public.family_members to authenticated;

-- Takes a member out and replaces the invitation code, which that member knows. Returns the new code.
create or replace function public.remove_member(p_family uuid, p_user uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare
  code text;
begin
  if not exists (
    select 1 from public.family_members where family_id = p_family and user_id = auth.uid() and role = 'owner'
  ) then
    raise exception 'only the owner can remove members' using errcode = '42501';
  end if;
  if p_user = auth.uid() then
    raise exception 'use leave instead' using errcode = '22023';
  end if;
  delete from public.family_members where family_id = p_family and user_id = p_user;
  code := public.ct_new_invite_code();
  update public.families set invite_code = code where id = p_family;
  return code;
end $$;

revoke all on function public.remove_member(uuid, uuid) from public, anon;
grant execute on function public.remove_member(uuid, uuid) to authenticated;

-- A family always has an owner: when the last one leaves, whoever has been there longest takes over.
create or replace function public.ct_keep_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'owner'
    and not exists (select 1 from public.family_members where family_id = old.family_id and role = 'owner') then
    update public.family_members set role = 'owner'
      where family_id = old.family_id
        and user_id = (select user_id from public.family_members where family_id = old.family_id order by joined_at, user_id limit 1);
  end if;
  return null;
end $$;
revoke all on function public.ct_keep_owner() from public, anon, authenticated;

drop trigger if exists family_members_keep_owner on public.family_members;
create trigger family_members_keep_owner after delete on public.family_members
  for each row execute function public.ct_keep_owner();

notify pgrst, 'reload schema';
