import { canStandIn, categoryOfItem, getIngredient, type IngredientDef } from './catalog';
import { addDays, todayStr, tsMs } from './dates';
import { isStapleAssumed, matchKeyOf, type WantItem } from './match';
import type { CookEntry, InventoryItem, PlanItem, Recipe, RecipeIngredient, ShoppingItem } from './types';
import { convert, roundQty, roundUpForShopping } from './units';

/**
 * Meal plan ("本周菜单") against the inventory.
 *
 * Planned meals are walked in date order and each one *uses up* the stock it needs, so two dishes that both want
 * the last three eggs do not both look cookable. Items already on the shopping list count as on their way.
 * Whatever is still short becomes the list of things to buy.
 */

export type PlanLineState =
  | 'ok' // in stock (after earlier planned meals took their share)
  | 'assumed' // staple the family always has
  | 'listed' // will be there once the shopping list is bought
  | 'missing' // nobody has it or plans to buy it
  | 'skip'; // optional, not there

export interface PlanLine {
  ing: RecipeIngredient;
  mkey: string;
  def?: IngredientDef;
  /** scaled amount needed, in ing.unit; null = 适量 */
  need: number | null;
  state: PlanLineState;
  /** still to buy, in ing.unit (null = some, amount unknown) */
  deficit: number | null;
  /** what it takes from the stock at home, in the item's own unit (null = some) */
  from: Array<{ item: InventoryItem; qty: number | null }>;
}

export type MealStatus =
  | 'ready' // everything is at home
  | 'listed' // ready once the shopping list is bought
  | 'missing' // something is neither at home nor on the list
  | 'unknown'; // the recipe was deleted

export interface PlannedMeal {
  plan: PlanItem;
  recipe: Recipe | null;
  scale: number;
  lines: PlanLine[];
  status: MealStatus;
  missing: PlanLine[];
}

export interface PlanOutlook {
  /** upcoming, not yet cooked, in the order they will be cooked */
  meals: PlannedMeal[];
  /** what to buy so that every meal in the outlook can be cooked */
  wants: WantItem[];
}

export interface PlanOptions {
  /** YYYY-MM-DD */
  today: string;
  /** look this many days ahead, today included (default 7) */
  days?: number;
  assumeStaples?: boolean;
  assumeAromatics?: boolean;
  /** display name for a shopping-list entry (default: catalog Chinese name, else the recipe's wording) */
  nameOf?: (ing: RecipeIngredient, def: IngredientDef | undefined) => string;
}

interface Stock {
  mkey: string;
  qty: number;
  unit: string;
  /** on the shopping list rather than at home */
  listed: boolean;
  /** shopping entry without an amount: covers any need */
  open: boolean;
  expires: string | null;
  /** the row at home; not there for the shopping list */
  item?: InventoryItem;
}

function stockOf(inventory: InventoryItem[], shopping: ShoppingItem[]): Stock[] {
  const home: Stock[] = inventory
    .filter((i) => i.quantity > 0)
    .map((i) => ({ mkey: matchKeyOf(i.name, i.ingredient_key), qty: i.quantity, unit: i.unit, listed: false, open: false, expires: i.expires_on, item: i }))
    .sort((a, b) => (a.expires ?? '9999').localeCompare(b.expires ?? '9999'));
  const coming: Stock[] = shopping.map((s) => ({
    mkey: matchKeyOf(s.name, s.ingredient_key),
    qty: s.quantity ?? 0,
    unit: s.unit ?? 'some',
    listed: true,
    open: s.quantity == null || !s.unit || s.unit === 'some',
    expires: null,
  }));
  // use what is at home first (soonest expiry first), then what is being bought
  return [...home, ...coming];
}

const EPS = 1e-9;

function takeLine(ing: RecipeIngredient, scale: number, stock: Stock[], opts: PlanOptions): PlanLine {
  const mkey = matchKeyOf(ing.name, ing.key);
  const def = getIngredient(mkey);
  const need = ing.qty == null || ing.unit === 'some' ? null : ing.qty * scale;
  const assumed = isStapleAssumed(def, opts);
  // what is always there is not waited for: a new bottle on the list does not stop a dish
  const coming = assumed ? 'assumed' : 'listed';
  const cands = stock.filter((s) => canStandIn(mkey, s.mkey) && (s.open || s.qty > EPS));
  const from: PlanLine['from'] = [];
  const use = (c: Stock, qty: number | null) => {
    if (c.item) from.push({ item: c.item, qty });
  };
  const base = { ing, mkey, def, need, from };
  const fail = (deficit: number | null): PlanLine =>
    assumed ? { ...base, state: 'assumed', deficit: null } : ing.optional ? { ...base, state: 'skip', deficit: null } : { ...base, state: 'missing', deficit };

  if (need == null) {
    // "适量": having any is enough and nothing is used up
    if (cands.length) {
      use(cands[0], null);
      return { ...base, state: cands[0].listed ? coming : 'ok', deficit: null };
    }
    return fail(null);
  }

  let remaining = need;
  let listed = false;
  for (const c of cands) {
    if (remaining <= EPS) break;
    if (c.open) {
      listed = listed || c.listed;
      remaining = 0;
      break;
    }
    const own = getIngredient(c.mkey) ?? def;
    const avail = convert(c.qty, c.unit, ing.unit, own);
    if (avail == null) {
      // amounts not comparable (e.g. 1 bag vs 300 g): assume it is enough, like the cook page does
      use(c, null);
      listed = listed || c.listed;
      remaining = 0;
      break;
    }
    const take = Math.min(avail, remaining);
    if (take <= EPS) continue;
    const taken = convert(take, ing.unit, c.unit, own)!;
    use(c, taken);
    c.qty = Math.max(0, c.qty - taken);
    remaining -= take;
    listed = listed || c.listed;
  }
  if (remaining <= need * 0.001 + EPS) return { ...base, state: listed ? coming : 'ok', deficit: null };
  return fail(remaining);
}

export function planOutlook(
  plans: PlanItem[],
  recipes: Recipe[],
  inventory: InventoryItem[],
  shopping: ShoppingItem[],
  opts: PlanOptions,
): PlanOutlook {
  const until = addDays(opts.today, opts.days ?? 7);
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const stock = stockOf(inventory, shopping);
  const upcoming = plans
    .filter((p) => !p.done && p.day >= opts.today && p.day < until)
    .sort((a, b) => a.day.localeCompare(b.day) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));

  const meals: PlannedMeal[] = [];
  const short = new Map<string, { line: PlanLine; qty: number | null; unit: string }[]>();
  for (const plan of upcoming) {
    const recipe = byId.get(plan.recipe_id) ?? null;
    if (!recipe) {
      meals.push({ plan, recipe: null, scale: 1, lines: [], status: 'unknown', missing: [] });
      continue;
    }
    const scale = plan.servings / (recipe.servings || 1);
    const lines = recipe.ingredients.map((ing) => takeLine(ing, scale, stock, opts));
    const missing = lines.filter((l) => l.state === 'missing');
    const status: MealStatus = missing.length ? 'missing' : lines.some((l) => l.state === 'listed') ? 'listed' : 'ready';
    meals.push({ plan, recipe, scale, lines, status, missing });
    for (const l of missing) {
      const list = short.get(l.mkey) ?? [];
      const into = l.deficit == null ? undefined : list.find((x) => x.qty != null && convert(1, l.ing.unit, x.unit, l.def) != null);
      if (l.deficit == null) {
        if (!list.length) list.push({ line: l, qty: null, unit: l.ing.unit });
      } else if (into) {
        into.qty! += convert(l.deficit, l.ing.unit, into.unit, l.def)!;
      } else {
        // an amount replaces an earlier "some"
        const some = list.findIndex((x) => x.qty == null);
        if (some >= 0) list.splice(some, 1);
        list.push({ line: l, qty: l.deficit, unit: l.ing.unit });
      }
      short.set(l.mkey, list);
    }
  }

  const nameOf = opts.nameOf ?? ((ing, def) => def?.zh ?? ing.name);
  const wants: WantItem[] = [];
  for (const list of short.values()) {
    for (const x of list) {
      wants.push({
        name: nameOf(x.line.ing, x.line.def),
        key: x.line.def?.key ?? x.line.ing.key,
        qty: x.qty == null ? null : roundUpForShopping(roundQty(x.qty), x.unit),
        unit: x.qty == null ? null : x.unit,
      });
    }
  }
  return { meals, wants };
}

export interface Thaw {
  item: InventoryItem;
  /** how much to take out, in the item's unit; null = amount unknown */
  qty: number | null;
}

/** thin slices and balls go into the pot frozen */
const FROM_FROZEN = /(肥牛|肉卷|丸|丸子|rolls|balls?)$/i;

/** Meat and fish in the freezer that the meals of `day` will use, each item once. */
export function thawFor(outlook: Pick<PlanOutlook, 'meals'>, day: string): Thaw[] {
  const out = new Map<string, Thaw>();
  for (const { item, qty } of outlook.meals.filter((m) => m.plan.day === day).flatMap((m) => m.lines.flatMap((l) => l.from))) {
    if (item.location !== 'freezer' || !['meat', 'seafood'].includes(categoryOfItem(item))) continue;
    if (['beef_rolls', 'lamb_rolls'].includes(matchKeyOf(item.name, item.ingredient_key)) || FROM_FROZEN.test(item.name.trim())) continue;
    const t = out.get(item.id);
    if (!t) out.set(item.id, { item, qty });
    else t.qty = t.qty == null || qty == null ? null : t.qty + qty;
  }
  return [...out.values()];
}

/** Planned meals whose day has passed without being cooked (newest first). */
export function overduePlans(plans: PlanItem[], today: string): PlanItem[] {
  return plans.filter((p) => !p.done && p.day < today).sort((a, b) => b.day.localeCompare(a.day));
}

/** Most recent cooking of each recipe: recipe id → ISO timestamp. */
export function lastCooked(cooked: { recipe_id: string; cooked_at: string }[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const c of cooked) {
    const cur = out.get(c.recipe_id);
    if (!cur || c.cooked_at > cur) out.set(c.recipe_id, c.cooked_at);
  }
  return out;
}

export interface HistoryDish {
  id: string;
  recipe_id: string;
  /** the name it had then; null when only the plan knows it was cooked */
  title: string | null;
  servings: number;
  by: string | null;
}

/** a dish ticked off the plan within this time of an entry was ticked off by that cooking */
const SAME_COOKING_MS = 10 * 60_000;

export interface Cooking {
  /** the day it was cooked, or planned for when only the menu knows */
  day: string;
  at: number;
  entry: CookEntry | null;
  plan: PlanItem | null;
}

/** The cooking log and the dishes ticked off the menu, each cooking once. */
export function pairCooking(cooked: readonly CookEntry[], plans: readonly PlanItem[]): Cooking[] {
  const rows: Cooking[] = cooked.map((entry) => ({ day: todayStr(new Date(tsMs(entry.cooked_at))), at: tsMs(entry.cooked_at), entry, plan: null }));
  const logged = [...rows];
  const pair = (plan: PlanItem, same: (r: Cooking) => boolean) => {
    const i = logged.findIndex((r) => r.entry!.recipe_id === plan.recipe_id && same(r));
    if (i >= 0) logged.splice(i, 1)[0].plan = plan;
    return i >= 0;
  };
  const left = plans.filter((p) => p.done && !pair(p, (r) => r.day === p.day || Math.abs(r.at - tsMs(p.updated_at)) < SAME_COOKING_MS));
  for (const plan of left) {
    // who ate how much is said later, and changes updated_at: then a cooking some days off is the same one
    if (plan.shares && pair(plan, (r) => r.day >= addDays(plan.day, -7) && r.day <= addDays(plan.day, 7))) continue;
    rows.push({ day: plan.day, at: 0, entry: null, plan });
  }
  return rows;
}

/**
 * What the family has cooked, by day, newest first. Dishes ticked off the plan without touching the stock left no
 * entry in the cooking log; they are listed on the day they were planned for.
 */
export function cookHistory(cooked: CookEntry[], plans: PlanItem[], today: string): { day: string; dishes: HistoryDish[] }[] {
  const rows = pairCooking(cooked, plans)
    .filter((r) => r.entry || r.day <= today)
    .map(({ day, at, entry: c, plan: p }): { day: string; at: number; dish: HistoryDish } => ({
      day,
      at,
      dish: c
        ? { id: c.id, recipe_id: c.recipe_id, title: c.recipe_title, servings: c.servings, by: c.cooked_by }
        : { id: p!.id, recipe_id: p!.recipe_id, title: null, servings: p!.servings, by: null },
    }));
  rows.sort((a, b) => b.day.localeCompare(a.day) || b.at - a.at);
  const out: { day: string; dishes: HistoryDish[] }[] = [];
  for (const r of rows) {
    if (out[out.length - 1]?.day !== r.day) out.push({ day: r.day, dishes: [] });
    out[out.length - 1].dishes.push(r.dish);
  }
  return out;
}
