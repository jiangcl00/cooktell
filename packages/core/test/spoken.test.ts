import { describe, expect, it } from 'vitest';
import {
  applyMutation, BUILTIN_RECIPES, emptyData, indexInventory, INGREDIENTS, matchRecipe, parseItemLine, parseItemList, POOL_RECIPES, stockLine, undoIntake, type InventoryItem,
} from '../src';

const short = (text: string) => parseItemList(text).map((p) => [p.name, p.qty, p.unit].filter((x) => x != null).join(' '));

describe('a list said in one go', () => {
  it.each([
    ['鸡蛋六个番茄三个猪肉一斤', ['鸡蛋 6 pcs', '番茄 3 pcs', '猪肉 1 jin']],
    ['鸡蛋6个西红柿3个牛奶1瓶', ['鸡蛋 6 pcs', '西红柿 3 pcs', '牛奶 1 bottle']],
    ['六个鸡蛋三个番茄和两斤半猪肉', ['鸡蛋 6 pcs', '番茄 3 pcs', '猪肉 2.5 jin']],
    ['家里有六个鸡蛋，还有半只鸡。然后一把葱', ['鸡蛋 6 pcs', '鸡 0.5 whole', '葱 1 bunch']],
    ['鸡蛋 六个 西红柿 三个', ['鸡蛋 6 pcs', '西红柿 3 pcs']],
    ['鸡蛋六个番茄三个还有牛奶', ['鸡蛋 6 pcs', '番茄 3 pcs', '牛奶']],
    ['鸡蛋番茄土豆', ['鸡蛋', '番茄', '土豆']],
    ['鸡蛋和番茄', ['鸡蛋', '番茄']],
    ['鸡蛋 番茄', ['鸡蛋', '番茄']],
    ['五花肉五百克三文鱼两块', ['五花肉 500 g', '三文鱼 2 piece']],
    ['虾二百五十克', ['虾 250 g']],
    ['一桶牛奶', ['牛奶 1 bottle']],
    ['six eggs three tomatoes and a pound of pork', ['eggs 6', 'tomatoes 3', 'pork 1 lb']],
    ['Six eggs, three tomatoes, and two bottles of milk.', ['eggs 6', 'tomatoes 3', 'milk 2 bottle']],
    ['a dozen eggs and half a pound of shrimp', ['eggs 12', 'shrimp 0.5 lb']],
    ['eggs 6 tomatoes 3', ['eggs 6', 'tomatoes 3']],
    ['eggs milk and bread', ['eggs', 'milk', 'bread']],
  ])('%s', (text, want) => {
    expect(short(text)).toEqual(want);
  });

  it.each(['土豆牛腩 2盒', '牛肉面', '鸡蛋面 1包', '葱油饼 3个', '和牛 500克', '有机蔬菜 1袋', '三文鱼', '四季豆 半斤', '八宝粥 2罐', '牛奶 2瓶 1L', 'half and half 1 bottle', 'egg noodles', '2% milk', 'chicken noodle soup 2 cans', '6 large eggs', '千张 1包', '半只鸡'])(
    'one thing stays one thing: %s',
    (text) => expect(parseItemList(text)).toHaveLength(1),
  );

  it('no food we know falls apart, with or without an amount', () => {
    for (const d of INGREDIENTS) {
      for (const n of [d.zh, d.en, ...(d.alias ?? [])]) {
        expect(parseItemList(n).map((p) => p.name), n).toEqual([n.trim()]);
        const [p, ...more] = parseItemList(/[一-鿿]/.test(n) ? `${n}两个` : `${n} 2`);
        expect([more.length, p.key, p.qty], n).toEqual([0, d.key, 2]);
      }
    }
  });
  it('a recipe line in that order too', () => expect(parseItemLine('两勺生抽')).toMatchObject({ key: 'soy_sauce', qty: 2, unit: 'tbsp' }));
});

it('"we do have that" settles the line, for every line of every dish, and can be taken back', () => {
  const today = '2026-12-26';
  const ctx = { now: `${today}T00:00:00Z`, userId: null, familyId: 'f' };
  let n = 0;
  const id = () => `n${++n}`;
  for (const recipe of [...BUILTIN_RECIPES, ...POOL_RECIPES]) {
    for (const scale of [1, 1 / 3, 1.7]) {
      const opts = { today, scale, assumeStaples: false, assumeAromatics: false };
      // nothing at home, or a little of everything in the units it is usually kept in
      const little = recipe.ingredients.map((i) => ({ id: id(), name: i.name, ingredient_key: i.key, quantity: 0.01, unit: i.unit === 'g' ? 'kg' : (i.unit ?? 'pcs'), location: 'fridge', expires_on: null }) as InventoryItem);
      for (const inventory of [[], little]) {
        const m = matchRecipe(recipe, indexInventory(inventory), opts);
        for (const l of m.missing) {
          const ops = stockLine(l, l.ing.name, inventory, today, id);
          const data = applyMutation({ ...emptyData(), inventory }, { t: 'intake', ops }, ctx);
          const after = matchRecipe(recipe, indexInventory(data.inventory), opts);
          expect(after.lines[m.lines.indexOf(l)].state, `${recipe.title} ${l.ing.name} ×${scale}`).toBe('ok');
          const back = undoIntake(ops).reduce((d, x) => applyMutation(d, x, ctx), data).inventory;
          expect(back.map((i) => i.quantity)).toEqual(inventory.map((i) => i.quantity));
        }
      }
    }
  }
});
