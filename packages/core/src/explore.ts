import { canStandIn } from './catalog';
import { isSeasoningLine, rankRecipes, type LineMatch, type MatchOptions, type RecipeMatch } from './match';
import { POOL_PREFIX, POOL_RECIPES } from './pool';
import { recipeSteps, recipeTitle, usesAvoided } from './recipes';
import type { RecipeInput } from './repo/mutations';
import { SHARED_PREFIX, type SharedRecipe } from './shared';
import type { FamilySettings, InventoryItem, Lang, Recipe } from './types';

/*
 * Exploring: which dishes of the pool to show a family, and in what order. What is at home comes first, and most of all
 * what has to be used up; how many things a dish is short of on its own says little (plain rice porridge is never short
 * of much).
 */

/** The pool's dish as a recipe of the family's own, in the language they read. `note` keeps where it came from. */
export function fromPool(recipe: Recipe, lang: Lang, id: string): RecipeInput {
  return {
    id,
    title: recipeTitle(recipe, lang),
    servings: recipe.servings,
    minutes: recipe.minutes,
    tags: recipe.tags,
    ingredients: recipe.ingredients,
    steps: recipeSteps(recipe, lang),
    note: recipe.id,
  };
}

/** pool id → the family's own copy; a dish they had written themselves under the same name counts too */
export function takenFromPool(own: readonly Recipe[], shared: readonly SharedRecipe[] = []): Map<string, Recipe> {
  const byNote = new Map(own.filter((r) => r.note?.startsWith(POOL_PREFIX) || r.note?.startsWith(SHARED_PREFIX)).map((r) => [r.note!, r]));
  const byTitle = new Map(own.map((r) => [r.title.trim().toLowerCase(), r]));
  const out = new Map<string, Recipe>();
  for (const p of POOL_RECIPES) {
    const mine = byNote.get(p.id) ?? byTitle.get(p.title) ?? byTitle.get((p.title_en ?? '').toLowerCase());
    if (mine) out.set(p.id, mine);
  }
  // of what people shared, only what came from this family is theirs already: the same name may well be another dish
  const byId = new Map(own.map((r) => [r.id, r]));
  for (const p of shared) {
    const mine = byNote.get(p.id) ?? (p.origin ? byId.get(p.origin) : undefined);
    if (mine) out.set(p.id, mine);
  }
  return out;
}

/** What a dish uses that is at home: food only, not the salt, the ginger or the oyster sauce. */
export function foodAtHome(m: RecipeMatch): LineMatch[] {
  return m.lines.filter((l) => l.items.length > 0 && !l.def?.staple && !isSeasoningLine(l));
}

/** 'now': can be cooked; 'near': uses food at home and lacks one or two things; 'more': the rest */
export type ExploreGroup = 'now' | 'near' | 'more';
export interface Found {
  match: RecipeMatch;
  group: ExploreGroup;
  /** the food at home it uses */
  uses: LineMatch[];
}

const GROUPS: ExploreGroup[] = ['now', 'near', 'more'];

/** `shared`: what people published, next to the dishes that come with the app */
export function explorePool(inventory: InventoryItem[], settings: Pick<FamilySettings, 'avoid'>, opts: MatchOptions, shared: readonly Recipe[] = []): Found[] {
  const found = rankRecipes(
    [...POOL_RECIPES, ...shared].filter((r) => !usesAvoided(r, settings.avoid)),
    inventory,
    opts,
  ).map((match): Found => {
    const uses = foodAtHome(match);
    const group = uses.length === 0 ? 'more' : match.canMake ? 'now' : match.missing.length <= 2 ? 'near' : 'more';
    return { match, group, uses };
  });
  const foodMissing = (f: Found) => f.match.missing.filter((l) => !isSeasoningLine(l)).length;
  const soon = (f: Found) => f.uses.filter((l) => l.items.some((i) => f.match.expiring.includes(i))).length;
  found.sort(
    (a, b) =>
      GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) ||
      Math.sign(b.uses.length) - Math.sign(a.uses.length) ||
      foodMissing(a) - foodMissing(b) ||
      soon(b) - soon(a) ||
      b.uses.length - a.uses.length ||
      a.match.missing.length - b.match.missing.length ||
      (a.match.recipe.minutes ?? 999) - (b.match.recipe.minutes ?? 999),
  );
  return GROUPS.flatMap((g) => mixed(found.filter((f) => f.group === g)));
}

/** Not five egg dishes in a row: each round takes the best dish for every main ingredient that is still waiting. */
function mixed(list: Found[]): Found[] {
  const seen = new Map<string, number>();
  const round = new Map<Found, number>();
  for (const f of list) {
    const lead = f.uses[0]?.mkey;
    const n = lead ? (seen.get(lead) ?? 0) : 0;
    if (lead) seen.set(lead, n + 1);
    round.set(f, n);
  }
  return [...list].sort((a, b) => Math.sign(b.uses.length) - Math.sign(a.uses.length) || round.get(a)! - round.get(b)!);
}

/** Does the dish need this food (or a cut that can stand in for it)? What is optional does not count. */
export function needsFood(m: RecipeMatch, key: string): boolean {
  return m.lines.some((l) => !l.ing.optional && canStandIn(l.mkey, key));
}
