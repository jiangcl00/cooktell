import { describe, expect, it } from 'vitest';
import {
  addDays, convert, cookingId, formatAmount, getIngredient, idFrom, isRecipeHeading, noneLeft, parseItemLine, parseItemList, planIntake, planOutlook, planShoppingAdd, readNumber, splitRecipe, todayStr,
  type InventoryItem, type PlanItem, type Recipe, type ShoppingItem,
} from '../src';

/** What people who had never seen the app ran into, as they typed it (January 2027). */

const said = (s: string) => parseItemList(s).map((p) => [p.key ?? p.name, p.qty, p.unit]);
const line = (s: string) => {
  const p = parseItemLine(s)!;
  return [p.key ?? p.name, p.qty, p.unit];
};
let n = 0;
const id = () => `id${++n}`;
const item = (key: string, quantity: number, unit: string) =>
  ({ id: id(), family_id: 'f', name: getIngredient(key)!.zh, ingredient_key: key, quantity, unit, location: getIngredient(key)!.loc ?? 'fridge', expires_on: null, note: null, created_at: '', updated_at: '', updated_by: null }) as InventoryItem;

describe('amounts the way they are said', () => {
  it.each<[string, unknown[]]>([
    ['鸡蛋一板', [['egg', 30, 'pcs']]],
    ['豆腐一板', [['tofu', 1, 'box']]],
    ['一打鸡蛋', [['egg', 12, 'pcs']]],
    ['鸡蛋两板，猪肉一斤半', [['egg', 60, 'pcs'], ['pork', 1.5, 'jin']]],
    ['姜一小块，剩了点料酒', [['ginger', 1, 'piece'], ['cooking_wine', null, null]]],
    ['鸡蛋俩', [['egg', 2, 'pcs']]],
    ['葱一小把', [['scallion', 1, 'bunch']]],
    ['番茄三个半', [['tomato', 3.5, 'pcs']]],
    ['一斤板栗', [['板栗', 1, 'jin']]],
    ['糖一大勺', [['sugar', 1, 'tbsp']]],
    ['油两小勺', [['oil', 2, 'tsp']]],
  ])('%s', (text, want) => expect(said(text)).toEqual(want));

  it.each<[string, unknown[]]>([
    ['1 (14 oz) can diced tomatoes', [['diced tomatoes', 1, 'can']]],
    ['2 cups rice', [['rice', 2, 'cup']]],
    ['1 dozen eggs', [['egg', 12, null]]],
    ['a dozen eggs', [['egg', 12, null]]],
    ['half a dozen eggs', [['egg', 6, null]]],
    ['1/2 gallon whole milk', [['milk', 0.5, 'gal']]],
    ['1 stick butter', [['butter', 113, 'g']]],
    ['12 fl oz orange juice', [['orange juice', 12, 'floz']]],
    ['1 can black beans', [['black beans', 1, 'can']]],
    ['2 cloves garlic, minced', [['garlic', 2, 'clove']]],
    ['1 1/2 cups flour, 3 large eggs', [['flour', 1.5, 'cup'], ['egg', 3, null]]],
  ])('%s', (text, want) => expect(said(text)).toEqual(want));

  it.each<[string, unknown[]]>([
    ['1 cup beef broth', ['beef broth', 1, 'cup']],
    ['1 onion, chopped', ['onion', 1, null]],
    ['8 oz cheddar cheese', ['cheese', 8, 'oz']],
    ['1 lb ground beef', ['minced_beef', 1, 'lb']],
    ['1/2 tsp cumin', ['cumin', 0.5, 'tsp']],
    ['a pinch of salt', ['salt', null, 'some']],
    ['2-3 green onions, thinly sliced', ['scallion', 3, null]],
    ['1 tbsp. soy sauce', ['soy_sauce', 1, 'tbsp']],
  ])('in a recipe: %s', (text, want) => expect(line(text)).toEqual(want));
});

it('reads a number typed into a box, and says so when it is none', () => {
  expect(['2', '1.5', '1,5', '1/2', '1 1/2', '半', '两个半', '3个', '３', '.5', '十二'].map(readNumber)).toEqual([2, 1.5, 1.5, 0.5, 1.5, 0.5, 2.5, 3, 3, 0.5, 12]);
  expect(['', ' ', '-3', 'abc', '一些', '1/0', '--', '两三'].map(readNumber)).toEqual(Array(8).fill(null));
});

it('counts in English as English does', () => {
  expect([[1, 'pcs'], [2, 'pcs'], [1, 'clove'], [2, 'clove'], [3, 'can'], [1, 'lb'], [0.5, 'cup'], [2, 'tbsp']].map(([q, u]) => formatAmount(q as number, u as string, 'en'))).toEqual(['1 pc', '2 pcs', '1 clove', '2 cloves', '3 cans', '1lb', '0.5 cups', '2 tbsp']);
});

it('takes flour by the cup off a bag by the kilo, but not water by the kilo', () => {
  expect(convert(2, 'cup', 'g', getIngredient('flour'))).toBeCloseTo(250);
  expect(convert(250, 'g', 'cup', getIngredient('flour'))).toBeCloseTo(2);
  expect(convert(1, 'cup', 'ml', getIngredient('flour'))).toBeCloseTo(240);
  expect(convert(1, 'cup', 'g', getIngredient('soy_sauce'))).toBe(null);
});

describe('on the shopping list', () => {
  it('stays what was typed', () => {
    const add = (text: string) => planShoppingAdd(parseItemList(text).map((p) => ({ name: p.name, key: p.key, qty: p.qty, unit: p.unit, typed: true })), [], null, id).inserts.map((i) => [i.ingredient_key, i.quantity, i.unit]);
    expect(add('白菜两斤')).toEqual([['napa_cabbage', 2, 'jin']]);
    expect(add('2 lbs apples')).toEqual([['apple', 2, 'lb']]);
    expect(add('鸡胸肉 2')).toEqual([['chicken_breast', 2, 'pcs']]);
  });
});

it('guesses whole onions from a weight', () => {
  expect(planIntake([{ name: '洋葱', key: 'onion', qty: 10, unit: 'lb' }], [item('onion', 1, 'pcs')], '2027-01-01', id)[0].add).toBe(23);
  expect(planIntake([{ name: '大白菜', key: 'napa_cabbage', qty: 2, unit: 'jin' }], [item('napa_cabbage', 1, 'head')], '2027-01-01', id)[0].add).toBe(0.5);
  expect(planIntake([{ name: '猪肉', key: 'pork', qty: 1, unit: 'jin' }], [item('pork', 100, 'g')], '2027-01-01', id)[0].add).toBe(500);
});

it('a dish does not wait for a seasoning that is always there', () => {
  const recipe = { id: 'r', family_id: 'f', title: 'x', servings: 2, minutes: null, tags: [], ingredients: [{ key: 'egg', name: '鸡蛋', qty: 2, unit: 'pcs' }, { key: 'soy_sauce', name: '生抽', qty: 1, unit: 'tbsp' }, { key: 'salt', name: '盐', qty: null, unit: 'some' }], steps: [] } as unknown as Recipe;
  const plan = { id: 'p', family_id: 'f', day: '2027-01-02', recipe_id: 'r', servings: 2, done: false, created_at: '2027-01-01T00:00:00Z' } as PlanItem;
  const list = ['soy_sauce', 'salt'].map((key) => ({ id: id(), name: key, ingredient_key: key, quantity: null, unit: null, checked: false }) as ShoppingItem);
  const status = (assumeStaples: boolean) => planOutlook([plan], [recipe], [item('egg', 6, 'pcs')], list, { today: '2027-01-01', assumeStaples }).meals[0].status;
  expect(status(true)).toBe('ready');
  expect(status(false)).toBe('listed');
});

it('gives one cooking of a planned dish one id, whoever taps', () => {
  const plan = { id: 'aaaaaaaa-0000-4000-8000-000000000001', updated_at: '2027-01-01T10:00:00.123456+00:00' };
  expect(cookingId(plan)).toBe(cookingId({ ...plan, updated_at: '2027-01-01 10:00:00.123456+00' }));
  expect(cookingId(plan)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(cookingId({ ...plan, updated_at: '2027-01-01T10:00:01Z' })).not.toBe(cookingId(plan));
  expect(new Set(Array.from({ length: 20_000 }, (_, i) => idFrom(`x${i}`))).size).toBe(20_000);
});

describe('a name without an amount', () => {
  const put = (key: string, stock: InventoryItem[] = []) => {
    const [op] = planIntake([{ name: getIngredient(key)!.zh, key, qty: null, unit: null }], stock, '2027-01-01', id);
    return [op.add, op.item.unit];
  };
  it('is one of it, or what one buys at a time, never a gram', () => {
    expect([put('milk'), put('pork'), put('egg'), put('rice')]).toEqual([[1, 'bottle'], [500, 'g'], [1, 'pcs'], [2, 'kg']]);
  });
  it('is one more of what is there', () => {
    expect(put('milk', [item('milk', 1, 'bottle')])).toEqual([1, 'bottle']);
    expect(put('milk', [item('milk', 2, 'box')])).toEqual([1, 'box']);
    expect(put('milk', [item('milk', 970, 'ml')])).toEqual([1000, 'ml']);
    expect(put('pork', [item('pork', 200, 'g')])).toEqual([500, 'g']);
  });
});

describe('a date said with it', () => {
  const day = (n: number) => addDays(todayStr(), n);
  const [, m, d] = day(9).split('-').map(Number);
  it.each([`牛奶 1000毫升 冷藏 ${m}月${d}日到期`, `牛奶 1000毫升 ${m}月${d}号过期 冷藏`, `牛奶1000毫升 冷藏 ${m}/${d}到期`, `牛奶 1000毫升 冷藏（${day(9)} 到期）`, '牛奶 1000毫升 冷藏 9天后到期'])('%s', (text) => {
    expect(parseItemList(text)).toEqual([expect.objectContaining({ key: 'milk', qty: 1000, unit: 'ml', location: 'fridge', expires: day(9) })]);
  });
  it('is read in English, and a fraction is no date', () => {
    expect(parseItemLine(`1 gallon milk exp ${m}/${d}`)).toMatchObject({ key: 'milk', qty: 1, unit: 'gal', expires: day(9) });
    expect(parseItemLine('豆腐 1/2盒')).toMatchObject({ key: 'tofu', qty: 0.5, unit: 'box' });
    expect(parseItemLine('牛奶 13月40日到期')?.expires).toBeUndefined();
  });
  it('keeps them apart from what goes off at another time', () => {
    const eggs = { ...item('egg', 16, 'pcs'), expires_on: '2027-01-08' };
    const add = (expires_on?: string) => planIntake([{ name: '鸡蛋', key: 'egg', qty: 6, unit: 'pcs', expires_on }], [eggs], '2027-01-01', id)[0].inventory_id;
    expect([add(), add('2027-01-08'), add('2027-01-30')]).toEqual([null, eggs.id, null]);
  });
});

describe('batches', () => {
  const T = '2027-01-01';
  const row = (key: string, quantity: number, unit: string, days: number | null) => ({ ...item(key, quantity, unit), expires_on: days == null ? null : addDays(T, days) });
  const into = (key: string, stock: InventoryItem[], extra = {}) => planIntake([{ name: getIngredient(key)!.zh, key, qty: 1, unit: 'pcs', ...extra }], stock, T, id)[0];

  it('about the same date is one batch, another date is another', () => {
    const shelf = into('egg', []).item.expires_on!;
    const eggs = (off: number) => ({ ...row('egg', 6, 'pcs', 0), expires_on: addDays(shelf, off) });
    for (const off of [0, -1, -3]) expect(into('egg', [eggs(off)]).inventory_id).not.toBeNull();
    for (const off of [-4, -20, -40]) expect(into('egg', [eggs(off)])).toMatchObject({ inventory_id: null, add: 1, item: { quantity: 1, expires_on: shelf } });
  });
  it('goes to the batch it belongs to, and a row nobody dated takes it', () => {
    const shelf = into('egg', []).item.expires_on!;
    const old = row('egg', 2, 'pcs', 3);
    const fresh = { ...row('egg', 6, 'pcs', 0), expires_on: addDays(shelf, -1) };
    expect(into('egg', [old, fresh]).inventory_id).toBe(fresh.id);
    const plain = row('egg', 6, 'pcs', null);
    expect(into('egg', [plain]).inventory_id).toBe(plain.id);
  });
  it('a row that ran out is used again, with the new date', () => {
    const gone = row('egg', 0, 'pcs', -5);
    expect(into('egg', [gone])).toMatchObject({ inventory_id: gone.id, expires_on: into('egg', []).item.expires_on });
  });
  it('what was at home all along joins what is there', () => {
    const old = row('egg', 2, 'pcs', 3);
    expect(into('egg', [old], { found: true }).inventory_id).toBe(old.id);
  });
});

it('a dash or a fraction is no part of the name', () => {
  expect(['可乐 -3瓶', '豆腐 1/2盒', '西瓜 三个半', '鸡蛋 1/2个', '面粉 1 1/2杯', '糖 ½勺'].map(line)).toEqual([
    ['cola', 3, 'bottle'], ['tofu', 0.5, 'box'], ['西瓜', 3.5, 'pcs'].map((x) => (x === '西瓜' ? (getIngredient('watermelon')?.key ?? x) : x)), ['egg', 0.5, 'pcs'], ['flour', 1.5, 'cup'], ['sugar', 0.5, 'tbsp'],
  ]);
  expect(parseItemLine('卫生纸 -3')).toMatchObject({ name: '卫生纸', qty: 3 });
});

it('food is used up when none is left anywhere', () => {
  const fridge = { ...item('chicken_breast', 500, 'g'), location: 'fridge' as const };
  const freezer = { ...item('chicken_breast', 1000, 'g'), location: 'freezer' as const };
  const taken = (b: number) => [{ inventory_id: fridge.id, amount: 500 }, { inventory_id: freezer.id, amount: b }];
  expect(noneLeft(fridge, taken(700), [fridge, freezer])).toBe(false);
  expect(noneLeft(fridge, taken(1000), [fridge, freezer])).toBe(true);
});

describe('a whole recipe pasted into the ingredients', () => {
  it('goes where it belongs', () => {
    expect(splitRecipe('香煎鸡胸肉（3人份）\n食材：\n鸡胸肉 400克\n西兰花 1个\n盐 适量\n黑胡椒少许\n做法：\n1. 鸡胸肉横切成两片，加盐和生抽腌15分钟\n2. 热锅下油\n\n3、静置3分钟后切片装盘')).toEqual({
      title: '香煎鸡胸肉', servings: 3, minutes: null,
      ingredients: ['鸡胸肉 400克', '西兰花 1个', '盐 适量', '黑胡椒少许'],
      steps: ['鸡胸肉横切成两片，加盐和生抽腌15分钟', '热锅下油', '静置3分钟后切片装盘'],
    });
    expect(splitRecipe('【用料】\n西兰花1个、蒜3瓣\n【步骤】\n第一步：焯水\n第二步：炒')).toMatchObject({ title: null, ingredients: ['西兰花1个', '蒜3瓣'], steps: ['焯水', '炒'] });
    expect(splitRecipe('Garlic Broccoli\nServes 4\nIngredients\n1 head broccoli\n3 cloves garlic, minced\nInstructions:\n1. Boil.\n2) Fry for 2 minutes.')).toEqual({
      title: 'Garlic Broccoli', servings: 4, minutes: null, ingredients: ['1 head broccoli', '3 cloves garlic, minced'], steps: ['Boil.', 'Fry for 2 minutes.'],
    });
  });
  it('a plain list is left alone', () => {
    expect(splitRecipe('鸡蛋 3个\n番茄 2个\n葱 1根?\n盐 适量')).toBe(null);
    expect(['食材：', '做法', '## Ingredients', '主料（两人份）：'].map(isRecipeHeading)).toEqual([true, true, true, true]);
    expect(['方便面 1包', '食材包 1个', '鸡蛋'].map(isRecipeHeading)).toEqual([false, false, false]);
  });
});
