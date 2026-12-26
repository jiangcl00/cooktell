import { describe, expect, it } from 'vitest';
import { applyMutation, BUILTIN_RECIPES, dishNutrients, emptyData, INGREDIENTS, matchKeyOf, per100, settingsOf, shownNutrients, type RecipeIngredient } from '../src';
import { PER_100G } from '../src/nutrients.data';

const ing = (key: string, qty: number | null, unit: string, optional?: boolean): RecipeIngredient => ({ key, name: INGREDIENTS.find((d) => d.key === key)!.zh, qty, unit, ...(optional ? { optional } : {}) });
const of = (...ingredients: RecipeIngredient[]) => dishNutrients({ ingredients });

describe('nutrients of a dish', () => {
  it('has a sound table: known ingredients, parts that fit in 100 g, calories that follow from them', () => {
    for (const [key, r] of Object.entries(PER_100G)) {
      expect(INGREDIENTS.some((d) => d.key === key), key).toBe(true);
      expect(r, key).toHaveLength(10);
      const [kcal, protein, fat, carb, sugar, starch, fiber] = r;
      expect(protein + fat + carb, key).toBeLessThanOrEqual(101);
      expect(sugar + starch + fiber, key).toBeLessThanOrEqual(carb * 1.1 + 1.5);
      if (key === 'beer' || key === 'cooking_wine' || key === 'vinegar') continue; // alcohol and acid
      const sum = 4 * protein + 9 * fat + 4 * carb;
      expect(kcal, key).toBeLessThanOrEqual(sum * 1.12 + 8);
      expect(kcal, key).toBeGreaterThanOrEqual(sum - 4 * fiber - sum * 0.3 - 12);
    }
  });

  it('adds up weights, pieces and spoons', () => {
    // 3 eggs of 50 g at 143 kcal; 15 ml of oil weigh 13.8 g
    expect(of(ing('egg', 3, 'pcs')).total.kcal).toBeCloseTo(214.5);
    expect(of(ing('oil', 1, 'tbsp')).total.kcal).toBeCloseTo(13.8 * 8.84);
    expect(of(ing('sugar', 20, 'g')).total.sugar).toBeCloseTo(20, 0);
    expect(of(ing('cooked_rice', 1, 'bowl')).total.starch).toBeGreaterThan(50);
    // half a kilo of ribs is 350 g of meat
    expect(of(ing('pork_ribs', 500, 'g')).total.protein).toBeCloseTo(15.5 * 3.5);
  });

  it('says what it could not count', () => {
    const n = of(ing('egg', 1, 'pcs'), ing('oil', null, 'some'), ing('salt', null, 'some'), ing('ham', 50, 'g', true), { key: null, name: '神秘粉', qty: 5, unit: 'g' } as RecipeIngredient);
    expect(n.noAmount.map((i) => i.key)).toEqual(['oil']);
    expect(n.noData.map((i) => i.name)).toEqual(['神秘粉']);
    expect(n.total.kcal).toBeCloseTo(71.5);
    expect(of(ing('salt', null, 'some')).known).toBe(false);
  });

  it('knows every ingredient of the catalog that matters', () => {
    const missing = INGREDIENTS.filter((d) => dishNutrients({ ingredients: [{ key: d.key, name: d.zh, qty: 100, unit: 'g' }] }).noData.length > 0);
    expect(missing.map((d) => d.zh)).toEqual([]);
    expect(of(ing('doubanjiang', 1, 'tbsp')).total.kcal).toBeCloseTo(16.5 * 1.06);
  });

  it('gives every built-in recipe a believable number', () => {
    for (const r of BUILTIN_RECIPES) {
      const n = dishNutrients(r);
      expect(n.known, r.title).toBe(true);
      expect(n.total.kcal / r.servings, r.title).toBeGreaterThan(5);
      expect(n.total.kcal / r.servings, r.title).toBeLessThan(1100);
    }
  });

  it('takes the family\'s own values over the usual ones, and back', () => {
    const ctx = { now: '', userId: null, familyId: 'f' };
    let d = { ...emptyData(), family: { id: 'f', name: '', invite_code: '', settings: {}, created_at: '', updated_at: '' } };
    const powder = { key: null, name: '神秘粉', qty: 50, unit: 'g' } as RecipeIngredient;
    const now = () => dishNutrients({ ingredients: [ing('egg', 2, 'pcs'), powder] }, settingsOf(d.family).nutrients);
    expect(now().noData).toEqual([powder]);
    d = applyMutation(d, { t: 'nutrients.set', key: 'egg', values: { kcal: 200 } }, ctx) as typeof d;
    d = applyMutation(d, { t: 'nutrients.set', key: matchKeyOf('神秘粉', null), values: { protein: 80 } }, ctx) as typeof d;
    expect(now().noData).toEqual([]);
    expect(now().total.kcal).toBeCloseTo(200);
    expect(now().total.protein).toBeCloseTo(12.6 + 40); // eggs keep their usual protein
    d = applyMutation(d, { t: 'nutrients.set', key: 'egg', values: null }, ctx) as typeof d;
    expect(now().total.kcal).toBeCloseTo(143);
    expect(per100('egg', { egg: { kcal: -5, fat: NaN } })!.kcal).toBe(143); // nonsense is ignored
  });

  it('is off until someone turns it on, for them alone, and shows the extras they picked', () => {
    let d = { ...emptyData(), family: { id: 'f', name: '', invite_code: '', settings: {}, created_at: '', updated_at: '' } };
    d.family.settings = { health: true } as object; // from when it was the family's
    expect(shownNutrients(settingsOf(d.family, 'a'))).toEqual([]);
    d = applyMutation(d, { t: 'mine.set', user: 'a', settings: { healthExtras: ['iron', 'fat', 'bogus'] } }, { now: '', userId: 'a', familyId: 'f' }) as typeof d;
    d = applyMutation(d, { t: 'mine.set', user: 'a', settings: { health: true } }, { now: '', userId: null, familyId: 'f' }) as typeof d;
    expect(shownNutrients(settingsOf(d.family, 'a'))).toEqual(['kcal', 'sugar', 'protein', 'starch', 'fat', 'iron']);
    expect(shownNutrients(settingsOf(d.family, 'b'))).toEqual([]);
  });
});
