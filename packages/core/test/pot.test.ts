import { describe, expect, it } from 'vitest';
import { dayIntake, dayPortion, dishesOn, lackingGroups, planOutlook, POT_DISHES, POT_KINDS, potId, potKindOf, type PlanItem } from '../src';

const DAY = '2027-01-01';
const plan = (recipe_id: string) => ({ id: recipe_id, recipe_id, servings: 3, done: false, day: DAY, created_at: '', updated_at: '' }) as PlanItem;
const plans = [plan(potId('hotpot'))];

describe('dishes without a fixed list of ingredients', () => {
  it('have an id that leads back to the kind', () => {
    for (const k of POT_KINDS) expect(potKindOf(potId(k))).toBe(k);
    expect(potKindOf('builtin:tomato-egg')).toBeNull();
    expect(POT_DISHES.map((r) => r.id)).toEqual(POT_KINDS.map(potId));
  });
  it('are on the menu and ask for nothing to be bought', () => {
    const { meals, wants } = planOutlook(plans, [...POT_DISHES], [], [], { today: DAY });
    expect(meals.map((m) => m.recipe?.title)).toEqual(['火锅']);
    expect(meals[0].missing).toEqual([]);
    expect(wants).toEqual([]);
  });
  it('do not make the day look short of anything, or small', () => {
    expect(lackingGroups(plans, POT_DISHES, 2)).toEqual([]);
    expect(dayPortion(plans, POT_DISHES, 2)).toMatchObject({ unknown: 1, much: null });
    expect(dayIntake(dishesOn(DAY, plans, [], DAY), POT_DISHES)).toMatchObject({ known: false, least: true });
  });
});
