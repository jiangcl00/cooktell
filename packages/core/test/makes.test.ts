import { expect, it } from 'vitest';
import {
  applyMutation, emptyData, madeBy, makesOf, stockMade, undoMade, withCourse, withMakes, withoutRecipe, type FamilyData, type InventoryItem, type Mutation, type Recipe,
} from '../src';

const TODAY = '2026-12-26';
const balls = { id: 'r', family_id: 'f', title: '鸡腿玉米丸', servings: 2, minutes: 30, steps: [], tags: withMakes(['meat'], { qty: 24, unit: 'pcs', location: 'freezer' }), ingredients: [] } as Recipe;
const ctx = { now: '2026-12-26T00:00:00Z', userId: 'u', familyId: 'f' };
const apply = (d: FamilyData, ms: Mutation[]) => ms.reduce((x, m) => applyMutation(x, m, ctx), d);
let n = 0;
const id = () => `new-${++n}`;

it('keeps what a recipe makes with the recipe', () => {
  expect(makesOf(balls)).toEqual({ qty: 24, unit: 'pcs', location: 'freezer' });
  expect(makesOf({ tags: withCourse(balls.tags, 'staple') })).toEqual(makesOf(balls));
  expect(withMakes(balls.tags, null)).toEqual(['meat']);
  expect(withMakes(balls.tags, { qty: 1.5, unit: 'kg', location: 'fridge' })).toEqual(['meat', 'makes:1.5:kg:fridge']);
  for (const bad of ['makes:', 'makes:0:pcs:freezer', 'makes:3:nothing:freezer', 'makes:3:pcs:moon', 'quick']) expect(makesOf({ tags: [bad] })).toBeNull();
});

it('gives more when more is cooked', () => {
  expect(madeBy(balls, 2)?.qty).toBe(24);
  expect(madeBy(balls, 3)?.qty).toBe(36);
  expect(madeBy({ ...balls, tags: [] }, 3)).toBeNull();
});

it('goes into the freezer under its own name, onto the last batch, and out again', () => {
  const made = madeBy(balls, 2)!;
  const first = stockMade(balls, made, [], TODAY, id);
  const one = apply(emptyData(), [{ t: 'intake', ops: first }]);
  expect(one.inventory).toMatchObject([{ name: '鸡腿玉米丸', quantity: 24, unit: 'pcs', location: 'freezer', expires_on: '2027-03-26' }]);
  const second = stockMade(balls, { ...made, qty: 20 }, one.inventory, TODAY, id);
  const two = apply(one, [{ t: 'intake', ops: second }]);
  expect(two.inventory.map((i) => i.quantity)).toEqual([44]);
  expect(apply(two, undoMade(second, one.inventory)).inventory.map((i) => i.quantity)).toEqual([24]);
  expect(apply(one, undoMade(first, [])).inventory).toEqual([]);
  // all eaten at once
  expect(stockMade(balls, { ...made, qty: 0 }, [], TODAY, id)).toEqual([]);
});

it('gives a used-up batch its old date back', () => {
  const empty = [{ id: 'x', name: '鸡腿玉米丸', ingredient_key: null, quantity: 0, unit: 'pcs', location: 'freezer', expires_on: '2026-12-01' }] as InventoryItem[];
  const ops = stockMade(balls, madeBy(balls, 2)!, empty, TODAY, id);
  const d = { ...emptyData(), inventory: empty };
  expect(apply(apply(d, [{ t: 'intake', ops }]), undoMade(ops, empty)).inventory).toMatchObject([{ quantity: 0, expires_on: '2026-12-01' }]);
});

it('is not listed as food without a recipe: we have just made it', () => {
  const inv = [{ id: 'x', name: '鸡腿玉米丸', ingredient_key: null, quantity: 3, unit: 'pcs', location: 'freezer', expires_on: null }] as InventoryItem[];
  expect(withoutRecipe(inv, [{ ...balls, tags: [] }])).toHaveLength(1);
  expect(withoutRecipe(inv, [balls])).toEqual([]);
});
