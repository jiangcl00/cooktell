import type { Mutation } from './repo/mutations';
import type { InventoryItem, PlanItem, ShoppingItem } from './types';

/**
 * Mutations that bring deleted rows back. Deleted ids stay tombstoned on the server (so other
 * devices drop them), so restored rows get fresh ids; everything the user sees is kept.
 */
export function restoreInventory(items: InventoryItem[], newId: () => string): Mutation[] {
  if (items.length === 0) return [];
  return [
    {
      t: 'inv.add',
      items: items.map((i) => ({
        id: newId(),
        name: i.name,
        ingredient_key: i.ingredient_key,
        quantity: i.quantity,
        unit: i.unit,
        ...(i.pack ? { pack: i.pack } : {}),
        location: i.location,
        expires_on: i.expires_on,
        note: i.note,
      })),
    },
  ];
}

export function restoreShopping(items: ShoppingItem[], newId: () => string): Mutation[] {
  if (items.length === 0) return [];
  const rows = items.map((i) => ({ was: i, id: newId() }));
  return [
    {
      t: 'shop.add',
      items: rows.map(({ was, id }) => ({
        id,
        name: was.name,
        ingredient_key: was.ingredient_key,
        quantity: was.quantity,
        unit: was.unit,
        source: was.source,
      })),
    },
    // ticked-off items come back ticked
    ...rows.filter((r) => r.was.checked).map((r): Mutation => ({ t: 'shop.update', id: r.id, patch: { checked: true } })),
  ];
}

export function restorePlans(plans: PlanItem[], newId: () => string): Mutation[] {
  if (plans.length === 0) return [];
  const rows = plans.map((p) => ({ was: p, id: newId() }));
  return [
    {
      t: 'plan.add',
      items: rows.map(({ was, id }) => ({ id, day: was.day, recipe_id: was.recipe_id, servings: was.servings, note: was.note, ...(was.meal && { meal: was.meal }), ...(was.shares && { shares: was.shares }) })),
    },
    ...rows.filter((r) => r.was.done).map((r): Mutation => ({ t: 'plan.update', id: r.id, patch: { done: true } })),
  ];
}

/**
 * Mutations that take back a "cooked it": the deducted amounts go back on the same rows, the
 * history entry goes, and the planned meal it ticked off is due again.
 */
export function undoCooking(cook: Extract<Mutation, { t: 'cook' }>, mealId?: string | null): Mutation[] {
  return [
    ...(cook.log_id ? [{ t: 'cook.unlog' as const, log_id: cook.log_id }] : []),
    ...cook.deductions.filter((d) => d.amount > 0).map((d) => ({ t: 'inv.bump' as const, id: d.inventory_id, delta: d.amount })),
    ...(mealId ? [{ t: 'plan.update' as const, id: mealId, patch: { done: false } }] : []),
  ];
}
