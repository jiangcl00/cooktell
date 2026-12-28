import type { Meal, Member, PlanItem } from './types';

export const MEALS: Meal[] = ['breakfast', 'lunch', 'dinner', 'snack'];

/** The same things by meal, in the order of the day; those nobody gave a meal come first. */
export function byMeal<T>(items: readonly T[], mealOf: (x: T) => Meal | null | undefined): { meal: Meal | null; items: T[] }[] {
  return [null, ...MEALS]
    .map((meal) => ({ meal, items: items.filter((x) => (MEALS.includes(mealOf(x)!) ? mealOf(x) : null) === meal) }))
    .filter((g) => g.items.length > 0);
}

/** Someone at the table: a member, someone of the household without an account, or a guest. */
export interface Eater {
  /** what `shares` calls them: the user id, 'p:3' for the third of the household, 'g:1' for the first guest */
  id: string;
  kind: 'member' | 'home' | 'guest';
  /** which one of the household or of the guests, counted from 1 */
  n: number;
  /** gets an equal part unless something else was said */
  eats: boolean;
}

/**
 * Who can be at the table when `people` eat and it is usually `usual`: the household (all members, longest first, and
 * places for those without an account), then the guests, who are the ones above the usual number. When fewer eat than
 * there are in the household, the last ones are listed but get nothing by default.
 */
export function eaters(members: readonly Pick<Member, 'user_id' | 'joined_at'>[], people: number, usual: number): Eater[] {
  const list: Eater[] = [...members]
    .sort((a, b) => a.joined_at.localeCompare(b.joined_at) || a.user_id.localeCompare(b.user_id))
    .map((m, i) => ({ id: m.user_id, kind: 'member', n: i + 1, eats: i < Math.min(people, usual) }));
  for (let n = list.length + 1; n <= usual; n++) list.push({ id: `p:${n}`, kind: 'home', n, eats: n <= people });
  for (let n = 1; n <= people - usual; n++) list.push({ id: `g:${n}`, kind: 'guest', n, eats: true });
  return list;
}

export interface Split {
  /** percent of the dish for each eater */
  of: Record<string, number>;
  /** the most each could have: what was not said to be someone else's */
  most: Record<string, number>;
  /** something was said for someone, so the parts are not simply equal */
  said: boolean;
  /** percent nobody ate */
  left: number;
}

export function splitDish(shares: PlanItem['shares'], who: readonly Eater[]): Split {
  const own = new Map<string, number>();
  let left = 100;
  for (const { id } of who) {
    const v = shares && Object.prototype.hasOwnProperty.call(shares, id) ? shares[id] : null;
    if (typeof v !== 'number' || !(v >= 0)) continue;
    own.set(id, Math.min(v, left)); // two phones may together have said more than there is
    left -= own.get(id)!;
  }
  const rest = who.filter((e) => e.eats && !own.has(e.id)).length;
  const out: Split = { of: {}, most: {}, said: own.size > 0, left: rest ? 0 : left };
  for (const e of who) {
    out.of[e.id] = own.get(e.id) ?? (e.eats ? left / rest : 0);
    out.most[e.id] = left + (own.get(e.id) ?? 0);
  }
  return out;
}

/** `shares` with one person's set, or taken back with null */
export function withShare(shares: PlanItem['shares'], who: string, pct: number | null): NonNullable<PlanItem['shares']> {
  const next = { ...shares };
  if (pct == null) delete next[who];
  else next[who] = pct;
  return next; // left empty rather than null: it still says that the plan was changed after cooking, see pairCooking
}
