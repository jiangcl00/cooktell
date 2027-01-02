import type { IntakeOp, NewInventory, NewShopping } from '../match';
import { withAlias, withCategory, withNickname } from '../catalog';
import { withNutrients, type NutrientValues } from '../nutrients';
import { withDayPeople, withDishKind } from '../portion';
import { withoutPot, withPotChange, type PotUse } from '../pot';
import { withShare } from '../shares';
import { withAvoid, withHidden } from '../recipes';
import { withPersonal } from '../types';
import type { Category, CookEntry, DishKind, Family, FamilyData, FamilySettings, InventoryItem, PersonalSettings, PlanItem, Recipe, ShoppingItem } from '../types';

export interface CookDeduction {
  inventory_id: string;
  amount: number;
}

export type InventoryPatch = Partial<Pick<InventoryItem, 'name' | 'ingredient_key' | 'quantity' | 'unit' | 'pack' | 'location' | 'expires_on' | 'note'>>;
export type ShoppingPatch = Partial<Pick<ShoppingItem, 'name' | 'ingredient_key' | 'quantity' | 'unit' | 'checked' | 'source'>>;
export type RecipeInput = Pick<Recipe, 'id' | 'title' | 'servings' | 'minutes' | 'tags' | 'ingredients' | 'steps'> & { note?: string | null };
export type NewPlan = Pick<PlanItem, 'id' | 'day' | 'recipe_id' | 'servings' | 'meal' | 'shares'> & { note?: string | null };
export type PlanPatch = Partial<Pick<PlanItem, 'day' | 'servings' | 'done' | 'note' | 'meal' | 'shares'>>;

/** Every write the app can make. The same mutation is applied optimistically on the client and sent to the server. */
export type Mutation =
  | { t: 'inv.add'; items: NewInventory[] }
  | { t: 'inv.update'; id: string; patch: InventoryPatch }
  | { t: 'inv.bump'; id: string; delta: number }
  | { t: 'inv.delete'; ids: string[] }
  | { t: 'shop.add'; items: NewShopping[] }
  | { t: 'shop.update'; id: string; patch: ShoppingPatch }
  | { t: 'shop.bump'; id: string; delta: number }
  | { t: 'shop.delete'; ids: string[] }
  /** `once`: an id of its own, when another phone may be sending the very same intake */
  | { t: 'intake'; ops: IntakeOp[]; once?: string }
  | {
      t: 'cook';
      recipe_id: string;
      title: string;
      servings: number;
      deductions: CookDeduction[];
      /** id of the cooking-history entry (made on the client so the entry shows at once) */
      log_id?: string;
    }
  /** undoing "cooked it": drop the history entry (the amounts go back with inv.bump) */
  | { t: 'cook.unlog'; log_id: string }
  | { t: 'recipe.save'; recipe: RecipeInput }
  | { t: 'recipe.delete'; id: string }
  | { t: 'family.update'; name?: string; settings?: FamilySettings }
  /** hide a built-in recipe from the family's lists, or show it again */
  | { t: 'recipe.hide'; id: string; hidden: boolean }
  /** what the family calls an ingredient; null goes back to the usual name */
  | { t: 'name.set'; key: string; name: string | null }
  /** what one member chooses for themselves */
  | { t: 'mine.set'; user: string; settings: PersonalSettings }
  /** another name for a food (see foodKey), or not any more */
  | { t: 'alias.set'; key: string; name: string; on: boolean }
  /** the category the family wants something under (see categoryKey); null goes back to the usual one */
  | { t: 'cat.set'; key: string; cat: Category | null }
  /** what 100 g of an ingredient holds, as the family sees it; null goes back to the usual values */
  | { t: 'nutrients.set'; key: string; values: NutrientValues | null }
  /** put something on, or take it off, the list of things the family does not eat */
  | { t: 'avoid.set'; name: string; on: boolean }
  /** main dish, everyday, for guests: what the family says a dish is */
  | { t: 'kind.set'; id: string; kinds: DishKind[] }
  /** how many people eat on a day; null = as usual */
  | { t: 'people.set'; day: string; n: number | null }
  /** what went into a hot pot, more (or, below zero, less) of it; `op` is an id of its own. See pot.ts */
  | { t: 'pot.change'; log_id: string; op: string; day: string; uses: PotUse[]; /** written down along with the cooking, not a correction */ first?: boolean }
  /** that meal was taken back */
  | { t: 'pot.forget'; log_id: string }
  | { t: 'plan.add'; items: NewPlan[] }
  | { t: 'plan.update'; id: string; patch: PlanPatch }
  | { t: 'plan.share'; id: string; who: string; pct: number | null }
  | { t: 'plan.delete'; ids: string[] }
  /** a message to the people who make the app; not part of the family's data */
  | { t: 'feedback.send'; id: string; kind: FeedbackKind; body: string; context: Record<string, string>; /** JPEGs as base64 */ images?: string[] };

export type FeedbackKind = 'bug' | 'idea' | 'other';
export type FeedbackStatus = 'new' | 'planned' | 'done' | 'declined';

export interface FeedbackEntry {
  id: string;
  kind: FeedbackKind;
  body: string;
  status: FeedbackStatus;
  reply: string | null;
  created_at: string;
}

export interface MutationCtx {
  now: string;
  userId: string | null;
  familyId: string;
}

const round = (q: number) => Math.round(q * 1e6) / 1e6;

function invRow(i: NewInventory, ctx: MutationCtx): InventoryItem {
  return {
    id: i.id,
    family_id: ctx.familyId,
    name: i.name,
    ingredient_key: i.ingredient_key,
    quantity: i.quantity,
    unit: i.unit,
    ...(i.pack ? { pack: i.pack } : {}),
    location: i.location,
    expires_on: i.expires_on,
    note: i.note ?? null,
    created_at: ctx.now,
    updated_at: ctx.now,
    updated_by: ctx.userId,
  };
}

function shopRow(s: NewShopping, ctx: MutationCtx): ShoppingItem {
  return {
    id: s.id,
    family_id: ctx.familyId,
    name: s.name,
    ingredient_key: s.ingredient_key,
    quantity: s.quantity,
    unit: s.unit,
    checked: false,
    checked_by: null,
    source: s.source,
    created_at: ctx.now,
    updated_at: ctx.now,
    updated_by: ctx.userId,
  };
}

function touch<T extends { updated_at: string; updated_by?: string | null }>(row: T, ctx: MutationCtx): T {
  return { ...row, updated_at: ctx.now, updated_by: ctx.userId };
}

/** Pure reducer: what the data looks like after the mutation succeeds. Mirrors the SQL in supabase/migrations. */
export function applyMutation(d: FamilyData, m: Mutation, ctx: MutationCtx): FamilyData {
  switch (m.t) {
    case 'inv.add': {
      const ids = new Set(m.items.map((i) => i.id));
      return { ...d, inventory: [...d.inventory.filter((i) => !ids.has(i.id)), ...m.items.map((i) => invRow(i, ctx))] };
    }
    case 'inv.update':
      return { ...d, inventory: d.inventory.map((i) => (i.id === m.id ? touch({ ...i, ...m.patch }, ctx) : i)) };
    case 'inv.bump':
      return {
        ...d,
        inventory: d.inventory.map((i) => (i.id === m.id ? touch({ ...i, quantity: Math.max(0, round(i.quantity + m.delta)) }, ctx) : i)),
      };
    case 'inv.delete': {
      const ids = new Set(m.ids);
      return { ...d, inventory: d.inventory.filter((i) => !ids.has(i.id)) };
    }
    case 'shop.add': {
      const ids = new Set(m.items.map((i) => i.id));
      return { ...d, shopping: [...d.shopping.filter((s) => !ids.has(s.id)), ...m.items.map((s) => shopRow(s, ctx))] };
    }
    case 'shop.update':
      return {
        ...d,
        shopping: d.shopping.map((s) => {
          if (s.id !== m.id) return s;
          const next = touch({ ...s, ...m.patch }, ctx);
          if (m.patch.checked !== undefined) next.checked_by = m.patch.checked ? ctx.userId : null;
          return next;
        }),
      };
    case 'shop.bump':
      return {
        ...d,
        shopping: d.shopping.map((s) => (s.id === m.id ? touch({ ...s, quantity: Math.max(0, round((s.quantity ?? 0) + m.delta)) }, ctx) : s)),
      };
    case 'shop.delete': {
      const ids = new Set(m.ids);
      return { ...d, shopping: d.shopping.filter((s) => !ids.has(s.id)) };
    }
    case 'intake': {
      let inventory = [...d.inventory];
      let shopping = d.shopping;
      for (const op of m.ops) {
        if (op.shopping_id) {
          if (!shopping.some((s) => s.id === op.shopping_id)) continue; // someone else already stocked it
          shopping = shopping.filter((s) => s.id !== op.shopping_id);
        }
        const idx = op.inventory_id ? inventory.findIndex((i) => i.id === op.inventory_id) : -1;
        if (idx >= 0) {
          const cur = inventory[idx];
          const next = touch({ ...cur, quantity: round(cur.quantity + op.add) }, ctx);
          if (op.expires_on !== undefined && !(cur.quantity > 0)) next.expires_on = op.expires_on;
          inventory[idx] = next;
        } else {
          const j = inventory.findIndex((i) => i.id === op.item.id);
          if (j >= 0) inventory[j] = touch({ ...inventory[j], quantity: round(inventory[j].quantity + op.item.quantity) }, ctx);
          else inventory = [...inventory, invRow(op.item, ctx)];
        }
      }
      return { ...d, inventory, shopping };
    }
    case 'cook': {
      const by = new Map<string, number>();
      for (const x of m.deductions) by.set(x.inventory_id, (by.get(x.inventory_id) ?? 0) + x.amount);
      const entry: CookEntry | null = m.log_id
        ? { id: m.log_id, family_id: ctx.familyId, recipe_id: m.recipe_id, recipe_title: m.title, servings: m.servings, cooked_by: ctx.userId, cooked_at: ctx.now }
        : null;
      return {
        ...d,
        inventory: d.inventory.map((i) => (by.has(i.id) ? touch({ ...i, quantity: Math.max(0, round(i.quantity - by.get(i.id)!)) }, ctx) : i)),
        cooked: entry && !d.cooked.some((c) => c.id === entry.id) ? [entry, ...d.cooked] : d.cooked,
      };
    }
    case 'cook.unlog':
      return { ...d, cooked: d.cooked.filter((c) => c.id !== m.log_id) };
    case 'recipe.save': {
      const existing = d.recipes.find((r) => r.id === m.recipe.id);
      const row: Recipe = {
        ...(existing ?? { created_at: ctx.now }),
        ...m.recipe,
        family_id: ctx.familyId,
        updated_at: ctx.now,
        updated_by: ctx.userId,
      };
      return { ...d, recipes: existing ? d.recipes.map((r) => (r.id === row.id ? row : r)) : [...d.recipes, row] };
    }
    case 'recipe.delete':
      return { ...d, recipes: d.recipes.filter((r) => r.id !== m.id) };
    case 'plan.add': {
      const ids = new Set(m.items.map((p) => p.id));
      const rows: PlanItem[] = m.items.map((p) => ({
        id: p.id,
        family_id: ctx.familyId,
        day: p.day,
        recipe_id: p.recipe_id,
        servings: p.servings,
        done: false,
        note: p.note ?? null,
        meal: p.meal ?? null,
        shares: p.shares ?? null,
        created_at: ctx.now,
        updated_at: ctx.now,
        updated_by: ctx.userId,
      }));
      return { ...d, plans: [...d.plans.filter((p) => !ids.has(p.id)), ...rows] };
    }
    case 'plan.update':
      return { ...d, plans: d.plans.map((p) => (p.id === m.id ? touch({ ...p, ...m.patch }, ctx) : p)) };
    case 'plan.share':
      return { ...d, plans: d.plans.map((p) => (p.id === m.id ? touch({ ...p, shares: withShare(p.shares, m.who, m.pct) }, ctx) : p)) };
    case 'plan.delete': {
      const ids = new Set(m.ids);
      return { ...d, plans: d.plans.filter((p) => !ids.has(p.id)) };
    }
    case 'feedback.send':
      return d;
    case 'family.update': {
      if (!d.family) return d;
      const family: Family = {
        ...d.family,
        ...(m.name !== undefined ? { name: m.name } : {}),
        ...(m.settings ? { settings: { ...d.family.settings, ...m.settings } } : {}),
        updated_at: ctx.now,
      };
      return { ...d, family };
    }
    case 'name.set': {
      if (!d.family) return d;
      const settings = { ...d.family.settings, nicknames: withNickname(d.family.settings.nicknames, m.key, m.name) };
      return { ...d, family: { ...d.family, settings, updated_at: ctx.now } };
    }
    case 'mine.set': {
      if (!d.family) return d;
      const settings = { ...d.family.settings, personal: withPersonal(d.family.settings.personal, m.user, m.settings) };
      return { ...d, family: { ...d.family, settings, updated_at: ctx.now } };
    }
    case 'alias.set': {
      if (!d.family) return d;
      const settings = { ...d.family.settings, aliases: withAlias(d.family.settings.aliases, m.key, m.name, m.on) };
      return { ...d, family: { ...d.family, settings, updated_at: ctx.now } };
    }
    case 'cat.set': {
      if (!d.family) return d;
      const settings = { ...d.family.settings, categories: withCategory(d.family.settings.categories, m.key, m.cat) };
      return { ...d, family: { ...d.family, settings, updated_at: ctx.now } };
    }
    case 'nutrients.set': {
      if (!d.family) return d;
      const settings = { ...d.family.settings, nutrients: withNutrients(d.family.settings.nutrients, m.key, m.values) };
      return { ...d, family: { ...d.family, settings, updated_at: ctx.now } };
    }
    case 'avoid.set': {
      if (!d.family) return d;
      const settings = { ...d.family.settings, avoid: withAvoid(d.family.settings.avoid, m.name, m.on) };
      return { ...d, family: { ...d.family, settings, updated_at: ctx.now } };
    }
    case 'kind.set': {
      if (!d.family) return d;
      const settings = { ...d.family.settings, dishKinds: withDishKind(d.family.settings.dishKinds, m.id, m.kinds) };
      return { ...d, family: { ...d.family, settings, updated_at: ctx.now } };
    }
    case 'people.set': {
      if (!d.family) return d;
      const settings = { ...d.family.settings, dayPeople: withDayPeople(d.family.settings.dayPeople, m.day, m.n) };
      return { ...d, family: { ...d.family, settings, updated_at: ctx.now } };
    }
    case 'pot.change': {
      if (!d.family) return d;
      const settings = { ...d.family.settings, pots: withPotChange(d.family.settings.pots, m) };
      return { ...d, family: { ...d.family, settings, updated_at: ctx.now } };
    }
    case 'pot.forget': {
      if (!d.family) return d;
      const settings = { ...d.family.settings, pots: withoutPot(d.family.settings.pots, m.log_id) };
      return { ...d, family: { ...d.family, settings, updated_at: ctx.now } };
    }
    case 'recipe.hide': {
      if (!d.family) return d;
      const settings = { ...d.family.settings, hiddenRecipes: withHidden(d.family.settings.hiddenRecipes, m.id, m.hidden) };
      return { ...d, family: { ...d.family, settings, updated_at: ctx.now } };
    }
  }
}
