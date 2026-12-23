-- 0007: food can be stored in portions of one size.
-- `pack` is the size of one portion in the row's own unit: 500 g kept as ten bags of 50 g is quantity 500, pack 50.
-- Null means it is not divided. Other sizes of the same food are rows of their own, so the functions that change
-- quantities stay as they are. Nothing already stored changes. Re-runnable.

alter table public.inventory_items add column if not exists pack numeric check (pack is null or pack > 0);

notify pgrst, 'reload schema';
