import { describe, expect, it } from 'vitest';
import { dayIntake, dayPortion, dishesOn, lackingGroups, planOutlook, POT_DISHES, POT_KINDS, potId, potKindOf, applyMutation, correctPot, emptyData, withPotChange, type Family, type FamilyData, type InventoryItem, type Mutation, type PlanItem, type PotUse } from '../src';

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

describe('what went into a hot pot, afterwards', () => {
  const use = (id: string, amount: number): PotUse => ({ id, name: id, key: null, unit: 'pcs', amount });
  const row = (id: string, quantity: number) => ({ id, name: id, ingredient_key: null, quantity, unit: 'pcs', location: 'fridge', expires_on: null }) as InventoryItem;
  const ctx = { now: '2027-01-01T12:00:00Z', userId: 'u', familyId: 'f' };
  const play = (d: FamilyData, ms: Mutation[]) => ms.reduce((x, m) => applyMutation(x, m, ctx), d);
  const start = { ...emptyData(), family: { id: 'f', settings: {} } as Family, inventory: [row('tofu', 5), row('corn', 5)] };
  const first: Mutation[] = [
    { t: 'cook', recipe_id: potId('hotpot'), title: '火锅', servings: 2, deductions: [{ inventory_id: 'tofu', amount: 2 }], log_id: 'L' },
    { t: 'pot.change', log_id: 'L', op: '1', day: DAY, uses: [use('tofu', 2)], first: true },
  ];
  const stock = (d: FamilyData) => d.inventory.map((i) => i.quantity);

  it('is corrected in the record and in the stock, and back', () => {
    const eaten = play(start, first);
    expect(stock(eaten)).toEqual([3, 5]);
    const fix = correctPot('L', DAY, [use('tofu', 2)], [use('tofu', 1), use('corn', 3)], () => '2');
    const fixed = play(eaten, fix);
    expect(stock(fixed)).toEqual([4, 2]);
    expect(fixed.family!.settings.pots!.L.uses).toEqual([use('tofu', 1), use('corn', 3)]);
    const back = play(fixed, correctPot('L', DAY, [use('tofu', 1), use('corn', 3)], [use('tofu', 2)], () => '3'));
    expect(stock(back)).toEqual([3, 5]);
    expect(back.family!.settings.pots!.L.uses).toEqual([use('tofu', 2)]);
    expect(correctPot('L', DAY, [use('tofu', 2)], [use('tofu', 2)], () => 'x')).toEqual([]);
  });
  it('adds up what two people correct, and counts a change sent twice once', () => {
    const a = { log_id: 'L', op: 'a', day: DAY, uses: [use('tofu', 2)] };
    const b = { log_id: 'L', op: 'b', day: DAY, uses: [use('tofu', 1), use('corn', 1)] };
    const both = withPotChange(withPotChange(undefined, a), b);
    expect(both.L.uses).toEqual([use('tofu', 3), use('corn', 1)]);
    expect(withPotChange(both, b)).toEqual(both);
  });
  it('forgets old meals', () => {
    const old = withPotChange(undefined, { log_id: 'old', op: 'a', day: '2026-10-01', uses: [use('tofu', 1)] });
    expect(Object.keys(withPotChange(old, { log_id: 'L', op: 'b', day: DAY, uses: [] }))).toEqual(['L']);
  });
});
