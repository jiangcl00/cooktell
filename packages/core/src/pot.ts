import { addDays } from './dates';
import type { Mutation } from './repo/mutations';
import type { Recipe } from './types';

/**
 * Hot pot and the like: dishes without a fixed list of ingredients. They go on the menu like any other dish; what went
 * in is ticked when they are eaten. They ask for nothing to be bought, because nobody knows yet what it would be.
 */
export const POT_KINDS = ['hotpot', 'malatang', 'bbq', 'mixed'] as const;
export type PotKind = (typeof POT_KINDS)[number];

const TITLES: Record<PotKind, [zh: string, en: string]> = {
  hotpot: ['火锅', 'Hot pot'],
  malatang: ['麻辣烫', 'Malatang'],
  bbq: ['烧烤', 'Barbecue'],
  mixed: ['大杂烩', 'Mixed pot'],
};

/** what the menu and the cooking log call it */
export const potId = (kind: PotKind): string => `free:${kind}`;

export function potKindOf(recipeId: string): PotKind | null {
  return POT_KINDS.find((k) => potId(k) === recipeId) ?? null;
}

export const POT_DISHES: readonly Recipe[] = POT_KINDS.map((k) => ({
  id: potId(k),
  family_id: null,
  title: TITLES[k][0],
  title_en: TITLES[k][1],
  servings: 2,
  minutes: null,
  tags: [],
  ingredients: [],
  steps: [],
}));

// ---- what went in --------------------------------------------------------------------------------------------------

/** one thing that went into the pot */
export interface PotUse {
  /** the row of the stock it came out of */
  id: string;
  name: string;
  key: string | null;
  unit: string;
  amount: number;
}

/** What one meal took, kept with the family's settings under the id of its entry in the cooking log. */
export interface PotRecord {
  day: string;
  uses: PotUse[];
  /** the last changes, so that one sent twice counts once */
  ops: string[];
}

const KEEP_DAYS = 60;
const KEEP = 40;
const tidy = (n: number) => Math.round(n * 1000) / 1000;

/** The record with `uses` added; an amount below zero was given back. Changes of two people add up. Old meals are dropped. */
export function withPotChange(map: Readonly<Record<string, PotRecord>> | undefined, m: { log_id: string; op: string; day: string; uses: readonly PotUse[] }): Record<string, PotRecord> {
  const was = map?.[m.log_id] ?? { day: m.day, uses: [], ops: [] };
  const all = { ...map };
  if (!was.ops.includes(m.op)) {
    const uses = was.uses.map((u) => ({ ...u }));
    for (const x of m.uses) {
      const same = uses.find((u) => u.id === x.id && u.unit === x.unit);
      if (same) same.amount = tidy(same.amount + x.amount);
      else uses.push({ ...x });
    }
    all[m.log_id] = { day: was.day, uses: uses.filter((u) => u.amount > 0), ops: [...was.ops, m.op].slice(-8) };
  }
  const from = addDays(m.day, -KEEP_DAYS);
  return Object.fromEntries(
    Object.entries(all)
      .filter(([id, r]) => id === m.log_id || r.day >= from)
      .sort(([, a], [, b]) => b.day.localeCompare(a.day))
      .slice(0, KEEP),
  );
}

export function withoutPot(map: Readonly<Record<string, PotRecord>> | undefined, logId: string): Record<string, PotRecord> {
  const { [logId]: _gone, ...rest } = map ?? {};
  return rest;
}

/** From what was written down to what it should have been: the stock follows, and so does the record. Nothing changed, nothing to do. */
export function correctPot(logId: string, day: string, was: readonly PotUse[], now: readonly PotUse[], newId: () => string): Mutation[] {
  const before = new Map(was.map((u) => [u.id, u]));
  const after = new Map(now.map((u) => [u.id, u]));
  const uses = [...new Set([...before.keys(), ...after.keys()])]
    .map((id) => ({ ...(after.get(id) ?? before.get(id)!), amount: tidy((after.get(id)?.amount ?? 0) - (before.get(id)?.amount ?? 0)) }))
    .filter((u) => u.amount !== 0);
  if (!uses.length) return [];
  return [...uses.map((u) => ({ t: 'inv.bump' as const, id: u.id, delta: -u.amount })), { t: 'pot.change' as const, log_id: logId, op: newId(), day, uses }];
}
