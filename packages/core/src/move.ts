import { categoryKey, FREEZER_DAYS, shelfDays } from './catalog';
import { addDays } from './dates';
import type { Mutation } from './repo/mutations';
import type { InventoryItem, Location } from './types';

/**
 * The best-before date of something put elsewhere: months in the freezer, and out of it no longer than it keeps there.
 * A date that has passed stays: moving food does not make it good again.
 */
export function expiryAfterMove(item: InventoryItem, to: Location, today: string): string | null {
  const now = item.expires_on;
  if (to === item.location || (now && now < today)) return now;
  if (to === 'freezer') {
    const frozen = addDays(today, FREEZER_DAYS);
    return now && now > frozen ? now : frozen;
  }
  if (item.location !== 'freezer') return now;
  const days = shelfDays(categoryKey(item), to);
  if (days == null) return now;
  const thawed = addDays(today, days);
  return now && now < thawed ? now : thawed;
}

/** Put several things in one place at once, and how to put them back. Those already there are left alone. */
export function moveInventory(items: readonly InventoryItem[], to: Location, today: string): { move: Mutation[]; undo: Mutation[] } {
  const going = items.filter((i) => i.location !== to);
  return {
    move: going.map((i) => {
      const expires_on = expiryAfterMove(i, to, today);
      return { t: 'inv.update', id: i.id, patch: { location: to, ...(expires_on !== i.expires_on ? { expires_on } : {}) } };
    }),
    undo: going.map((i) => ({
      t: 'inv.update',
      id: i.id,
      patch: { location: i.location, ...(expiryAfterMove(i, to, today) !== i.expires_on ? { expires_on: i.expires_on } : {}) },
    })),
  };
}
