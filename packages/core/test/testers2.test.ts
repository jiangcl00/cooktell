import { describe, expect, it } from 'vitest';
import { addDays, indexInventory, convert, matchRecipe, parseItemLine, parseItemList, parseReceipt, planCook, planIntake, splitRecipe, todayStr, type InventoryItem, type Recipe } from '../src';

const T = todayStr();
const md = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;

describe('what the second round of testers ran into', () => {
  it('reads 保质期到 as the date it goes off', () => {
    const d = addDays(T, 9);
    const [m, day] = md(d).split('/');
    for (const said of [`保质期到${md(d)}`, `保质期至${m}月${day}日`, `保质期: ${md(d)}`, `保质到${m}月${day}号`]) {
      expect(parseItemLine(`鸡蛋 4个 ${said}`), said).toMatchObject({ name: '鸡蛋', qty: 4, unit: 'pcs', expires: d });
      expect(parseItemList(`牛奶 1000毫升 ${said}`), said).toMatchObject([{ name: '牛奶', qty: 1000, unit: 'ml', expires: d }]);
    }
  });
  it('knows two plates of something, and that frozen is a place', () => {
    const read = (text: string) => parseItemList(text).map((p) => [p.name, p.qty, p.unit, p.location ?? null]);
    expect(read('两盘肥牛冷冻 一包粉丝 半斤虾冷冻 三个玉米')).toEqual([['肥牛', 2, 'box', 'freezer'], ['粉丝', 1, 'pack', null], ['虾', 0.5, 'jin', 'freezer'], ['玉米', 3, 'pcs', null]]);
    expect(read('虾半斤冷冻 鸡蛋6个')).toEqual([['虾', 0.5, 'jin', 'freezer'], ['鸡蛋', 6, 'pcs', null]]);
    expect(read('冷冻虾 半斤')[0][0]).toBe('冷冻虾');
  });
  it('understands the way Americans write it down', () => {
    const read = (text: string) => parseItemList(text).map((p) => [p.key ?? p.name, p.qty, p.unit, p.location ?? null, p.expires ?? null]);
    const d = addDays(T, 9);
    expect(read(`16 oz sour cream best by ${md(d)}`)).toEqual([['sour cream', 16, 'oz', null, d]]);
    expect(read(`half a gallon of milk exp ${md(d)}`)).toEqual([['milk', 0.5, 'gal', null, d]]);
    expect(read('5 lb bag of frozen chicken thighs in freezer')).toEqual([['chicken_thigh', 5, 'lb', 'freezer', null]]);
    expect(read('6 eggs and 1 lb shrimp in the freezer')).toEqual([['egg', 6, null, null, null], ['shrimp', 1, 'lb', 'freezer', null]]);
    expect(read('ground turkey 1 lb in freezer')).toEqual([['ground turkey', 1, 'lb', 'freezer', null]]);
    expect(read('bag of spinach, 2% milk, baby carrots, half a dozen eggs, kidney beans, drained and rinsed').map((x) => x.slice(0, 3))).toEqual([
      ['spinach', 1, 'bag'], ['milk', null, null], ['carrot', null, null], ['egg', 6, null], ['kidney beans', null, null],
    ]);
    expect(convert(1, 'gal', 'cup')).toBe(16);
  });
  it('keeps cans in the cupboard, and paper towels when the family counts them', () => {
    const [can] = planIntake([{ name: 'crushed tomatoes', key: null, qty: 1, unit: 'can' }], [], T, () => 'x');
    expect(can.item).toMatchObject({ location: 'pantry', expires_on: null });
    const receipt = 'COSTCO WHOLESALE\n512515 PAPER TOWEL 19.99 A\n1068083 KS EGGS 24CT 7.99 E\nSUBTOTAL 27.98';
    expect(parseReceipt(receipt).map((p) => p.key)).toEqual(['egg']);
    expect(parseReceipt(receipt, { home: true }).map((p) => p.name)).toEqual(['Paper towel', expect.stringContaining('EGGS')]);
  });
  it('takes the whole time of a recipe, not the preparation', () => {
    const minutes = (top: string) => splitRecipe(`Chili\n${top}\nIngredients\n1 onion\nInstructions\nCook.`)!.minutes;
    expect(minutes('Prep Time: 15 mins\nCook Time: 45 mins\nTotal Time: 1 hour')).toBe(60);
    expect(minutes('Prep 10 min | Total 1 hr 20 min')).toBe(80);
    expect(minutes('25 minutes')).toBe(25);
  });
  it('reads what people in a hurry type', () => {
    expect(parseItemLine('火腿 昨天过期')).toMatchObject({ name: '火腿', expires: addDays(T, -1) });
    expect(parseItemLine('酸奶 已经过期')!.expires).toBeUndefined();
    expect(parseItemLine('豆浆 2027年2月30日到期')).toMatchObject({ name: '豆浆', expires: '2027-02-28' });
    expect(parseItemList('苹果 两三个，橙子　３个，鸡蛋十二个').map((p) => [p.name, p.qty, p.unit])).toEqual([['苹果', 3, 'pcs'], ['橙子', 3, 'pcs'], ['鸡蛋', 12, 'pcs']]);
  });
  it('takes what goes off soon first, also when it is in portions', () => {
    const item = (id: string, quantity: number, days: number, pack?: number) =>
      ({ id, name: '猪肉', ingredient_key: 'pork', quantity, unit: 'g', pack, location: 'fridge', expires_on: addDays(T, days) }) as InventoryItem;
    const dish = { id: 'x', servings: 2, tags: [], steps: [], ingredients: [{ name: '猪肉', key: 'pork', qty: 300, unit: 'g' }] } as unknown as Recipe;
    const cook = (items: InventoryItem[]) => planCook(matchRecipe(dish, indexInventory(items), { today: T })).map((l) => [l.inventory_id, l.amount]);
    expect(cook([item('old', 250, 2, 250), item('new', 600, 7)])).toEqual([['old', 250], ['new', 50]]);
    // nothing is urgent: portions that add up, as before
    expect(cook([item('a', 200, 80, 200), item('b', 300, 90, 300)])).toEqual([['b', 300]]);
  });
});
