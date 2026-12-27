import { describe, expect, it } from 'vitest';
import { withoutRecipe, type InventoryItem, type Recipe } from '../src';

const item = (name: string, ingredient_key: string | null, quantity = 1) =>
  ({ id: name + quantity, name, ingredient_key, unit: 'pcs', quantity, expires_on: null, location: 'fridge' }) as unknown as InventoryItem;
const recipe = (...ings: Array<[string, string | null]>) =>
  ({ id: 'r', title: 'r', servings: 2, tags: [], steps: [], ingredients: ings.map(([name, key]) => ({ name, key, qty: null, unit: 'some' })) }) as unknown as Recipe;
const names = (inv: InventoryItem[], ...recipes: Recipe[]) => withoutRecipe(inv, recipes).map((i) => i.name).sort();

describe('food no recipe uses', () => {
  it('lists what is at home and in no recipe, each thing once', () => {
    const inv = [item('番茄', 'tomato'), item('鸡蛋', 'egg'), item('鸡蛋', 'egg', 3), item('玉米', 'corn', 0), item('自制丸子', null)];
    expect(names(inv, recipe(['西红柿', null]))).toEqual(['自制丸子', '鸡蛋'].sort());
    expect(names(inv, recipe(['番茄', 'tomato'], ['鸡蛋', 'egg']), recipe(['自制丸子', null]))).toEqual([]);
  });
  it('leaves out seasonings, and counts a cut of meat as the meat', () => {
    const inv = [item('盐', 'salt'), item('里脊', 'pork_tenderloin'), item('鸡翅', 'chicken_wing')];
    expect(names(inv, recipe(['猪肉', 'pork']))).toEqual(['鸡翅']);
  });
  it('leaves out what is eaten as it is: milk and staples', () => {
    const inv = [item('牛奶', 'milk'), item('红薯', 'sweet_potato'), item('面条', 'noodles'), item('紫薯', null), item('馒头', null), item('鲜牛奶', null), item('土豆', 'potato')];
    expect(names(inv)).toEqual(['土豆']);
  });
});
