import type { InventoryPatch } from './repo/mutations';
import type { InventoryItem } from './types';

/**
 * Food stored in portions: 500 g of mince as ten bags of 50 g is one row with quantity 500 and pack 50. Other sizes
 * of the same food are other rows, so amounts, syncing and undo work as they do for everything else.
 */

const tidy = (q: number) => Math.round(q * 1000) / 1000;

/** How many whole portions a row holds, and what is left of an opened one. */
export function packsOf(item: Pick<InventoryItem, 'quantity' | 'pack'>): { count: number; rest: number } {
  if (!item.pack || !(item.pack > 0)) return { count: 0, rest: item.quantity };
  const count = Math.floor(item.quantity / item.pack + 1e-6);
  return { count, rest: Math.max(0, tidy(item.quantity - count * item.pack)) };
}

export interface PackLine {
  size: number;
  count: number;
}

export interface PackPlan {
  /** what changes on the row that was edited */
  patch: InventoryPatch;
  /** the other sizes, as rows of their own */
  more: Array<{ pack: number; quantity: number }>;
  /** what stays undivided */
  loose: number;
}

/**
 * Divide a row into portions. Undivided food keeps what the portions do not cover; a row that is a portion size
 * already becomes the first line, and the lines say how much there is.
 */
export function planPacks(item: Pick<InventoryItem, 'quantity' | 'pack'>, quantity: number, lines: PackLine[]): PackPlan {
  const good = lines.filter((l) => l.size > 0 && l.count > 0).map((l) => ({ pack: l.size, quantity: tidy(l.size * l.count) }));
  if (!good.length) return { patch: item.pack ? { pack: null } : {}, more: [], loose: quantity };
  const total = tidy(good.reduce((sum, l) => sum + l.quantity, 0));
  if (!item.pack && total < quantity) {
    const loose = tidy(quantity - total);
    return { patch: { quantity: loose }, more: good, loose };
  }
  const [first, ...more] = good;
  const patch: InventoryPatch = {};
  if (first.pack !== item.pack) patch.pack = first.pack;
  // untouched: an opened portion is still there
  const same = first.pack === item.pack && first.quantity === tidy(packsOf(item).count * first.pack);
  if (!same && first.quantity !== item.quantity) patch.quantity = first.quantity;
  return { patch, more, loose: 0 };
}

/** One row of stock, everything in the unit of the recipe. */
export interface Stock {
  amount: number;
  /** size of one portion; null when it is not divided */
  size: number | null;
}

export interface Taken {
  amount: number;
  /** portions opened or used up */
  portions: number;
}

/**
 * Which portions to take for `need`. Whole portions that add up to it come first (undivided food may fill the gap),
 * the fewest of them; when nothing adds up, the fewest that cover it, wasting as little of the last one as possible.
 * Equal choices go to the row that comes first, so pass the soonest-expiring one first.
 */
export function takePortions(need: number, stock: Stock[]): Taken[] {
  const out = stock.map(() => ({ amount: 0, portions: 0 }));
  if (!(need > 0)) return out;
  const eps = need * 0.001;
  const rows = stock.map((s) => {
    const count = s.size ? Math.floor(s.amount / s.size + 1e-6) : 0;
    return { size: s.size ?? 0, count, loose: Math.max(0, s.amount - count * (s.size ?? 0)) };
  });
  const loose = rows.reduce((sum, r) => sum + r.loose, 0);

  interface Pick {
    sum: number;
    count: number;
    of: number[];
  }
  // fewest portions for every total they can make; totals closer than the tolerance count as the same
  const best = new Map<number, Pick>([[0, { sum: 0, count: 0, of: rows.map(() => 0) }]]);
  rows.forEach((r, i) => {
    if (!r.count) return;
    for (const from of [...best.values()]) {
      for (let n = 1; n <= r.count && from.sum + (n - 1) * r.size < need - eps; n++) {
        const sum = from.sum + n * r.size;
        const key = Math.round(sum / eps);
        const was = best.get(key);
        if (!was || from.count + n < was.count) best.set(key, { sum, count: from.count + n, of: from.of.map((c, j) => (j === i ? n : c)) });
      }
    }
  });
  const picks = [...best.values()];
  const least = (list: Pick[], better: (a: Pick, b: Pick) => boolean) =>
    list.reduce<Pick | undefined>((a, b) => (!a || b.count < a.count || (b.count === a.count && better(b, a)) ? b : a), undefined);
  const pick =
    least(picks.filter((p) => p.sum <= need + eps && p.sum + loose >= need - eps), (a, b) => a.sum > b.sum + eps) ??
    least(picks.filter((p) => p.sum + loose >= need), (a, b) => a.sum < b.sum - eps) ?? { sum: 0, count: 0, of: rows.map((r) => r.count) };

  const whole = pick.of.reduce((sum, n, i) => sum + n * rows[i].size, 0);
  const fits = whole <= need + eps;
  // undivided food fills the gap; with a portion opened halfway, everything undivided goes first
  let left = fits ? need - whole : Math.min(loose, need);
  if (left <= eps) left = 0;
  let packed = fits ? whole : need - left;
  rows.forEach((r, i) => {
    const l = Math.min(r.loose, left);
    left -= l;
    const p = Math.min(pick.of[i] * r.size, packed);
    packed -= p;
    out[i] = { amount: l + p, portions: pick.of[i] };
  });
  return out;
}
