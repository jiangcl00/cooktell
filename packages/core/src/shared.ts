import type { SupabaseClient } from '@supabase/supabase-js';
import { POOL_PREFIX, POOL_RECIPES } from './pool';
import { BUILTIN_RECIPES } from './recipes';
import type { Recipe, RecipeIngredient } from './types';
import { isUnit } from './units';

/*
 * Recipes people offer for Explore. A submission is a copy: an admin publishes it or sends it back, and what the
 * family changes in its own recipe afterwards stays at home until it is offered again. All of it needs a connection.
 */

export const SHARED_PREFIX = 'shared:';

/** All that leaves the family when a recipe is shared. */
export type SharedContent = Pick<Recipe, 'title' | 'servings' | 'minutes' | 'tags' | 'ingredients' | 'steps'>;

/** A published one, as a dish to explore. */
export interface SharedRecipe extends Recipe {
  /** the name its author wants to be shown; null = anonymous */
  byline: string | null;
  /** the recipe it was copied from, when that is one of the reader's own family */
  origin: string | null;
}

export type SubmissionStatus = 'pending' | 'published' | 'returned';
export interface Submission {
  id: string;
  recipe_id: string;
  byline: string | null;
  content: SharedContent;
  status: SubmissionStatus;
  reason: string | null;
  submitted_at: string;
  /** how many other families have it among their recipes; this and the next two are missing before migration 0011 */
  families?: number;
  /** how many that were when the author last looked */
  told_families?: number;
  /** whether the author has seen what was decided */
  told?: boolean;
}

export interface AdminEntry {
  id: string;
  byline: string | null;
  content: SharedContent;
  status: 'pending' | 'published';
  version: number;
  submitted_at: string;
  reports: string[];
}

export const REPORT_KINDS = ['wrong', 'copied', 'rude', 'other'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

export const BYLINE_MAX = 30;

export function sharedContent(r: SharedContent): SharedContent {
  return {
    title: r.title.trim(),
    servings: r.servings,
    minutes: r.minutes,
    tags: r.tags,
    ingredients: r.ingredients.map(({ key, name, qty, unit, optional }) => ({ key, name, qty, unit, ...(optional ? { optional: true } : {}) })),
    steps: r.steps.map((s) => s.trim()).filter(Boolean),
  };
}

/** Written at home, not taken from Explore. */
export const isOwnWork = (r: Recipe) => !!r.family_id && !r.note?.startsWith(POOL_PREFIX) && !r.note?.startsWith(SHARED_PREFIX);

/** Someone else could cook from it. */
export const canShare = (r: SharedContent) => r.ingredients.length > 0 && r.steps.some((s) => s.trim());

/** The family's own finished dishes nobody has offered yet, as far as this user can know; most cooked first. */
export function shareable(own: readonly Recipe[], mine: readonly Submission[], published: readonly SharedRecipe[], cooked: readonly { recipe_id: string }[]): { recipe: Recipe; times: number }[] {
  const offered = new Set([...mine.map((x) => x.recipe_id), ...published.map((x) => x.origin)]);
  const times = new Map<string, number>();
  for (const c of cooked) times.set(c.recipe_id, (times.get(c.recipe_id) ?? 0) + 1);
  return own
    .filter((r) => isOwnWork(r) && !r.note?.startsWith('copy:') && canShare(r) && !offered.has(r.id))
    .map((recipe) => ({ recipe, times: times.get(recipe.id) ?? 0 }))
    .sort((a, b) => b.times - a.times);
}

export interface ShareNews {
  sub: Submission;
  kind: 'published' | 'returned' | 'added';
}

/** What the author has not heard yet: decisions first, then who else cooks from it now. */
export function shareNews(mine: readonly Submission[]): ShareNews[] {
  const out: ShareNews[] = [];
  for (const sub of mine) {
    if (sub.status === 'pending') continue;
    if (sub.told === false) out.push({ sub, kind: sub.status });
    else if (sub.status === 'published' && (sub.families ?? 0) > (sub.told_families ?? 0)) out.push({ sub, kind: 'added' });
  }
  const order = { published: 0, returned: 1, added: 2 };
  return out.sort((a, b) => order[a.kind] - order[b.kind]);
}

/** Whether the recipe at home still says what was offered. */
export const sameContent = (a: SharedContent, b: SharedContent) => {
  const text = (c: SharedContent) => {
    const { title, servings, minutes, tags, ingredients, steps } = sharedContent(c);
    return JSON.stringify([title, servings, minutes, tags, ingredients.map((i) => [i.key, i.name, i.qty, i.unit, !!i.optional]), steps]);
  };
  return text(a) === text(b);
};

/** What Explore has under this name already. */
export function sameNameInExplore(title: string, shared: readonly Recipe[]): boolean {
  const want = title.trim().toLowerCase();
  return [...BUILTIN_RECIPES, ...POOL_RECIPES, ...shared].some((r) => r.title.trim().toLowerCase() === want || r.title_en?.toLowerCase() === want);
}

/** Written by strangers, maybe with a newer version of the app: whatever is not understood must not break the page. */
export function normContent(c: Partial<SharedContent> | null | undefined): SharedContent {
  const strings = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : []);
  const servings = Number(c?.servings);
  const minutes = Number(c?.minutes);
  return {
    title: typeof c?.title === 'string' ? c.title : '',
    servings: servings >= 1 ? servings : 2,
    minutes: minutes > 0 ? minutes : null,
    tags: strings(c?.tags),
    ingredients: (Array.isArray(c?.ingredients) ? c.ingredients : [])
      .filter((i) => typeof i?.name === 'string')
      .map((i): RecipeIngredient => {
        const known = isUnit(i.unit) && typeof i.qty === 'number' && i.qty > 0;
        return { key: typeof i.key === 'string' ? i.key : null, name: i.name, qty: known ? i.qty : null, unit: known ? i.unit : 'some', ...(i.optional === true ? { optional: true } : {}) };
      }),
    steps: strings(c?.steps),
  };
}

/** a submission's content as a recipe that can be shown */
export const asRecipe = (id: string, content: SharedContent): Recipe => ({ id: SHARED_PREFIX + id, family_id: null, ...content });

// ---- the server ------------------------------------------------------------------------------------------------

async function call<T>(sb: SupabaseClient, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}
type Raw<T> = Omit<T, 'content'> & { content: Partial<SharedContent> };
const read = <T extends { content: SharedContent }>(rows: Raw<T>[] | null): T[] => (rows ?? []).map((r) => ({ ...r, content: normContent(r.content) }) as unknown as T);

export async function publishedRecipes(sb: SupabaseClient): Promise<SharedRecipe[]> {
  const rows = await call<{ id: string; byline: string | null; recipe_id: string | null; content: Partial<SharedContent> }[] | null>(sb, 'explore_recipes');
  return (rows ?? []).map((r) => ({ ...asRecipe(r.id, normContent(r.content)), byline: r.byline, origin: r.recipe_id }));
}

export const mySubmissions = async (sb: SupabaseClient) => read<Submission>(await call(sb, 'my_shared_recipes'));

/** The author has seen this news, on whichever device. */
export const toldShared = (sb: SupabaseClient, news: readonly ShareNews[]) =>
  call<void>(sb, 'shared_told', { p_seen: news.map(({ sub }) => ({ id: sub.id, status: sub.status, families: sub.families ?? 0 })) });

/** `id` is used the first time only: offering the same recipe again replaces what was offered before. */
export const submitRecipe = (sb: SupabaseClient, id: string, recipeId: string, byline: string, content: SharedContent) =>
  call<void>(sb, 'share_recipe', { p_id: id, p_recipe: recipeId, p_byline: byline.trim() || null, p_content: sharedContent(content) });

export const withdrawRecipe = (sb: SupabaseClient, id: string) => call<void>(sb, 'unshare_recipe', { p_id: id });

/** `id`: of the submission, without the prefix */
export const reportRecipe = (sb: SupabaseClient, id: string, reason: string) => call<void>(sb, 'report_recipe', { p_id: id, p_reason: reason });

/** How much waits for an admin; null for everybody else. */
export const adminWaiting = (sb: SupabaseClient) => call<number | null>(sb, 'admin_waiting');

export const adminEntries = async (sb: SupabaseClient) => read<AdminEntry>(await call(sb, 'admin_shared_recipes'));

/** false: it is not what was looked at any more, and nothing was done */
export const reviewRecipe = (sb: SupabaseClient, e: Pick<AdminEntry, 'id' | 'version'>, publish: boolean, reason: string, content?: SharedContent) =>
  call<boolean>(sb, 'review_recipe', { p_id: e.id, p_version: e.version, p_publish: publish, p_reason: reason.trim() || null, p_content: content ? sharedContent(content) : null });
