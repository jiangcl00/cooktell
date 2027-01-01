import { describe, expect, it } from 'vitest';
import {
  applyMutation,
  BUILTIN_RECIPES,
  convert,
  demoSeed,
  emptyData,
  getIngredient,
  indexInventory,
  matchRecipe,
  missingAsWants,
  parseItemLine,
  parseItemList,
  planCook,
  planIntake,
  planShoppingAdd,
  rankRecipes,
  resolveIngredientKey,
  shoppingToIntake,
  type FamilyData,
  type InventoryItem,
  type Recipe,
  type ShoppingItem,
} from '../src';

const TODAY = '2026-11-06';
let n = 0;
const newId = () => `id-${++n}`;

function inv(name: string, quantity: number, unit: string, extra: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id: newId(), family_id: 'f', name, ingredient_key: resolveIngredientKey(name), quantity, unit, location: 'fridge',
    expires_on: null, note: null, created_at: '', updated_at: '', updated_by: null, ...extra,
  };
}

function shop(name: string, quantity: number | null, unit: string | null, extra: Partial<ShoppingItem> = {}): ShoppingItem {
  return {
    id: newId(), family_id: 'f', name, ingredient_key: resolveIngredientKey(name), quantity, unit, checked: false, checked_by: null,
    source: null, created_at: '', updated_at: '', updated_by: null, ...extra,
  };
}

const recipe = (id: string) => BUILTIN_RECIPES.find((r) => r.id === `builtin:${id}`)!;
const opts = { today: TODAY, assumeStaples: true, assumeAromatics: false };

describe('catalog & units', () => {
  it('every built-in recipe uses known ingredients', () => {
    for (const r of BUILTIN_RECIPES) for (const i of r.ingredients) expect(getIngredient(i.key), `${r.id}:${i.key}`).toBeTruthy();
    expect(BUILTIN_RECIPES.length).toBeGreaterThanOrEqual(25);
    expect(new Set(BUILTIN_RECIPES.map((r) => r.id)).size).toBe(BUILTIN_RECIPES.length);
  });

  it('resolves aliases in both languages', () => {
    expect(resolveIngredientKey('西红柿')).toBe('tomato');
    expect(resolveIngredientKey('Tomatoes')).toBe('tomato');
    expect(resolveIngredientKey('新鲜鸡蛋')).toBe('egg');
    expect(resolveIngredientKey('eggs')).toBe('egg');
    expect(resolveIngredientKey('土豆')).toBe('potato');
    expect(resolveIngredientKey('酱油')).toBe('soy_sauce');
    expect(resolveIngredientKey('鸡蛋面')).toBeNull();
  });

  it('converts within and across dimensions', () => {
    expect(convert(1, 'jin', 'g')).toBe(500);
    expect(convert(2, 'liang', 'g')).toBe(100);
    expect(convert(1.5, 'kg', 'jin')).toBe(3);
    expect(convert(500, 'g', 'pcs', getIngredient('tomato'))).toBeCloseTo(3.333, 2);
    expect(convert(1, 'can', 'ml', getIngredient('cola'))).toBe(330);
    expect(convert(1, 'pcs', 'g')).toBeNull();
    expect(convert(1, 'box', 'pcs', getIngredient('tofu'))).toBeNull();
  });
});

describe('parser', () => {
  it.each([
    ['鸡蛋 6个', '鸡蛋', 6, 'pcs'],
    ['鸡蛋两个', '鸡蛋', 2, 'pcs'],
    ['猪肉半斤', '猪肉', 0.5, 'jin'],
    ['猪肉二两', '猪肉', 2, 'liang'],
    ['猪肉 500g', '猪肉', 500, 'g'],
    ['可乐330ml', '可乐', 330, 'ml'],
    ['番茄x3', '番茄', 3, null],
    ['鸡蛋 10', '鸡蛋', 10, null],
    ['500g pork', 'pork', 500, 'g'],
    ['6 eggs', 'eggs', 6, null],
    ['soy sauce 1 bottle', 'soy sauce', 1, 'bottle'],
    ['盐 适量', '盐', null, 'some'],
    ['三文鱼', '三文鱼', null, null],
    ['蒜 1头', '蒜', 1, 'head'],
    ['面包', '面包', null, null],
  ])('%s', (text, name, qty, unit) => {
    const p = parseItemLine(text)!;
    expect(p.name).toBe(name);
    expect(p.qty).toBe(qty);
    expect(p.unit).toBe(unit);
  });

  it('marks optional lines', () => {
    expect(parseItemLine('葱 1根?')).toMatchObject({ name: '葱', qty: 1, unit: 'stalk', optional: true });
    expect(parseItemLine('香菜（可选）')).toMatchObject({ name: '香菜', optional: true });
  });

  it('splits lists', () => {
    expect(parseItemList('鸡蛋6个，番茄3个、猪肉 500g').map((p) => p.key)).toEqual(['egg', 'tomato', 'pork']);
    expect(parseItemList('鸡蛋6个 番茄3个').map((p) => p.key)).toEqual(['egg', 'tomato']);
    expect(parseItemList('鸡蛋 6个')).toHaveLength(1);
    expect(parseItemList('牛奶\n面包\n')).toHaveLength(2);
  });
});

describe('inventory → recipes', () => {
  it('tomato & egg is cookable with staples assumed', () => {
    const m = matchRecipe(recipe('tomato-egg'), indexInventory([inv('鸡蛋', 6, 'pcs'), inv('西红柿', 500, 'g')]), opts);
    expect(m.canMake).toBe(true);
    expect(m.lines.find((l) => l.mkey === 'salt')!.state).toBe('assumed');
    expect(m.lines.find((l) => l.mkey === 'scallion')!.state).toBe('skip');
  });

  it('reports shortages and missing items', () => {
    const m = matchRecipe(recipe('tomato-egg'), indexInventory([inv('鸡蛋', 1, 'pcs')]), opts);
    expect(m.canMake).toBe(false);
    const egg = m.lines.find((l) => l.mkey === 'egg')!;
    expect(egg.state).toBe('short');
    expect(egg.deficit).toBe(2);
    expect(m.lines.find((l) => l.mkey === 'tomato')!.state).toBe('missing');
  });

  it('without assumed staples, seasonings must be in stock', () => {
    const m = matchRecipe(recipe('tomato-egg'), indexInventory([inv('鸡蛋', 6, 'pcs'), inv('番茄', 2, 'pcs')]), { ...opts, assumeStaples: false });
    expect(m.canMake).toBe(false);
    expect(m.missing.map((l) => l.mkey).sort()).toEqual(['oil', 'salt', 'sugar']);
  });

  it('scales with servings', () => {
    const idx = indexInventory([inv('鸡蛋', 4, 'pcs'), inv('番茄', 3, 'pcs')]);
    expect(matchRecipe(recipe('tomato-egg'), idx, opts).canMake).toBe(true);
    expect(matchRecipe(recipe('tomato-egg'), idx, { ...opts, scale: 2 }).canMake).toBe(false);
  });

  it('ignores used-up (0) items and ranks expiring recipes first', () => {
    const items = [
      inv('鸡蛋', 6, 'pcs'),
      inv('番茄', 2, 'pcs', { expires_on: '2026-11-07' }),
      inv('韭菜', 300, 'g'),
      inv('西兰花', 0, 'head'),
    ];
    const ranked = rankRecipes(BUILTIN_RECIPES, items, opts);
    const cookable = ranked.filter((m) => m.canMake).map((m) => m.recipe.id);
    expect(cookable).toContain('builtin:tomato-egg');
    expect(cookable).toContain('builtin:chive-egg');
    expect(cookable).not.toContain('builtin:garlic-broccoli');
    expect(ranked[0].recipe.id).toBe('builtin:tomato-egg'); // uses tomato expiring tomorrow
    expect(ranked[0].expiring).toHaveLength(1);
  });

  it('unconvertible units count as "have it" (uncertain)', () => {
    const m = matchRecipe(recipe('mapo-tofu'), indexInventory([inv('豆腐', 2, 'bag')]), opts);
    const tofu = m.lines.find((l) => l.mkey === 'tofu')!;
    expect(tofu.state).toBe('ok');
    expect(tofu.uncertain).toBe(true);
    // 块 and 盒 are both ~400 g for tofu, so those compare fine
    const m2 = matchRecipe(recipe('mapo-tofu'), indexInventory([inv('豆腐', 2, 'piece')]), opts);
    expect(m2.lines.find((l) => l.mkey === 'tofu')!.uncertain).toBe(false);
  });
});

describe('recipe → shopping list', () => {
  it('adds deficits and merges with what is already on the list', () => {
    const m = matchRecipe(recipe('tomato-egg'), indexInventory([inv('鸡蛋', 1, 'pcs')]), opts);
    const wants = missingAsWants(m, (l) => l.ing.name);
    expect(wants).toEqual([
      { name: '番茄', key: 'tomato', qty: 2, unit: 'pcs' },
      { name: '鸡蛋', key: 'egg', qty: 2, unit: 'pcs' },
    ]);
    const existing = [shop('鸡蛋', 6, 'pcs'), shop('番茄', null, null)];
    const plan = planShoppingAdd(wants, existing, '番茄炒蛋', newId);
    expect(plan.inserts).toHaveLength(0);
    expect(plan.bumps).toEqual([{ id: existing[0].id, delta: 2 }]);
    expect(plan.already).toBe(1);
  });

  it('does not merge into checked (already bought) items', () => {
    const plan = planShoppingAdd([{ name: '鸡蛋', key: 'egg', qty: 2, unit: 'pcs' }], [shop('鸡蛋', 6, 'pcs', { checked: true })], null, newId);
    expect(plan.inserts).toHaveLength(1);
  });

  it('merges duplicates within the same batch', () => {
    const plan = planShoppingAdd(
      [{ name: '猪肉', key: 'pork', qty: 200, unit: 'g' }, { name: '猪肉', key: 'pork', qty: 1, unit: 'jin' }],
      [], null, newId,
    );
    expect(plan.inserts).toHaveLength(1);
    expect(plan.inserts[0].quantity).toBe(700);
  });
});

describe('shopping → inventory (intake)', () => {
  it('merges into existing stock with unit conversion and creates new items otherwise', () => {
    const egg = inv('鸡蛋', 2, 'pcs');
    const pork = inv('猪肉', 100, 'g');
    const s = [shop('鸡蛋', 10, 'pcs'), shop('猪肉', 1, 'jin'), shop('牛奶', null, null)];
    const ops = planIntake(shoppingToIntake(s), [egg, pork], TODAY, newId);
    expect(ops[0]).toMatchObject({ shopping_id: s[0].id, inventory_id: egg.id, add: 10 });
    expect(ops[1]).toMatchObject({ inventory_id: pork.id, add: 500 });
    expect(ops[2].inventory_id).toBeNull();
    expect(ops[2].item).toMatchObject({ name: '牛奶', ingredient_key: 'milk', quantity: 1, unit: 'bottle', expires_on: '2026-11-13' });
  });

  it('second purchase of a brand-new item merges into the first one', () => {
    const ops = planIntake([{ name: '豆腐', key: 'tofu', qty: 1, unit: 'box' }, { name: '豆腐', key: 'tofu', qty: 1, unit: 'box' }], [], TODAY, newId);
    expect(ops[0].inventory_id).toBeNull();
    expect(ops[1].inventory_id).toBe(ops[0].item.id);
  });

  it('refilling a used-up item resets its expiry', () => {
    const egg = inv('鸡蛋', 0, 'pcs', { expires_on: '2026-10-01' });
    const [op] = planIntake([{ name: '鸡蛋', key: 'egg', qty: 6, unit: 'pcs' }], [egg], TODAY, newId);
    expect(op.inventory_id).toBe(egg.id);
    expect(op.expires_on).toBe('2026-12-06');
  });
});

describe('cooked → deduct', () => {
  it('deducts soonest-expiring stock first, converting units', () => {
    const tomatoOld = inv('番茄', 1, 'pcs', { expires_on: '2026-11-07' });
    const tomatoNew = inv('番茄', 600, 'g', { expires_on: '2026-11-12' });
    const egg = inv('鸡蛋', 10, 'pcs');
    const m = matchRecipe(recipe('tomato-egg'), indexInventory([tomatoNew, tomatoOld, egg]), opts);
    const lines = planCook(m);
    expect(lines.map((l) => [l.inventory_id, l.amount])).toEqual([
      [tomatoOld.id, 1],
      [tomatoNew.id, 150],
      [egg.id, 3],
    ]);
  });

  it('flags lines it cannot convert for manual entry', () => {
    const m = matchRecipe(recipe('mapo-tofu'), indexInventory([inv('豆腐', 2, 'bag'), inv('肉末', 300, 'g')]), opts);
    const lines = planCook(m);
    expect(lines.find((l) => l.line.mkey === 'tofu')).toMatchObject({ manual: true, amount: 0 });
    expect(lines.find((l) => l.line.mkey === 'minced_pork')).toMatchObject({ manual: false, amount: 100 });
  });
});

describe('mutations (optimistic reducer)', () => {
  const ctx = { now: '2026-11-06T10:00:00.000Z', userId: 'u1', familyId: 'f' };

  it('round-trips the whole loop: missing → list → bought → stock → cooked', () => {
    let d: FamilyData = { ...emptyData(), inventory: [inv('鸡蛋', 1, 'pcs')] };
    const r: Recipe = recipe('tomato-egg');
    // 1. what is missing goes onto the list
    const m1 = matchRecipe(r, indexInventory(d.inventory), opts);
    const plan = planShoppingAdd(missingAsWants(m1, (l) => l.ing.name), d.shopping, r.title, newId);
    d = applyMutation(d, { t: 'shop.add', items: plan.inserts }, ctx);
    expect(d.shopping.map((s) => [s.name, s.quantity])).toEqual([['番茄', 2], ['鸡蛋', 2]]);
    // 2. tick them off in the shop
    for (const s of d.shopping) d = applyMutation(d, { t: 'shop.update', id: s.id, patch: { checked: true } }, ctx);
    expect(d.shopping.every((s) => s.checked && s.checked_by === 'u1')).toBe(true);
    // 3. stock what was bought
    d = applyMutation(d, { t: 'intake', ops: planIntake(shoppingToIntake(d.shopping), d.inventory, TODAY, newId) }, ctx);
    expect(d.shopping).toHaveLength(0);
    const m2 = matchRecipe(r, indexInventory(d.inventory), opts);
    expect(m2.canMake).toBe(true);
    // 4. cook it: stock goes back down
    const lines = planCook(m2);
    d = applyMutation(d, { t: 'cook', recipe_id: r.id, title: r.title, servings: 2, deductions: lines.map((l) => ({ inventory_id: l.inventory_id, amount: l.amount })) }, ctx);
    expect(d.inventory.map((i) => [i.name, i.quantity]).sort()).toEqual([['番茄', 0], ['鸡蛋', 0]]);
  });

  it('intake skips shopping rows that are already gone (double tap / two phones)', () => {
    const s = shop('鸡蛋', 6, 'pcs');
    let d: FamilyData = { ...emptyData(), shopping: [s] };
    const ops = planIntake(shoppingToIntake([s]), [], TODAY, newId);
    d = applyMutation(d, { t: 'intake', ops }, ctx);
    d = applyMutation(d, { t: 'intake', ops }, ctx);
    expect(d.inventory).toHaveLength(1);
    expect(d.inventory[0].quantity).toBe(6);
  });

  it('demo seed is consistent', () => {
    const seed = demoSeed('me', TODAY);
    const ranked = rankRecipes(BUILTIN_RECIPES, seed.inventory, opts);
    expect(ranked.filter((m) => m.canMake).length).toBeGreaterThanOrEqual(5);
  });
});
