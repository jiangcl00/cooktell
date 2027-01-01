import { categoryOfItem, getIngredient, normalizeName } from './catalog';
import { guessCategory } from './guess';
import { makesOf } from './makes';
import { potKindOf } from './pot';
import { matchKeyOf, type RecipeMatch } from './match';
import { nutrientOf, type Nutrient } from './nutrition';
import type { PlanItem, Recipe, RecipeIngredient } from './types';
import { convert } from './units';

/**
 * 主食 / 荤菜 / 素菜, and whether a day's dishes together have a staple, some protein and some vegetables.
 */

export type Course = 'staple' | 'meat' | 'veg';
export const COURSES: Course[] = ['staple', 'meat', 'veg'];

/** thickeners, coatings and glass noodles: in the grain cupboard, but they do not make the dish a staple */
const NOT_A_MEAL = /(粉丝|粉条|粉皮|面粉|面包糠|flour|vermicelli|breadcrumbs?)$/;

function isGrain(i: RecipeIngredient): boolean {
  const key = matchKeyOf(i.name, i.key);
  return categoryOfItem({ name: i.name, ingredient_key: i.key }) === 'grain' && !['flour', 'vermicelli'].includes(key) && !NOT_A_MEAL.test(normalizeName(i.name));
}

/** What the family (or we) said about the dish, else what its name and ingredients tell. Every dish is exactly one of the three. */
export function courseOf(recipe: Pick<Recipe, 'title' | 'tags' | 'ingredients'>): Course {
  const { tags } = recipe;
  if (tags.includes('staple')) return 'staple';
  if (tags.includes('meat') || tags.includes('seafood')) return 'meat';
  if (tags.includes('veg')) return 'veg';
  const needed = recipe.ingredients.filter((i) => !i.optional);
  if (guessCategory(normalizeName(recipe.title)) === 'grain' || needed.some(isGrain)) return 'staple';
  const cats = needed.map((i) => categoryOfItem({ name: i.name, ingredient_key: i.key }));
  if (cats.some((c) => c === 'meat' || c === 'seafood')) return 'meat';
  // steamed sweet potato, corn on the cob: eaten instead of rice
  const food = needed.filter((_, n) => !['seasoning', 'aromatic', 'other'].includes(cats[n]));
  const roots = ['sweet_potato', 'corn', 'yam'];
  return food.length > 0 && food.every((i) => roots.includes(matchKeyOf(i.name, i.key))) ? 'staple' : 'veg';
}

/** `tags` with the course set by hand */
export function withCourse(tags: readonly string[], course: Course): string[] {
  return [...tags.filter((t) => !['staple', 'meat', 'seafood', 'veg'].includes(t)), course];
}

export type FoodGroup = Exclude<Nutrient, 'rest'>;
const GROUPS: FoodGroup[] = ['fiber', 'protein', 'carb'];
/** grams per person below which a menu does not really have it */
const ENOUGH: Record<FoodGroup, number> = { fiber: 80, protein: 40, carb: 40 };

/** Grams of each group; an amount nobody wrote down or that cannot be weighed counts as enough. */
function groupsIn(recipe: Recipe, scale: number): Record<FoodGroup, number> {
  const out: Record<FoodGroup, number> = { fiber: 0, protein: 0, carb: 0 };
  for (const i of recipe.ingredients) {
    const item = { name: i.name, ingredient_key: i.key };
    const key = matchKeyOf(i.name, i.key);
    const def = getIngredient(key);
    if (i.optional || def?.staple || key === 'cilantro' || categoryOfItem(item) === 'fruit') continue;
    const group = nutrientOf(item);
    if (group === 'rest') continue;
    const g = i.qty == null ? null : convert(i.qty * scale, i.unit, 'g', def);
    out[group] += g ?? Infinity;
  }
  return out;
}

/**
 * Which groups the dishes of one day leave out, vegetables first. It is about the mix, not the amount: with more
 * people than servings (see dayPortion for that) it still counts per serving. Nothing planned, nothing lacking.
 */
export function lackingGroups(plans: readonly PlanItem[], recipes: readonly Recipe[], people: number): FoodGroup[] {
  const sum: Record<FoodGroup, number> = { fiber: 0, protein: 0, carb: 0 };
  let servings = 0;
  for (const p of plans) {
    const r = recipes.find((x) => x.id === p.recipe_id);
    if (!r || potKindOf(r.id)) return []; // a dish we know nothing about: say nothing
    if (makesOf(r)) continue; // goes into the freezer, not onto the table
    const g = groupsIn(r, p.servings / (r.servings || 1));
    for (const k of GROUPS) sum[k] += g[k];
    servings = Math.max(servings, p.servings);
  }
  if (!servings) return [];
  const n = Math.max(1, Math.min(people, servings));
  return GROUPS.filter((k) => sum[k] / n < ENOUGH[k]);
}

const COURSE_FOR: Record<FoodGroup, (c: Course) => boolean> = {
  fiber: (c) => c === 'veg',
  protein: (c) => c !== 'staple',
  carb: (c) => c === 'staple',
};

/** Dishes that bring what is lacking, taking turns between the groups. `ranked` is best first, as rankRecipes returns it. */
export function suggestDishes(lacking: readonly FoodGroup[], ranked: readonly RecipeMatch[], skip: ReadonlySet<string>, limit = 3): RecipeMatch[] {
  const lists = lacking.map((g) =>
    ranked.filter(({ recipe: r }) => !skip.has(r.id) && !makesOf(r) && COURSE_FOR[g](courseOf(r)) && groupsIn(r, 1)[g] / (r.servings || 1) >= ENOUGH[g]),
  );
  const out: RecipeMatch[] = [];
  for (let i = 0; out.length < limit && lists.some((l) => i < l.length); i++) {
    for (const l of lists) if (l[i] && !out.includes(l[i]) && out.length < limit) out.push(l[i]);
  }
  return out;
}
