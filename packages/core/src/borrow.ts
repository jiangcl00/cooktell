import type { SupabaseClient } from '@supabase/supabase-js';
import { POOL_PREFIX } from './pool';
import type { RecipeInput } from './repo/mutations';
import { normRecipe } from './repo/supabase';
import { SHARED_PREFIX } from './shared';
import type { Recipe } from './types';

/*
 * Taking over recipes from another family one belongs to. It is a copy: what either family changes afterwards stays
 * with them.
 */

const COPY_PREFIX = 'copy:';

/** what tells that two recipes are the same dish: where it came from first, however many families it went through */
const originOf = (r: Recipe) => ([COPY_PREFIX, POOL_PREFIX, SHARED_PREFIX].some((p) => r.note?.startsWith(p)) ? r.note! : COPY_PREFIX + r.id);

/** Another family's recipe as one of our own. `note` keeps where it came from. */
export function fromFamily(recipe: Recipe, id: string): RecipeInput {
  const { title, servings, minutes, tags, ingredients, steps } = recipe;
  return { id, title, servings, minutes, tags, ingredients, steps, note: originOf(recipe) };
}

/** their recipe's id → what we have of it already: a copy, or a dish of ours with the same name */
export function takenFromFamily(theirs: readonly Recipe[], own: readonly Recipe[]): Map<string, Recipe> {
  const nameOf = (r: Recipe) => r.title.trim().toLowerCase();
  const byOrigin = new Map(own.map((r) => [originOf(r), r]));
  const byTitle = new Map(own.map((r) => [nameOf(r), r]));
  const out = new Map<string, Recipe>();
  for (const r of theirs) {
    const mine = byOrigin.get(originOf(r)) ?? byTitle.get(nameOf(r));
    if (mine) out.set(r.id, mine);
  }
  return out;
}

/** The recipes of these families, as far as the user belongs to them (the server sees to that). Needs a connection. */
export async function recipesOf(sb: SupabaseClient, familyIds: string[]): Promise<Recipe[]> {
  const { data, error } = await sb.from('recipes').select('*').in('family_id', familyIds).order('created_at');
  if (error) throw new Error(error.message);
  return (data ?? []).map(normRecipe);
}
