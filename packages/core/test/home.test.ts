import { afterEach, describe, expect, it } from 'vitest';
import {
  atHomeOf, categoryOfItem, defaultLocation, foodKey, HOME_GOODS, homeStock, isUnit, parseItemList, planIntake, resolveIngredientKey, setAliases, setCategories, shelfDays, shelves, usualAmount, withoutRecipe,
  type InventoryItem,
} from '../src';

let n = 0;
const have = (name: string, quantity = 1, unit = 'pack', more: Partial<InventoryItem> = {}): InventoryItem => ({
  id: `h${n++}`, family_id: 'f', name, ingredient_key: null, quantity, unit, location: 'pantry', expires_on: null, note: null, created_at: '', updated_at: '', updated_by: null, ...more,
});
const cat = (name: string) => categoryOfItem({ name, ingredient_key: resolveIngredientKey(name) });
const id = () => `new${n++}`;
afterEach(() => {
  setAliases({});
  setCategories({});
});

describe('household goods', () => {
  it('tells them from food', () => {
    for (const x of ['纸巾', '维达抽纸', '洗发水', '洗衣液', '漱口水', '一次性手套', 'Tide laundry detergent', 'paper towels', 'AA batteries']) expect([x, cat(x)]).toEqual([x, 'home']);
    for (const g of HOME_GOODS) for (const w of [g.zh, g.en, ...(g.alias ?? []), ...(g.maybe ?? [])]) expect([w, cat(w)]).toEqual([w, 'home']);
    for (const x of ['海绵蛋糕', 'sponge cake', '蛋卷', '矿泉水', '纸皮核桃', '水牛奶', '手撕面包', '香皂花菜', '酱油', '肥牛卷', '海苔卷', '手抓饼', '面包', '油条']) expect([x, cat(x)]).not.toEqual([x, 'home']);
  });

  it('has no name that is already a food, and units that exist', () => {
    const names = HOME_GOODS.flatMap((g) => [g.zh, g.en, ...(g.alias ?? []), ...(g.maybe ?? [])].map((x) => x.toLowerCase()));
    expect(new Set(names).size).toBe(names.length);
    for (const x of names) expect([x, resolveIngredientKey(x)]).toEqual([x, null]);
    for (const g of HOME_GOODS) expect(isUnit(g.unit)).toBe(true);
  });

  it('does not put them in the fridge or let them expire', () => {
    const [op] = planIntake([{ name: '纸巾', key: null, qty: null, unit: null }], [], '2026-12-31', id);
    expect(op.item).toMatchObject({ location: 'pantry', expires_on: null, quantity: 1, unit: 'pack' });
    expect(defaultLocation('n:纸巾')).toBe('pantry');
    expect(shelfDays('n:纸巾', 'pantry')).toBe(null);
  });

  it('counts other names of one thing together, in both languages, and a brand apart', () => {
    expect(foodKey('厕纸')).toBe(foodKey('Toilet Paper'));
    expect(foodKey('厨房纸巾')).not.toBe(foodKey('纸巾'));
    const old = have('手纸', 4, 'roll');
    const [op] = planIntake([{ name: '厕纸', key: null, qty: 12, unit: 'roll' }], [old], '2026-12-31', id);
    expect(op).toMatchObject({ inventory_id: old.id, add: 12 });
    expect(planIntake([{ name: '维达纸巾', key: null, qty: 1, unit: 'pack' }], [have('纸巾')], '2026-12-31', id)[0].inventory_id).toBe(null);
  });

  it('reminds of 卷纸 but never counts it as toilet paper, for it may be for the kitchen', () => {
    const rolls = have('卷纸', 4, 'roll');
    expect(planIntake([{ name: '厕纸', key: null, qty: 12, unit: 'roll' }], [rolls], '2026-12-31', id)[0].inventory_id).toBe(null);
    expect(atHomeOf({ name: '厕纸' }, [rolls])).toEqual([rolls]);
    expect(atHomeOf({ name: '卷纸' }, [have('卫生纸', 2, 'roll')])).toHaveLength(1);
    expect(homeStock([rolls, have('卫生纸', 0, 'roll')]).map((i) => i.name)).toEqual(['卫生纸', '卷纸']);
  });

  it('knows kitchen paper by where it is for', () => {
    const stock = [have('厨房纸', 2, 'roll'), have('卫生纸', 6, 'roll'), have('纸巾', 3)];
    for (const x of ['厨房卷纸', '维达厨房卷纸', '厨房用卷纸', '厨房抽纸', 'Bounty kitchen roll']) expect([x, atHomeOf({ name: x }, stock).map((i) => i.name)]).toEqual([x, ['厨房纸']]);
    expect(atHomeOf({ name: '卫生纸' }, [have('厨房卷纸', 6, 'roll')])).toEqual([]);
    expect(foodKey('厨房卷纸')).toBe(foodKey('厨房纸'));
    expect(atHomeOf({ name: '厨房锡纸' }, [...stock, have('锡纸', 1, 'roll')]).map((i) => i.name)).toEqual(['锡纸']);
  });

  it('goes by the unit it is counted in when nobody says one', () => {
    const jar = have('老干妈', 1, 'bottle');
    expect(planIntake([{ name: '老干妈', key: null, qty: null, unit: null }], [jar], '2026-12-31', id)[0]).toMatchObject({ inventory_id: jar.id, add: 1 });
  });

  it('finds what is still at home, whatever the brand', () => {
    const stock = [have('维达纸巾', 3), have('厨房纸', 2, 'roll'), have('洗衣液', 0, 'bottle'), have('老干妈', 1, 'bottle')];
    const names = (x: string) => atHomeOf({ name: x }, stock).map((i) => i.name);
    expect(names('抽纸')).toEqual(['维达纸巾']);
    expect(names('洗衣液')).toEqual([]);
    expect(names('老干妈')).toEqual(['老干妈']);
    expect(names('牙膏')).toEqual([]);
  });

  it('lists what needs buying first, and nothing that is used up while there is more of it', () => {
    const stock = [have('牙膏', 3, 'pcs'), have('鸡蛋', 6, 'pcs', { ingredient_key: 'egg' }), have('洗衣液', 1, 'bottle'), have('湿巾', 0), have('纸巾', 0), have('维达纸巾', 5)];
    expect(homeStock(stock).slice(0, 2).map((i) => i.name)).toEqual(['湿巾', '洗衣液']);
    expect(homeStock(stock)).toHaveLength(4);
  });

  it('takes what the family says is one', () => {
    setCategories({ 'n:小夜灯': 'home' });
    expect(homeStock([have('小夜灯', 2, 'pcs')])).toHaveLength(1);
  });

  it('is no food waiting for a recipe', () => {
    expect(withoutRecipe([have('纸巾'), have('小熊软糖')], []).map((i) => i.name)).toEqual(['小熊软糖']);
  });

  it('has a shelf after shopping only when the family keeps track', () => {
    expect(shelves([have('纸巾')]).home).toEqual([]);
    expect(shelves([have('纸巾')]).other.map((f) => f.name)).toContain('纸巾');
    const home = shelves([have('厕纸', 2, 'roll')], 'zh').home.map((f) => f.name);
    expect(home[0]).toBe('厕纸');
    expect(home).not.toContain('卫生纸'); // the same thing
    expect(home).toContain('洗衣液');
    expect(shelves([], 'en').home[0].name).toBe('Tissues');
    expect(usualAmount(null, '维达卷纸')).toEqual({ qty: 12, unit: 'roll' });
  });

  it('reads them from a list, run together or not', () => {
    const read = (s: string) => parseItemList(s).map((p) => [p.name, p.qty, p.unit]);
    expect(read('卫生纸12卷、抽纸一提')).toEqual([['卫生纸', 12, 'roll'], ['抽纸', 1, 'multi']]);
    expect(read('卷纸 洗衣液')).toEqual([['卷纸', null, null], ['洗衣液', null, null]]);
    expect(read('纸巾 洗衣液 牙膏')).toEqual([['纸巾', null, null], ['洗衣液', null, null], ['牙膏', null, null]]);
    expect(read('纸巾三包洗衣液两瓶鸡蛋十个')).toEqual([['纸巾', 3, 'pack'], ['洗衣液', 2, 'bottle'], ['鸡蛋', 10, 'pcs']]);
    expect(read('蛋卷')).toEqual([['蛋卷', null, null]]);
  });
});
