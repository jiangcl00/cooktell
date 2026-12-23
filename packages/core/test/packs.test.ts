import { describe, expect, it } from 'vitest';
import {
  applyMutation, demoSeed, indexInventory, matchRecipe, packsOf, planCook, planIntake, planPacks, restoreInventory, takePortions, undoCooking,
  type InventoryItem, type Recipe,
} from '../src';

const TODAY = '2026-12-22';
let n = 0;
const row = (quantity: number, pack: number | null, expires_on: string | null = null): InventoryItem => ({
  id: `r${++n}`, family_id: 'f', name: '牛肉糜', ingredient_key: null, quantity, unit: 'g', pack, location: 'freezer', expires_on, note: null,
  created_at: '', updated_at: '', updated_by: null,
});
const recipe = (qty: number): Recipe => ({
  id: 'r', family_id: 'f', title: 'x', servings: 2, minutes: null, tags: [], steps: [], ingredients: [{ key: null, name: '牛肉糜', qty, unit: 'g' }],
});
const cook = (qty: number, items: InventoryItem[]) =>
  planCook(matchRecipe(recipe(qty), indexInventory(items), { today: TODAY })).map((l) => ({ pack: l.item.pack, amount: l.amount, portions: l.portions }));

describe('food stored in portions', () => {
  const freezer = () => [row(500, 50), row(500, 100), row(200, 200)];

  it('takes one bag of 200 rather than four of 50', () => {
    expect(cook(200, freezer())).toEqual([{ pack: 200, amount: 200, portions: 1 }]);
  });

  it('adds up whole portions, the fewest that fit', () => {
    expect(cook(350, freezer())).toEqual([
      { pack: 50, amount: 50, portions: 1 },
      { pack: 100, amount: 100, portions: 1 },
      { pack: 200, amount: 200, portions: 1 },
    ]);
    // 100 + 100 whole beats opening one of 250
    expect(cook(200, [row(250, 250), row(300, 100)])).toEqual([{ pack: 100, amount: 200, portions: 2 }]);
  });

  it('opens as few as possible when nothing adds up', () => {
    expect(cook(120, freezer())).toEqual([{ pack: 200, amount: 120, portions: 1 }]);
    expect(cook(70, freezer())).toEqual([{ pack: 100, amount: 70, portions: 1 }]);
  });

  it('fewest portions first, even when a smaller one expires sooner; of one size the soonest', () => {
    expect(cook(200, [row(500, 50, '2026-12-23'), row(200, 200, '2027-03-01')])).toEqual([{ pack: 200, amount: 200, portions: 1 }]);
    const late = row(400, 200, '2027-03-01');
    const soon = row(400, 200, '2027-01-01');
    const [line] = planCook(matchRecipe(recipe(200), indexInventory([late, soon]), { today: TODAY }));
    expect(line.item.id).toBe(soon.id);
  });

  it('undivided food fills the gap, and not enough takes everything', () => {
    expect(cook(120, [row(20, null), row(300, 100)])).toEqual([
      { pack: null, amount: 20, portions: 0 },
      { pack: 100, amount: 100, portions: 1 },
    ]);
    expect(cook(999, [row(100, 50), row(30, null)]).reduce((s, l) => s + l.amount, 0)).toBe(130);
  });

  it('never takes more than is needed or there is', () => {
    let seed = 7;
    const rnd = (k: number) => (seed = (seed * 16807) % 2147483647) % k;
    for (let i = 0; i < 400; i++) {
      const stock = Array.from({ length: 1 + rnd(5) }, () => (rnd(3) ? { amount: 10 + rnd(900), size: 20 + rnd(300) } : { amount: 1 + rnd(400), size: null }));
      const need = 1 + rnd(1500);
      const got = takePortions(need, stock);
      const sum = got.reduce((s, g) => s + g.amount, 0);
      const all = stock.reduce((s, g) => s + g.amount, 0);
      expect(Math.abs(sum - Math.min(need, all))).toBeLessThanOrEqual(need * 0.0021);
      got.forEach((g, j) => expect(g.amount).toBeLessThanOrEqual(stock[j].amount + 1e-6));
    }
  });

  it('counts whole portions and what is left of an opened one', () => {
    expect(packsOf(row(470, 50))).toEqual({ count: 9, rest: 20 });
    expect(packsOf(row(0.3, 0.1))).toEqual({ count: 3, rest: 0 });
    expect(packsOf(row(300, null))).toEqual({ count: 0, rest: 300 });
  });

  it('divides a row: the rest stays undivided, more than there was corrects the amount', () => {
    const sizes = [{ size: 50, count: 10 }, { size: 100, count: 5 }, { size: 200, count: 1 }];
    expect(planPacks(row(1500, null), 1500, sizes)).toEqual({
      patch: { quantity: 300 }, more: [{ pack: 50, quantity: 500 }, { pack: 100, quantity: 500 }, { pack: 200, quantity: 200 }], loose: 300,
    });
    expect(planPacks(row(1200, null), 1200, sizes)).toEqual({
      patch: { pack: 50, quantity: 500 }, more: [{ pack: 100, quantity: 500 }, { pack: 200, quantity: 200 }], loose: 0,
    });
    // adding a size to a row with an opened portion leaves that one alone
    expect(planPacks(row(470, 50), 470, [{ size: 50, count: 9 }, { size: 100, count: 2 }])).toEqual({ patch: {}, more: [{ pack: 100, quantity: 200 }], loose: 0 });
    expect(planPacks(row(470, 50), 470, [])).toEqual({ patch: { pack: null }, more: [], loose: 470 });
  });

  it('what is bought does not join the portions', () => {
    const [op] = planIntake([{ name: '牛肉糜', key: null, qty: 500, unit: 'g', location: 'freezer' }], [row(500, 50)], TODAY, () => 'new');
    expect(op.inventory_id).toBeNull();
  });

  it('undo brings portions back', () => {
    const it0 = row(500, 50);
    const base = { ...demoSeed('u', TODAY), inventory: [it0] };
    const ctx = { now: TODAY, userId: 'u', familyId: 'f' };
    const m = { t: 'cook' as const, recipe_id: 'r', title: 'x', servings: 2, deductions: [{ inventory_id: it0.id, amount: 100 }], log_id: 'l' };
    const after = undoCooking(m).reduce((d, x) => applyMutation(d, x, ctx), applyMutation(base, m, ctx));
    expect(after.inventory[0]).toMatchObject({ quantity: 500, pack: 50 });
    const back = restoreInventory([it0], () => 'again').reduce((d, x) => applyMutation(d, x, ctx), { ...base, inventory: [] as InventoryItem[] });
    expect(back.inventory[0]).toMatchObject({ id: 'again', quantity: 500, pack: 50 });
  });
});
