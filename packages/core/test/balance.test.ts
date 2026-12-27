import { describe, expect, it } from 'vitest';
import {
  BUILTIN_RECIPES, COURSES, courseOf, lackingGroups, rankRecipes, suggestDishes, withCourse,
  type PlanItem, type Recipe,
} from '../src';

const DAY = '2026-12-26';
const plan = (id: string, servings = 2) => ({ id, recipe_id: `builtin:${id}`, servings, done: false, day: DAY }) as PlanItem;
const builtin = (id: string) => BUILTIN_RECIPES.find((r) => r.id === `builtin:${id}`)!;
const own = (title: string, ings: Array<[string, string | null, number | null, string]>, tags: string[] = []) =>
  ({ id: title, family_id: 'f', title, servings: 2, minutes: 10, tags, steps: [], ingredients: ings.map(([name, key, qty, unit]) => ({ name, key, qty, unit })) }) as Recipe;

describe('staple, meat and vegetable dishes', () => {
  it('sorts the built-in dishes', () => {
    for (const c of COURSES) expect(BUILTIN_RECIPES.filter((r) => courseOf(r) === c).length).toBeGreaterThan(2);
    expect(['egg-fried-rice', 'scallion-oil-noodles'].map((x) => courseOf(builtin(x)))).toEqual(['staple', 'staple']);
    expect(['mapo-tofu', 'minced-pork-eggplant', 'steamed-fish', 'wintermelon-rib-soup'].map((x) => courseOf(builtin(x)))).toEqual(['meat', 'meat', 'meat', 'meat']);
    expect(['tomato-egg', 'garlic-greens', 'hand-torn-cabbage'].map((x) => courseOf(builtin(x)))).toEqual(['veg', 'veg', 'veg']);
  });
  it('tells a family dish by its name and ingredients, and by what the family said', () => {
    expect(courseOf(own('牛肉面', [['牛肉', 'beef', 200, 'g']]))).toBe('staple');
    expect(courseOf(own('蒜蓉粉丝虾', [['虾', 'shrimp', 300, 'g'], ['粉丝', 'vermicelli', 50, 'g']]))).toBe('meat');
    expect(courseOf(own('蒸红薯', [['红薯', 'sweet_potato', 2, 'pcs']]))).toBe('staple');
    expect(courseOf(own('土豆丝', [['土豆', 'potato', 2, 'pcs'], ['盐', 'salt', null, 'some']]))).toBe('veg');
    const r = own('牛肉面', [['牛肉', 'beef', 200, 'g']], ['quick', 'staple']);
    expect(withCourse(r.tags, 'meat')).toEqual(['quick', 'meat']);
    expect(courseOf({ ...r, tags: withCourse(r.tags, 'meat') })).toBe('meat');
  });
});

describe('a balanced day', () => {
  const lack = (...p: PlanItem[]) => lackingGroups(p, BUILTIN_RECIPES, 2);
  it('says what the day leaves out', () => {
    expect(lack()).toEqual([]);
    expect(lack(plan('braised-pork', 3))).toEqual(['fiber', 'carb']);
    expect(lack(plan('garlic-greens'))).toEqual(['protein', 'carb']);
    expect(lack(plan('scallion-oil-noodles', 2))).toEqual(['fiber', 'protein']);
    expect(lack(plan('tomato-egg'), plan('egg-fried-rice'))).toEqual([]);
    // more people than servings is a question of amount, not of the mix
    expect(lackingGroups([plan('tomato-egg'), plan('egg-fried-rice')], BUILTIN_RECIPES, 8)).toEqual([]);
    // a deleted dish could have been anything
    expect(lack(plan('gone'))).toEqual([]);
  });
  it('suggests dishes that bring it, not the ones already planned', () => {
    const ranked = rankRecipes(BUILTIN_RECIPES, [], { today: DAY });
    const got = suggestDishes(['fiber', 'carb'], ranked, new Set(['builtin:garlic-greens']));
    expect(got).toHaveLength(3);
    expect(new Set(got.map((m) => courseOf(m.recipe)))).toEqual(new Set(['veg', 'staple']));
    expect(got.map((m) => m.recipe.id)).not.toContain('builtin:garlic-greens');
    for (const g of ['fiber', 'protein', 'carb'] as const) {
      const [m] = suggestDishes([g], ranked, new Set());
      expect(lackingGroups([plan(m.recipe.id.slice(8), m.recipe.servings)], BUILTIN_RECIPES, 2)).not.toContain(g);
    }
  });
});
