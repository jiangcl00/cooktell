import { describe, expect, it } from 'vitest';
import { applyMutation, byMeal, cookHistory, eaters, emptyData, restorePlans, splitDish, withShare, type CookEntry, type PlanItem } from '../src';

const member = (user_id: string, n: number) => ({ user_id, joined_at: `2026-01-0${n}T00:00:00Z` });
const two = [member('mum', 1), member('dad', 2)];
const plan = (over: Partial<PlanItem> = {}): PlanItem =>
  ({ id: 'a', family_id: 'f', day: '2026-12-26', recipe_id: 'x', servings: 2, done: false, note: null, created_at: '', updated_at: '2026-12-26T12:00:00Z', updated_by: null, ...over });

describe('who is at the table', () => {
  const ids = (...a: Parameters<typeof eaters>) => eaters(...a).map((e) => `${e.id}${e.eats ? '' : ' -'}`);
  it('is the household, then the guests', () => {
    expect(ids(two, 2, 2)).toEqual(['mum', 'dad']);
    expect(ids(two, 3, 3)).toEqual(['mum', 'dad', 'p:3']);
    expect(ids(two, 4, 2)).toEqual(['mum', 'dad', 'g:1', 'g:2']);
    expect(ids(two, 1, 2)).toEqual(['mum', 'dad -']);
  });
  it('a guest is a guest, also when some members usually do not eat along', () => {
    expect(ids([...two, member('gran', 3)], 3, 2)).toEqual(['mum', 'dad', 'gran -', 'g:1']);
  });
});

describe('who ate how much', () => {
  const who = eaters(two, 4, 2);
  it('is the same for all, until something is said', () => {
    expect(splitDish(null, who)).toMatchObject({ of: { mum: 25, dad: 25, 'g:1': 25, 'g:2': 25 }, said: false, left: 0 });
    expect(splitDish({ mum: 40 }, who)).toMatchObject({ of: { mum: 40, dad: 20, 'g:1': 20, 'g:2': 20 }, most: { mum: 100, dad: 60 }, said: true });
  });
  it('can leave something over, and never comes to more than the dish', () => {
    expect(splitDish({ mum: 40, dad: 30 }, eaters(two, 2, 2))).toMatchObject({ left: 30, most: { mum: 70, dad: 60 } });
    expect(splitDish({ mum: 80, dad: 80 }, eaters(two, 2, 2)).of).toEqual({ mum: 80, dad: 20 });
    // a guest who is not there any more took nothing
    expect(splitDish({ 'g:1': 50 }, eaters(two, 2, 2)).of).toEqual({ mum: 50, dad: 50 });
    expect(splitDish({ mum: 0, dad: 100 }, eaters(two, 2, 2)).of).toEqual({ mum: 0, dad: 100 });
  });
  it('someone who usually does not eat along can have a part', () => {
    expect(splitDish({ gran: 20 }, eaters([...two, member('gran', 3)], 2, 2)).of).toEqual({ mum: 40, dad: 40, gran: 20 });
  });
  it('is set one person at a time', () => {
    const ctx = { now: '2026-12-26T13:00:00Z', userId: 'mum', familyId: 'f' } as Parameters<typeof applyMutation>[2];
    let d = { ...emptyData(), plans: [plan()] };
    d = applyMutation(d, { t: 'plan.share', id: 'a', who: 'mum', pct: 60 }, ctx);
    d = applyMutation(d, { t: 'plan.share', id: 'a', who: 'dad', pct: 10 }, ctx);
    expect(d.plans[0].shares).toEqual({ mum: 60, dad: 10 });
    d = applyMutation(d, { t: 'plan.share', id: 'a', who: 'mum', pct: null }, ctx);
    expect(d.plans[0].shares).toEqual({ dad: 10 });
    expect(withShare({ dad: 10 }, 'dad', null)).toEqual({});
  });
});

describe('meals', () => {
  it('come in the order of the day, what has none first', () => {
    const items = ['dinner', null, 'breakfast', 'dinner', 'odd'].map((meal, i) => ({ meal, i }));
    expect(byMeal(items, (x) => x.meal as null).map((g) => [g.meal, g.items.map((x) => x.i)])).toEqual([[null, [1, 4]], ['breakfast', [2]], ['dinner', [0, 3]]]);
  });
  it('come back with a dish that was taken off by mistake', () => {
    const [back] = restorePlans([plan({ meal: 'lunch', shares: { mum: 60 } })], () => 'new');
    expect(back).toMatchObject({ t: 'plan.add', items: [{ id: 'new', meal: 'lunch', shares: { mum: 60 } }] });
  });
});

it('saying later who ate how much does not make a dish cooked late appear twice', () => {
  const cooked: CookEntry[] = [{ id: 'l', family_id: 'f', recipe_id: 'x', recipe_title: 'x', servings: 2, cooked_by: null, cooked_at: '2026-12-27T12:00:00Z' }];
  const late = plan({ done: true, updated_at: '2026-12-27T20:00:00Z', shares: { mum: 60 } });
  expect(cookHistory(cooked, [late], '2026-12-27').flatMap((d) => d.dishes)).toHaveLength(1);
});
