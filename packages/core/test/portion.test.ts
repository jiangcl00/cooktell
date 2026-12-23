import { expect, it } from 'vitest';
import { applyMutation, BUILTIN_RECIPES, dayPortion, DISH_KINDS, dishKinds, eatersOn, emptyData, withDayPeople, type Family, type PlanItem, type Recipe } from '../src';

const plan = (id: string, servings: number, done = false) => ({ id, recipe_id: `builtin:${id}`, servings, done, day: '2026-12-22' }) as PlanItem;
const own = (ingredients: Recipe['ingredients'], minutes = 10) => ({ id: 'own', family_id: 'f', title: 'x', servings: 2, minutes, tags: [], ingredients, steps: [] }) as Recipe;
const pork = (qty: number | null) => [{ key: 'pork', name: '猪肉', qty, unit: qty == null ? 'some' : 'g' }];

it('sorts dishes into main, everyday and guests', () => {
  for (const k of DISH_KINDS) expect(BUILTIN_RECIPES.filter((r) => dishKinds(r).includes(k)).length).toBeGreaterThan(5);
  const by = (id: string) => dishKinds(BUILTIN_RECIPES.find((r) => r.id === `builtin:${id}`)!);
  expect(by('braised-pork')).toContain('main');
  // a filter that lets everything through is no filter
  for (const k of DISH_KINDS) expect(BUILTIN_RECIPES.every((r) => dishKinds(r).includes(k))).toBe(false);
  expect(by('tomato-egg')).toEqual(['home']);
  expect(dishKinds(own(pork(500)))).toContain('main');
  expect(dishKinds(own(pork(150)))).toEqual(['home']);
  // the family has the last word, "none of these" included
  expect(dishKinds(own(pork(500)), { dishKinds: { own: [] } })).toEqual([]);
});

it('says when a day is a lot for the people eating', () => {
  const day = (plans: PlanItem[], n: number) => dayPortion(plans, BUILTIN_RECIPES, n);
  // an ordinary day for two raises nothing
  expect(day([plan('tomato-egg', 2), plan('pepper-pork', 2), plan('garlic-greens', 2)], 2).much).toBeNull();
  const feast = [plan('braised-pork', 3), plan('sweet-sour-ribs', 2), plan('beef-potato-stew', 3)];
  expect(day(feast, 2).much).toBe('animal');
  expect(day(feast, 8).much).toBeNull();
  // what is already cooked was eaten too
  expect(day([plan('braised-pork', 3, true)], 1).animal).toBe(day([plan('braised-pork', 3)], 1).animal);
  // more servings, more food
  expect(day([plan('pepper-pork', 4)], 2).animal).toBe(2 * day([plan('pepper-pork', 2)], 2).animal);
  expect(dayPortion([{ recipe_id: 'own', servings: 2 } as PlanItem], [own(pork(null))], 2)).toMatchObject({ unknown: 1, total: 0, much: null });
});

it('knows how many eat', () => {
  expect(eatersOn('2026-12-22', {}, 1)).toBe(2);
  expect(eatersOn('2026-12-22', {}, 4)).toBe(4);
  expect(eatersOn('2026-12-22', { people: 1 }, 4)).toBe(1);
  expect(eatersOn('2026-12-22', { people: 3, dayPeople: { '2026-12-22': 8 } }, 4)).toBe(8);
  expect(withDayPeople({ '2026-11-01': 5, '2026-12-21': 6, '2026-12-22': 8 }, '2026-12-22', null)).toEqual({ '2026-12-21': 6 });
  const fam = { id: 'f', settings: {} } as unknown as Family;
  const ctx = { now: '', userId: null, familyId: 'f' };
  let d = applyMutation({ ...emptyData(), family: fam }, { t: 'people.set', day: '2026-12-22', n: 6 }, ctx);
  d = applyMutation(d, { t: 'kind.set', id: 'builtin:tomato-egg', kinds: ['guest', 'main'] }, ctx);
  expect(d.family!.settings).toMatchObject({ dayPeople: { '2026-12-22': 6 }, dishKinds: { 'builtin:tomato-egg': ['main', 'guest'] } });
});
