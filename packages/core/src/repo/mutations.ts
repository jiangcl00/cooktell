import type { IntakeOp, NewInventory, NewShopping } from '../match';
import type { Family, FamilyData, FamilySettings, InventoryItem, Recipe, ShoppingItem } from '../types';

export interface CookDeduction {
  inventory_id: string;
  amount: number;
}

export type InventoryPatch = Partial<Pick<InventoryItem, 'name' | 'ingredient_key' | 'quantity' | 'unit' | 'location' | 'expires_on' | 'note'>>;
export type ShoppingPatch = Partial<Pick<ShoppingItem, 'name' | 'ingredient_key' | 'quantity' | 'unit' | 'checked' | 'source'>>;
export type RecipeInput = Pick<Recipe, 'id' | 'title' | 'servings' | 'minutes' | 'tags' | 'ingredients' | 'steps'> & { note?: string | null };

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
  | { t: 'intake'; ops: IntakeOp[] }
  | { t: 'cook'; recipe_id: string; title: string; servings: number; deductions: CookDeduction[] }
  | { t: 'recipe.save'; recipe: RecipeInput }
  | { t: 'recipe.delete'; id: string }
  | { t: 'family.update'; name?: string; settings?: FamilySettings };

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
      return {
        ...d,
        inventory: d.inventory.map((i) => (by.has(i.id) ? touch({ ...i, quantity: Math.max(0, round(i.quantity - by.get(i.id)!)) }, ctx) : i)),
      };
    }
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
  }
}
