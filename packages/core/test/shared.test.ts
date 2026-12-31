import { expect, it } from 'vitest';
import {
  asRecipe, canShare, explorePool, fromFamily, fromPool, isOwnWork, normContent, POOL_RECIPES, sameContent, sameNameInExplore, shareable, sharedContent, shareNews, takenFromFamily, takenFromPool,
  type InventoryItem, type Recipe, type SharedRecipe, type Submission,
} from '../src';

const own = (id: string, title: string, more: Partial<Recipe> = {}): Recipe => ({
  id, family_id: 'ours', title, servings: 2, minutes: 10, tags: ['quick'], steps: ['炒'], ingredients: [{ key: 'egg', name: '鸡蛋', qty: 2, unit: 'pcs' }], ...more,
});
const published = (id: string, title: string, origin: string | null = null): SharedRecipe => ({ ...asRecipe(id, sharedContent(own(id, title))), byline: null, origin });

it('only the dish itself is shared', () => {
  const r = own('a', ' 炒蛋 ', { note: '妈妈的', updated_by: 'someone', steps: ['炒', '  '] });
  expect(sharedContent(r)).toEqual({ title: '炒蛋', servings: 2, minutes: 10, tags: ['quick'], steps: ['炒'], ingredients: r.ingredients });
});

it('dishes taken from Explore are not offered to it again, unfinished ones cannot be', () => {
  expect(isOwnWork(own('a', '炒蛋'))).toBe(true);
  expect(isOwnWork({ ...own('a', 'x'), ...fromPool(POOL_RECIPES[0], 'zh', 'n') })).toBe(false);
  expect(isOwnWork({ ...own('a', 'x'), ...fromPool(published('s', '炒蛋'), 'zh', 'n') })).toBe(false);
  expect(canShare(own('a', 'x', { steps: [' '] }))).toBe(false);
  expect(canShare(own('a', 'x', { ingredients: [] }))).toBe(false);
});

it('notices when the recipe at home has changed, whatever order the database gives the fields in', () => {
  const r = own('a', '炒蛋');
  expect(sameContent(r, { ...sharedContent(r), ingredients: [{ unit: 'pcs', qty: 2, name: '鸡蛋', key: 'egg' }] })).toBe(true);
  expect(sameContent(r, { ...sharedContent(r), steps: ['煎'] })).toBe(false);
});

it('published dishes are explored like the others, and known once they were added', () => {
  const eggs: InventoryItem = { id: 'i', family_id: 'ours', name: '鸡蛋', ingredient_key: 'egg', quantity: 6, unit: 'pcs', location: 'fridge', expires_on: null, note: null, created_at: '', updated_at: '', updated_by: null };
  const [a, b, c] = [published('a', '炒蛋'), published('b', '云朵蛋', 'mine'), published('c', '炒蛋')];
  const opts = { today: '2026-12-29', assumeStaples: true, assumeAromatics: false };
  const found = explorePool([eggs], { avoid: [] }, opts, [a]);
  expect(found.find((f) => f.match.recipe.id === a.id)?.group).toBe('now');
  expect(explorePool([eggs], { avoid: ['鸡蛋'] }, opts, [a]).some((f) => f.match.recipe.id === a.id)).toBe(false);

  const copy = { ...own('x', ''), ...fromPool(a, 'zh', 'copy'), title: '改了名' };
  const mine = own('mine', '我的蛋');
  const taken = takenFromPool([copy, mine], [a, b, c]);
  expect(taken.get(a.id)).toBe(copy);
  expect(taken.get(b.id)).toBe(mine); // our own, under the name the admin gave it
  expect(taken.has(c.id)).toBe(false); // same name, someone else's dish
  // and between two families who both added it
  expect(takenFromFamily([{ ...own('t', '蛋'), note: a.id }], [copy]).get('t')).toBe(copy);
  expect(fromFamily(copy, 'n').note).toBe(a.id);
});

it('tells the admin when the name is there already', () => {
  expect(sameNameInExplore(` ${POOL_RECIPES[0].title}`, [])).toBe(true);
  expect(sameNameInExplore('云朵蛋', [published('b', '云朵蛋')])).toBe(true);
  expect(sameNameInExplore('云朵蛋', [])).toBe(false);
});

it('content that makes no sense does not get through to the page', () => {
  expect(normContent(null)).toEqual({ title: '', servings: 2, minutes: null, tags: [], ingredients: [], steps: [] });
  const odd = { servings: -1, steps: ['a', 3], ingredients: [null, { name: 1 }, { name: '蛋', unit: 'parsec', qty: 3 }, { name: '面', unit: 'g', qty: -5 }] } as never;
  expect(normContent(odd)).toMatchObject({ servings: 2, steps: ['a'], ingredients: [{ name: '蛋', unit: 'some', qty: null }, { name: '面', unit: 'some', qty: null }] });
});

it('suggests finished own dishes that nobody offered yet, the most cooked first', () => {
  const recipes = [
    own('new', '新菜'), own('often', '常做'), own('mine', '交过'), own('dad', '家人交过'), own('half', '没写完', { steps: [] }),
    { ...own('x', '探索来的'), note: 'pool:abc' }, { ...own('y', '别家来的'), note: 'copy:abc' },
  ];
  const sub: Submission = { id: 's', recipe_id: 'mine', byline: null, content: sharedContent(recipes[2]), status: 'returned', reason: 'x', submitted_at: '' };
  const cooked = ['often', 'often', 'mine'].map((recipe_id) => ({ recipe_id }));
  expect(shareable(recipes, [sub], [published('p', '家人交过', 'dad')], cooked).map((x) => [x.recipe.id, x.times])).toEqual([['often', 2], ['new', 0]]);
});

it('tells the author each decision and each new family once, decisions first', () => {
  const sub = (id: string, more: Partial<Submission>): Submission => ({ id, recipe_id: id, byline: null, content: sharedContent(own(id, id)), status: 'published', reason: null, submitted_at: '', families: 0, told_families: 0, told: true, ...more });
  const list = [
    sub('more', { families: 3, told_families: 2 }), sub('fewer', { families: 1, told_families: 2 }), sub('back', { status: 'returned', reason: 'x', told: false }),
    sub('out', { told: false, families: 2 }), sub('waits', { status: 'pending' }), sub('old', {}),
  ];
  expect(shareNews(list).map((n) => [n.sub.id, n.kind])).toEqual([['out', 'published'], ['back', 'returned'], ['more', 'added']]);
  // a server without migration 0011 has no news
  expect(shareNews([{ ...list[0], families: undefined, told_families: undefined, told: undefined }])).toEqual([]);
});
