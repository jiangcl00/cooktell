import { expect, it } from 'vitest';
import { fromFamily, fromPool, POOL_RECIPES, takenFromFamily, type Recipe } from '../src';

const recipe = (id: string, title: string, more: Partial<Recipe> = {}): Recipe => ({
  id, family_id: 'theirs', title, servings: 3, minutes: 20, tags: ['quick'], steps: ['切', '炒'],
  ingredients: [{ key: 'egg', name: '鸡蛋', qty: 2, unit: 'pcs' }], ...more,
});
const saved = (r: ReturnType<typeof fromFamily>): Recipe => ({ ...r, family_id: 'ours' });

it('a copy has everything of the dish, and an id of its own', () => {
  const r = recipe('a', '炖蛋', { updated_by: 'someone', created_at: 'then' });
  const { id, note, ...rest } = fromFamily(r, 'new');
  expect(id).toBe('new');
  expect(note).toBe('copy:a');
  expect(rest).toEqual({ title: '炖蛋', servings: 3, minutes: 20, tags: ['quick'], steps: ['切', '炒'], ingredients: r.ingredients });
});

it('knows what we have already, also under a new name or from a third family', () => {
  const [a, b, c, d] = [recipe('a', '炖蛋'), recipe('b', 'Omelette'), recipe('c', '汤'), recipe('d', '面')];
  const mine = { ...saved(fromFamily(a, 'm1')), title: '奶奶的炖蛋' };
  const own = [mine, recipe('m2', ' omelette ')];
  const taken = takenFromFamily([a, b, c, d], own);
  expect([...taken].map(([k, r]) => [k, r.id])).toEqual([['a', 'm1'], ['b', 'm2']]);
  const third = { ...saved(fromFamily(mine, 'x')), title: '蛋' };
  expect(takenFromFamily([third], [a]).get('x')).toBe(a);
  expect(takenFromFamily([third], own).get('x')).toBe(mine);
});

it('a dish both took from the pool is the same dish', () => {
  const theirs = saved(fromPool(POOL_RECIPES[0], 'zh', 't'));
  const own = saved(fromPool(POOL_RECIPES[0], 'en', 'o'));
  expect(takenFromFamily([theirs], [own]).get('t')).toBe(own);
  expect(fromFamily(theirs, 'n').note).toBe(POOL_RECIPES[0].id);
});
