import { convert } from './units';
import { isSeasoningLine, planIntake, type IntakeOp, type LineMatch } from './match';
import type { Mutation } from './repo/mutations';
import type { InventoryItem } from './types';

/** nobody keeps two slices of ginger: these say how much goes in, not what is in the kitchen */
const NOT_KEPT = new Set(['slice', 'clove', 'tbsp', 'tsp', 'some']);

const up = (q: number) => {
  const k = q >= 100 ? 1 : q >= 10 ? 10 : 100;
  return Math.ceil(q * k - 1e-6) / k;
};

/**
 * "We do have that": what to put in stock for a line a recipe is short of. As much as the dish needs, since that is all
 * we know; a seasoning, ginger or garlic goes in as one bottle, piece or head, the way it is bought.
 */
export function stockLine(l: LineMatch, name: string, inventory: InventoryItem[], today: string, newId: () => string): IntakeOp[] {
  const entry = { name, key: l.ing.key, found: true };
  const usual = l.deficit == null || NOT_KEPT.has(l.ing.unit ?? 'some') || isSeasoningLine(l);
  if (usual) {
    const ops = planIntake([{ ...entry, qty: null, unit: null }], inventory, today, newId);
    const enough = l.deficit == null ? null : convert(l.deficit, l.ing.unit ?? 'pcs', ops[0].item.unit, l.def);
    // null: the units do not compare, and having some counts as enough
    if (enough == null || ops[0].add >= enough) return ops;
  }
  const [op] = planIntake([{ ...entry, qty: l.deficit, unit: l.ing.unit }], inventory, today, newId);
  // rounded up, or the dish would still be a gram short
  const add = up(convert(l.deficit!, l.ing.unit ?? 'pcs', op.item.unit, l.def) ?? op.add);
  return [{ ...op, add, item: { ...op.item, quantity: add } }];
}

/** Take back what an intake has just put in. */
export function undoIntake(ops: IntakeOp[]): Mutation[] {
  return ops.map((o): Mutation => (o.inventory_id ? { t: 'inv.bump', id: o.inventory_id, delta: -o.add } : { t: 'inv.delete', ids: [o.item.id] }));
}
