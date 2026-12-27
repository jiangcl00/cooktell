import { describe, expect, it } from 'vitest';
import { BUILTIN_RECIPES, courseOf, getIngredient, indexInventory, isPlainStaple, matchRecipe, planCook, rankRecipes, resolveIngredientKey, type InventoryItem } from '../src';

const opts = { today: '2026-12-27', assumeStaples: true, assumeAromatics: true };
const inv = (key: string, quantity: number, unit: string) => ({ id: key, name: getIngredient(key)!.zh, ingredient_key: key, quantity, unit, location: 'pantry', expires_on: null }) as InventoryItem;
const by = (title: string) => BUILTIN_RECIPES.find((r) => r.title === title)!;

describe('plain staples', () => {
  it('are there, as staples', () => {
    for (const x of ['白米饭', '紫米饭', '素面', '水煮饺子']) {
      expect(courseOf(by(x)), x).toBe('staple');
      expect(isPlainStaple(by(x)), x).toBe(true);
    }
    expect(resolveIngredientKey('黑米')).toBe('black_rice');
  });
  it('a serving of dumplings is ten, taken from the bag', () => {
    const r = by('水煮饺子');
    expect(r.servings).toBe(1);
    expect(r.ingredients[0]).toMatchObject({ key: 'dumplings', qty: 10, unit: 'pcs' });
    const m = matchRecipe(r, indexInventory([inv('dumplings', 1, 'bag')]), opts);
    expect(m.canMake).toBe(true);
    expect(planCook(m)[0].amount).toBeCloseTo(0.4);
  });
  it('come after the real dishes that can be made', () => {
    const ranked = rankRecipes(BUILTIN_RECIPES, [inv('rice', 2, 'kg'), inv('potato', 4, 'pcs')], opts).filter((m) => m.canMake).map((m) => m.recipe.title);
    expect(ranked).toEqual(['酸辣土豆丝', '白米饭']);
  });
});
