import { describe, expect, it } from 'vitest';
import { cookHistory, dayIntake, dishesOn, type CookEntry, type PlanItem, type Recipe } from '../src';

const today = '2026-12-27';
const at = (day: string, h = 12) => new Date(`${day}T${String(h).padStart(2, '0')}:00:00`).toISOString();
const plan = (id: string, day: string, recipe_id: string, done = false, updated = at(day)): PlanItem =>
  ({ id, family_id: 'f', day, recipe_id, servings: 2, done, note: null, created_at: at(day), updated_at: updated, updated_by: null });
const log = (id: string, day: string, recipe_id: string): CookEntry =>
  ({ id, family_id: 'f', recipe_id, recipe_title: recipe_id, servings: 4, cooked_by: null, cooked_at: at(day) });
const dish = (id: string, over: Partial<Recipe> = {}): Recipe =>
  ({ id, family_id: 'f', title: id, servings: 2, minutes: null, tags: [], steps: [], ingredients: [{ key: 'egg', name: '鸡蛋', qty: 2, unit: 'pcs' }], ...over });
const ids = (day: string, plans: PlanItem[], cooked: CookEntry[]) => dishesOn(day, plans, cooked, today).map((d) => d.id).sort();

describe('the dishes of a day', () => {
  it('counts the menu from today on, and only what was cooked before', () => {
    const plans = [plan('a', today, 'x'), plan('b', '2026-12-28', 'x'), plan('c', '2026-12-26', 'x'), plan('d', '2026-12-26', 'y', true)];
    expect(ids(today, plans, [])).toEqual(['a']);
    expect(ids('2026-12-28', plans, [])).toEqual(['b']);
    expect(ids('2026-12-26', plans, [])).toEqual(['d']);
  });

  it('counts a cooked dish once, with the servings that were cooked, and adds what was not planned', () => {
    const plans = [plan('a', today, 'x', true)];
    const cooked = [log('l1', today, 'x'), log('l2', today, 'z')];
    expect(ids(today, plans, cooked)).toEqual(['a', 'l2']);
    expect(dishesOn(today, plans, cooked, today).find((d) => d.id === 'a')!.servings).toBe(4);
    expect(cookHistory(cooked, plans, today)[0].dishes).toHaveLength(2);
  });

  it('counts a dish made ahead on the day it is for', () => {
    const plans = [plan('a', '2026-12-28', 'x', true, at(today))];
    const cooked = [log('l1', today, 'x')];
    expect(ids(today, plans, cooked)).toEqual([]);
    expect(ids('2026-12-28', plans, cooked)).toEqual(['a']);
  });
});

describe('what a day comes to', () => {
  const day = (...recipes: Recipe[]) => dayIntake(recipes.map((r) => ({ id: r.id, recipe_id: r.id, servings: 4, plan: null })), recipes);

  it('adds up the dishes in the servings made', () => {
    const n = day(dish('a'), dish('b'));
    expect(n.total.kcal).toBeCloseTo(2 * 4 * 71.5); // four eggs each
    expect(n).toMatchObject({ known: true, least: false });
  });

  it('says when something is missing from the sum', () => {
    const odd = dish('odd', { ingredients: [{ key: null, name: '神秘粉', qty: 5, unit: 'g' }] });
    expect(day(dish('a'), odd)).toMatchObject({ known: true, least: true });
    expect(day(odd)).toMatchObject({ known: false, least: true });
    expect(dayIntake([{ id: '1', recipe_id: 'gone', servings: 2, plan: null }], [])).toMatchObject({ known: false, least: true });
  });
});
