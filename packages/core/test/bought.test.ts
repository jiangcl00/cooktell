import { expect, it } from 'vitest';
import { convert, getIngredient, INGREDIENTS, isUnit, shelves, SHELVES, usualAmount, type InventoryItem } from '../src';

const have = (name: string, ingredient_key: string | null, unit = 'pcs') => ({ id: name, name, ingredient_key, quantity: 0, unit }) as InventoryItem;

it('every food is on one shelf, what the family has had first', () => {
  const s = shelves([have('冬瓜', 'wax_gourd', 'g'), have('小熊软糖', null), have('红烧肉', null, 'meal')]);
  const all = SHELVES.flatMap((x) => s[x]);
  expect(new Set(all.map((f) => f.key)).size).toBe(all.length);
  expect(all).toHaveLength(INGREDIENTS.length - 1 + 1); // no cooked rice; the sweets are their own
  expect(s.veg[0].name).toBe('冬瓜');
  expect(all.map((f) => f.name)).toContain('小熊软糖');
  expect(all.map((f) => f.name)).not.toContain('红烧肉');
  expect(s.veg.map((f) => f.name)).toContain('葱');
  expect(s.egg_dairy.map((f) => f.name)).toContain('豆腐');
});

it('the amount offered is one a recipe can count with', () => {
  for (const d of INGREDIENTS) {
    const u = usualAmount(d.key);
    expect(isUnit(u.unit) && u.qty > 0, d.zh).toBe(true);
    if (u.unit !== d.unit && getIngredient(d.key)?.per) expect(convert(u.qty, u.unit, d.unit, d), d.zh).toBeGreaterThan(0);
  }
});
