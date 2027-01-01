/**
 * Runs supabase/migrations/*.sql against a real Postgres (PGlite, in-process) with a minimal stub of
 * Supabase's auth schema, then exercises RLS and the RPCs the app relies on.
 */
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'supabase', 'migrations');
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const U3 = '33333333-3333-4333-8333-333333333333';

let db: PGlite;

async function as<T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? '']);
  await db.exec(user ? 'set role authenticated' : 'set role anon');
  try {
    const res = await db.query<T>(sql, params);
    return res.rows;
  } finally {
    await db.exec('reset role');
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    insert into auth.users values ('${U1}'), ('${U2}'), ('${U3}');
  `);
  try {
    await db.exec('create publication supabase_realtime');
  } catch {
    /* publication not supported in this build: migration skips that block */
  }
  for (const f of readdirSync(MIGRATIONS).filter((x) => x.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
  }
  // migrations must be re-runnable
  for (const f of readdirSync(MIGRATIONS).filter((x) => x.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
  }
}, 60_000);

describe('supabase schema', () => {
  let familyId = '';
  let code = '';

  it('creates a family and lets a second user join with the invite code', async () => {
    const [fam] = await as<{ id: string; invite_code: string; name: string }>(U1, `select * from public.create_family('江家', '小明')`);
    familyId = fam.id;
    code = fam.invite_code;
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    const [joined] = await as<{ id: string }>(U2, `select * from public.join_family($1, '小红')`, [code.toLowerCase()]);
    expect(joined.id).toBe(familyId);
    const members = await as(U1, `select user_id, display_name, role from public.family_members order by joined_at`);
    expect(members).toEqual([
      { user_id: U1, display_name: '小明', role: 'owner' },
      { user_id: U2, display_name: '小红', role: 'member' },
    ]);
    await expect(as(U3, `select * from public.join_family('ZZZZZZ', 'x')`)).rejects.toThrow(/invalid invite code/);
  });

  it('hides other families completely (RLS)', async () => {
    await as(U1, `insert into public.inventory_items (family_id, name, ingredient_key, quantity, unit) values ($1, '鸡蛋', 'egg', 6, 'pcs')`, [familyId]);
    expect(await as(U2, `select name from public.inventory_items`)).toHaveLength(1);
    expect(await as(U3, `select * from public.inventory_items`)).toHaveLength(0);
    expect(await as(U3, `select * from public.families`)).toHaveLength(0);
    await expect(as(U3, `insert into public.inventory_items (family_id, name) values ($1, 'x')`, [familyId])).rejects.toThrow(/row-level security/);
    await expect(as(null, `select * from public.inventory_items`)).rejects.toThrow(/permission denied/);
  });

  it('bump_inventory adds up concurrent taps and records who changed it', async () => {
    const [egg] = await as<{ id: string }>(U1, `select id from public.inventory_items where ingredient_key = 'egg'`);
    await as(U1, `select * from public.bump_inventory($1, 2, null)`, [egg.id]);
    const [row] = await as<{ quantity: string; updated_by: string }>(U2, `select * from public.bump_inventory($1, -1, null)`, [egg.id]);
    expect(Number(row.quantity)).toBe(7);
    expect(row.updated_by).toBe(U2);
    const [clamped] = await as<{ quantity: string }>(U2, `select * from public.bump_inventory($1, -100, null)`, [egg.id]);
    expect(Number(clamped.quantity)).toBe(0);
    await as(U1, `select * from public.bump_inventory($1, 6, null)`, [egg.id]);
    // non-members cannot touch it
    const none = await as<{ id: string | null }>(U3, `select (public.bump_inventory($1, 5, null)).id`, [egg.id]);
    expect(none[0].id).toBeNull();
  });

  it('shopping check marks record the buyer', async () => {
    const [s] = await as<{ id: string }>(U1, `insert into public.shopping_items (family_id, name, ingredient_key, quantity, unit) values ($1, '番茄', 'tomato', 3, 'pcs') returning id`, [familyId]);
    const [checked] = await as<{ checked_by: string }>(U2, `update public.shopping_items set checked = true where id = $1 returning checked_by`, [s.id]);
    expect(checked.checked_by).toBe(U2);
    const [unchecked] = await as<{ checked_by: string | null }>(U2, `update public.shopping_items set checked = false where id = $1 returning checked_by`, [s.id]);
    expect(unchecked.checked_by).toBeNull();
  });

  it('intake_items moves bought items into stock exactly once', async () => {
    const [egg] = await as<{ id: string }>(U1, `select id from public.inventory_items where ingredient_key = 'egg'`);
    const [s1] = await as<{ id: string }>(U1, `insert into public.shopping_items (family_id, name, ingredient_key, quantity, unit, checked) values ($1, '鸡蛋', 'egg', 10, 'pcs', true) returning id`, [familyId]);
    const [s2] = await as<{ id: string }>(U1, `insert into public.shopping_items (family_id, name, ingredient_key, quantity, unit, checked) values ($1, '牛奶', 'milk', 1, 'bottle', true) returning id`, [familyId]);
    const newId = '44444444-4444-4444-8444-444444444444';
    const ops = [
      { shopping_id: s1.id, inventory_id: egg.id, add: 10, item: { id: '55555555-5555-4555-8555-555555555555', name: '鸡蛋', ingredient_key: 'egg', quantity: 10, unit: 'pcs', location: 'fridge', expires_on: null } },
      { shopping_id: s2.id, inventory_id: null, add: 1, item: { id: newId, name: '牛奶', ingredient_key: 'milk', quantity: 1, unit: 'bottle', location: 'fridge', expires_on: '2026-11-13' } },
    ];
    const [res] = await as<{ r: { inventory: Array<{ id: string; quantity: number }>; deleted_shopping: string[] } }>(
      U2, `select public.intake_items($1, $2::jsonb, null) as r`, [familyId, JSON.stringify(ops)],
    );
    expect(res.r.deleted_shopping.sort()).toEqual([s1.id, s2.id].sort());
    expect(res.r.inventory.find((i) => i.id === egg.id)!.quantity).toBe(16);
    expect(res.r.inventory.find((i) => i.id === newId)!.quantity).toBe(1);
    // the same press arriving twice (or from the other phone) changes nothing
    const [again] = await as<{ r: { inventory: unknown[] } }>(U1, `select public.intake_items($1, $2::jsonb, null) as r`, [familyId, JSON.stringify(ops)]);
    expect(again.r.inventory).toHaveLength(0);
    const [eggNow] = await as<{ quantity: string }>(U1, `select quantity from public.inventory_items where id = $1`, [egg.id]);
    expect(Number(eggNow.quantity)).toBe(16);
    const [milk] = await as<{ expires_on: string | Date }>(U1, `select expires_on::text as expires_on from public.inventory_items where id = $1`, [newId]);
    expect(String(milk.expires_on)).toBe('2026-11-13');
  });

  it('intake into a used-up item refreshes its expiry; manual adds need no shopping row', async () => {
    const [tofu] = await as<{ id: string }>(U1, `insert into public.inventory_items (family_id, name, ingredient_key, quantity, unit, expires_on) values ($1, '豆腐', 'tofu', 0, 'box', '2026-10-01') returning id`, [familyId]);
    const ops = [{ shopping_id: null, inventory_id: tofu.id, add: 2, expires_on: '2026-11-09', item: { id: '66666666-6666-4666-8666-666666666666', name: '豆腐', ingredient_key: 'tofu', quantity: 2, unit: 'box', location: 'fridge', expires_on: '2026-11-09' } }];
    await as(U1, `select public.intake_items($1, $2::jsonb, null)`, [familyId, JSON.stringify(ops)]);
    const [row] = await as<{ quantity: string; expires_on: string }>(U1, `select quantity, expires_on::text as expires_on from public.inventory_items where id = $1`, [tofu.id]);
    expect(Number(row.quantity)).toBe(2);
    expect(row.expires_on).toBe('2026-11-09');
  });

  it('cook_recipe deducts (never below zero) and logs the meal', async () => {
    const [egg] = await as<{ id: string }>(U1, `select id from public.inventory_items where ingredient_key = 'egg'`);
    const [milk] = await as<{ id: string }>(U1, `select id from public.inventory_items where ingredient_key = 'milk'`);
    const ded = [{ inventory_id: egg.id, amount: 3 }, { inventory_id: milk.id, amount: 5 }];
    const [res] = await as<{ r: { inventory: Array<{ id: string; quantity: number }>; log: { recipe_title: string } } }>(
      U2, `select public.cook_recipe($1, 'builtin:tomato-egg', '番茄炒蛋', 2, $2::jsonb, null) as r`, [familyId, JSON.stringify(ded)],
    );
    expect(res.r.inventory.find((i) => i.id === egg.id)!.quantity).toBe(13);
    expect(res.r.inventory.find((i) => i.id === milk.id)!.quantity).toBe(0);
    expect(res.r.log.recipe_title).toBe('番茄炒蛋');
    const log = await as<{ recipe_title: string; cooked_by: string }>(U1, `select recipe_title, cooked_by from public.cook_log`);
    expect(log).toEqual([{ recipe_title: '番茄炒蛋', cooked_by: U2 }]);
    await expect(as(U3, `select public.cook_recipe($1, 'x', 'x', 2, '[]'::jsonb, null)`, [familyId])).rejects.toThrow(/not a member/);
  });

  it('undoing a cook: the family may delete its history entry, outsiders may not', async () => {
    const [res] = await as<{ r: { log: { id: string } } }>(U1, `select public.cook_recipe($1, 'builtin:x', '撤销测试', 2, '[]'::jsonb, null) as r`, [familyId]);
    const id = res.r.log.id;
    expect(await as(U3, `delete from public.cook_log where id = $1 returning id`, [id])).toHaveLength(0);
    expect(await as(U2, `delete from public.cook_log where id = $1 returning id`, [id])).toHaveLength(1);
    expect(await as(U1, `select 1 from public.cook_log where id = $1`, [id])).toHaveLength(0);
  });

  it('replayed offline ops (same op id) land exactly once', async () => {
    const op = (n: number) => `77777777-7777-4777-8777-${String(n).padStart(12, '0')}`;
    const qty = async (id: string) => Number((await as<{ quantity: string }>(U1, `select quantity from public.inventory_items where id = $1`, [id]))[0].quantity);
    const [egg] = await as<{ id: string }>(U1, `select id from public.inventory_items where ingredient_key = 'egg'`);
    const start = await qty(egg.id);

    // bump: the response got lost and the phone sends it again → applied once, the replay reports the current row
    const [a] = await as<{ quantity: string }>(U1, `select * from public.bump_inventory($1, 2, $2)`, [egg.id, op(1)]);
    const [b] = await as<{ quantity: string }>(U1, `select * from public.bump_inventory($1, 2, $2)`, [egg.id, op(1)]);
    expect(Number(a.quantity)).toBe(start + 2);
    expect(Number(b.quantity)).toBe(start + 2);
    // a second tab replaying the same queue (other member's session even) changes nothing either
    await as(U2, `select * from public.bump_inventory($1, 2, $2)`, [egg.id, op(1)]);
    expect(await qty(egg.id)).toBe(start + 2);
    // a new tap is a new op
    await as(U1, `select * from public.bump_inventory($1, -1, $2)`, [egg.id, op(2)]);
    expect(await qty(egg.id)).toBe(start + 1);

    // manual intake (no shopping row to dedupe on) replayed
    const ops = [{ shopping_id: null, inventory_id: egg.id, add: 4, item: { id: '88888888-8888-4888-8888-888888888888', name: '鸡蛋', ingredient_key: 'egg', quantity: 4, unit: 'pcs', location: 'fridge', expires_on: null } }];
    await as(U1, `select public.intake_items($1, $2::jsonb, $3)`, [familyId, JSON.stringify(ops), op(3)]);
    const [dup] = await as<{ r: { inventory: Array<{ id: string; quantity: number }>; duplicate?: boolean } }>(
      U1, `select public.intake_items($1, $2::jsonb, $3) as r`, [familyId, JSON.stringify(ops), op(3)],
    );
    expect(dup.r.duplicate).toBe(true);
    expect(dup.r.inventory.map((i) => [i.id, i.quantity])).toEqual([[egg.id, start + 5]]);
    expect(await qty(egg.id)).toBe(start + 5);

    // cooking replayed: deducted once, logged once
    const ded = JSON.stringify([{ inventory_id: egg.id, amount: 3 }]);
    await as(U2, `select public.cook_recipe($1, 'builtin:steamed-egg', '蒸水蛋', 2, $2::jsonb, $3)`, [familyId, ded, op(4)]);
    const [again] = await as<{ r: { inventory: Array<{ id: string; quantity: number }>; log: { id: string }; duplicate: boolean } }>(
      U2, `select public.cook_recipe($1, 'builtin:steamed-egg', '蒸水蛋', 2, $2::jsonb, $3) as r`, [familyId, ded, op(4)],
    );
    expect(again.r.duplicate).toBe(true);
    expect(again.r.inventory.map((i) => [i.id, i.quantity])).toEqual([[egg.id, start + 2]]);
    expect(again.r.log.id).toBe(op(4)); // the meal is logged under the op id
    expect(await qty(egg.id)).toBe(start + 2);
    expect(await as(U1, `select 1 from public.cook_log where recipe_title = '蒸水蛋'`)).toHaveLength(1);

    // a call that fails does not use up its op id: fixing and resending applies it
    await expect(as(U1, `select public.intake_items($1, '[{"inventory_id": "oops", "add": 1}]'::jsonb, $2)`, [familyId, op(5)])).rejects.toThrow();
    await as(U1, `select public.intake_items($1, $2::jsonb, $3)`, [familyId, JSON.stringify([{ inventory_id: egg.id, add: 1 }]), op(5)]);
    expect(await qty(egg.id)).toBe(start + 3);

    // outsiders can neither replay into this family nor read the op log
    expect((await as<{ id: string | null }>(U3, `select (public.bump_inventory($1, 5, $2)).id`, [egg.id, op(6)]))[0].id).toBeNull();
    await expect(as(U3, `select public.intake_items($1, '[]'::jsonb, $2)`, [familyId, op(7)])).rejects.toThrow(/not a member/);
    await expect(as(U1, `select * from public.client_ops`)).rejects.toThrow(/permission denied/);
    const [{ n }] = (await db.query<{ n: number }>(`select count(*)::int as n from public.client_ops where family_id = $1`, [familyId])).rows;
    expect(n).toBe(5);
    expect(await qty(egg.id)).toBe(start + 3);
  });

  it('meal plans are shared within the family, stamped and hidden from others', async () => {
    const [p] = await as<{ id: string; updated_by: string; done: boolean }>(
      U1, `insert into public.meal_plans (family_id, day, recipe_id, servings) values ($1, '2026-11-08', 'builtin:mapo-tofu', 3) returning *`, [familyId],
    );
    expect(p.updated_by).toBe(U1);
    expect(p.done).toBe(false);
    const [done] = await as<{ done: boolean; updated_by: string }>(U2, `update public.meal_plans set done = true where id = $1 returning *`, [p.id]);
    expect(done).toMatchObject({ done: true, updated_by: U2 });
    expect(await as(U3, `select * from public.meal_plans`)).toHaveLength(0);
    await expect(as(U3, `insert into public.meal_plans (family_id, day, recipe_id) values ($1, '2026-11-08', 'x')`, [familyId])).rejects.toThrow(/row-level security/);
    await expect(as(U1, `insert into public.meal_plans (family_id, day, recipe_id, servings) values ($1, '2026-11-08', 'x', 0)`, [familyId])).rejects.toThrow(/check constraint/);
    await as(U2, `delete from public.meal_plans where id = $1`, [p.id]);
    expect(await as(U1, `select * from public.meal_plans`)).toHaveLength(0);
  });

  it('feedback: members send once, see only their own; the reader token opens only the inbox', async () => {
    const id = '99999999-9999-4999-8999-999999999991';
    const send = (u: string | null, i: string, body: string) => as(u, `select public.send_feedback($1, 'bug', $2, '{"version":"t"}'::jsonb)`, [i, body]);
    await send(U1, id, '  按钮点不动  ');
    await send(U1, id, '重发');
    expect(await as(U1, `select body, status from public.feedback`)).toEqual([{ body: '按钮点不动', status: 'new' }]);
    expect(await as(U2, `select 1 from public.feedback`)).toHaveLength(0);
    await expect(send(U3, '99999999-9999-4999-8999-999999999992', 'x')).rejects.toThrow(/join a family/);
    await expect(send(null, '99999999-9999-4999-8999-999999999992', 'x')).rejects.toThrow(/permission denied/);
    await expect(send(U1, '99999999-9999-4999-8999-999999999992', '   ')).rejects.toThrow(/check constraint/);
    await expect(as(U1, `update public.feedback set status = 'done'`)).rejects.toThrow(/permission denied/);
    await expect(as(U1, `select * from public.feedback_readers`)).rejects.toThrow(/permission denied/);

    await db.exec(`insert into public.feedback_readers (token_sha256) values (encode(sha256('tok'::bytea), 'hex'))`);
    await expect(as(null, `select * from public.feedback_inbox('nope')`)).rejects.toThrow(/bad reader token/);
    await expect(as(null, `select * from public.feedback_inbox(null)`)).rejects.toThrow(/bad reader token/);
    await expect(as(null, `select * from public.feedback`)).rejects.toThrow(/permission denied/);
    const inbox = await as<Record<string, unknown>>(null, `select * from public.feedback_inbox('tok')`);
    expect(inbox).toHaveLength(1);
    expect(JSON.stringify(inbox)).not.toContain(U1);
    await expect(as(null, `select public.feedback_answer('nope', $1, 'done', '')`, [id])).rejects.toThrow(/bad reader token/);
    await as(null, `select public.feedback_answer('tok', $1, 'done', '修好了')`, [id]);
    expect(await as(U1, `select status, reply from public.feedback`)).toEqual([{ status: 'done', reply: '修好了' }]);
    expect(await as(null, `select * from public.feedback_inbox('tok')`)).toHaveLength(0);

    for (let i = 10; i < 29; i++) await send(U1, `99999999-9999-4999-8999-9999999999${i}`, 'x');
    await expect(send(U1, '99999999-9999-4999-8999-999999999930', 'x')).rejects.toThrow(/too much feedback/);
  });

  it('feedback pictures: stored with the message, read only with the token, deleted when it is closed', async () => {
    const id = '88888888-8888-4888-8888-888888888881';
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString('base64');
    const send = (i: string, images: string[]) => as(U2, `select public.send_feedback(p_id => $1, p_kind => 'bug', p_body => '看图', p_images => $2)`, [i, images]);
    await send(id, [jpg, jpg]);
    await send(id, [jpg, jpg]); // resent
    const other = '88888888-8888-4888-8888-888888888882';
    await expect(send(other, [jpg, jpg, jpg, jpg])).rejects.toThrow(/at most 3/);
    await expect(send(other, [Buffer.from('<svg/>').toString('base64')])).rejects.toThrow(/check constraint/);
    await expect(as(U2, `select 1 from public.feedback_images`)).rejects.toThrow(/permission denied/);
    await expect(as(null, `select * from public.feedback_pictures('nope', $1)`, [id])).rejects.toThrow(/bad reader token/);
    expect(await as(null, `select id, images from public.feedback_inbox('tok')`)).toContainEqual({ id, images: 2 });
    expect(await as(null, `select n, b64 from public.feedback_pictures('tok', $1)`, [id])).toEqual([{ n: 1, b64: jpg }, { n: 2, b64: jpg }]);
    await as(null, `select public.feedback_answer('tok', $1, 'done', null)`, [id]);
    expect(await as(null, `select * from public.feedback_pictures('tok', $1)`, [id])).toHaveLength(0);
    expect(await as(U2, `select status from public.feedback where id = $1`, [id])).toEqual([{ status: 'done' }]);
    expect(await as(U2, `select 1 from public.feedback where id = $1`, [other])).toHaveLength(0);
  });

  it('settings, invite rotation and leaving', async () => {
    const [f] = await as<{ settings: Record<string, unknown> }>(U2, `update public.families set settings = '{"assumeStaples": false}' where id = $1 returning settings`, [familyId]);
    expect(f.settings).toEqual({ assumeStaples: false });
    const [{ code: next }] = await as<{ code: string }>(U2, `select public.rotate_invite_code($1) as code`, [familyId]);
    expect(next).not.toBe(code);
    await expect(as(U3, `select * from public.join_family($1, 'x')`, [code])).rejects.toThrow(/invalid invite code/);
    await as(U2, `delete from public.family_members where family_id = $1 and user_id = $2`, [familyId, U2]);
    expect(await as(U2, `select * from public.inventory_items`)).toHaveLength(0);
    // U2 cannot remove U1
    await as(U2, `delete from public.family_members where user_id = $1`, [U1]);
    expect(await as(U1, `select * from public.family_members`)).toHaveLength(1);
  });

  it('recipes are shared within the family', async () => {
    const ings = [{ key: 'egg', name: '鸡蛋', qty: 2, unit: 'pcs' }];
    await as(U1, `insert into public.recipes (family_id, title, ingredients, steps, tags) values ($1, '外婆的蛋饼', $2::jsonb, '["煎"]', '["home"]')`, [familyId, JSON.stringify(ings)]);
    const rows = await as<{ title: string; ingredients: unknown }>(U1, `select title, ingredients from public.recipes`);
    expect(rows).toEqual([{ title: '外婆的蛋饼', ingredients: ings }]);
  });
});

describe('portions (0007)', () => {
  it('keeps the size of a portion, and refuses one of nothing', async () => {
    const [fam] = await as<{ id: string }>(U3, `select * from public.create_family('三', '丙')`);
    const add = (pack: number | null) =>
      as<{ id: string; pack: string | null }>(U3, `insert into public.inventory_items (family_id, name, quantity, unit, pack) values ($1, '牛肉糜', 500, 'g', $2) returning id, pack`, [fam.id, pack]);
    const [item] = await add(50);
    expect(Number(item.pack)).toBe(50);
    expect((await add(null))[0].pack).toBeNull();
    await expect(add(0)).rejects.toThrow(/check constraint/);
    const [left] = await as<{ quantity: string; pack: string }>(U3, `select * from public.bump_inventory($1, -100, null)`, [item.id]);
    expect([Number(left.quantity), Number(left.pack)]).toEqual([400, 50]);
  });
});

describe('removing a member (0008)', () => {
  it('only the owner can, the old code stops working, and there is no way back in', async () => {
    const [fam] = await as<{ id: string; invite_code: string }>(U1, `select * from public.create_family('四', '甲')`);
    const roles = async (u: string) => (await as<{ who: string; role: string }>(u, `select display_name as who, role from public.family_members where family_id = $1 order by joined_at`, [fam.id])).map((m) => `${m.who} ${m.role}`);
    await as(U2, `select * from public.join_family($1, '乙')`, [fam.invite_code]);
    await as(U3, `select * from public.join_family($1, '丙')`, [fam.invite_code]);

    const remove = (by: string | null, whom: string) => as<{ code: string }>(by, `select public.remove_member($1, $2) as code`, [fam.id, whom]);
    await expect(remove(U2, U3)).rejects.toThrow(/only the owner/);
    await expect(remove(null, U3)).rejects.toThrow(/permission denied/);
    await expect(remove(U1, U1)).rejects.toThrow(/leave/);
    // nobody makes themselves the owner; their name is still theirs
    await expect(as(U2, `update public.family_members set role = 'owner' where user_id = $1`, [U2])).rejects.toThrow(/permission denied/);
    await as(U2, `update public.family_members set display_name = '小乙' where family_id = $1 and user_id = $2`, [fam.id, U2]);
    expect(await roles(U1)).toEqual(['甲 owner', '小乙 member', '丙 member']);

    const [{ code }] = await remove(U1, U2);
    expect(code).not.toBe(fam.invite_code);
    expect(await roles(U1)).toEqual(['甲 owner', '丙 member']);
    expect(await as(U2, `select * from public.families where id = $1`, [fam.id])).toHaveLength(0);
    await expect(as(U2, `select * from public.join_family($1, '乙')`, [fam.invite_code])).rejects.toThrow(/invalid invite code/);
    // moving a row of another family over does not work either
    await as(U2, `select * from public.create_family('五', '乙')`);
    await expect(as(U2, `update public.family_members set family_id = $1 where user_id = $2`, [fam.id, U2])).rejects.toThrow(/permission denied/);

    // the owner leaves: the family is not left without one
    await as(U1, `delete from public.family_members where family_id = $1 and user_id = $2`, [fam.id, U1]);
    expect(await roles(U3)).toEqual(['丙 owner']);
    await as(U3, `delete from public.family_members where family_id = $1 and user_id = $2`, [fam.id, U3]); // the last one out
  });
});

describe('meals and shares (0009)', () => {
  it('two people can say what they ate, one after the other, and nobody else can', async () => {
    const [fam] = await as<{ id: string; invite_code: string }>(U1, `select * from public.create_family('六', '甲')`);
    await as(U2, `select * from public.join_family($1, '乙')`, [fam.invite_code]);
    const [p] = await as<{ id: string }>(U1, `insert into public.meal_plans (family_id, day, recipe_id, meal) values ($1, '2026-12-27', 'x', 'lunch') returning id`, [fam.id]);
    const share = (u: string | null, who: string, pct: number | null) => as<{ shares: unknown }>(u, `select * from public.set_plan_share($1, $2, $3)`, [p.id, who, pct]);
    await share(U1, U1, 60);
    expect((await share(U2, U2, 10))[0].shares).toEqual({ [U1]: 60, [U2]: 10 });
    expect((await share(U1, U1, null))[0].shares).toEqual({ [U2]: 10 });
    expect(await share(U3, U3, 50)).toHaveLength(0);
    await expect(share(null, U1, 50)).rejects.toThrow(/permission denied/);
    await expect(share(U1, U1, 101)).rejects.toThrow(/not a share/);
    await expect(as(U1, `update public.meal_plans set meal = 'brunch' where id = $1`, [p.id])).rejects.toThrow(/check constraint/);
  });
});

describe('recipes shared to Explore (0010)', () => {
  const content = (title: string, extra: object = {}) => ({
    title, servings: 2, minutes: 10, tags: ['quick'], steps: ['炒熟'], ingredients: [{ key: 'egg', name: '鸡蛋', qty: 2, unit: 'pcs' }], ...extra,
  });
  const S1 = 'aaaaaaaa-0000-4000-8000-000000000001';
  const S2 = 'aaaaaaaa-0000-4000-8000-000000000002';
  let recipe = '';
  const share = (u: string | null, id: string, body: object, byline: string | null = null, r = recipe) =>
    as(u, `select public.share_recipe($1, $2, $3, $4)`, [id, r, byline, JSON.stringify(body)]);
  const json = async <T = Record<string, unknown>>(u: string | null, call: string, params: unknown[] = []) =>
    (await as<{ j: T[] }>(u, `select public.${call} j`, params))[0].j;
  const review = async (u: string, id: string, version: number, publish: boolean, reason: string | null = null, body: object | null = null) =>
    (await as<{ ok: boolean }>(u, `select public.review_recipe($1, $2, $3, $4, $5) ok`, [id, version, publish, reason, body && JSON.stringify(body)]))[0].ok;

  // U1 and U2 share a family, U3 is a stranger and the admin
  beforeAll(async () => {
    const [fam] = await as<{ id: string; invite_code: string }>(U1, `select * from public.create_family('七', '甲')`);
    await as(U2, `select * from public.join_family($1, '乙')`, [fam.invite_code]);
    await as(U3, `select * from public.create_family('八', '丙')`);
    recipe = (await as<{ id: string }>(U1, `insert into public.recipes (family_id, title) values ($1, '蛋') returning id`, [fam.id]))[0].id;
    await db.query(`insert into public.app_admins (user_id) values ($1)`, [U3]);
  });

  it('is seen by nobody but the author and the admins until it is published', async () => {
    await expect(share(U3, S1, content('偷来的'))).rejects.toThrow(/not your recipe/);
    await expect(share(null, S1, content('x'))).rejects.toThrow(/permission denied/);
    await share(U1, S1, content('蒸蛋', { family_id: 'secret', note: 'private' }), ' 甲 ');
    expect(await json(U2, 'explore_recipes()')).toEqual([]);
    expect(await json(U2, 'my_shared_recipes()')).toEqual([]);
    expect(await json(U1, 'my_shared_recipes()')).toMatchObject([{ id: S1, recipe_id: recipe, byline: '甲', status: 'pending' }]);
    await expect(share(U2, S2, content('蒸蛋'))).rejects.toThrow(/already shared by the family/);

    for (const u of [U1, U3]) {
      await expect(as(u, `select * from public.shared_recipes`)).rejects.toThrow(/permission denied/);
      await expect(as(u, `select * from public.shared_reports`)).rejects.toThrow(/permission denied/);
      await expect(as(u, `insert into public.app_admins (user_id) values ($1)`, [u])).rejects.toThrow(/permission denied/);
    }
    // not an admin
    await expect(json(U1, 'admin_shared_recipes()')).rejects.toThrow(/admins only/);
    await expect(review(U1, S1, 1, true)).rejects.toThrow(/admins only/);
    expect(await as(U1, `select public.admin_waiting() n, public.is_app_admin() a`)).toEqual([{ n: null, a: false }]);

    const [waiting] = await json(U3, 'admin_shared_recipes()');
    expect(waiting).toMatchObject({ id: S1, version: 1, reports: [], content: content('蒸蛋') });
    expect(waiting.content).not.toHaveProperty('note');
    expect(waiting).not.toHaveProperty('author');
    expect(await as(U3, `select public.admin_waiting() n`)).toEqual([{ n: 1 }]);
  });

  it('is published only in the version the admin looked at', async () => {
    await share(U1, S2, content('蒸水蛋')); // changed meanwhile; it stays the same submission
    expect(await review(U3, S1, 1, true)).toBe(false);
    expect(await json(U3, 'explore_recipes()')).toEqual([]);
    await expect(review(U3, S1, 2, false, '  ')).rejects.toThrow(/say why/);
    expect(await review(U3, S1, 2, true, null, content('水蒸蛋'))).toBe(true); // with a correction
    expect(await review(U3, S1, 2, false, '重复')).toBe(false); // the other admin was too late
    const seen = await json(U3, 'explore_recipes()');
    expect(seen).toEqual([{ id: S1, byline: null, recipe_id: null, content: content('水蒸蛋') }]); // whose it is stays unsaid
    expect(await json(U2, 'explore_recipes()')).toMatchObject([{ recipe_id: recipe }]);
  });

  it('can be reported, kept, taken down, offered again and taken back', async () => {
    const report = (u: string, why: string) => as(u, `select public.report_recipe($1, $2)`, [S1, why]);
    await report(U2, '抄来的');
    await report(U2, '不安全'); // the same person again counts once
    expect(await json(U3, 'admin_shared_recipes()')).toMatchObject([{ status: 'published', reports: ['不安全'], version: 3 }]);
    expect(await as(U3, `select public.admin_waiting() n`)).toEqual([{ n: 1 }]);
    expect(await review(U3, S1, 3, true)).toBe(true);
    expect(await as(U3, `select public.admin_waiting() n`)).toEqual([{ n: 0 }]);

    expect(await review(U3, S1, 4, false, '用量写错了')).toBe(true);
    expect(await json(U2, 'explore_recipes()')).toEqual([]);
    expect(await json(U1, 'my_shared_recipes()')).toMatchObject([{ status: 'returned', reason: '用量写错了' }]);
    await share(U1, S1, content('蒸蛋'));
    expect(await json(U1, 'my_shared_recipes()')).toMatchObject([{ status: 'pending', reason: null }]);

    await as(U2, `select public.unshare_recipe($1)`, [S1]);
    expect(await json(U1, 'my_shared_recipes()')).toHaveLength(1); // only the author can
    await as(U1, `select public.unshare_recipe($1)`, [S1]);
    expect(await json(U1, 'my_shared_recipes()')).toEqual([]);
  });

  it('refuses what is not a recipe, and too many at once', async () => {
    const bad = [
      {}, content(''), content('x', { servings: 0 }), content('x', { steps: [] }), content('x', { ingredients: [] }), content('x', { minutes: 'soon' }),
      content('x', { steps: [{ html: 1 }] }), content('x', { ingredients: [{ name: 'a', unit: 'g', qty: 'much' }] }), content('x', { ingredients: ['egg'] }),
      content('x', { steps: Array(50).fill('字'.repeat(1900)) }),
    ];
    for (const b of bad) await expect(share(U1, S1, b)).rejects.toThrow(/not a recipe/);
    const [{ family_id }] = await as<{ family_id: string }>(U1, `select family_id from public.recipes where id = $1`, [recipe]);
    const rows = await as<{ id: string }>(U1, `insert into public.recipes (family_id, title) select $1, 'r' || n from generate_series(1, 21) n returning id`, [family_id]);
    for (const r of rows.slice(0, 20)) await share(U1, r.id, content('r'), null, r.id);
    await expect(share(U1, S1, content('r'), null, rows[20].id)).rejects.toThrow(/too many waiting/);
    await share(U1, rows[0].id, content('r again'), null, rows[0].id); // changing one that waits is fine
  });
});

describe('news for the author of a shared recipe (0011)', () => {
  const S = 'aaaaaaaa-0000-4000-8000-000000000009';
  const body = JSON.stringify({ title: '汤', servings: 2, minutes: null, tags: [], steps: ['煮'], ingredients: [{ key: null, name: '水', qty: null, unit: 'some' }] });
  let recipe = '';
  const mine = async (u: string) => (await as<{ j: Record<string, unknown>[] }>(u, `select public.my_shared_recipes() j`))[0].j.find((x) => x.id === S);
  const told = (u: string, status: string, families: number) => as(u, `select public.shared_told($1)`, [JSON.stringify([{ id: S, status, families }])]);
  const review = async (publish: boolean, reason: string | null = null) => {
    const [{ version }] = (await db.query<{ version: number }>(`select version from public.shared_recipes where id = $1`, [S])).rows;
    await as(U3, `select public.review_recipe($1, $2, $3, $4)`, [S, version, publish, reason]);
  };
  const share = () => as(U1, `select public.share_recipe($1, $2, null, $3)`, [S, recipe, body]);

  it('counts other families, and forgets nothing the author has not seen', async () => {
    await db.query(`delete from public.shared_recipes`);
    const fam = async (u: string, name: string) => (await as<{ id: string }>(u, `select id from public.create_family($1, 'x')`, [name]))[0].id;
    const [home, second, a, b] = [await fam(U1, '九'), await fam(U1, '十'), await fam(U2, '十一'), await fam(U3, '十二')];
    recipe = (await as<{ id: string }>(U1, `insert into public.recipes (family_id, title) values ($1, '汤') returning id`, [home]))[0].id;
    await share();
    expect(await mine(U1)).toMatchObject({ status: 'pending', told: true, families: 0 });

    await review(true);
    expect(await mine(U1)).toMatchObject({ status: 'published', told: false });
    await told(U1, 'returned', 0); // not what it says any more
    await told(U2, 'published', 0); // not theirs
    expect(await mine(U1)).toMatchObject({ told: false });
    await told(U1, 'published', 0);
    expect(await mine(U1)).toMatchObject({ told: true });

    const copy = (u: string, family: string) => as(u, `insert into public.recipes (family_id, title, note) values ($1, '汤', $2)`, [family, `shared:${S}`]);
    await copy(U1, second); // the author's own other family does not count
    await copy(U2, a);
    await copy(U2, a);
    await copy(U3, b);
    expect(await mine(U1)).toMatchObject({ told: true, families: 2, told_families: 0 });
    await told(U1, 'published', 2);
    expect(await mine(U1)).toMatchObject({ families: 2, told_families: 2 });

    await review(true); // kept after a report: no news
    expect(await mine(U1)).toMatchObject({ told: true });
    await share();
    await review(true); // offered and published once more: news again
    expect(await mine(U1)).toMatchObject({ told: false });
    await review(false, '太咸');
    expect(await mine(U1)).toMatchObject({ status: 'returned', reason: '太咸', told: false });
  });

  it('is for signed-in users only and says nothing about the families', async () => {
    await expect(as(null, `select public.shared_told('[]')`)).rejects.toThrow(/permission denied/);
    await expect(as(U1, `select public.ct_shared_families($1, $1)`, [S])).rejects.toThrow(/permission denied/);
    await expect(as(U1, `select public.shared_told('{}')`)).rejects.toThrow(/not a list/);
  });
});

describe('errors (0012)', () => {
  const ADMIN = '66666666-6666-4666-8666-666666666666';
  const ONE = '77777777-7777-4777-8777-777777777777';
  const TOKEN = 'reader-for-errors';
  const item = (n: number, more: object = {}) => ({ id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, place: 'sync.send', level: 'error', message: `row ${n} is bad`, stack: 'at x', context: { page: 'cook' }, times: 1, at: new Date().toISOString(), ...more });
  const send = (user: string | null, items: unknown) => as(user, 'select public.report_errors($1::text::jsonb)', [JSON.stringify(items)]);
  const problems = async (user = ADMIN) => (await as<{ j: any[] }>(user, 'select public.admin_errors() j'))[0].j;

  beforeAll(async () => {
    await db.query('insert into auth.users values ($1), ($2)', [ADMIN, ONE]);
    await db.query('insert into public.app_admins (user_id) values ($1)', [ADMIN]);
    await db.query("insert into public.feedback_readers values (encode(sha256(convert_to($1, 'UTF8')), 'hex'))", [TOKEN]);
  });

  it('come from anybody, signed in or not, once each, and are one problem when only numbers differ', async () => {
    await send(null, [item(1), item(2, { times: 4 })]);
    await send(ONE, [item(3)]);
    await send(ONE, [item(3)]);
    const list = await problems();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ place: 'sync.send', times: 6, people: 1, open: true, handled_at: null });
  });

  it('are read only by admins and with the token', async () => {
    await expect(problems(ONE)).rejects.toThrow();
    await expect(as(null, 'select public.admin_errors()')).rejects.toThrow(/permission denied/);
    await expect(as(ONE, 'select * from public.app_errors')).rejects.toThrow(/permission denied/);
    await expect(as(ONE, 'select public.ct_error_problems()')).rejects.toThrow(/permission denied/);
    await expect(as(null, `select public.error_inbox('wrong')`)).rejects.toThrow(/bad reader token/);
    expect((await as<{ j: any[] }>(null, 'select public.error_inbox($1) j', [TOKEN]))[0].j).toHaveLength(1);
    expect((await as<{ n: number | null }>(ONE, 'select public.admin_errors_open() n'))[0].n).toBe(null);
    expect((await as<{ n: number | null }>(ADMIN, 'select public.admin_errors_open() n'))[0].n).toBe(1);
  });

  it('come back when it happens again after somebody dealt with it', async () => {
    const [p] = await problems();
    await as(ADMIN, 'select public.admin_error_handled($1, $2::timestamptz)', [p.fingerprint, p.last_received]);
    expect((await problems())[0].open).toBe(false);
    await expect(as(ONE, 'select public.admin_error_handled($1, now())', [p.fingerprint])).rejects.toThrow();
    await send(null, [item(4)]);
    expect((await problems())[0]).toMatchObject({ open: true, times: 7 });
    expect((await as<{ ok: boolean }>(null, 'select public.error_answer($1, $2, now()) ok', [TOKEN, p.fingerprint]))[0].ok).toBe(true);
    expect((await problems())[0].open).toBe(false);
    await as(ADMIN, 'select public.admin_error_handled($1, null)', [p.fingerprint]);
    expect((await problems())[0].open).toBe(true);
  });

  it('skip what makes no sense, and refuse nothing', async () => {
    await send(null, 'no list');
    await send(null, [null, 5, {}, item(5, { id: 'x' }), item(6, { level: 'loud' }), item(7, { place: '' }), item(8, { times: 'many' }), item(9, { at: 'yesterday' }), item(10, { context: { big: 'x'.repeat(3000) + Math.random() } }), item(11, { place: 'other', message: 'y'.repeat(900), at: '2999-01-01T00:00:00Z' })]);
    const list = await problems();
    expect(list.map((p) => p.place).sort()).toEqual(['other', 'sync.send']);
    const other = list.find((p) => p.place === 'other');
    expect(other.message).toHaveLength(500);
    expect(Date.parse(other.last_at)).toBeLessThan(Date.now() + 60_000);
  });

  it('cannot fill the database, and go after 90 days', async () => {
    for (let k = 0; k < 12; k++) await send(null, Array.from({ length: 60 }, (_, i) => item(1000 + k * 60 + i, { place: 'flood' })));
    const [{ n }] = (await db.query<{ n: number }>('select count(*)::int n from public.app_errors where user_id is null')).rows;
    expect(n).toBe(500);
    await send(ONE, [item(5000, { place: 'mine' })]); // somebody signed in still gets through
    expect((await problems()).some((p) => p.place === 'mine')).toBe(true);
    await db.query(`update public.app_errors set created_at = now() - interval '91 days' where place = 'flood'`);
    await send(ONE, []);
    expect((await problems()).some((p) => p.place === 'flood')).toBe(false);
  });
});

describe('deleting an account (0012)', () => {
  const A = '88888888-8888-4888-8888-888888888888';
  const B = '99999999-9999-4999-8999-999999999999';

  it('takes what is theirs alone, and leaves what is shared', async () => {
    await db.query('insert into auth.users values ($1), ($2)', [A, B]);
    const [alone] = await as<{ id: string }>(A, `select * from public.create_family('自己的', '甲')`);
    const [both] = await as<{ id: string; invite_code: string }>(A, `select * from public.create_family('一起的', '甲')`);
    await as(B, `select * from public.join_family($1, '乙')`, [both.invite_code]);
    for (const f of [alone.id, both.id]) await as(A, `insert into public.inventory_items (family_id, name, quantity, unit) values ($1, '鸡蛋', 6, 'pcs')`, [f]);
    await as(A, `update public.families set settings = jsonb_build_object('people', 2, 'personal', jsonb_build_object($2::text, '{"health": true}'::jsonb, $3::text, '{"health": false}'::jsonb)) where id = $1`, [both.id, A, B]);
    await as(A, `select public.send_feedback('aaaaaaaa-0000-4000-8000-000000000001', 'bug', 'x')`);
    await as(A, `select public.report_errors('[{"id": "aaaaaaaa-0000-4000-8000-000000000002", "place": "by-a", "level": "error", "message": "m"}]')`);

    await expect(as(null, 'select public.delete_my_account()')).rejects.toThrow(/permission denied/);
    await as(A, 'select public.delete_my_account()');

    const count = async (sql: string, p: unknown[] = []) => (await db.query<{ n: number }>(`select count(*)::int n from ${sql}`, p)).rows[0].n;
    expect(await count('auth.users where id = $1', [A])).toBe(0);
    expect(await count('public.families where id = $1', [alone.id])).toBe(0);
    expect(await count('public.inventory_items where family_id = $1', [alone.id])).toBe(0);
    expect(await count('public.family_members where user_id = $1', [A])).toBe(0);
    expect(await count('public.feedback where user_id = $1', [A])).toBe(0);
    expect(await count(`public.app_errors where place = 'by-a' and user_id is null`)).toBe(1); // known, but no longer whose
    // the other one keeps everything and owns it now
    expect(await as(B, 'select user_id, role from public.family_members where family_id = $1', [both.id])).toEqual([{ user_id: B, role: 'owner' }]);
    expect(await as(B, 'select name from public.inventory_items where family_id = $1', [both.id])).toEqual([{ name: '鸡蛋' }]);
    expect(await as(B, 'select settings from public.families where id = $1', [both.id])).toEqual([{ settings: { people: 2, personal: { [B]: { health: false } } } }]);
  });

  it('with an old sign-in, nothing can be made any more', async () => {
    await expect(as(A, `select * from public.create_family('又来', '甲')`)).rejects.toThrow();
    await as(A, 'select public.delete_my_account()'); // once more is harmless
  });
});
