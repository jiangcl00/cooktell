import { expect, it } from 'vitest';
import { BUILTIN_RECIPES, planOutlook, thawFor, type InventoryItem, type PlanItem, type Recipe } from '../src';

const DAY = '2026-12-26';
const plan = (id: string, servings = 2, day = DAY) => ({ id: `${id}-${day}`, recipe_id: `builtin:${id}`, servings, done: false, day, created_at: '' }) as PlanItem;
const item = (name: string, ingredient_key: string | null, quantity: number, location: string, expires_on: string | null = null) =>
  ({ id: name + location, name, ingredient_key, quantity, unit: 'g', location, expires_on }) as InventoryItem;
const thaw = (inv: InventoryItem[], plans: PlanItem[], day = DAY, recipes: Recipe[] = BUILTIN_RECIPES) =>
  thawFor(planOutlook(plans, recipes, inv, [], { today: DAY, assumeStaples: true, assumeAromatics: true }), day).map((t) => [t.item.name, t.qty]);

it('names the frozen meat a day needs once, with the amount', () => {
  const inv = [item('猪肉', 'pork', 1000, 'freezer'), item('青椒', 'green_pepper', 900, 'freezer')];
  const plans = [plan('pepper-pork'), plan('yuxiang-pork'), plan('pepper-pork', 4, '2026-12-27')];
  expect(thaw(inv, plans)).toEqual([['猪肉', 400]]);
  expect(thaw(inv, plans, '2026-12-27')).toEqual([['猪肉', 400]]);
  expect(thaw(inv, plans, '2026-12-28')).toEqual([]);
  // cooked: nothing to take out any more
  expect(thaw(inv, [{ ...plan('pepper-pork'), done: true }])).toEqual([]);
});

it('leaves out what is fresh, and what goes into the pot frozen', () => {
  const inv = [item('猪肉', 'pork', 200, 'fridge', '2026-12-28'), item('猪肉', 'pork', 500, 'freezer', '2027-03-01')];
  expect(thaw(inv, [plan('pepper-pork')])).toEqual([]);
  const ing = (name: string, key: string | null) => ({ name, key, qty: 200, unit: 'g' });
  const hotpot = { id: 'builtin:hotpot', servings: 2, tags: [], steps: [], title: '火锅', ingredients: [ing('肥牛', 'beef_rolls'), ing('牛肉丸', null)] } as unknown as Recipe;
  expect(thaw([item('肥牛', 'beef_rolls', 400, 'freezer'), item('牛肉丸', null, 400, 'freezer')], [plan('hotpot')], DAY, [hotpot])).toEqual([]);
});
