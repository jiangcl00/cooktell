import { getIngredient } from './catalog';
import { matchKeyOf } from './match';
import { PER_100G } from './nutrients.data';
import type { FamilySettings, PersonalSettings, Recipe, RecipeIngredient } from './types';
import { convert } from './units';

/** Health mode: the nutrients in a dish, estimated from the amounts in its recipe. */

/** in the order of the columns of PER_100G */
const COLUMNS = ['kcal', 'protein', 'fat', 'carb', 'sugar', 'starch', 'fiber', 'cholesterol', 'calcium', 'iron'] as const;
export type NutrientKey = (typeof COLUMNS)[number];
export const NUTRIENT_KEYS: readonly NutrientKey[] = COLUMNS;

/** always shown when health mode is on */
export const MAIN_NUTRIENTS: readonly NutrientKey[] = ['kcal', 'sugar', 'protein', 'starch'];
/** the family picks which of these it wants as well */
export const EXTRA_NUTRIENTS: readonly NutrientKey[] = ['fat', 'carb', 'fiber', 'cholesterol', 'calcium', 'iron'];

export const NUTRIENT_UNIT: Record<NutrientKey, 'kcal' | 'g' | 'mg'> = {
  kcal: 'kcal', protein: 'g', fat: 'g', carb: 'g', sugar: 'g', starch: 'g', fiber: 'g', cholesterol: 'mg', calcium: 'mg', iron: 'mg',
};

/** The nutrients to show, or none when health mode is off. */
export function shownNutrients(settings: PersonalSettings): NutrientKey[] {
  return settings.health ? [...MAIN_NUTRIENTS, ...EXTRA_NUTRIENTS.filter((k) => settings.healthExtras?.includes(k))] : [];
}

/** what 100 g can hold at most; more is a typing mistake */
export const NUTRIENT_MAX: Record<NutrientKey, number> = {
  kcal: 900, protein: 100, fat: 100, carb: 100, sugar: 100, starch: 100, fiber: 100, cholesterol: 5000, calcium: 10000, iron: 1000,
};

export type NutrientValues = Partial<Record<NutrientKey, number>>;
type OwnNutrients = FamilySettings['nutrients'];

const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** What 100 g of an ingredient holds: the family's own numbers over the usual ones. Null when there are neither. */
export function per100(key: string, own?: OwnNutrients): Record<NutrientKey, number> | null {
  const usual = has(PER_100G, key) ? PER_100G[key] : null;
  const mine = own && has(own, key) ? own[key] : null;
  if (!usual && !mine) return null;
  return Object.fromEntries(
    COLUMNS.map((k, i) => {
      const v = mine?.[k];
      return [k, typeof v === 'number' && v >= 0 && v <= NUTRIENT_MAX[k] ? v : (usual?.[i] ?? 0)];
    }),
  ) as Record<NutrientKey, number>;
}

/** The family's own values for one ingredient; null goes back to the usual ones. */
export function withNutrients(map: OwnNutrients, key: string, values: NutrientValues | null): NonNullable<OwnNutrients> {
  const next = { ...map };
  delete next[key];
  if (values && Object.keys(values).length) next[key] = values;
  return next;
}

/** The part of the weight that is eaten: no bones, shells, peel, stone or cob. */
const EATEN: Record<string, number> = {
  pork_ribs: 0.7, pork_trotter: 0.6, beef_ribs: 0.7, lamb_chop: 0.7, chicken: 0.65, chicken_thigh: 0.7, chicken_wing: 0.7, chicken_feet: 0.6,
  fish: 0.6, shrimp: 0.6, clam: 0.35, corn: 0.55, banana: 0.64, orange: 0.73, mango: 0.7, avocado: 0.74, pineapple: 0.5, lemon: 0.6,
};

/** g per ml, for what recipes measure in spoons and ml */
const DENSITY: Record<string, number> = {
  oil: 0.92, sesame_oil: 0.92, soy_sauce: 1.15, dark_soy: 1.2, vinegar: 1, cooking_wine: 1, oyster_sauce: 1.2, sugar: 0.85, rock_sugar: 0.85,
  starch: 0.55, flour: 0.55, ketchup: 1.15, sesame_paste: 1.05, chili_oil: 0.92, doubanjiang: 1.1, sweet_bean_sauce: 1.15, fermented_black_bean: 0.65, sesame: 0.6, milk: 1.03, yogurt: 1.03, cola: 1.04, beer: 1.01,
};

/** left out without a word: in the amounts used in a dish they add next to nothing */
const TRACE = new Set([
  'salt', 'vinegar', 'white_pepper', 'chicken_essence', 'sichuan_pepper', 'dried_chili', 'star_anise', 'bay_leaf', 'cinnamon', 'tangerine_peel',
  'soy_sauce', 'dark_soy', 'cooking_wine', 'scallion', 'ginger', 'garlic', 'cilantro', 'chili',
]);

export interface DishNutrients {
  /** for the amounts in the recipe */
  total: Record<NutrientKey, number>;
  /** ingredients that count but could not be added: no amount ("适量"), or nothing known about them */
  noAmount: RecipeIngredient[];
  noData: RecipeIngredient[];
  /** false when nothing at all could be added up */
  known: boolean;
}

/** Optional ingredients are not counted. `own`: the values the family set itself. */
export function dishNutrients(recipe: Pick<Recipe, 'ingredients'>, own?: OwnNutrients): DishNutrients {
  const total = Object.fromEntries(COLUMNS.map((k) => [k, 0])) as Record<NutrientKey, number>;
  const out: DishNutrients = { total, noAmount: [], noData: [], known: false };
  for (const ing of recipe.ingredients) {
    if (ing.optional) continue;
    const key = matchKeyOf(ing.name, ing.key);
    const def = getIngredient(key);
    const row = per100(key, own);
    const none = ing.qty == null || ing.unit === 'some';
    let g = none ? null : convert(ing.qty!, ing.unit, 'g', def);
    if (g == null && !none && DENSITY[key]) {
      const ml = convert(ing.qty!, ing.unit, 'ml', def);
      if (ml != null) g = ml * DENSITY[key];
    }
    if (g == null || !row) {
      if (!TRACE.has(key)) (row ? out.noAmount : out.noData).push(ing);
      continue;
    }
    out.known = true;
    COLUMNS.forEach((k) => (total[k] += (row[k] * g! * (EATEN[key] ?? 1)) / 100));
  }
  return out;
}

/** An estimate should not look exact: 5 kcal steps, whole grams from 10 up. */
export function roundNutrient(k: NutrientKey, v: number): number {
  if (k === 'kcal') return Math.round(v / 5) * 5;
  return v >= 10 ? Math.round(v) : Math.round(v * 10) / 10;
}
