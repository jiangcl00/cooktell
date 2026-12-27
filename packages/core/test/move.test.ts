import { expect, it } from 'vitest';
import { applyMutation, emptyData, expiryAfterMove, moveInventory, type InventoryItem, type Location } from '../src';

const TODAY = '2026-12-27';
const FROZEN = '2027-03-27';
const inv = (id: string, key: string | null, location: Location, expires_on: string | null) =>
  ({ id, name: id, ingredient_key: key, quantity: 1, unit: 'pcs', location, expires_on, note: null }) as InventoryItem;

it('the date moves along', () => {
  expect(expiryAfterMove(inv('a', 'pork', 'fridge', '2026-12-29'), 'freezer', TODAY)).toBe(FROZEN);
  expect(expiryAfterMove(inv('a', 'pork', 'fridge', null), 'freezer', TODAY)).toBe(FROZEN);
  expect(expiryAfterMove(inv('a', 'pork', 'fridge', '2027-12-01'), 'freezer', TODAY)).toBe('2027-12-01');
  expect(expiryAfterMove(inv('a', 'pork', 'freezer', FROZEN), 'fridge', TODAY)).toBe('2026-12-30'); // thawed: three days
  expect(expiryAfterMove(inv('a', 'pork', 'freezer', '2026-12-28'), 'fridge', TODAY)).toBe('2026-12-28');
  expect(expiryAfterMove(inv('a', 'potato', 'pantry', '2027-01-20'), 'fridge', TODAY)).toBe('2027-01-20');
  // spoiled stays spoiled
  expect(expiryAfterMove(inv('a', 'pork', 'fridge', '2026-12-20'), 'freezer', TODAY)).toBe('2026-12-20');
});

it('moves several at once, and back', () => {
  const ctx = { now: `${TODAY}T00:00:00Z`, userId: null, familyId: 'f' };
  const inventory = [inv('a', 'pork', 'fridge', '2026-12-29'), inv('b', 'beef', 'freezer', FROZEN), inv('c', null, 'pantry', null)];
  const { move, undo } = moveInventory(inventory, 'freezer', TODAY);
  expect(move).toHaveLength(2); // one was there already
  const places = (l: InventoryItem[]) => l.map((i) => [i.id, i.location, i.expires_on]);
  const after = move.reduce((d, m) => applyMutation(d, m, ctx), { ...emptyData(), inventory });
  expect(places(after.inventory)).toEqual([['a', 'freezer', FROZEN], ['b', 'freezer', FROZEN], ['c', 'freezer', FROZEN]]);
  expect(places(undo.reduce((d, m) => applyMutation(d, m, ctx), after).inventory)).toEqual(places(inventory));
});
