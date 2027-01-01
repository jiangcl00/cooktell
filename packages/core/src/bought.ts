import { categoryOfItem, getIngredient, INGREDIENTS } from './catalog';
import { HOME_GOODS, homeKind } from './home';
import { matchKeyOf } from './match';
import type { Category, InventoryItem, Lang } from './types';

/** the shelves someone walks past, in that order; 葱姜蒜 lies with the vegetables, tofu next to the eggs */
export const SHELVES = ['veg', 'fruit', 'meat', 'seafood', 'egg_dairy', 'grain', 'dry', 'seasoning', 'home', 'other'] as const;
export type Shelf = (typeof SHELVES)[number];

const SHELF_OF: Partial<Record<Category, Shelf>> = { aromatic: 'veg', soy: 'egg_dairy', unsorted: 'other' };

/** what one usually buys of it, as [amount, unit]; the rest goes by the unit it comes in */
const USUAL: Record<string, [number, string]> = {
  egg: [12, 'pcs'], milk: [1, 'bottle'], garlic: [1, 'head'], scallion: [6, 'stalk'], rice: [2, 'kg'], cola: [6, 'can'], beer: [6, 'can'],
  chicken_wing: [500, 'g'], chicken_thigh: [4, 'pcs'], chicken_feet: [500, 'g'], pork_trotter: [2, 'pcs'], pineapple: [1, 'pcs'], white_radish: [1, 'pcs'],
};
const BY_UNIT: Record<string, number> = { pcs: 3, slice: 10, stalk: 4 };
const GRAMS: Partial<Record<Category, number>> = { veg: 300, dry: 200, soy: 250 };

/** `name` is for what the catalog does not know */
export function usualAmount(key: string | null, name = ''): { qty: number; unit: string } {
  const def = getIngredient(key);
  const good = def ? undefined : homeKind(name);
  if (good) return { qty: good.qty, unit: good.unit };
  if (!def) return { qty: 1, unit: 'pcs' };
  const own = USUAL[def.key];
  if (own) return { qty: own[0], unit: own[1] };
  return { qty: def.unit === 'g' || def.unit === 'ml' ? (GRAMS[def.cat] ?? 500) : (BY_UNIT[def.unit] ?? 1), unit: def.unit };
}

/** Named without an amount: one of it, or as much as one buys at a time when it goes by weight. Nobody has 1 g of pork. */
export function unsaidAmount(key: string | null, name = ''): { qty: number; unit: string } {
  const unit = getIngredient(key)?.unit;
  return unit === 'g' || unit === 'ml' || unit === 'kg' ? usualAmount(key, name) : { qty: 1, unit: !unit || unit === 'some' ? 'pcs' : unit };
}

export interface ShelfFood {
  /** as made by matchKeyOf */
  key: string;
  /** null for what the catalog does not know: `name` is all there is */
  ingredient_key: string | null;
  name: string;
}

/**
 * Everything there is to tick after shopping, by shelf. What the family has or has had comes first, their own additions
 * included; leftovers and rice that is cooked already are not bought. Paper and soap are offered, in the language
 * given, when the family keeps track of them; otherwise whatever there is of it lies with the other things.
 */
export function shelves(inventory: InventoryItem[], home: Lang | null = null): Record<Shelf, ShelfFood[]> {
  const out = Object.fromEntries(SHELVES.map((s) => [s, [] as ShelfFood[]])) as Record<Shelf, ShelfFood[]>;
  const seen = new Set<string>(['cooked_rice']);
  const put = (f: ShelfFood) => {
    if (seen.has(f.key)) return;
    seen.add(f.key);
    const cat = categoryOfItem(f);
    out[cat === 'home' && !home ? 'other' : (SHELF_OF[cat] ?? (cat as Shelf))].push(f);
  };
  for (const i of inventory) {
    if (i.unit === 'meal' || i.unit === 'bowl') continue;
    const key = matchKeyOf(i.name, i.ingredient_key);
    put({ key, ingredient_key: getIngredient(key)?.key ?? null, name: i.name });
  }
  for (const d of INGREDIENTS) put({ key: matchKeyOf(d.zh, d.key), ingredient_key: d.key, name: d.zh });
  if (home) for (const x of HOME_GOODS) put({ key: matchKeyOf(x[home], null), ingredient_key: null, name: x[home] });
  return out;
}
