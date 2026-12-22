-- 0004: cooking can be undone.
-- "Undo" after "cooked it" puts the deducted amounts back (bump_inventory, exactly-once per op id)
-- and removes the history entry it just made, so family members may now delete their family's
-- cook_log rows. Re-runnable.

grant delete on public.cook_log to authenticated;

drop policy if exists cook_log_delete on public.cook_log;
create policy cook_log_delete on public.cook_log for delete to authenticated
  using (public.is_family_member(family_id));
