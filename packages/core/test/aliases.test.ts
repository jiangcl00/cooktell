import { afterEach, describe, expect, it } from 'vitest';
import { applyMutation, emptyData, foodKey, isAvoided, matchKeyOf, planIntake, planShoppingAdd, resolveIngredientKey, searchIngredients, setAliases, withAlias } from '../src';
import type { Family, InventoryItem } from '../src';

describe('other names the family uses', () => {
  afterEach(() => setAliases({}));
  const row = (name: string, key: string | null) =>
    ({ id: name, name, ingredient_key: key, quantity: 1, unit: 'bottle', location: 'fridge', expires_on: null, note: null }) as unknown as InventoryItem;

  it('takes several, for things in the catalog', () => {
    let map = withAlias(undefined, 'bok_choy', '矮脚菜', true);
    map = withAlias(map, 'bok_choy', ' 奶油小白 ', true);
    expect(map).toEqual({ bok_choy: ['矮脚菜', '奶油小白'] });
    setAliases(map);
    for (const n of ['矮脚菜', '奶油小白', '新鲜矮脚菜']) expect(resolveIngredientKey(n)).toBe('bok_choy');
    expect(searchIngredients('奶油小', 'zh')[0].key).toBe('bok_choy');
    setAliases(withAlias(map, 'bok_choy', '矮脚菜', false));
    expect(resolveIngredientKey('矮脚菜')).toBeNull();
    expect(resolveIngredientKey('奶油小白')).toBe('bok_choy');
  });

  it('and for things the catalog does not know', () => {
    const key = foodKey('神秘酱');
    setAliases(withAlias(withAlias({}, key, '秘酱', true), key, '外婆酱', true));
    expect(resolveIngredientKey('秘酱')).toBeNull(); // still nothing in the catalog
    expect(matchKeyOf('外婆酱', null)).toBe(matchKeyOf('秘酱', null));
    const ops = planIntake([{ name: '秘酱', key: null, qty: 2, unit: 'bottle' }], [row('神秘酱', null)], '2026-12-27', () => 'x');
    expect(ops[0]).toMatchObject({ inventory_id: '神秘酱', add: 2 });
    const list = planShoppingAdd([{ name: '外婆酱', key: null, qty: null, unit: null }, { name: '神秘酱', key: null, qty: null, unit: null }], [], null, () => 'y');
    expect(list.inserts).toHaveLength(1);
    expect(isAvoided({ name: '外婆酱' }, ['神秘酱'])).toBe(true);
  });

  it('a name means one thing, and brings its own names along', () => {
    let map = withAlias({ egg: ['蛋蛋'] }, 'n:甲', '乙', true);
    map = withAlias(map, 'bok_choy', '蛋蛋', true);
    expect(map).toEqual({ 'n:甲': ['乙'], bok_choy: ['蛋蛋'] });
    expect(withAlias(map, 'bok_choy', '甲', true)).toEqual({ bok_choy: ['蛋蛋', '甲', '乙'] });
    expect(withAlias({}, 'n:甲', '甲', true)).toEqual({});
  });

  it('is kept with the other family settings', () => {
    const fam = { id: 'f', settings: { nicknames: { egg: '蛋' } } } as unknown as Family;
    const d = applyMutation({ ...emptyData(), family: fam }, { t: 'alias.set', key: 'egg', name: '蛋蛋', on: true }, { now: '', userId: null, familyId: 'f' });
    expect(d.family!.settings).toEqual({ nicknames: { egg: '蛋' }, aliases: { egg: ['蛋蛋'] } });
  });
});
