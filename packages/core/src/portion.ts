import { getIngredient } from './catalog';
import { addDays } from './dates';
import { makesOf } from './makes';
import { potKindOf } from './pot';
import { matchKeyOf } from './match';
import type { DishKind, FamilySettings, PlanItem, Recipe } from './types';
import { convert } from './units';

/**
 * What kind of dish it is (大菜, 家常, 请客) and whether a day's menu is a lot for the people eating.
 */

export const DISH_KINDS: DishKind[] = ['main', 'home', 'guest'];

const BUILTIN_KINDS: Record<string, DishKind[]> = {
  'braised-pork': ['main', 'guest'],
  'sweet-sour-ribs': ['main', 'guest'],
  'beef-potato-stew': ['main', 'guest'],
  'wintermelon-rib-soup': ['main', 'home', 'guest'],
  'cola-wings': ['main', 'home', 'guest'],
  'steamed-fish': ['main', 'guest'],
  'poached-shrimp': ['main', 'guest'],
  'kungpao-chicken': ['home', 'guest'],
  'twice-cooked-pork': ['home', 'guest'],
  'di-san-xian': ['home', 'guest'],
  'garlic-broccoli': ['home', 'guest'],
  'smashed-cucumber': ['home', 'guest'],
};

/** What the family said about a dish, else what we know or can tell from it: much meat or fish makes a main dish. */
export function dishKinds(recipe: Recipe, settings?: Pick<FamilySettings, 'dishKinds'>): DishKind[] {
  const chosen = settings?.dishKinds?.[recipe.id];
  if (chosen) return DISH_KINDS.filter((k) => chosen.includes(k));
  if (recipe.id.startsWith('builtin:')) return BUILTIN_KINDS[recipe.id.slice(8)] ?? ['home'];
  const { animal } = weigh(recipe, 1);
  return animal >= 400 || (animal >= 250 && (recipe.minutes ?? 0) >= 40) ? ['main', 'guest'] : ['home'];
}

export function withDishKind(map: FamilySettings['dishKinds'], id: string, kinds: DishKind[]): Record<string, DishKind[]> {
  return { ...map, [id]: DISH_KINDS.filter((k) => kinds.includes(k)) };
}

/** Bones, heads and shells are not eaten. */
const EDIBLE: Record<string, number> = {
  pork_ribs: 0.7, pork_trotter: 0.6, beef_ribs: 0.7, lamb_chop: 0.7, chicken: 0.65, chicken_wing: 0.7, chicken_feet: 0.6, fish: 0.6, shrimp: 0.6, clam: 0.35,
};

export interface Weight {
  /** grams of meat, fish and egg, without bones */
  animal: number;
  /** grams of everything that fills you up, the above included (grains weighed dry) */
  total: number;
  /** nothing in the recipe could be weighed */
  unknown: boolean;
}

function weigh(recipe: Recipe, scale: number): Weight {
  const w: Weight = { animal: 0, total: 0, unknown: true };
  for (const ing of recipe.ingredients) {
    if (ing.qty == null || ing.optional) continue;
    const key = matchKeyOf(ing.name, ing.key);
    const def = getIngredient(key);
    // no catalog entry: a plain weight still counts
    const g = convert(ing.qty * scale, ing.unit, 'g', def);
    if (g == null) continue;
    if (def && (def.staple || !['veg', 'meat', 'seafood', 'egg_dairy', 'soy', 'grain'].includes(def.cat))) continue;
    const eaten = g * (EDIBLE[key] ?? 1);
    w.unknown = false;
    w.total += eaten;
    if (def && (def.cat === 'meat' || def.cat === 'seafood' || key === 'egg')) w.animal += eaten;
  }
  return w;
}

/** The Chinese dietary guidelines (2022) advise 120–200 g of meat, fish and egg a day. */
export const ANIMAL_ADVICE: readonly [number, number] = [120, 200];
/** Only clearly more than that is worth a word: one good dinner is not a problem. */
const ANIMAL_MUCH = 300;
/** vegetables, meat and dry grains of a full day come to about 1 kg */
const TOTAL_MUCH = 1200;

export interface DayPortion {
  people: number;
  /** grams per person */
  animal: number;
  total: number;
  /** 'animal' = a lot of meat, 'total' = a lot of food, null = fine */
  much: 'animal' | 'total' | null;
  /** dishes without usable amounts, left out of the sums */
  unknown: number;
}

/** How many people eat on a day: said for the day, else the usual number, else everyone in the app (at least two). */
export function eatersOn(day: string, settings: Pick<FamilySettings, 'people' | 'dayPeople'>, members: number): number {
  return settings.dayPeople?.[day] || settings.people || Math.max(2, members);
}

/** Everything planned for a day, done or not, per person. What is made to be kept is not eaten that day. */
export function dayPortion(plans: readonly PlanItem[], recipes: readonly Recipe[], people: number): DayPortion {
  let animal = 0;
  let total = 0;
  let unknown = 0;
  for (const p of plans) {
    const r = recipes.find((x) => x.id === p.recipe_id);
    if (r && makesOf(r)) continue;
    const w = r && !potKindOf(r.id) && weigh(r, p.servings / (r.servings || 1));
    if (!w || w.unknown) unknown++;
    else {
      animal += w.animal;
      total += w.total;
    }
  }
  const n = Math.max(1, people);
  animal = Math.round(animal / n / 10) * 10;
  total = Math.round(total / n / 10) * 10;
  return { people: n, animal, total, unknown, much: animal > ANIMAL_MUCH ? 'animal' : total > TOTAL_MUCH ? 'total' : null };
}

/** `n` people on one day; null goes back to the usual number. Days long gone are dropped. */
export function withDayPeople(map: Readonly<Record<string, number>> | undefined, day: string, n: number | null): Record<string, number> {
  const from = addDays(day, -14);
  const next = Object.fromEntries(Object.entries(map ?? {}).filter(([d]) => d >= from && d !== day));
  if (n) next[day] = n;
  return next;
}
