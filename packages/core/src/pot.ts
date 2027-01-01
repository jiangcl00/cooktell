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
