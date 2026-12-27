import { expect, it } from 'vitest';
import {
  BUILTIN_RECIPES, dishNutrients, explorePool, foodAtHome, fromPool, getIngredient, INGREDIENTS, isUnit, needsFood, POOL_RECIPES, takenFromPool, type InventoryItem, type Recipe,
} from '../src';

const TODAY = '2026-12-26';
const opts = { today: TODAY, assumeStaples: true, assumeAromatics: true };
const inv = (key: string, quantity: number, unit: string, expires_on: string | null = null) => ({ id: key, name: getIngredient(key)!.zh, ingredient_key: key, quantity, unit, expires_on }) as InventoryItem;
const explore = (items: InventoryItem[], avoid: string[] = []) => explorePool(items, { avoid }, opts);

it('every dish of the pool is complete, in both languages', () => {
  const all = [...BUILTIN_RECIPES, ...POOL_RECIPES];
  expect(new Set(all.map((r) => r.id)).size).toBe(all.length);
  expect(new Set(all.map((r) => r.title)).size).toBe(all.length);
  expect(new Set(all.map((r) => r.title_en)).size).toBe(all.length);
  for (const r of POOL_RECIPES) {
    expect(r.id, r.title).toMatch(/^pool:[a-z-]+$/);
    expect(r.steps.length, r.title).toBeGreaterThan(1);
    expect(r.steps_en!.length, r.title).toBe(r.steps.length);
    for (const s of [...r.steps, ...r.steps_en!]) expect(s.trim().length, r.title).toBeGreaterThan(3);
    expect(r.steps_en!.join(' '), r.title).not.toMatch(/[\u4e00-\u9fff]/);
    expect(new Set(r.ingredients.map((i) => i.key)).size, r.title).toBe(r.ingredients.length);
    for (const i of r.ingredients) {
      if (i.unit !== 'some') expect(isUnit(i.unit) && i.qty! > 0, `${r.title} ${i.name}`).toBe(true);
    }
    expect(foodLines(r), r.title).toBeGreaterThan(0);
    const n = dishNutrients(r);
    expect(n.total.kcal / r.servings, r.title).toBeGreaterThan(5);
    expect(n.total.kcal / r.servings, r.title).toBeLessThan(1100);
  }
});
const foodLines = (r: Recipe) => r.ingredients.filter((i) => !i.optional && !getIngredient(i.key)!.staple).length;

it('nearly everything people cook with is in some dish', () => {
  const used = new Set([...BUILTIN_RECIPES, ...POOL_RECIPES].flatMap((r) => r.ingredients.map((i) => i.key)));
  const without = INGREDIENTS.filter((d) => ['veg', 'meat', 'seafood', 'egg_dairy', 'soy', 'grain'].includes(d.cat) && !used.has(d.key) && !(d.of && used.has(d.of)));
  expect(without.map((d) => d.zh)).toEqual([]);
});

it('what is at home comes first, what has to be used up before that', () => {
  const list = explore([inv('spinach', 300, 'g', '2026-12-27'), inv('beef', 500, 'g'), inv('celery', 400, 'g'), inv('egg', 6, 'pcs')]);
  expect(list).toHaveLength(POOL_RECIPES.length);
  // once a dish uses nothing from home, no later one does
  const firstNone = list.findIndex((f) => f.uses.length === 0);
  expect(list.slice(firstNone).every((f) => f.uses.length === 0)).toBe(true);
  expect(list[0].match.canMake).toBe(true);
  expect(list[0].uses.some((l) => l.mkey === 'spinach')).toBe(true);
  const now = list.filter((f) => f.group === 'now');
  expect(now.map((f) => f.match.recipe.id)).toContain('pool:beef-celery');
  // variety: the first three are not all about the same thing
  expect(new Set(now.slice(0, 3).map((f) => f.uses[0].mkey)).size).toBe(3);
  // seasonings alone are no reason to recommend a dish
  expect(explore([inv('oyster_sauce', 1, 'bottle'), inv('garlic', 2, 'head')]).every((f) => f.group === 'more')).toBe(true);
});

it('leaves out what the family does not eat, and finds dishes by a food', () => {
  expect(explore([], ['海鲜']).some((f) => f.match.lines.some((l) => !l.ing.optional && l.def?.cat === 'seafood'))).toBe(false);
  const withShank = explore([inv('beef_shank', 1000, 'g')]).filter((f) => needsFood(f.match, 'beef_shank'));
  expect(withShank.map((f) => f.match.recipe.id)).toEqual(expect.arrayContaining(['pool:soy-beef-shank', 'pool:beef-celery']));
  expect(foodAtHome(withShank[0].match)).toHaveLength(1);
});

it('a dish taken from the pool is the family\'s own and known by where it came from', () => {
  const beef = POOL_RECIPES.find((r) => r.id === 'pool:beef-celery')!;
  const en = fromPool(beef, 'en', 'x');
  expect([en.title, en.steps[0], en.note]).toEqual(['Beef with celery', beef.steps_en![0], 'pool:beef-celery']);
  const own = { ...fromPool(beef, 'zh', 'x'), family_id: 'f', title: '外婆的芹菜牛肉' } as Recipe; // renamed since
  expect(takenFromPool([own]).get(beef.id)).toBe(own);
  const written = { ...own, note: null, title: '苦瓜炒蛋' } as Recipe; // written by hand before
  expect([...takenFromPool([written]).keys()]).toEqual(['pool:bitter-melon-egg']);
});
