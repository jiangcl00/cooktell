import { describe, expect, it } from 'vitest';
import {
  applyMutation,
  BUILTIN_RECIPES,
  clock,
  stepTimers,
  dateLine,
  cookHistory,
  dayShort,
  emptyData,
  lastCooked,
  overduePlans,
  planOutlook,
  netOfList,
  newlyCookable,
  planShoppingAdd,
  restockIdeas,
  undoCooking,
  type InventoryItem,
  type PlanItem,
  type ShoppingItem,
} from '../src';

const TODAY = '2026-11-07';
let n = 0;
const id = () => `id-${++n}`;

function inv(name: string, key: string, quantity: number, unit: string, expires_on: string | null = null): InventoryItem {
  return { id: id(), family_id: 'f', name, ingredient_key: key, quantity, unit, location: 'fridge', expires_on, note: null, created_at: '', updated_at: '', updated_by: null };
}
function shop(name: string, key: string, quantity: number | null, unit: string | null): ShoppingItem {
  return { id: id(), family_id: 'f', name, ingredient_key: key, quantity, unit, checked: false, checked_by: null, source: null, created_at: '', updated_at: '', updated_by: null };
}
function plan(day: string, recipe: string, servings = 2, extra: Partial<PlanItem> = {}): PlanItem {
  return { id: id(), family_id: 'f', day, recipe_id: `builtin:${recipe}`, servings, done: false, note: null, created_at: `2026-11-01T00:00:0${n % 10}Z`, updated_at: '', updated_by: null, ...extra };
}
const staples = { assumeStaples: true, assumeAromatics: true };

describe('meal plan outlook', () => {
  it('earlier meals use up stock before later ones', () => {
    const eggs = inv('鸡蛋', 'egg', 4, 'pcs');
    const plans = [plan('2026-11-08', 'steamed-egg'), plan('2026-11-07', 'tomato-egg')];
    const out = planOutlook(plans, BUILTIN_RECIPES, [eggs, inv('番茄', 'tomato', 2, 'pcs')], [], { today: TODAY, ...staples });
    // today's tomato-egg takes 3 eggs, tomorrow's steamed egg needs 2 but only 1 is left
    expect(out.meals.map((m) => [m.recipe?.id, m.status])).toEqual([
      ['builtin:tomato-egg', 'ready'],
      ['builtin:steamed-egg', 'missing'],
    ]);
    expect(out.meals[1].missing.map((l) => [l.mkey, l.deficit])).toEqual([['egg', 1]]);
    expect(out.wants).toEqual([{ name: '鸡蛋', key: 'egg', qty: 1, unit: 'pcs' }]);
    expect(eggs.quantity).toBe(4); // the real inventory is not touched
  });

  it('scales by servings and adds up what several meals are short of', () => {
    const plans = [plan(TODAY, 'tomato-egg', 4), plan('2026-11-09', 'steamed-egg', 2)];
    const out = planOutlook(plans, BUILTIN_RECIPES, [inv('鸡蛋', 'egg', 2, 'pcs')], [], { today: TODAY, ...staples });
    // 6 + 2 eggs needed, 2 at home; 4 tomatoes needed, none at home
    expect(out.wants).toEqual([
      { name: '番茄', key: 'tomato', qty: 4, unit: 'pcs' },
      { name: '鸡蛋', key: 'egg', qty: 6, unit: 'pcs' },
    ]);
  });

  it('counts the shopping list as on its way, so adding the wants twice adds nothing', () => {
    const plans = [plan(TODAY, 'tomato-egg')];
    const stock = [inv('鸡蛋', 'egg', 6, 'pcs')];
    const first = planOutlook(plans, BUILTIN_RECIPES, stock, [], { today: TODAY, ...staples });
    expect(first.meals[0].status).toBe('missing');
    expect(first.wants).toEqual([{ name: '番茄', key: 'tomato', qty: 2, unit: 'pcs' }]);

    const add = planShoppingAdd(first.wants, [], '菜单', id);
    const list = add.inserts.map((s) => shop(s.name, s.ingredient_key!, s.quantity, s.unit));
    const after = planOutlook(plans, BUILTIN_RECIPES, stock, list, { today: TODAY, ...staples });
    expect(after.meals[0].status).toBe('listed');
    expect(after.meals[0].lines.find((l) => l.mkey === 'tomato')!.state).toBe('listed');
    expect(after.wants).toEqual([]);

    // an entry without an amount covers any need
    const loose = planOutlook(plans, BUILTIN_RECIPES, stock, [shop('西红柿', 'tomato', null, null)], { today: TODAY, ...staples });
    expect(loose.wants).toEqual([]);
  });

  it('converts units across stock and needs (斤 of pork vs grams)', () => {
    const plans = [plan(TODAY, 'mapo-tofu'), plan(TODAY, 'mapo-tofu')];
    const stock = [inv('猪肉末', 'minced_pork', 0.3, 'jin'), inv('豆腐', 'tofu', 2, 'box'), inv('豆瓣酱', 'doubanjiang', 1, 'bottle')];
    const out = planOutlook(plans, BUILTIN_RECIPES, stock, [], {
      today: TODAY,
      ...staples,
    });
    // 0.3 斤 = 150 g: the first mapo tofu takes 100 g, the second is 50 g short
    expect(out.meals.map((m) => m.status)).toEqual(['ready', 'missing']);
    expect(out.wants.find((w) => w.key === 'minced_pork')).toMatchObject({ unit: 'g' });
    expect(out.wants.find((w) => w.key === 'minced_pork')!.qty).toBeGreaterThanOrEqual(50);
  });

  it('staples follow family settings; optional lines never block', () => {
    const plans = [plan(TODAY, 'tomato-egg')];
    const stock = [inv('鸡蛋', 'egg', 3, 'pcs'), inv('番茄', 'tomato', 2, 'pcs')];
    const lax = planOutlook(plans, BUILTIN_RECIPES, stock, [], { today: TODAY, assumeStaples: true });
    expect(lax.meals[0].status).toBe('ready'); // scallion is optional, salt/oil/sugar assumed
    const strict = planOutlook(plans, BUILTIN_RECIPES, stock, [], { today: TODAY, assumeStaples: false });
    expect(strict.meals[0].status).toBe('missing');
    expect(strict.wants.map((w) => [w.key, w.qty])).toEqual([
      ['salt', null],
      ['sugar', null],
      ['oil', null],
    ]);
  });

  it('skips cooked, past and far-away meals; flags deleted recipes', () => {
    const plans = [
      plan('2026-11-05', 'tomato-egg'),
      plan(TODAY, 'tomato-egg', 2, { done: true }),
      plan('2026-11-20', 'tomato-egg'),
      { ...plan(TODAY, 'x'), recipe_id: 'gone' },
    ];
    const out = planOutlook(plans, BUILTIN_RECIPES, [], [], { today: TODAY, days: 7, ...staples });
    expect(out.meals.map((m) => m.status)).toEqual(['unknown']);
    expect(out.wants).toEqual([]);
    expect(overduePlans(plans, TODAY).map((p) => p.day)).toEqual(['2026-11-05']);
  });
});

describe('plan + history mutations', () => {
  const ctx = { now: '2026-11-07T10:00:00Z', userId: 'u1', familyId: 'f' };
  it('adds, edits and removes planned meals', () => {
    let d = applyMutation(emptyData(), { t: 'plan.add', items: [{ id: 'p1', day: TODAY, recipe_id: 'builtin:tomato-egg', servings: 2 }] }, ctx);
    expect(d.plans).toMatchObject([{ id: 'p1', done: false, family_id: 'f', updated_by: 'u1' }]);
    d = applyMutation(d, { t: 'plan.update', id: 'p1', patch: { done: true, servings: 3 } }, ctx);
    expect(d.plans[0]).toMatchObject({ done: true, servings: 3 });
    d = applyMutation(d, { t: 'plan.delete', ids: ['p1'] }, ctx);
    expect(d.plans).toEqual([]);
  });

  it('cooking logs the meal under the client-made id (once)', () => {
    const egg = inv('鸡蛋', 'egg', 5, 'pcs');
    const m = { t: 'cook' as const, recipe_id: 'builtin:steamed-egg', title: '蒸鸡蛋羹', servings: 2, deductions: [{ inventory_id: egg.id, amount: 2 }], log_id: 'log-1' };
    let d = applyMutation({ ...emptyData(), inventory: [egg] }, m, ctx);
    d = applyMutation(d, m, ctx);
    expect(d.cooked.map((c) => c.id)).toEqual(['log-1']);
    expect(d.inventory[0].quantity).toBe(1);
    expect(lastCooked([...d.cooked, { recipe_id: 'builtin:steamed-egg', cooked_at: '2026-11-01T00:00:00Z' }]).get('builtin:steamed-egg')).toBe(ctx.now);
  });

  it('lists what was cooked by day, each dish once', () => {
    const log = (id: string, recipe: string, at: string) => ({ id, family_id: 'f', recipe_id: `builtin:${recipe}`, recipe_title: recipe, servings: 2, cooked_by: 'u', cooked_at: at });
    const done = (day: string, recipe: string, updated_at: string) => ({ ...plan(day, recipe), done: true, updated_at });
    const h = cookHistory(
      [log('a', 'steamed-egg', '2026-10-05T12:00:00'), log('b', 'mapo-tofu', '2026-10-03T12:00:00'), log('c', 'steamed-egg', '2026-10-03T19:00:00')],
      [
        done('2026-10-04', 'steamed-egg', '2026-10-05T12:00:02'), // cooked a day late: the entry already says so
        done('2026-10-03', 'mapo-tofu', '2026-10-09T08:00:00'), // changed since, but the same day
        done('2026-10-04', 'cola-wings', '2026-10-05T09:00:00'), // ticked off without touching the stock
        done('2026-10-20', 'cola-wings', '2026-10-05T09:00:00'), // not there yet
        plan('2026-10-02', 'mapo-tofu'), // never cooked
      ],
      '2026-10-06',
    );
    expect(h.map((d) => [d.day, d.dishes.map((x) => x.recipe_id.slice(8))])).toEqual([
      ['2026-10-05', ['steamed-egg']],
      ['2026-10-04', ['cola-wings']],
      ['2026-10-03', ['steamed-egg', 'mapo-tofu']],
    ]);
  });

  it('undoing a cook puts the amounts back, drops the entry and reopens the meal', () => {
    const egg = inv('鸡蛋', 'egg', 2, 'pcs');
    const meal = plan(TODAY, 'steamed-egg');
    const m = { t: 'cook' as const, recipe_id: 'builtin:steamed-egg', title: '蒸鸡蛋羹', servings: 2, deductions: [{ inventory_id: egg.id, amount: 2 }], log_id: 'log-2' };
    let d = applyMutation({ ...emptyData(), inventory: [egg], plans: [meal] }, m, ctx);
    d = applyMutation(d, { t: 'plan.update', id: meal.id, patch: { done: true } }, ctx);
    expect(d.inventory[0].quantity).toBe(0);
    for (const u of undoCooking(m, meal.id)) d = applyMutation(d, u, ctx);
    expect(d.inventory[0].quantity).toBe(2);
    expect(d.cooked).toEqual([]);
    expect(d.plans[0].done).toBe(false);
  });
});

describe('undo deletes', () => {
  const ctx = { now: '2026-11-07T10:00:00Z', userId: 'u1', familyId: 'f' };
  it('brings deleted rows back under new ids, ticks and all', async () => {
    const { restoreInventory, restoreShopping, restorePlans } = await import('../src');
    const milk = inv('牛奶', 'milk', 1, 'box', '2026-11-10');
    const listed = [shop('番茄', 'tomato', 3, 'pcs'), { ...shop('鸡蛋', 'egg', 10, 'pcs'), checked: true, source: '菜单' }];
    const meal = { ...plan(TODAY, 'tomato-egg', 3), done: true };
    let d = { ...emptyData(), inventory: [milk], shopping: listed, plans: [meal] };
    d = applyMutation(d, { t: 'inv.delete', ids: [milk.id] }, ctx);
    d = applyMutation(d, { t: 'shop.delete', ids: listed.map((x) => x.id) }, ctx);
    d = applyMutation(d, { t: 'plan.delete', ids: [meal.id] }, ctx);
    const ms = [...restoreInventory([milk], id), ...restoreShopping(listed, id), ...restorePlans([meal], id)];
    for (const m of ms) d = applyMutation(d, m, ctx);

    expect(d.inventory).toMatchObject([{ name: '牛奶', quantity: 1, unit: 'box', expires_on: '2026-11-10', location: 'fridge' }]);
    expect(d.inventory[0].id).not.toBe(milk.id);
    expect(d.shopping.map((x) => [x.name, x.quantity, x.checked, x.source])).toEqual([
      ['番茄', 3, false, null],
      ['鸡蛋', 10, true, '菜单'],
    ]);
    expect(d.plans).toMatchObject([{ day: TODAY, servings: 3, done: true }]);
    expect(restoreShopping([], id)).toEqual([]);
  });
});

describe('shopping amounts from the plan', () => {
  it('asks for whole cans, not 0.52 of one', () => {
    const plans = [plan(TODAY, 'cola-wings', 3)]; // 495 ml of cola
    const wings = inv('鸡翅', 'chicken_wing', 20, 'pcs');
    const listed = shop('可乐', 'cola', 1, 'can');
    const out = planOutlook(plans, BUILTIN_RECIPES, [wings], [listed], { today: TODAY, ...staples });
    const bump = planShoppingAdd(out.wants, [listed], '菜单', id);
    expect(bump.bumps).toEqual([{ id: listed.id, delta: 1 }]);

    const none = planOutlook(plans, BUILTIN_RECIPES, [wings], [], { today: TODAY, ...staples });
    const fresh = planShoppingAdd(none.wants, [], '菜单', id);
    expect(fresh.inserts).toMatchObject([{ name: '可乐', quantity: 2, unit: 'can' }]);
  });
});

describe('restock ideas on the shopping list', () => {
  it('puts what the plan needs first, then what ran out, and skips what is listed or still in stock', () => {
    const eggsOut = inv('鸡蛋', 'egg', 0, 'pcs');
    const milkOut = inv('牛奶', 'milk', 0, 'bottle');
    const porkOldBatch = inv('猪肉', 'pork', 0, 'g');
    const porkNewBatch = inv('猪肉', 'pork', 300, 'g');
    const riceOut = inv('大米', 'rice', 0, 'g');
    const list = [{ ...shop('大米', 'rice', null, null), checked: true }];
    const wants = [
      { name: '番茄', key: 'tomato', qty: 2, unit: 'pcs' },
      { name: '鸡蛋', key: 'egg', qty: 3, unit: 'pcs' },
    ];
    const ideas = restockIdeas(wants, [eggsOut, milkOut, porkOldBatch, porkNewBatch, riceOut], list);
    expect(ideas.map((i) => [i.want.name, i.why, i.want.qty])).toEqual([
      ['番茄', 'plan', 2],
      ['鸡蛋', 'plan', 3], // ran out too, but the plan says how many
      ['牛奶', 'out', null],
    ]);
    expect(restockIdeas(wants, [eggsOut, milkOut], list, 2)).toHaveLength(2);
  });
});

describe('putting groceries away', () => {
  it('names the dishes the new stock makes cookable, and only those', () => {
    const eggs = inv('鸡蛋', 'egg', 6, 'pcs');
    const scallion = inv('葱', 'scallion', 3, 'stalk');
    const before = [eggs, scallion, inv('番茄', 'tomato', 0, 'pcs')];
    const after = [eggs, scallion, inv('番茄', 'tomato', 4, 'pcs')];
    const opts = { today: TODAY, ...staples };
    const fresh = newlyCookable(BUILTIN_RECIPES, before, after, opts).map((r) => r.id);
    expect(fresh).toContain('builtin:tomato-egg');
    // steamed egg needed no tomatoes, so it was cookable already
    expect(fresh).not.toContain('builtin:steamed-egg');
    expect(newlyCookable(BUILTIN_RECIPES, after, after, opts)).toEqual([]);
  });
});

describe('recipe wants net of the shopping list', () => {
  it('asks only for what the list does not cover, ticked rows included', () => {
    const want = { name: '猪肉末', key: 'minced_pork', qty: 200, unit: 'g' };
    expect(netOfList([want], [])).toEqual([want]);
    expect(netOfList([want], [shop('猪肉末', 'minced_pork', 200, 'g')])).toEqual([]);
    expect(netOfList([want], [shop('猪肉末', 'minced_pork', 50, 'g')])).toEqual([{ ...want, qty: 150 }]);
    expect(netOfList([want], [{ ...shop('猪肉末', 'minced_pork', 0.5, 'jin') }])).toEqual([]); // half a jin is 250 g
    expect(netOfList([want], [{ ...shop('猪肉末', 'minced_pork', 100, 'g'), checked: true }])).toEqual([{ ...want, qty: 100 }]);
    expect(netOfList([want], [shop('猪肉末', 'minced_pork', null, null)])).toEqual([]);
    expect(netOfList([{ name: '葱', key: 'scallion', qty: null, unit: null }], [shop('葱', 'scallion', 3, 'stalk')])).toEqual([]);
  });
});

describe('calendar labels', () => {
  it('names near days and otherwise the weekday', () => {
    const today = '2026-12-10'; // a Thursday
    expect(dayShort('zh', today, today)).toBe('今天');
    expect(dayShort('zh', '2026-12-12', today)).toBe('后天');
    expect(dayShort('zh', '2026-12-13', today)).toBe('周日');
    expect(dayShort('en', '2026-12-12', today)).toBe('Sat');
    expect(dateLine('zh', today)).toBe('12月10日 周四');
    expect(dateLine('en', today)).toBe('Thu, Dec 10');
  });
});

describe('timers in recipe steps', () => {
  it('finds durations in Chinese and English, starting a range at its low end', () => {
    expect(stepTimers('猪肉切丝，加生抽、料酒、淀粉抓匀腌10分钟')).toEqual([{ label: '10分钟', seconds: 600 }]);
    expect(stepTimers('水开后大火蒸8–10分钟')).toEqual([{ label: '8–10分钟', seconds: 480 }]);
    expect(stepTimers('Simmer gently for 1 hour, then rest 30 seconds')).toEqual([
      { label: '1 hour', seconds: 3600 },
      { label: '30 seconds', seconds: 30 },
    ]);
    expect(stepTimers('Steam for 8–10 minutes')).toEqual([{ label: '8–10 minutes', seconds: 480 }]);
    // not durations: a 5-second splash, amounts, overnight
    expect(stepTimers('淋 2 勺生抽，翻炒 5 秒')).toEqual([]);
    expect(stepTimers('Add 2 tbsp soy sauce')).toEqual([]);
    expect(stepTimers('腌 12 小时以上')).toEqual([]);
  });

  it('every built-in step with a duration yields a timer', () => {
    const withMinutes = BUILTIN_RECIPES.flatMap((r) => r.steps).filter((st) => /\d\s*分钟/.test(st));
    expect(withMinutes.length).toBeGreaterThan(10);
    for (const st of withMinutes) expect(stepTimers(st).length, st).toBeGreaterThan(0);
  });

  it('formats a countdown', () => {
    expect(clock(90)).toBe('1:30');
    expect(clock(3725)).toBe('1:02:05');
    expect(clock(-3)).toBe('0:00');
  });
});

describe('hiding built-in recipes', () => {
  const ctx = { now: '2026-11-07T10:00:00Z', userId: 'u1', familyId: 'f' };
  const fam: Family = { id: 'f', name: '我家', invite_code: 'X', settings: {}, created_at: '', updated_at: '' };
  type Family = NonNullable<ReturnType<typeof emptyData>['family']>;
  it('hides one dish at a time, shows it again, and leaves the family recipes alone', async () => {
    const { visibleRecipes, settingsOf, withHidden } = await import('../src');
    let d: ReturnType<typeof emptyData> = { ...emptyData(), family: fam };
    d = applyMutation(d, { t: 'recipe.hide', id: 'builtin:mapo-tofu', hidden: true }, ctx);
    d = applyMutation(d, { t: 'recipe.hide', id: 'builtin:mapo-tofu', hidden: true }, ctx); // twice is the same
    d = applyMutation(d, { t: 'recipe.hide', id: 'builtin:cola-wings', hidden: true }, ctx);
    expect(settingsOf(d.family).hiddenRecipes).toEqual(['builtin:mapo-tofu', 'builtin:cola-wings']);

    const mine = { ...BUILTIN_RECIPES[0], id: 'r1', family_id: 'f', title: '外婆红烧肉' };
    const shown = visibleRecipes([mine], settingsOf(d.family)).map((r) => r.id);
    expect(shown).toHaveLength(BUILTIN_RECIPES.length + 1 - 2);
    expect(shown).not.toContain('builtin:mapo-tofu');
    expect(shown[0]).toBe('r1');
    expect(visibleRecipes([mine], { ...settingsOf(d.family), hideBuiltin: true }).map((r) => r.id)).toEqual(['r1']);

    d = applyMutation(d, { t: 'recipe.hide', id: 'builtin:mapo-tofu', hidden: false }, ctx);
    expect(settingsOf(d.family).hiddenRecipes).toEqual(['builtin:cola-wings']);
    expect(withHidden(undefined, 'x', false)).toEqual([]);
  });
});
