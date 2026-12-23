import { describe, expect, it } from 'vitest';
import {
  addDays, applyMutation, BUILTIN_RECIPES, categoryOfItem, cutsOf, emptyData, indexInventory, isAvoided, matchLine, parseItemList, planCook, matchRecipe,
  planIntake, resolveIngredientKey, visibleRecipes, type Family, type InventoryItem, type Location, type Recipe,
} from '../src';

const TODAY = '2026-12-22';
let n = 0;
const id = () => `id${++n}`;
const row = (name: string, quantity: number, unit: string, location: Location = 'fridge'): InventoryItem => ({
  id: id(), family_id: 'f', name, ingredient_key: resolveIngredientKey(name), quantity, unit, location, expires_on: null, note: null, created_at: '', updated_at: '', updated_by: null,
});
const item = (name: string) => ({ name, ingredient_key: resolveIngredientKey(name) });

it('scallion, ginger and garlic have a category of their own', () => {
  for (const x of ['葱', '小葱', '姜', '蒜', '红葱头', '沙姜']) expect([x, categoryOfItem(item(x))]).toEqual([x, 'aromatic']);
  for (const x of ['洋葱', '紫洋葱', '蒜苗']) expect([x, categoryOfItem(item(x))]).toEqual([x, 'veg']);
});

describe('one thing in several places', () => {
  it('understands a place typed with it', () => {
    expect(parseItemList('牛腱 2个 冷冻、猪肉 500g（放冷冻）、鸡蛋 6个')).toMatchObject([
      { name: '牛腱', qty: 2, unit: 'pcs', location: 'freezer' },
      { name: '猪肉', qty: 500, unit: 'g', location: 'freezer' },
      { name: '鸡蛋', qty: 6 },
    ]);
    expect(parseItemList('鸡蛋 6个')[0]).not.toHaveProperty('location');
  });
  it('keeps fresh and frozen apart', () => {
    const frozen = row('鸡翅', 10, 'pcs', 'freezer');
    const buy = (location: Location | null, stock: InventoryItem[]) => planIntake([{ name: '鸡翅', key: 'chicken_wing', qty: 6, unit: 'pcs', location }], stock, TODAY, id)[0];
    expect(buy(null, [frozen])).toMatchObject({ inventory_id: null, item: { location: 'fridge', expires_on: addDays(TODAY, 3) } });
    expect(buy('freezer', [frozen]).inventory_id).toBe(frozen.id);
    const potato = row('土豆', 2, 'pcs', 'fridge');
    expect(planIntake([{ name: '土豆', key: 'potato', qty: 1, unit: 'pcs' }], [potato], TODAY, id)[0].inventory_id).toBe(potato.id);
  });
});

describe('cuts of meat', () => {
  it('are offered for the general word only', () => {
    expect(cutsOf('牛肉').map((c) => c.zh)).toContain('牛腱');
    expect(cutsOf('牛').length).toBe(cutsOf('牛肉').length);
    expect(cutsOf('牛腱')).toEqual([]);
    expect(cutsOf('牛奶')).toEqual([]);
  });
  it('stand in for the meat a recipe asks for, by their own weight', () => {
    const need = (name: string, stock: InventoryItem[]) => matchLine({ key: resolveIngredientKey(name), name, qty: 300, unit: 'g' }, indexInventory(stock), { today: TODAY });
    expect(need('牛肉', [row('牛腱', 1, 'pcs')])).toMatchObject({ state: 'ok', have: 500 });
    expect(need('牛里脊', [row('牛肉', 400, 'g')]).state).toBe('ok');
    expect(need('牛里脊', [row('牛腱', 400, 'g')]).state).toBe('missing');
    expect(need('牛肉', [row('猪肉', 400, 'g')]).state).toBe('missing');
    const recipe = { id: 'x', title: 'x', servings: 2, ingredients: [{ key: 'beef', name: '牛肉', qty: 250, unit: 'g' }], steps: [], tags: [] } as unknown as Recipe;
    expect(planCook(matchRecipe(recipe, indexInventory([row('牛腱', 2, 'pcs')]), { today: TODAY }))[0].amount).toBe(0.5);
    // bought apart, kept apart
    expect(planIntake([{ name: '牛腱', key: 'beef_shank', qty: 1, unit: 'pcs' }], [row('牛肉', 400, 'g')], TODAY, id)[0].inventory_id).toBeNull();
  });
});

describe('what the family does not eat', () => {
  it.each([
    ['虾', '虾 虾皮 虾滑', '鱼 鸡蛋'],
    ['牛肉', '牛肉 牛腱 牛腩 肥牛', '牛奶 猪肉'],
    ['牛', '牛腱 牛舌', '牛奶 牛油果'],
    ['葱', '葱 小葱', '洋葱 蒜'],
    ['海鲜', '虾 鳕鱼 花甲', '鸡蛋 海带'],
    ['香菜', '香菜 芫荽', '芹菜'],
  ])('%s', (word, yes, no) => {
    for (const x of yes.split(' ')) expect([x, isAvoided(item(x), [word])]).toEqual([x, true]);
    for (const x of no.split(' ')) expect([x, isAvoided(item(x), [word])]).toEqual([x, false]);
  });
  it('takes the dishes away, but not those where it is optional', () => {
    const fam = { id: 'f', settings: { hideBuiltin: false } } as unknown as Family;
    const ctx = { now: '', userId: null, familyId: 'f' };
    let d = applyMutation({ ...emptyData(), family: fam }, { t: 'avoid.set', name: '鸡蛋', on: true }, ctx);
    const left = visibleRecipes([], d.family!.settings);
    expect(left.length).toBeLessThan(BUILTIN_RECIPES.length);
    expect(left.some((r) => r.ingredients.some((i) => i.key === 'egg' && !i.optional))).toBe(false);
    d = applyMutation(d, { t: 'avoid.set', name: '鸡蛋', on: false }, ctx);
    expect(visibleRecipes([], d.family!.settings)).toHaveLength(BUILTIN_RECIPES.length);
  });
});
