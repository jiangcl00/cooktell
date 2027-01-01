import { categoryKey, categoryOfItem, usualCategory } from './catalog';
import type { Category } from './types';

/** What a food mainly brings to a meal. Rough on purpose: every food is in one group only. */
export type Nutrient = 'carb' | 'protein' | 'fiber' | 'rest';
export const NUTRIENT_ORDER: Nutrient[] = ['carb', 'protein', 'fiber', 'rest'];

const BY_CATEGORY: Record<Category, Nutrient> = {
  grain: 'carb',
  meat: 'protein',
  seafood: 'protein',
  egg_dairy: 'protein',
  soy: 'protein',
  veg: 'fiber',
  aromatic: 'fiber',
  fruit: 'fiber',
  dry: 'fiber',
  seasoning: 'rest',
  home: 'rest',
  other: 'rest',
  unsorted: 'rest',
};

/** the ones whose category says something else; starchy roots and beans count as staples, nuts and butter are mostly fat */
const BY_KEY: Record<string, Nutrient> = {
  potato: 'carb',
  sweet_potato: 'carb',
  corn: 'carb',
  yam: 'carb',
  lotus_root: 'carb',
  red_bean: 'carb',
  mung_bean: 'carb',
  lotus_seed: 'carb',
  soybean: 'protein',
  yuba: 'protein',
  dried_shrimp: 'protein',
  dried_scallop: 'protein',
  butter: 'rest',
  peanut: 'rest',
  sesame: 'rest',
  walnut: 'rest',
  cashew: 'rest',
  tangerine_peel: 'rest',
};

/** the same for names the catalog does not know; only asked about vegetables, dried goods and dairy */
const BY_NAME: Array<[RegExp, Nutrient]> = [
  [/(毛豆|黄豆|黑豆|鱼干|虾干|edamame)/, 'protein'],
  [/(薯|芋|山药|玉米|藕|栗子|莲子|红豆|绿豆|芸豆|鹰嘴豆|扁豆|薏米|potato|corn|taro|chickpea|lentil)/, 'carb'],
  [/(黄油|奶油|花生|坚果|开心果|松子|瓜子|杏仁|核桃|腰果|榛|夏威夷果|butter|nuts?$|almond|pistachio)/, 'rest'],
];

export function nutrientOf(item: { name: string; ingredient_key?: string | null }): Nutrient {
  const cat = categoryOfItem(item);
  // a category the family chose itself is the better hint
  if (cat !== usualCategory(item)) return BY_CATEGORY[cat];
  const key = categoryKey(item);
  if (Object.prototype.hasOwnProperty.call(BY_KEY, key)) return BY_KEY[key];
  if (key.startsWith('n:') && ['veg', 'dry', 'egg_dairy'].includes(cat)) {
    const hit = BY_NAME.find(([re]) => re.test(key));
    if (hit) return hit[1];
  }
  return BY_CATEGORY[cat];
}
