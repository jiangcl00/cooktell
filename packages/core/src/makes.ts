import { matchKeyOf, planIntake, type IntakeOp } from './match';
import type { Mutation } from './repo/mutations';
import type { InventoryItem, Location, Recipe } from './types';
import { isUnit, roundQty } from './units';

/**
 * Dishes that are food for later rather than a meal: 鸡腿 + 玉米 → 鸡腿玉米丸, into the freezer. What a recipe makes is
 * kept as one of its tags ("makes:24:pcs:freezer"), so it is saved, shared and undone together with the recipe.
 */

export interface Makes {
  /** for the recipe's own number of servings */
  qty: number;
  unit: string;
  location: Location;
}

const TAG = 'makes:';
export const isMakesTag = (tag: string) => tag.startsWith(TAG);

export function makesOf(recipe: Pick<Recipe, 'tags'>): Makes | null {
  const [, q, unit, location] = recipe.tags.find(isMakesTag)?.split(':') ?? [];
  const qty = Number(q);
  if (!(qty > 0) || !isUnit(unit) || unit === ('some' as string) || !['fridge', 'freezer', 'pantry'].includes(location)) return null;
  return { qty, unit, location: location as Location };
}

/** `tags` with what the recipe makes; null = an ordinary dish */
export function withMakes(tags: readonly string[], makes: Makes | null): string[] {
  const rest = tags.filter((t) => !isMakesTag(t));
  return makes ? [...rest, `${TAG}${makes.qty}:${makes.unit}:${makes.location}`] : rest;
}

/** What cooking `servings` of it should give; the cook has the last word. */
export function madeBy(recipe: Recipe, servings: number): Makes | null {
  const m = makesOf(recipe);
  return m && { ...m, qty: roundQty((m.qty * servings) / (recipe.servings || 1)) };
}

/** Is this item what one of the recipes makes? */
export function isMadeBy(item: Pick<InventoryItem, 'name' | 'ingredient_key'>, recipes: readonly Recipe[]): boolean {
  const k = matchKeyOf(item.name, item.ingredient_key);
  return recipes.some((r) => makesOf(r) && matchKeyOf(r.title, null) === k);
}

/** Put it into the stock under the recipe's name: onto what is left of the last batch, else as a new item. */
export function stockMade(recipe: Recipe, made: Makes, inventory: InventoryItem[], today: string, newId: () => string): IntakeOp[] {
  if (!(made.qty > 0)) return [];
  return planIntake([{ name: recipe.title, key: null, qty: made.qty, unit: made.unit, location: made.location }], inventory, today, newId);
}

/** Take it out again. `before` is the stock as it was. */
export function undoMade(ops: readonly IntakeOp[], before: readonly InventoryItem[]): Mutation[] {
  return ops.flatMap((op): Mutation[] => {
    if (!op.inventory_id) return [{ t: 'inv.delete', ids: [op.item.id] }];
    const was = before.find((i) => i.id === op.inventory_id);
    return [
      { t: 'inv.bump', id: op.inventory_id, delta: -op.add },
      ...(was && op.expires_on !== undefined ? [{ t: 'inv.update' as const, id: was.id, patch: { expires_on: was.expires_on } }] : []),
    ];
  });
}
