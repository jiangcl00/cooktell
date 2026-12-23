import { describe, expect, it } from 'vitest';
import { indexInventory, isSeasoningLine, lacks, matchRecipe, type InventoryItem, type Recipe } from '../src';

const recipe = {
  id: 'r', family_id: null, title: '麻婆豆腐', servings: 2, tags: [], steps: [],
  ingredients: [
    { name: '豆腐', key: 'tofu', qty: 1, unit: 'box' },
    { name: '豆瓣酱', key: 'doubanjiang', qty: null, unit: 'some' },
    { name: '自制卤料', key: null, qty: null, unit: 'some' },
  ],
} as unknown as Recipe;
const have = (...names: Array<[string, string | null, string]>) =>
  indexInventory(names.map(([name, ingredient_key, unit], i) => ({ id: String(i), name, ingredient_key, unit, quantity: 1, expires_on: null, location: 'pantry' }) as unknown as InventoryItem));
const match = (...names: Parameters<typeof have>) => matchRecipe(recipe, have(...names), { today: '2026-12-23' });

describe('what a dish lacks', () => {
  it('tells seasonings from food, also those not in the catalog', () => {
    expect(match().lines.map(isSeasoningLine)).toEqual([false, true, true]);
  });
  it('is seasoning only when all the food is there', () => {
    expect(lacks(match(['豆腐', 'tofu', 'box']))).toBe('seasoning');
    expect(lacks(match(['豆瓣酱', 'doubanjiang', 'bottle']))).toBe('food');
    expect(lacks(match())).toBe('food');
    expect(lacks(match(['豆腐', 'tofu', 'box'], ['豆瓣酱', 'doubanjiang', 'bottle'], ['自制卤料', null, 'pack']))).toBeNull();
  });
})
