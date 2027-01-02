import { unsaidAmount } from './bought';
import { canStandIn, CATEGORY_ORDER, categoryOfItem, defaultLocation, foodKey, getIngredient, isFrozenName, normalizeName, shelfDays, type IngredientDef } from './catalog';
import { addDays, daysBetween } from './dates';
import { isMadeBy } from './makes';
import { takePortions } from './packs';
import { isPlainStaple } from './recipes';
import { homeKind, homeKindUnsure } from './home';
import { convert, roundQty, roundUpForShopping, unitDim } from './units';
import type { InventoryItem, Location, Recipe, RecipeIngredient, ShoppingItem } from './types';

/** Key used to decide that an inventory item, a recipe ingredient and a shopping item are "the same thing". */
export function matchKeyOf(name: string, key: string | null | undefined): string {
  return foodKey(name, key);
}

export interface MatchOptions {
  assumeStaples?: boolean;
  assumeAromatics?: boolean;
  /** YYYY-MM-DD, used for expiry */
  today: string;
  /** servings multiplier relative to recipe.servings */
  scale?: number;
  /** items expiring within this many days count as "use soon" (default 3) */
  soonDays?: number;
}

export type InventoryIndex = Map<string, InventoryItem[]>;

function byExpiry(a: InventoryItem, b: InventoryItem): number {
  if (a.expires_on && b.expires_on) return a.expires_on < b.expires_on ? -1 : a.expires_on > b.expires_on ? 1 : 0;
  if (a.expires_on) return -1;
  if (b.expires_on) return 1;
  return 0;
}

/** Group inventory by match key, soonest-expiring first. Items with quantity 0 are kept out. */
export function indexInventory(items: InventoryItem[]): InventoryIndex {
  const idx: InventoryIndex = new Map();
  for (const it of items) {
    if (!(it.quantity > 0)) continue;
    const k = matchKeyOf(it.name, it.ingredient_key);
    const list = idx.get(k);
    if (list) list.push(it);
    else idx.set(k, [it]);
  }
  for (const list of idx.values()) list.sort(byExpiry);
  return idx;
}

export type LineState =
  | 'ok' // have enough (or have some, amount not comparable)
  | 'assumed' // not tracked, but family settings say staples are always there
  | 'short' // have some, not enough
  | 'missing' // don't have it
  | 'skip'; // optional and don't have it

export interface LineMatch {
  ing: RecipeIngredient;
  mkey: string;
  def?: IngredientDef;
  /** scaled amount needed, in ing.unit; null = 适量 */
  need: number | null;
  /** amount available in ing.unit (only the convertible part) */
  have: number | null;
  deficit: number | null;
  state: LineState;
  /** some items could not be converted to the recipe unit, so "ok" is a best guess */
  uncertain: boolean;
  items: InventoryItem[];
}

/** 生抽, 糖, 豆瓣酱…: the family's own category counts, as it does in the stock */
export function isSeasoningLine(l: Pick<LineMatch, 'ing'>): boolean {
  return categoryOfItem({ name: l.ing.name, ingredient_key: l.ing.key }) === 'seasoning';
}

/** What keeps a dish from being cooked: only seasonings, or food as well. null when nothing does. */
export function lacks(m: Pick<RecipeMatch, 'missing'>): 'seasoning' | 'food' | null {
  if (!m.missing.length) return null;
  return m.missing.every(isSeasoningLine) ? 'seasoning' : 'food';
}

export interface RecipeMatch {
  recipe: Recipe;
  scale: number;
  lines: LineMatch[];
  /** required lines that block cooking (missing or short) */
  missing: LineMatch[];
  canMake: boolean;
  /** inventory items this recipe would use that expire within soonDays (or already expired) */
  expiring: InventoryItem[];
  /** days until the soonest expiry among used items (null if none tracked) */
  soonest: number | null;
  /** share of required lines that are satisfied, 0..1 */
  coverage: number;
}

export function isStapleAssumed(def: IngredientDef | undefined, opts: Pick<MatchOptions, 'assumeStaples' | 'assumeAromatics'>): boolean {
  if (!def?.staple) return false;
  return def.staple === 'seasoning' ? !!opts.assumeStaples : !!opts.assumeAromatics;
}

/** Everything at home that can serve as `mkey`: the thing itself and, for meat, its cuts. */
function stockFor(mkey: string, idx: InventoryIndex): InventoryItem[] {
  const own = idx.get(mkey) ?? [];
  const others = [...idx].filter(([k]) => k !== mkey && canStandIn(mkey, k)).flatMap(([, list]) => list);
  return others.length ? [...own, ...others].sort(byExpiry) : own;
}

/** weights are the item's own: a 牛腱 is not as heavy as a 牛排 */
function defOfItem(it: InventoryItem, fallback: IngredientDef | undefined): IngredientDef | undefined {
  return getIngredient(matchKeyOf(it.name, it.ingredient_key)) ?? fallback;
}

export function matchLine(ing: RecipeIngredient, idx: InventoryIndex, opts: MatchOptions): LineMatch {
  const mkey = matchKeyOf(ing.name, ing.key);
  const def = getIngredient(mkey);
  const scale = opts.scale ?? 1;
  const need = ing.qty == null || ing.unit === 'some' ? null : ing.qty * scale;
  const items = stockFor(mkey, idx);
  const base = { ing, mkey, def, need, items };
  const assumed = isStapleAssumed(def, opts);

  if (items.length === 0) {
    if (assumed) return { ...base, have: null, deficit: null, state: 'assumed', uncertain: false };
    if (ing.optional) return { ...base, have: null, deficit: need, state: 'skip', uncertain: false };
    return { ...base, have: 0, deficit: need, state: 'missing', uncertain: false };
  }
  if (need == null) return { ...base, have: null, deficit: null, state: 'ok', uncertain: false };

  let have = 0;
  let uncertain = false;
  for (const it of items) {
    const c = convert(it.quantity, it.unit, ing.unit, defOfItem(it, def));
    if (c == null) uncertain = true;
    else have += c;
  }
  if (have >= need * 0.999 || uncertain || assumed || ing.optional) {
    return { ...base, have, deficit: null, state: 'ok', uncertain: uncertain && have < need * 0.999 };
  }
  return { ...base, have, deficit: need - have, state: 'short', uncertain: false };
}

export function matchRecipe(recipe: Recipe, idx: InventoryIndex, opts: MatchOptions): RecipeMatch {
  const scale = opts.scale ?? 1;
  const lines = recipe.ingredients.map((ing) => matchLine(ing, idx, { ...opts, scale }));
  const required = lines.filter((l) => !l.ing.optional);
  const missing = required.filter((l) => l.state === 'missing' || l.state === 'short');
  const soonDays = opts.soonDays ?? 3;
  const expiring: InventoryItem[] = [];
  let soonest: number | null = null;
  for (const l of lines) {
    if (l.state !== 'ok') continue;
    for (const it of l.items) {
      if (!it.expires_on) continue;
      const days = daysBetween(opts.today, it.expires_on);
      if (soonest == null || days < soonest) soonest = days;
      if (days <= soonDays && !expiring.includes(it)) expiring.push(it);
    }
  }
  const satisfied = required.filter((l) => l.state === 'ok' || l.state === 'assumed').length;
  return {
    recipe,
    scale,
    lines,
    missing,
    canMake: missing.length === 0,
    expiring,
    soonest,
    coverage: required.length ? satisfied / required.length : 1,
  };
}

/** All recipes scored against the inventory: cookable first, then "almost", then by how soon their ingredients expire. */
export function rankRecipes(recipes: Recipe[], inventory: InventoryItem[], opts: MatchOptions): RecipeMatch[] {
  const idx = indexInventory(inventory);
  const out = recipes.map((r) => matchRecipe(r, idx, opts));
  out.sort((a, b) => {
    if (a.canMake !== b.canMake) return a.canMake ? -1 : 1;
    const plain = Number(isPlainStaple(a.recipe)) - Number(isPlainStaple(b.recipe));
    if (a.canMake && plain) return plain;
    if (a.missing.length !== b.missing.length) return a.missing.length - b.missing.length;
    const ae = a.expiring.length ? 0 : 1;
    const be = b.expiring.length ? 0 : 1;
    if (ae !== be) return ae - be;
    if ((a.soonest ?? 999) !== (b.soonest ?? 999)) return (a.soonest ?? 999) - (b.soonest ?? 999);
    return b.coverage - a.coverage;
  });
  return out;
}

// ---------------------------------------------------------------------------
// Recipe → shopping list
// ---------------------------------------------------------------------------

export interface NewShopping {
  id: string;
  name: string;
  ingredient_key: string | null;
  quantity: number | null;
  unit: string | null;
  source: string | null;
}

export interface WantItem {
  name: string;
  key: string | null;
  qty: number | null;
  unit: string | null;
  /** written down by somebody, rather than worked out from a recipe */
  typed?: boolean;
}

/** Dishes that the change from `before` to `after` stock makes cookable, best match first. */
export function newlyCookable(recipes: Recipe[], before: InventoryItem[], after: InventoryItem[], opts: MatchOptions): Recipe[] {
  const could = new Set(rankRecipes(recipes, before, opts).filter((m) => m.canMake).map((m) => m.recipe.id));
  return rankRecipes(recipes, after, opts)
    .filter((m) => m.canMake && !could.has(m.recipe.id))
    .map((m) => m.recipe);
}

export interface RestockIdea {
  want: WantItem;
  /** 'plan': a planned meal still needs it; 'out': it ran out at home */
  why: 'plan' | 'out';
}

/**
 * What the shopping list offers to add with one tap: first what this week's meals still need
 * (their amounts already net of the list), then what has run out at home and is not on the
 * list yet, bought or not. Each ingredient at most once.
 */
export function restockIdeas(planWants: WantItem[], inventory: InventoryItem[], shopping: ShoppingItem[], limit = 8): RestockIdea[] {
  const listed = new Set(shopping.map((s) => matchKeyOf(s.name, s.ingredient_key)));
  const stocked = new Set(inventory.filter((i) => i.quantity > 0).map((i) => matchKeyOf(i.name, i.ingredient_key)));
  const seen = new Set<string>();
  const out: RestockIdea[] = [];
  for (const want of planWants) {
    const k = matchKeyOf(want.name, want.key);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ want, why: 'plan' });
  }
  for (const i of inventory) {
    const k = matchKeyOf(i.name, i.ingredient_key);
    if (i.quantity > 0 || stocked.has(k) || listed.has(k) || seen.has(k)) continue;
    seen.add(k);
    out.push({ want: { name: i.name, key: i.ingredient_key, qty: null, unit: null }, why: 'out' });
  }
  return out.slice(0, limit);
}

export interface ShoppingPlan {
  inserts: NewShopping[];
  bumps: Array<{ id: string; delta: number }>;
  /** already on the list, nothing to do */
  already: number;
}

/** The unit meant by a bare number: 鸡蛋 6 is six of them, 五花肉 500 is grams, but 鸡胸肉 2 is two pieces and not 2 g. */
export function impliedUnit(qty: number | null, def: IngredientDef | undefined): string {
  const unit = def?.unit ?? 'pcs';
  if (qty == null || qty >= 20 || (unit !== 'g' && unit !== 'ml')) return unit === 'some' ? 'pcs' : unit;
  const sold = Object.keys(def?.per ?? {}).filter((u) => unitDim(u) === 'count');
  return sold.includes('pcs') ? 'pcs' : (sold.find((u) => u !== 'slice') ?? 'pcs');
}

/** Merge wanted items into the existing (unchecked) shopping list. */
/** A want in the unit people buy it in: 165 ml of cola → 1 can, 250 ml of milk → 1 box. */
function inBuyingUnit(qty: number, unit: string, def: IngredientDef | undefined): { qty: number; unit: string } {
  if (!def || def.unit === unit) return { qty, unit };
  const measured = (u: string) => unitDim(u) === 'mass' || unitDim(u) === 'volume';
  if (!measured(unit) || measured(def.unit)) return { qty, unit };
  const c = convert(qty, unit, def.unit, def);
  return c == null ? { qty, unit } : { qty: roundUpForShopping(c, def.unit), unit: def.unit };
}

export function planShoppingAdd(wants: WantItem[], existing: ShoppingItem[], source: string | null, newId: () => string): ShoppingPlan {
  const plan: ShoppingPlan = { inserts: [], bumps: [], already: 0 };
  const open = existing.filter((s) => !s.checked);
  for (const want of wants) {
    const mk = matchKeyOf(want.name, want.key);
    const def = getIngredient(mk);
    const w = want.qty != null && want.unit == null ? { ...want, unit: impliedUnit(want.qty, def) } : want;
    const same = [
      ...open.filter((s) => matchKeyOf(s.name, s.ingredient_key) === mk),
      ...plan.inserts.filter((s) => matchKeyOf(s.name, s.ingredient_key) === mk),
    ];
    if (same.length) {
      if (w.qty == null || w.unit == null || w.unit === 'some') {
        plan.already++;
        continue;
      }
      const target = same.find((s) => s.quantity != null && s.unit && convert(w.qty!, w.unit!, s.unit, def) != null);
      if (target) {
        // converted into the row's unit, then rounded up so nobody is asked to buy 0.52 cans
        const delta = roundUpForShopping(convert(w.qty, w.unit, target.unit!, def)!, target.unit!);
        const ins = plan.inserts.find((i) => i.id === target.id);
        if (ins) ins.quantity = roundQty((ins.quantity ?? 0) + delta);
        else plan.bumps.push({ id: target.id, delta: roundQty(delta) });
        continue;
      }
      if (same.some((s) => s.quantity == null)) {
        plan.already++;
        continue;
      }
    }
    // what somebody typed stays as they said it: 白菜两斤 is not one head
    const buy = w.qty == null || w.unit == null || w.unit === 'some' ? null : w.typed ? { qty: w.qty, unit: w.unit } : inBuyingUnit(w.qty, w.unit, def);
    plan.inserts.push({
      id: newId(),
      name: w.name,
      ingredient_key: def ? def.key : w.key,
      quantity: buy ? roundQty(buy.qty) : null,
      unit: buy ? buy.unit : w.unit === 'some' ? null : w.unit,
      source,
    });
  }
  return plan;
}

/**
 * The part of each want the shopping list does not cover yet, ticked rows included, so adding
 * a recipe's missing items twice asks for them once. A row listed without an amount, or in a
 * unit that cannot be compared, counts as covering it.
 */
export function netOfList(wants: WantItem[], shopping: ShoppingItem[]): WantItem[] {
  const out: WantItem[] = [];
  for (const w of wants) {
    const mk = matchKeyOf(w.name, w.key);
    const rows = shopping.filter((s) => matchKeyOf(s.name, s.ingredient_key) === mk);
    if (!rows.length) {
      out.push(w);
      continue;
    }
    if (w.qty == null || w.unit == null || w.unit === 'some' || rows.some((s) => s.quantity == null || !s.unit)) continue;
    const def = getIngredient(mk);
    let listed = 0;
    let comparable = false;
    for (const s of rows) {
      const c = convert(s.quantity!, s.unit!, w.unit, def);
      if (c == null) continue;
      listed += c;
      comparable = true;
    }
    if (!comparable) continue;
    const left = roundQty(w.qty - listed);
    if (left > 0) out.push({ ...w, qty: left });
  }
  return out;
}

/** What to buy so that the recipe becomes cookable. */
export function missingAsWants(match: RecipeMatch, nameOf: (l: LineMatch) => string): WantItem[] {
  return match.missing.map((l) => ({
    name: nameOf(l),
    key: l.def?.key ?? l.ing.key,
    qty: l.deficit == null ? null : roundUpForShopping(l.deficit, l.ing.unit),
    unit: l.deficit == null ? null : l.ing.unit,
  }));
}

// ---------------------------------------------------------------------------
// Shopping list (or manual add) → inventory
// ---------------------------------------------------------------------------

export interface NewInventory {
  id: string;
  name: string;
  ingredient_key: string | null;
  quantity: number;
  unit: string;
  /** size of one portion, when it is stored in portions */
  pack?: number | null;
  location: Location;
  expires_on: string | null;
  note?: string | null;
}

/**
 * One item entering the inventory. If `inventory_id` is set, its quantity is increased by `add`
 * (in that item's unit); if that row has vanished meanwhile, the server falls back to inserting `item`.
 * `shopping_id`, when set, is deleted in the same transaction and the op is skipped if it was already gone
 * (so two people pressing "入库" at once cannot double-count).
 */
export interface IntakeOp {
  shopping_id: string | null;
  inventory_id: string | null;
  add: number;
  /** when merging into an item that had run out, start a fresh expiry date */
  expires_on?: string | null;
  item: NewInventory;
}

export interface IntakeEntry {
  shopping_id?: string | null;
  name: string;
  key: string | null;
  qty: number | null;
  unit: string | null;
  location?: Location | null;
  expires_on?: string | null;
  /** it was there all along, nobody has been shopping: goes with what there is, whatever the dates */
  found?: boolean;
}

/**
 * Whether what comes in now goes off at about the same time as what is there, so that the two are one batch: a day apart
 * for a week's milk, a few for eggs, a month for soy sauce. A row nobody dated takes everything.
 */
export function sameBatch(there: string | null, coming: string | null, shelf: number | null): boolean {
  if (!there) return true;
  return !!coming && Math.abs(daysBetween(there, coming)) <= Math.max(1, Math.floor((shelf ?? 0) / 10));
}

export function planIntake(entries: IntakeEntry[], inventory: InventoryItem[], today: string, newId: () => string): IntakeOp[] {
  const work = inventory.map((i) => ({ ...i }));
  const ops: IntakeOp[] = [];
  for (const e of entries) {
    const mk = matchKeyOf(e.name, e.key);
    const def = getIngredient(mk);
    // no unit said: as it is counted here already, or as it is usually sold
    const counted = def ? undefined : (work.find((i) => !i.pack && matchKeyOf(i.name, i.ingredient_key) === mk)?.unit ?? homeKind(e.name)?.unit);
    let unit = e.unit && e.unit !== 'some' ? e.unit : def ? impliedUnit(e.qty, def) : (counted ?? 'pcs');
    let qty = e.qty != null && e.unit !== 'some' ? e.qty : 1;
    if (def && (e.qty == null || e.unit === 'some') && (!e.unit || e.unit === 'some')) {
      // milk, and a bottle of it is there: one more bottle
      const as = work.find((i) => !i.pack && i.quantity > 0 && unitDim(i.unit) === 'count' && matchKeyOf(i.name, i.ingredient_key) === mk);
      ({ qty, unit } = as ? { qty: 1, unit: as.unit } : unsaidAmount(def.key));
    }
    if (unit === 'some') unit = 'pcs';
    const place = e.location ?? (isFrozenName(e.name) ? 'freezer' : null);
    // crushed tomatoes in a can keep for years, in the cupboard
    const canned = unit === 'can' && !def;
    const loc: Location = place ?? (canned ? 'pantry' : defaultLocation(mk));
    const shelf = canned && loc !== 'freezer' ? null : shelfDays(mk, loc);
    const expires = e.expires_on !== undefined ? e.expires_on : shelf != null ? addDays(today, shelf) : null;

    // frozen and fresh are kept apart: today's shopping must not disappear into the bag in the freezer
    // and what was bought is not in portions of 200 g yet
    const candidates = work.filter(
      (i) =>
        !i.pack &&
        // what goes off at another time is a batch of its own
        (e.found || !(i.quantity > 0) || (typeof e.expires_on === 'string' ? i.expires_on === e.expires_on : sameBatch(i.expires_on, expires, shelf))) &&
        (matchKeyOf(i.name, i.ingredient_key) === mk || normalizeName(i.name) === normalizeName(e.name)) &&
        (place ? i.location === place : (i.location === 'freezer') === (loc === 'freezer')),
    );
    candidates.sort((a, b) => Number(b.unit === unit) - Number(a.unit === unit) || Number(b.location === loc) - Number(a.location === loc) || Number(b.quantity > 0) - Number(a.quantity > 0));
    const target = candidates.find((i) => convert(qty, unit, i.unit, def) != null);
    if (target) {
      const exact = convert(qty, unit, target.unit, def)!;
      // ten pounds of onions are about 23 of them, not 22.68
      const guessed = unitDim(unit) !== 'count' && unitDim(target.unit) === 'count';
      const add = guessed ? Math.max(0.5, exact >= 3 ? Math.round(exact) : Math.round(exact * 2) / 2) : roundQty(exact);
      const wasEmpty = !(target.quantity > 0);
      ops.push({
        shopping_id: e.shopping_id ?? null,
        inventory_id: target.id,
        add,
        ...(wasEmpty ? { expires_on: expires } : {}),
        item: { id: newId(), name: target.name, ingredient_key: target.ingredient_key, quantity: add, unit: target.unit, location: target.location, expires_on: expires },
      });
      target.quantity += add;
      if (wasEmpty) target.expires_on = expires;
    } else {
      const item: NewInventory = { id: newId(), name: e.name, ingredient_key: def ? def.key : e.key, quantity: roundQty(qty), unit, location: loc, expires_on: expires };
      ops.push({ shopping_id: e.shopping_id ?? null, inventory_id: null, add: item.quantity, item });
      work.push({ ...item, note: null, family_id: '', created_at: '', updated_at: '', updated_by: null });
    }
  }
  return ops;
}

export function shoppingToIntake(items: ShoppingItem[]): IntakeEntry[] {
  return items.map((s) => ({ shopping_id: s.id, name: s.name, key: s.ingredient_key, qty: s.quantity, unit: s.unit }));
}

// ---------------------------------------------------------------------------
// Cooked → deduct from inventory
// ---------------------------------------------------------------------------

export interface CookLine {
  inventory_id: string;
  item: InventoryItem;
  line: LineMatch;
  /** suggested deduction in the inventory item's own unit */
  amount: number;
  /** true when the recipe amount could not be converted; user should enter it */
  manual: boolean;
  /** how many portions of item.pack that takes; 0 when it is not stored in portions */
  portions: number;
}

/** Nothing is left of this food anywhere once `taken` is taken: 500 g out of the fridge is not the end of it with a bag in the freezer. */
export function noneLeft(item: InventoryItem, taken: { inventory_id: string; amount: number }[], inventory: InventoryItem[]): boolean {
  const key = matchKeyOf(item.name, item.ingredient_key);
  const out = new Map(taken.map((d) => [d.inventory_id, d.amount]));
  return inventory.every((i) => !(i.quantity > 0) || matchKeyOf(i.name, i.ingredient_key) !== key || (out.get(i.id) ?? 0) >= i.quantity - 1e-9);
}

/** Suggest deductions for a cooked recipe, using soonest-expiring stock first, or the fewest portions of what is stored in portions. Staples measured "适量" are not deducted. */
export function planCook(match: RecipeMatch): CookLine[] {
  const out: CookLine[] = [];
  for (const line of match.lines) {
    if (line.need == null || line.items.length === 0) continue;
    const stock = line.items.flatMap((it) => {
      const amount = convert(it.quantity, it.unit, line.ing.unit, defOfItem(it, line.def));
      return amount == null ? [] : [{ it, amount, size: it.pack ? (amount * it.pack) / it.quantity : null }];
    });
    // what goes off in the next days goes before undivided food that keeps; between portions, the fewest still win
    const urgent = (s: (typeof stock)[number]) => match.expiring.includes(s.it);
    const orderly = stock.every((s) => urgent(s) || !s.size);
    const soon = stock.map((s) => (orderly && urgent(s) ? s : { ...s, amount: 0 }));
    const first = takePortions(Math.min(line.need, soon.reduce((sum, s) => sum + s.amount, 0)), soon);
    const then = takePortions(
      line.need - first.reduce((sum, x) => sum + x.amount, 0),
      stock.map((s, i) => (soon[i].amount ? { ...s, amount: 0 } : s)),
    );
    first.map((x, i) => (soon[i].amount ? x : then[i])).forEach(({ amount: take, portions }, i) => {
      if (take <= 0) return;
      const { it, amount: all } = stock[i];
      const amount = (take * it.quantity) / all;
      // whole portions stay whole: 113.5 g is not rounded to 114
      const whole = it.pack ? Math.round(amount / it.pack) * it.pack : 0;
      const exact = whole > 0 && Math.abs(amount - whole) <= whole * 0.002 ? Math.round(whole * 1000) / 1000 : roundQty(amount);
      out.push({ inventory_id: it.id, item: it, line, amount: Math.min(exact, it.quantity), manual: false, portions });
    });
    if (!stock.length) out.push({ inventory_id: line.items[0].id, item: line.items[0], line, amount: 0, manual: true, portions: 0 });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Inventory views
// ---------------------------------------------------------------------------

export type ExpiryState = 'expired' | 'today' | 'soon' | 'ok' | 'none';

export function expiryState(item: Pick<InventoryItem, 'expires_on'>, today: string, soonDays = 3): { state: ExpiryState; days: number | null } {
  if (!item.expires_on) return { state: 'none', days: null };
  const days = daysBetween(today, item.expires_on);
  if (days < 0) return { state: 'expired', days };
  if (days === 0) return { state: 'today', days };
  if (days <= soonDays) return { state: 'soon', days };
  return { state: 'ok', days };
}

/** drunk or eaten with a meal rather than cooked into a dish; `k` as made by matchKeyOf */
function eatenAsIs(it: InventoryItem, k: string): boolean {
  if (categoryOfItem(it) === 'grain') return true;
  return ['milk', 'yogurt', 'sweet_potato'].includes(k) || (k.startsWith('n:') && /(红薯|紫薯|白薯|蜜薯|地瓜|牛奶|鲜奶|酸奶|羊奶|milk|yogh?urt)$/.test(k));
}

/**
 * Food at home that none of `recipes` uses, each thing once. A cut that can stand in for the meat a recipe asks for
 * counts as used (see canStandIn). Seasonings are left out, nobody writes a recipe about salt, and so is what is eaten
 * as it is: milk and staples (rice, noodles, sweet potatoes).
 */
export function withoutRecipe(inventory: InventoryItem[], recipes: Recipe[]): InventoryItem[] {
  const used = new Set(recipes.flatMap((r) => r.ingredients.map((i) => matchKeyOf(i.name, i.key))));
  const seen = new Set<string>();
  return sortInventory(inventory, 'category').filter((it) => {
    const k = matchKeyOf(it.name, it.ingredient_key);
    if (!(it.quantity > 0) || seen.has(k) || ['seasoning', 'home'].includes(categoryOfItem(it)) || eatenAsIs(it, k) || isMadeBy(it, recipes)) return false;
    seen.add(k);
    return ![...used].some((u) => canStandIn(u, k));
  });
}

export function sortInventory(items: InventoryItem[], mode: 'expiry' | 'category'): InventoryItem[] {
  const copy = [...items];
  if (mode === 'expiry') {
    copy.sort((a, b) => byExpiry(a, b) || a.name.localeCompare(b.name, 'zh') || (a.pack ?? 0) - (b.pack ?? 0));
  } else {
    const order = CATEGORY_ORDER;
    copy.sort((a, b) => order.indexOf(categoryOfItem(a)) - order.indexOf(categoryOfItem(b)) || byExpiry(a, b));
  }
  return copy;
}

// ---------------------------------------------------------------------------
// "Do we still have some?"
// ---------------------------------------------------------------------------

/**
 * What is at home of something about to be bought. For paper and soap the brand does not matter: 维达纸巾 in the
 * cupboard is a reason not to buy 纸巾.
 */
export function atHomeOf(item: { name: string; ingredient_key?: string | null }, inventory: InventoryItem[]): InventoryItem[] {
  const key = matchKeyOf(item.name, item.ingredient_key);
  const kind = categoryOfItem(item) === 'home' ? homeKind(item.name) : undefined;
  return inventory.filter(
    (i) => i.quantity > 0 && (matchKeyOf(i.name, i.ingredient_key) === key || (!!kind && categoryOfItem(i) === 'home' && homeKind(i.name) === kind)),
  );
}

export type StockLevel = 'out' | 'last' | 'ok';

/** Is it time to buy more? The last bottle, pack or roll counts as nearly out. */
export function stockLevel(item: Pick<InventoryItem, 'quantity'>): StockLevel {
  return !(item.quantity > 0) ? 'out' : item.quantity <= 1 ? 'last' : 'ok';
}

/**
 * The home goods of the family, what needs buying first; something used up is left out when there is more of it in
 * another row. Rolls of 卷纸 do not hide that the 卫生纸 is gone: they may be for the kitchen.
 */
export function homeStock(inventory: InventoryItem[]): InventoryItem[] {
  const order: Record<StockLevel, number> = { out: 0, last: 1, ok: 2 };
  return inventory
    .filter((i) => categoryOfItem(i) === 'home' && (i.quantity > 0 || !atHomeOf(i, inventory).some((o) => homeKindUnsure(o.name) === homeKindUnsure(i.name))))
    .sort((a, b) => order[stockLevel(a)] - order[stockLevel(b)] || a.name.localeCompare(b.name, 'zh'));
}
