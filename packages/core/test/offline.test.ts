/**
 * The offline write queue of SupabaseFamilyRepo, against an in-memory stand-in for the Supabase client that can drop
 * off the network, lose answers and refuse requests. (The server-side op dedupe itself is tested on real Postgres in
 * db.test.ts; the fake mirrors it for bump_*.)
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { addDays, cloudCacheKeys, SupabaseFamilyRepo, todayStr, type KV, type Mutation, type NewShopping } from '../src';

const F = 'f0000000-0000-4000-8000-000000000001';
const U = 'a0000000-0000-4000-8000-000000000001';
const EGG = 'e0000000-0000-4000-8000-000000000001';
const MILK = 'e0000000-0000-4000-8000-000000000002';

type Row = Record<string, any> & { id: string };
type Req = { table?: string; rpc?: string; kind: string; args?: any };
type Answer = { data: any; error: { message: string; code: string } | null; status: number };
const NO_ANSWER: Answer = { data: null, error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 };

class MemKV implements KV {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

class FakeSupabase {
  online = true;
  /** the sign-in ran out and is not renewed yet; the server refuses strangers */
  signedIn = true;
  refuse: ((q: Req) => { message: string; status: number; code?: string } | null) | null = null;
  calls: Req[] = [];
  tables: Record<string, Map<string, Row>> = {
    families: new Map(),
    family_members: new Map(),
    inventory_items: new Map(),
    shopping_items: new Map(),
    recipes: new Map(),
    meal_plans: new Map(),
    cook_log: new Map(),
  };
  private ops = new Set<string>();
  private lose: Array<(q: Req) => boolean> = [];
  private tick = 0;

  constructor() {
    const t = this.stamp();
    this.tables.families.set(F, { id: F, name: '我家', invite_code: 'ABC234', settings: {}, created_at: t, updated_at: t });
    this.tables.family_members.set(`${F}:${U}`, { id: `${F}:${U}`, family_id: F, user_id: U, display_name: '我', role: 'owner', joined_at: t });
    this.tables.inventory_items.set(EGG, {
      id: EGG, family_id: F, name: '鸡蛋', ingredient_key: 'egg', quantity: 6, unit: 'pcs', location: 'fridge',
      expires_on: null, note: null, created_at: t, updated_at: t, updated_by: U,
    });
  }

  stamp() {
    return new Date(Date.UTC(2026, 10, 6, 12) + ++this.tick * 1000).toISOString();
  }

  /** the next request matching `pred` reaches the server and is applied, but its answer never arrives */
  loseNext(pred: (q: Req) => boolean) {
    this.lose.push(pred);
  }

  rows(table: string) {
    return [...this.tables[table].values()];
  }

  async handle(q: Req, apply: () => unknown): Promise<Answer> {
    await Promise.resolve();
    if (!this.online) return NO_ANSWER;
    if (!this.signedIn) return { data: null, error: { message: 'permission denied', code: '42501' }, status: 403 };
    this.calls.push(q);
    const no = this.refuse?.(q);
    if (no) return { data: null, error: { message: no.message, code: no.code ?? '' }, status: no.status };
    const data = structuredClone(apply());
    const i = this.lose.findIndex((p) => p(q));
    if (i >= 0) {
      this.lose.splice(i, 1);
      return NO_ANSWER;
    }
    return { data, error: null, status: 200 };
  }

  rpc(name: string, args: any) {
    if (name !== 'bump_inventory' && name !== 'bump_shopping') throw new Error(`rpc ${name} not faked`);
    const t = this.tables[name === 'bump_inventory' ? 'inventory_items' : 'shopping_items'];
    return this.handle({ rpc: name, kind: 'rpc', args }, () => {
      const row = t.get(args.p_id);
      if (!row) return null;
      if (this.ops.has(args.p_op)) return row; // replay: already applied
      this.ops.add(args.p_op);
      Object.assign(row, { quantity: Math.max((row.quantity ?? 0) + args.p_delta, 0), updated_at: this.stamp(), updated_by: U });
      return row;
    });
  }

  client(): SupabaseClient {
    const chan: any = { on: () => chan, subscribe: () => chan };
    const rpc = (name: string, args: any) => {
      const p = { abortSignal: () => p, then: (ok: any, bad: any) => this.rpc(name, args).then(ok, bad) };
      return p;
    };
    const auth = { getSession: async () => ({ data: { session: this.signedIn ? {} : null }, error: null }) };
    return { auth, from: (t: string) => new FakeQuery(this, t), rpc, channel: () => chan, removeChannel: async () => 'ok' } as unknown as SupabaseClient;
  }
}

class FakeQuery {
  private kind = 'select';
  private payload: any;
  private filters: Array<(r: Row) => boolean> = [];
  private single = false;
  private ignoreDup = false;

  constructor(
    private srv: FakeSupabase,
    private table: string,
  ) {}

  select() {
    return this;
  }
  insert(rows: any) {
    this.kind = 'insert';
    this.payload = rows;
    return this;
  }
  upsert(rows: any, o?: { ignoreDuplicates?: boolean }) {
    this.kind = 'upsert';
    this.payload = rows;
    this.ignoreDup = !!o?.ignoreDuplicates;
    return this;
  }
  update(patch: any) {
    this.kind = 'update';
    this.payload = patch;
    return this;
  }
  delete() {
    this.kind = 'delete';
    return this;
  }
  eq(c: string, v: unknown) {
    this.filters.push((r) => r[c] === v);
    return this;
  }
  in(c: string, vs: unknown[]) {
    this.filters.push((r) => vs.includes(r[c]));
    return this;
  }
  gte(c: string, v: any) {
    this.filters.push((r) => r[c] >= v);
    return this;
  }
  lte(c: string, v: any) {
    this.filters.push((r) => r[c] <= v);
    return this;
  }
  order() {
    return this;
  }
  limit() {
    return this;
  }
  abortSignal() {
    return this;
  }
  retry() {
    return this;
  }
  maybeSingle() {
    this.single = true;
    return this;
  }
  then(ok: any, bad: any) {
    return this.srv.handle({ table: this.table, kind: this.kind, args: this.payload }, () => this.run()).then(ok, bad);
  }

  private run(): unknown {
    const t = this.srv.tables[this.table];
    const hit = () => [...t.values()].filter((r) => this.filters.every((f) => f(r)));
    switch (this.kind) {
      case 'select': {
        const rows = hit();
        return this.single ? (rows[0] ?? null) : rows;
      }
      case 'insert':
      case 'upsert': {
        const out: Row[] = [];
        for (const r of [this.payload].flat()) {
          const cur = t.get(r.id);
          if (cur && (this.kind === 'insert' || this.ignoreDup)) {
            if (this.kind === 'insert') throw new Error('duplicate key');
            continue;
          }
          const ts = this.srv.stamp();
          const row = { checked: false, checked_by: null, ...cur, ...r, created_at: cur?.created_at ?? ts, updated_at: ts, updated_by: U };
          t.set(r.id, row);
          out.push(row);
        }
        return out;
      }
      case 'update': {
        const out = hit().map((r) => Object.assign(r, this.payload, { updated_at: this.srv.stamp(), updated_by: U }));
        return this.single ? (out[0] ?? null) : out;
      }
      case 'delete':
        for (const r of hit()) t.delete(r.id);
        return null;
    }
    throw new Error(`unknown ${this.kind}`);
  }
}

async function until(cond: () => boolean, what = 'condition', ms = 1500) {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 5));
  }
}

const milk: NewShopping = { id: MILK, name: '牛奶', ingredient_key: 'milk', quantity: 1, unit: 'bottle', source: null };
const bump = (delta: number): Mutation => ({ t: 'inv.bump', id: EGG, delta });

async function open(srv: FakeSupabase, kv: KV, opts: { onRejected?: (m: Mutation, msg: string) => void } = {}) {
  const r = new SupabaseFamilyRepo(srv.client(), F, U, { storage: kv, ...opts });
  await until(() => r.getState().ready && r.getState().connection !== 'offline', 'first load');
  return r;
}

const egg = (r: SupabaseFamilyRepo) => r.getState().inventory.find((i) => i.id === EGG)!;

describe('offline write queue', () => {
  it('keeps changes made offline across an app restart and sends each exactly once', async () => {
    const srv = new FakeSupabase();
    const kv = new MemKV();
    const r1 = await open(srv, kv);

    srv.online = false;
    await r1.mutate(bump(2)); // resolves although nothing could be sent
    await r1.mutate({ t: 'shop.add', items: [milk] });
    await r1.mutate({ t: 'shop.update', id: MILK, patch: { checked: true } });
    let s = r1.getState();
    expect(s.connection).toBe('offline');
    expect(s.pending).toBe(3);
    expect(egg(r1).quantity).toBe(8);
    expect(s.shopping.map((i) => [i.name, i.checked])).toEqual([['牛奶', true]]);
    r1.dispose(); // the phone closes the app in the supermarket

    const r2 = new SupabaseFamilyRepo(srv.client(), F, U, { storage: kv });
    s = r2.getState(); // opens from the offline copy, no network needed
    expect(s.ready).toBe(true);
    expect(s.pending).toBe(3);
    expect(egg(r2).quantity).toBe(8);
    expect(s.shopping.map((i) => [i.name, i.checked])).toEqual([['牛奶', true]]);
    await until(() => r2.getState().connection === 'offline', 'offline badge');
    expect(r2.getState().error).toBeNull();

    srv.online = true;
    await r2.refresh();
    await until(() => r2.getState().pending === 0, 'queue to drain');
    expect(srv.tables.inventory_items.get(EGG)!.quantity).toBe(8);
    expect(srv.rows('shopping_items').map((i) => [i.name, i.checked])).toEqual([['牛奶', true]]);
    expect(srv.calls.filter((c) => c.kind !== 'select').map((c) => c.rpc ?? `${c.table}.${c.kind}`)).toEqual([
      'bump_inventory',
      'shopping_items.upsert',
      'shopping_items.update',
    ]);
    expect(kv.getItem(cloudCacheKeys(U, F).queue)).toBeNull();
    await until(() => r2.getState().connection !== 'offline', 'back online');
    expect(egg(r2).quantity).toBe(8);
    r2.dispose();
  });

  it('waits for the sign-in to be renewed instead of sending changes as a stranger', async () => {
    const srv = new FakeSupabase();
    const kv = new MemKV();
    const refused: string[] = [];
    const r1 = await open(srv, kv);
    srv.online = false;
    await r1.mutate(bump(2));
    r1.dispose();

    srv.online = true; // the network is back before the sign-in is
    srv.signedIn = false;
    const r2 = new SupabaseFamilyRepo(srv.client(), F, U, { storage: kv, onRejected: (_m, msg) => refused.push(msg) });
    await r2.refresh();
    await until(() => r2.getState().connection === 'offline', 'offline badge');
    expect(r2.getState()).toMatchObject({ pending: 1, error: null });
    srv.signedIn = true;
    await r2.refresh();
    await until(() => r2.getState().pending === 0, 'queue to drain');
    expect(refused).toEqual([]);
    expect(srv.tables.inventory_items.get(EGG)!.quantity).toBe(8);
    r2.dispose();
  });

  it('resends a change whose answer got lost, without applying it twice', async () => {
    const srv = new FakeSupabase();
    const r = await open(srv, new MemKV());

    srv.loseNext((q) => q.rpc === 'bump_inventory');
    await r.mutate(bump(1));
    expect(srv.tables.inventory_items.get(EGG)!.quantity).toBe(7); // it did land
    expect(r.getState().pending).toBe(1);
    expect(egg(r).quantity).toBe(7);
    await r.refresh();
    await until(() => r.getState().pending === 0, 'resend');
    expect(srv.calls.filter((c) => c.rpc).length).toBe(2);
    expect(srv.tables.inventory_items.get(EGG)!.quantity).toBe(7);
    expect(egg(r).quantity).toBe(7);

    srv.loseNext((q) => q.table === 'shopping_items' && q.kind === 'upsert');
    await r.mutate({ t: 'shop.add', items: [milk] });
    await r.refresh();
    await until(() => r.getState().pending === 0, 'resend insert');
    expect(srv.rows('shopping_items')).toHaveLength(1);
    expect(r.getState().shopping.map((i) => i.name)).toEqual(['牛奶']);
    r.dispose();
  });

  it('drops a change the server refuses: the caller gets the error, or onRejected if it was made offline', async () => {
    const srv = new FakeSupabase();
    const rejected: string[] = [];
    const r = await open(srv, new MemKV(), { onRejected: (m, msg) => rejected.push(`${m.t}: ${msg}`) });
    srv.refuse = (q) => (q.table === 'inventory_items' && q.kind === 'update' ? { message: 'permission denied', status: 403, code: '42501' } : null);

    await expect(r.mutate({ t: 'inv.update', id: EGG, patch: { name: '土鸡蛋' } })).rejects.toThrow(/permission denied/);
    expect(r.getState().pending).toBe(0);
    expect(egg(r).name).toBe('鸡蛋');

    srv.online = false;
    await r.mutate({ t: 'inv.update', id: EGG, patch: { name: '土鸡蛋' } });
    await r.mutate(bump(1));
    expect(egg(r).name).toBe('土鸡蛋');
    srv.online = true;
    await r.refresh();
    await until(() => r.getState().pending === 0, 'queue to drain');
    expect(rejected).toEqual(['inv.update: permission denied']);
    expect(egg(r).name).toBe('鸡蛋'); // undone
    expect(srv.tables.inventory_items.get(EGG)!.quantity).toBe(7); // the change behind it still went through
    r.dispose();
  });

  it('gives up on a change the server keeps failing on, so it cannot block the queue', async () => {
    const srv = new FakeSupabase();
    const rejected: string[] = [];
    const r = await open(srv, new MemKV(), { onRejected: (m, msg) => rejected.push(`${m.t}: ${msg}`) });
    srv.refuse = (q) => (q.rpc === 'bump_inventory' && q.args.p_delta === 99 ? { message: 'internal error', status: 500 } : null);
    await r.mutate(bump(99));
    await r.mutate(bump(1));
    for (let i = 0; i < 20 && r.getState().pending; i++) {
      await r.refresh();
      await new Promise((ok) => setTimeout(ok, 5));
    }
    expect(r.getState().pending).toBe(0);
    expect(rejected).toEqual(['inv.bump: internal error']);
    expect(srv.tables.inventory_items.get(EGG)!.quantity).toBe(7);
    r.dispose();
  });

  it("two tabs sharing the device's storage keep each other's queued changes", async () => {
    const srv = new FakeSupabase();
    const kv = new MemKV();
    const a = await open(srv, kv);
    const b = await open(srv, kv);
    srv.online = false;
    await a.mutate(bump(1));
    await b.mutate({ t: 'shop.add', items: [milk] });
    const stored = JSON.parse(kv.getItem(cloudCacheKeys(U, F).queue)!).ops.map((o: { m: Mutation }) => o.m.t);
    expect(stored.sort()).toEqual(['inv.bump', 'shop.add']);
    a.dispose();
    b.dispose(); // both closed before the signal came back

    srv.online = true;
    const c = new SupabaseFamilyRepo(srv.client(), F, U, { storage: kv });
    await until(() => c.getState().pending === 0, 'queue to drain');
    expect(srv.tables.inventory_items.get(EGG)!.quantity).toBe(7);
    expect(srv.rows('shopping_items').map((i) => i.name)).toEqual(['牛奶']);
    c.dispose();
  });

  it('forgets the offline copy when removed from the family or signing out', async () => {
    const srv = new FakeSupabase();
    const kv = new MemKV();
    const keys = cloudCacheKeys(U, F);
    const r = await open(srv, kv);
    await r.mutate(bump(1));
    await until(() => kv.getItem(keys.snapshot) !== null, 'snapshot');
    r.forgetLocalCopy();
    r.dispose();
    expect(kv.getItem(keys.snapshot)).toBeNull();

    const r2 = await open(srv, kv);
    srv.online = false;
    await r2.mutate(bump(1));
    srv.online = true;
    srv.tables.families.delete(F); // what RLS shows once you are no longer a member
    srv.refuse = (q) => (q.kind === 'rpc' ? { message: 'not a member of this family', status: 403 } : null);
    await r2.refresh();
    await until(() => r2.getState().error === 'family-not-found', 'family-not-found');
    expect(r2.getState().pending).toBe(0);
    expect(kv.getItem(keys.queue)).toBeNull();
    expect(kv.getItem(keys.snapshot)).toBeNull();
    r2.dispose();
  });

  it('syncs meal plans made offline, and keeps them in the offline copy', async () => {
    const srv = new FakeSupabase();
    const kv = new MemKV();
    const r = await open(srv, kv);
    const P = 'b0000000-0000-4000-8000-000000000001';
    const day = addDays(todayStr(), 1);
    srv.online = false;
    await r.mutate({ t: 'plan.add', items: [{ id: P, day, recipe_id: 'builtin:tomato-egg', servings: 3 }] });
    await r.mutate({ t: 'plan.update', id: P, patch: { done: true } });
    expect(r.getState().plans).toMatchObject([{ id: P, day, servings: 3, done: true }]);
    srv.online = true;
    await r.refresh();
    await until(() => r.getState().pending === 0, 'queue to drain');
    expect(srv.tables.meal_plans.get(P)).toMatchObject({ day, servings: 3, done: true });
    r.dispose();
    const again = new SupabaseFamilyRepo(srv.client(), F, U, { storage: kv });
    expect(again.getState().plans).toMatchObject([{ id: P, done: true }]);
    again.dispose();
  });

  it("hiding a recipe offline keeps what a family member hid in the meantime", async () => {
    const srv = new FakeSupabase();
    const kv = new MemKV();
    const r = await open(srv, kv);
    srv.online = false;
    await r.mutate({ t: 'recipe.hide', id: 'builtin:mapo-tofu', hidden: true });
    expect(r.getState().family!.settings.hiddenRecipes).toEqual(['builtin:mapo-tofu']);
    // meanwhile someone else in the family hides another dish
    const fam = srv.tables.families.get(F)!;
    srv.tables.families.set(F, { ...fam, settings: { assumeStaples: false, hiddenRecipes: ['builtin:cola-wings'] }, updated_at: srv.stamp() });
    srv.online = true;
    await r.refresh();
    await until(() => r.getState().pending === 0, 'queue to drain');
    expect(srv.tables.families.get(F)!.settings).toEqual({ assumeStaples: false, hiddenRecipes: ['builtin:cola-wings', 'builtin:mapo-tofu'] });
    expect(r.getState().family!.settings.hiddenRecipes).toEqual(['builtin:cola-wings', 'builtin:mapo-tofu']);

    // a family member's write lands between our read and our write: ours is redone on top of theirs
    let raced = false;
    srv.refuse = (q) => {
      if (!raced && q.table === 'families' && q.kind === 'update') {
        raced = true;
        const f = srv.tables.families.get(F)!;
        srv.tables.families.set(F, { ...f, settings: { ...f.settings, hideBuiltin: true }, updated_at: srv.stamp() });
      }
      return null;
    };
    await r.mutate({ t: 'recipe.hide', id: 'builtin:cola-wings', hidden: false });
    expect(raced).toBe(true);
    expect(srv.tables.families.get(F)!.settings).toEqual({ assumeStaples: false, hideBuiltin: true, hiddenRecipes: ['builtin:mapo-tofu'] });
    expect(r.getState().family!.settings).toMatchObject({ hideBuiltin: true, hiddenRecipes: ['builtin:mapo-tofu'] });
    r.dispose();
  });

  it('deletes only what was there, when somebody added to it meanwhile', async () => {
    const srv = new FakeSupabase();
    const repo = await open(srv, new MemKV());
    srv.online = false;
    void repo.mutate({ t: 'inv.delete', ids: [EGG] });
    await until(() => repo.getState().connection === 'offline', 'offline');
    expect(repo.getState().inventory).toHaveLength(0);
    const q = (repo as unknown as { queue: Array<{ at: string }> }).queue;
    q[0].at = new Date(Date.now() - 60_000).toISOString(); // it has been waiting for a minute
    Object.assign(srv.tables.inventory_items.get(EGG)!, { quantity: 10, updated_at: srv.stamp() });
    srv.online = true;
    await repo.refresh();
    await until(() => repo.getState().pending === 0, 'sent');
    expect(srv.tables.inventory_items.get(EGG)?.quantity).toBe(4); // 10 now, 6 of them thrown away
    expect(repo.getState().inventory.map((i) => i.quantity)).toEqual([4]);

    // the answer gets lost: sent again, it is taken off only once
    const late = async () => {
      srv.online = false;
      void repo.mutate({ t: 'inv.delete', ids: [EGG] });
      await until(() => repo.getState().connection === 'offline', 'offline again');
      (repo as unknown as { queue: Array<{ at: string }> }).queue[0].at = new Date(Date.now() - 60_000).toISOString();
    };
    await late();
    Object.assign(srv.tables.inventory_items.get(EGG)!, { quantity: 6, updated_at: srv.stamp() });
    srv.online = true;
    srv.loseNext((q) => q.rpc === 'bump_inventory');
    await repo.refresh();
    await until(() => srv.tables.inventory_items.get(EGG)?.quantity === 2, 'landed');
    await repo.refresh();
    await until(() => repo.getState().pending === 0, 'resent');
    expect(srv.tables.inventory_items.get(EGG)?.quantity).toBe(2);
  });

  it('deletes all of it when nothing was added', async () => {
    const srv = new FakeSupabase();
    const repo = await open(srv, new MemKV());
    srv.online = false;
    void repo.mutate({ t: 'inv.delete', ids: [EGG] });
    await until(() => repo.getState().connection === 'offline', 'offline');
    (repo as unknown as { queue: Array<{ at: string }> }).queue[0].at = new Date(Date.now() - 60_000).toISOString();
    Object.assign(srv.tables.inventory_items.get(EGG)!, { quantity: 2, updated_at: srv.stamp() });
    srv.online = true;
    await repo.refresh();
    await until(() => repo.getState().pending === 0, 'sent');
    expect(srv.tables.inventory_items.has(EGG)).toBe(false);
    expect(repo.getState().inventory).toEqual([]);
  });
});
