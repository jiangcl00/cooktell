import { makesOf } from './makes';
import { dishNutrients, NUTRIENT_KEYS, type DishNutrients, type NutrientKey } from './nutrients';
import { pairCooking } from './plan';
import type { CookEntry, FamilySettings, PlanItem, Recipe } from './types';

/** Health mode: what the dishes of one day come to. */

export interface DayDish {
  /** of the planned meal, else of the entry in the cooking log */
  id: string;
  recipe_id: string;
  servings: number;
  /** null when it was cooked without being on the menu */
  plan: PlanItem | null;
}

/**
 * The dishes of a day: what is on the menu from today on, what was cooked on days gone by, and what was cooked
 * without being planned. A dish made ahead counts on the day it was planned for, one made late on the day it was cooked.
 */
export function dishesOn(day: string, plans: readonly PlanItem[], cooked: readonly CookEntry[], today: string): DayDish[] {
  const done = pairCooking(cooked, plans)
    .filter((r) => (r.plan && r.plan.day > r.day ? r.plan.day : r.day) === day)
    .sort((a, b) => a.at - b.at)
    .map(({ entry, plan }): DayDish => ({
      id: (plan ?? entry)!.id,
      recipe_id: (entry ?? plan)!.recipe_id,
      servings: (entry ?? plan)!.servings,
      plan,
    }));
  if (day < today) return done;
  const due = plans.filter((p) => !p.done && p.day === day).map((p): DayDish => ({ id: p.id, recipe_id: p.recipe_id, servings: p.servings, plan: p }));
  return [...done, ...due];
}

export interface IntakeDish {
  dish: DayDish;
  recipe: Recipe | null;
  /** of the whole dish, in the servings that were made; null when nothing could be added up */
  total: Record<NutrientKey, number> | null;
  /** something in it could not be counted, so there is more in it than `total` says */
  least: boolean;
}

export interface DayIntake {
  /** in the order given, without what is made to be kept */
  dishes: IntakeDish[];
  total: Record<NutrientKey, number>;
  known: boolean;
  least: boolean;
}

export function dayIntake(dishes: readonly DayDish[], recipes: readonly Recipe[], own?: FamilySettings['nutrients']): DayIntake {
  const total = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0])) as Record<NutrientKey, number>;
  const out: DayIntake = { dishes: [], total, known: false, least: false };
  for (const dish of dishes) {
    const recipe = recipes.find((r) => r.id === dish.recipe_id) ?? null;
    if (recipe && makesOf(recipe)) continue; // goes into the freezer, not onto the table
    const n: DishNutrients | null = recipe && dishNutrients(recipe, own);
    const scale = dish.servings / (recipe?.servings || 1);
    const sum = n?.known ? (Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, n.total[k] * scale])) as Record<NutrientKey, number>) : null;
    const least = !n || !n.known || n.noAmount.length + n.noData.length > 0;
    out.dishes.push({ dish, recipe, total: sum, least });
    if (sum) {
      out.known = true;
      for (const k of NUTRIENT_KEYS) total[k] += sum[k];
    }
    out.least ||= least;
  }
  return out;
}
