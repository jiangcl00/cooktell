import { afterEach, describe, expect, it } from 'vitest';
import {
  addDays, applyMutation, categoryKey, categoryOfItem, displayName, emptyData, getIngredient, looksLikeReceipt, parseItemLine, parseReceipt,
  INGREDIENTS, planIntake, resolveIngredientKey, setCategories, setNicknames, unitChoices, uuid, type Family, type InventoryItem,
} from '../src';

const TODAY = '2026-12-22';
const add = (name: string, location: 'freezer' | null = null, stock: InventoryItem[] = []) => {
  const p = parseItemLine(name)!;
  return planIntake([{ name: p.name, key: p.key, qty: p.qty, unit: p.unit, location }], stock, TODAY, uuid)[0];
};

describe('frozen things', () => {
  it('go to the freezer and keep for months', () => {
    expect(add('冷冻鸡翅 6个').item).toMatchObject({ ingredient_key: 'chicken_wing', location: 'freezer', expires_on: addDays(TODAY, 90) });
    expect(add('速冻包子 1袋').item).toMatchObject({ location: 'freezer', expires_on: addDays(TODAY, 90) });
    expect(add('猪肉 500g', 'freezer').item.expires_on).toBe(addDays(TODAY, 90));
    expect(add('猪肉 500g').item).toMatchObject({ location: 'fridge', expires_on: addDays(TODAY, 3) });
  });
  it('do not merge into the fresh ones in the fridge', () => {
    const fresh = { ...add('鸡翅 5个').item, note: null, family_id: 'f', created_at: '', updated_at: '', updated_by: null } as InventoryItem;
    expect(add('冷冻鸡翅 6个', null, [fresh]).inventory_id).toBeNull();
    expect(add('鸡翅 6个', null, [fresh]).inventory_id).toBe(fresh.id);
  });
});

describe('dry goods and units', () => {
  it('knows dried goods, also in rows added before it did', () => {
    expect(resolveIngredientKey('干香菇')).toBe('dried_shiitake');
    expect(resolveIngredientKey('香菇')).toBe('shiitake');
    expect(categoryOfItem({ name: '梅干菜', ingredient_key: null })).toBe('dry');
    expect(categoryOfItem({ name: '干笋', ingredient_key: null })).toBe('dry');
    expect(categoryOfItem({ name: '饼干', ingredient_key: null })).toBe('other');
  });
  it('puts the usual units first and lists every unit once', () => {
    const g = unitChoices('pcs', getIngredient('egg'));
    expect(g[0]).toEqual({ group: 'usual', units: ['pcs', 'whole'] });
    const all = g.flatMap((x) => x.units);
    expect(new Set(all).size).toBe(all.length);
    expect(all).toContain('meal');
    expect(parseItemLine('剩菜 2顿')).toMatchObject({ name: '剩菜', qty: 2, unit: 'meal' });
  });
});

describe('nicknames', () => {
  afterEach(() => setNicknames({}));
  it('show everywhere, and typing one finds the ingredient', () => {
    const fam = { id: 'f', settings: { hideBuiltin: true, nicknames: { egg: '蛋蛋' } } } as unknown as Family;
    const ctx = { now: '', userId: null, familyId: 'f' };
    let d = applyMutation({ ...emptyData(), family: fam }, { t: 'name.set', key: 'bok_choy', name: ' 青青 ' }, ctx);
    expect(d.family!.settings).toEqual({ hideBuiltin: true, nicknames: { egg: '蛋蛋', bok_choy: '青青' } });
    setNicknames(d.family!.settings.nicknames!);
    expect(displayName({ name: '上海青', key: 'bok_choy' }, 'zh')).toBe('青青');
    expect(resolveIngredientKey('青青')).toBe('bok_choy');
    d = applyMutation(d, { t: 'name.set', key: 'bok_choy', name: null }, ctx);
    setNicknames(d.family!.settings.nicknames!);
    expect(displayName({ name: '上海青', key: 'bok_choy' }, 'zh')).toBe('上海青');
    expect(resolveIngredientKey('青青')).toBeNull();
  });
});

describe('receipts', () => {
  const names = (s: string) => parseReceipt(s).map((p) => [p.name, p.qty, p.unit]);
  it('reads a Chinese receipt', () => {
    const r = '永辉超市\n单号 20261222001\n2026-12-22 18:30\n品名 数量 金额\n鸡蛋 1盒 12.80\n6901234567890 西红柿 0.525kg 4.15\n酸奶 2 15.60\n合计 32.55\n微信支付 32.55\n谢谢惠顾';
    expect(looksLikeReceipt(r)).toBe(true);
    expect(names(r)).toEqual([['鸡蛋', 1, 'box'], ['西红柿', 0.525, 'kg'], ['酸奶', 2, null]]);
  });
  it('reads an English receipt, also when prices came out on their own lines', () => {
    expect(names('TRADER JOE\'S STORE\nEGGS LARGE 3.99 F\nBANANAS\n2.13 lb @ $0.69 /lb\n1.47\nMILK 004120 $4.29\nSUBTOTAL 9.75\nTAX 0.00\nVISA 9.75')).toEqual([
      ['EGGS LARGE', null, null], ['BANANAS', null, null], ['MILK', null, null],
    ]);
  });
  it('leaves typed lists alone', () => expect(looksLikeReceipt('鸡蛋 6个\n猪肉 0.5kg\n牛奶 1瓶')).toBe(false));
});

describe('categories the family chooses', () => {
  afterEach(() => setCategories({}));
  const set = (item: { name: string; ingredient_key: string | null }, cat: 'meat' | 'other' | null, from = {}) => {
    const fam = { id: 'f', settings: { nicknames: { egg: '蛋蛋' }, categories: from } } as unknown as Family;
    const d = applyMutation({ ...emptyData(), family: fam }, { t: 'cat.set', key: categoryKey(item), cat }, { now: '', userId: null, familyId: 'f' });
    expect(d.family!.settings.nicknames).toEqual({ egg: '蛋蛋' });
    setCategories(d.family!.settings.categories!);
    return d.family!.settings.categories!;
  };
  it('sorts unknown things, and remembers for the next time', () => {
    const tongue = { name: '神秘东西', ingredient_key: null };
    expect(categoryOfItem(tongue)).toBe('unsorted');
    expect(add('神秘东西 1个').item).toMatchObject({ location: 'fridge', expires_on: addDays(TODAY, 7) });
    const saved = set(tongue, 'meat');
    expect(categoryOfItem({ name: ' 神秘东西 ', ingredient_key: null })).toBe('meat');
    expect(add('神秘东西 1个').item.expires_on).toBe(addDays(TODAY, 3));
    expect(set(tongue, null, saved)).toEqual({});
    expect(categoryOfItem(tongue)).toBe('unsorted');
  });
  it('can move known things too, and ignores a category it does not know', () => {
    const egg = { name: '鸡蛋', ingredient_key: 'egg' };
    set(egg, 'other');
    expect(categoryOfItem(egg)).toBe('other');
    expect(add('鸡蛋 6个').item.location).toBe('fridge');
    setCategories({ egg: 'nonsense' });
    expect(categoryOfItem(egg)).toBe('egg_dairy');
  });
});

describe('names the catalog does not know', () => {
  const cat = (name: string) => categoryOfItem({ name, ingredient_key: resolveIngredientKey(name) });
  it.each([
    ['meat', '牛腱 鸡爪 炸鸡块 牛舌 羊蝎子肉 猪蹄 肥牛卷 牛肉丸 猪肉松 牛肉干 冷冻牛腱（大）'],
    ['seafood', '虹鳟鱼 鳕鱼 小龙虾 大闸蟹 生蚝 虾滑 鱼丸 扇贝'],
    ['veg', '鸡毛菜 油麦菜 螺丝椒 杏鲍菇 牛肝菌 贝贝南瓜 芦笋 秋葵 茼蒿 芋头'],
    ['fruit', '西瓜 草莓 牛油果 猕猴桃 葡萄 哈密瓜 火龙果'],
    ['egg_dairy', '皮蛋 咸鸭蛋 羊奶 淡奶油'],
    ['grain', '螺蛳粉 牛肉面 小米 手抓饼 速冻包子 鲜肉馄饨 燕麦'],
    ['soy', '油豆腐 千张 豆浆'],
    ['seasoning', '牛肉酱 五香粉 火锅底料 鱼露 孜然'],
    ['dry', '芒果干 干笋 开心果 蜜枣'],
    ['other', '薯片 橙汁 奶茶 矿泉水'],
    ['unsorted', '神秘东西'],
  ])('%s', (want, names) => {
    for (const n of names.split(' ')) expect([n, cat(n)]).toEqual([n, want]);
  });
  it('puts them away accordingly', () => {
    expect(add('牛腱 3个').item).toMatchObject({ location: 'fridge', expires_on: addDays(TODAY, 3) });
    expect(add('牛腱 3个', 'freezer').item.expires_on).toBe(addDays(TODAY, 90));
    expect(add('螺蛳粉 2包').item).toMatchObject({ location: 'pantry', expires_on: null });
  });
});

it('no two ingredients share a key', () => {
  const keys = INGREDIENTS.map((i) => i.key);
  expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
  expect(resolveIngredientKey('千张')).toBe('tofu_skin');
  expect(categoryOfItem({ name: '腐竹', ingredient_key: resolveIngredientKey('腐竹') })).toBe('dry');
});
