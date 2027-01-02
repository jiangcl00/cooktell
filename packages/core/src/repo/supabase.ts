import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { addDays, todayStr, tsMs } from '../dates';
import { idFrom } from '../ids';
import { report } from '../report';
import type { CookEntry, Family, FamilyData, FamilySettings, InventoryItem, Member, PlanItem, Recipe, ShoppingItem } from '../types';
import { withAlias, withCategory, withNickname } from '../catalog';
import { withNutrients } from '../nutrients';
import { withoutPot, withPotChange } from '../pot';
import { withDayPeople, withDishKind } from '../portion';
import { withAvoid, withHidden } from '../recipes';
import { withPersonal } from '../types';
import { applyMutation, type Mutation } from './mutations';
import { Emitter, uuid, type Connection, type FamilyRepo, type FamilyState, type KV } from './repo';

type Row = { id: string; updated_at: string };
type TableKey = 'inventory' | 'shopping' | 'recipes' | 'plans' | 'cooked';
const TABLES: Record<TableKey, string> = {
  inventory: 'inventory_items',
  shopping: 'shopping_items',
  recipes: 'recipes',
  plans: 'meal_plans',
  cooked: 'cook_log',
};
/** meal plans older than this are not loaded */
const PLAN_DAYS_BACK = 14;
const HISTORY_LIMIT = 200;

/* eslint-disable @typescript-eslint/no-explicit-any */
function parseJson<T>(v: unknown, fallback: T): T {
  if (v == null) return fallback;
  if (typeof v === 'string') {
    try {
      return JSON.parse(v) as T;
    } catch (e) {
      report('data.json', e);
      return fallback;
    }
  }
  return v as T;
}

export function normInventory(r: any): InventoryItem {
  return {
    id: r.id,
    family_id: r.family_id,
    name: r.name ?? '',
    ingredient_key: r.ingredient_key ?? null,
    quantity: Number(r.quantity ?? 0),
    unit: r.unit ?? 'pcs',
    ...(r.pack === undefined ? {} : { pack: r.pack == null ? null : Number(r.pack) }),
    location: r.location ?? 'fridge',
    expires_on: r.expires_on ? String(r.expires_on).slice(0, 10) : null,
    note: r.note ?? null,
    created_at: r.created_at,
    updated_at: r.updated_at,
    updated_by: r.updated_by ?? null,
  };
}

export function normShopping(r: any): ShoppingItem {
  return {
    id: r.id,
    family_id: r.family_id,
    name: r.name ?? '',
    ingredient_key: r.ingredient_key ?? null,
    quantity: r.quantity == null ? null : Number(r.quantity),
    unit: r.unit ?? null,
    checked: !!r.checked,
    checked_by: r.checked_by ?? null,
    source: r.source ?? null,
    created_at: r.created_at,
    updated_at: r.updated_at,
    updated_by: r.updated_by ?? null,
  };
}

export function normRecipe(r: any): Recipe {
  return {
    id: r.id,
    family_id: r.family_id,
    title: r.title ?? '',
    servings: Number(r.servings ?? 2),
    minutes: r.minutes == null ? null : Number(r.minutes),
    tags: parseJson<string[]>(r.tags, []),
    ingredients: parseJson(r.ingredients, []),
    steps: parseJson<string[]>(r.steps, []),
    note: r.note ?? null,
    created_at: r.created_at,
    updated_at: r.updated_at,
    updated_by: r.updated_by ?? null,
  };
}

export function normPlan(r: any): PlanItem {
  return {
    id: r.id,
    family_id: r.family_id,
    day: String(r.day ?? '').slice(0, 10),
    recipe_id: r.recipe_id ?? '',
    servings: Number(r.servings ?? 2),
    done: !!r.done,
    note: r.note ?? null,
    meal: r.meal ?? null,
    shares: r.shares ?? null,
    created_at: r.created_at,
    updated_at: r.updated_at,
    updated_by: r.updated_by ?? null,
  };
}

export function normCook(r: any): CookEntry & { updated_at: string } {
  return {
    id: r.id,
    family_id: r.family_id,
    recipe_id: r.recipe_id ?? '',
    recipe_title: r.recipe_title ?? '',
    servings: Number(r.servings ?? 2),
    cooked_by: r.cooked_by ?? null,
    cooked_at: r.cooked_at,
    // log rows never change; this only feeds the "newer row wins" merge
    updated_at: r.cooked_at,
  };
}

export function normFamily(r: any): Family {
  return { ...r, settings: parseJson(r.settings, {}) } as Family;
}

const NORM: Record<TableKey, (r: any) => any> = {
  inventory: normInventory,
  shopping: normShopping,
  recipes: normRecipe,
  plans: normPlan,
  cooked: normCook,
};

// ---------------------------------------------------------------------------
// Offline queue
// ---------------------------------------------------------------------------

/** A change made on this device and not yet confirmed by the server. Persisted, so it survives the app being closed. */
export interface QueuedOp {
  /** sent along with the change; the server applies each op id at most once, so resending is always safe */
  id: string;
  m: Mutation;
  /** when it was made (ISO) */
  at: string;
  /** for deletions: how much there was of each when it was deleted here */
  seen?: Record<string, number | null>;
  /** server errors (5xx) so far: a change that keeps failing on the server is eventually given up */
  fails?: number;
}

export const QUEUE_PREFIX = 'cooktell.queue.v1:';
export const SNAPSHOT_PREFIX = 'cooktell.snapshot.v1:';

/** Storage keys of one user's offline queue and last synced copy of one family. */
export function cloudCacheKeys(userId: string, familyId: string) {
  return { queue: `${QUEUE_PREFIX}${userId}:${familyId}`, snapshot: `${SNAPSHOT_PREFIX}${userId}:${familyId}` };
}

/** A request that failed. status 0 = no answer at all (offline, timed out). */
export class SyncError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code = '',
  ) {
    super(message);
    this.name = 'SyncError';
  }
}

/** Worth trying again later (no network, login being renewed, server busy) as opposed to the server refusing the change. */
export function isTransientStatus(status: number | undefined): boolean {
  return !status || status === 401 || status === 408 || status === 425 || status === 429 || status >= 500;
}

/**
 * Is there a sign-in to send with? Once its token has run out and could not be renewed for lack of network, supabase-js
 * goes on without one: the server would take the family for strangers, refuse their changes and show them nothing.
 */
export async function hasSession(sb: SupabaseClient, timeoutMs: number): Promise<boolean> {
  if (!sb.auth) return true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<false>((r) => (timer = setTimeout(() => r(false), timeoutMs)));
    return await Promise.race([sb.auth.getSession().then(({ data }) => !!data.session), late]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** a change sent later than this after it was made had to wait, and things may have moved on */
const LATE_MS = 5_000;
const MAX_SERVER_FAILS = 5;
const RETRY_MIN_MS = 2_000;
const RETRY_MAX_MS = 30_000;

function isOffline(): boolean {
  return (globalThis as { navigator?: { onLine?: boolean } }).navigator?.onLine === false;
}

function readQueue(st: KV, key: string): QueuedOp[] {
  try {
    const raw = st.getItem(key);
    const v = raw ? JSON.parse(raw) : null;
    if (v?.v !== 1 || !Array.isArray(v.ops)) return [];
    return v.ops.filter((o: any) => o && typeof o.id === 'string' && typeof o.m?.t === 'string');
  } catch (e) {
    report('sync.queueRead', e); // changes that were never sent are lost
    return [];
  }
}

type Res<T> = { data: T | null; error: { message: string; code?: string } | null; status: number };

export interface SupabaseRepoOptions {
  /** called when the realtime connection changes (for UI badges / logging) */
  onConnection?: (c: Connection) => void;
  /**
   * Where the offline queue and the last synced copy of the family are kept (localStorage on the web).
   * Without it, queued changes only survive while the app stays open, and starting the app offline shows nothing.
   */
  storage?: KV;
  /**
   * A change made while offline was refused by the server when it was finally sent (e.g. the item had been
   * deleted by someone else and the change no longer makes sense). It has already been undone on screen.
   */
  onRejected?: (m: Mutation, message: string) => void;
  /** somebody else had already cooked that planned dish, so nothing was taken for it again */
  onCookedAlready?: (m: Extract<Mutation, { t: 'cook' }>) => void;
  /** a request with no answer after this long counts as lost (default 15 s) */
  timeoutMs?: number;
}

/**
 * Cloud-backed family data with realtime sync and an offline write queue.
 *
 *  - Server truth lives in per-table maps; every row carries updated_at (clock_timestamp() on the server).
 *    Older echoes never overwrite newer rows, and deleted ids are tomb-stoned so late echoes cannot resurrect them.
 *  - Every change goes into a queue first and shows on screen at once (the queue is replayed on top of server state).
 *    The queue is sent in order, one change at a time; rows the server returns replace the overlay.
 *  - No network: the queue is kept in storage and sent when the connection comes back (reconnect, `online` event,
 *    app brought back to the foreground, or a backoff timer). Each change carries an op id and the server applies
 *    each op id once, so a change whose answer got lost can simply be sent again.
 *  - The last synced data is kept in storage too, so the app opens with the family's data even without signal.
 *  - Quantities change through atomic RPCs (bump / intake / cook) so concurrent edits from two phones add up
 *    instead of overwriting each other.
 */
export class SupabaseFamilyRepo implements FamilyRepo {
  readonly mode = 'cloud' as const;
  private emitter = new Emitter();
  private maps: Record<TableKey, Map<string, any>> = {
    inventory: new Map(),
    shopping: new Map(),
    recipes: new Map(),
    plans: new Map(),
    cooked: new Map(),
  };
  private family: Family | null = null;
  private members: Member[] = [];
  private tomb = new Set<string>();
  private touched = new Set<string>();
  private queue: QueuedOp[] = [];
  /** ops this instance has finished (confirmed or dropped): never written back to storage */
  private done = new Set<string>();
  /** changes that were still waiting when this user turned out to be no longer in the family */
  private lost = 0;
  /** refused by the server since the last complete look at the family */
  private refused = 0;
  private waiters = new Map<string, { resolve(): void; reject(e: Error): void }>();
  private flushing = false;
  /** the last request got no answer: we are effectively offline until one gets through */
  private stalled = false;
  /** meals this phone wanted to record, after somebody else had */
  private cookedByOthers = new Set<string>();
  private lastAttempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryDelay = 0;
  private snapTimer: ReturnType<typeof setTimeout> | null = null;
  private keepCache = true;
  private fetchSeq = 0;
  private ready = false;
  private error: string | null = null;
  private connection: Connection = 'connecting';
  private channel: RealtimeChannel | null = null;
  private state: FamilyState | null = null;
  private disposed = false;
  private readonly keys: { queue: string; snapshot: string };
  private readonly timeoutMs: number;

  constructor(
    private sb: SupabaseClient,
    readonly familyId: string,
    private userId: string,
    private opts: SupabaseRepoOptions = {},
  ) {
    this.keys = cloudCacheKeys(userId, familyId);
    this.timeoutMs = opts.timeoutMs ?? 15_000;
    this.restore();
    this.connect();
    void this.refresh(); // also starts sending anything left in the queue from last time
  }

  // ---- public API --------------------------------------------------------

  getState(): FamilyState {
    if (!this.state) {
      let data: FamilyData = {
        family: this.family,
        members: this.members,
        inventory: [...this.maps.inventory.values()],
        shopping: [...this.maps.shopping.values()].sort((a, b) => tsMs(a.created_at) - tsMs(b.created_at)),
        recipes: [...this.maps.recipes.values()],
        plans: [...this.maps.plans.values()].sort((a, b) => a.day.localeCompare(b.day) || tsMs(a.created_at) - tsMs(b.created_at)),
        cooked: [...this.maps.cooked.values()].sort((a, b) => tsMs(b.cooked_at) - tsMs(a.cooked_at)),
      };
      const ctx = { now: new Date().toISOString(), userId: this.userId, familyId: this.familyId };
      for (const op of this.queue) data = applyMutation(data, op.m, ctx);
      this.state = {
        ...data,
        ready: this.ready,
        error: this.error,
        connection: this.stalled || isOffline() ? 'offline' : this.connection,
        userId: this.userId,
        pending: this.queue.length,
        lost: this.lost,
      };
    }
    return this.state;
  }

  subscribe(fn: () => void): () => void {
    return this.emitter.on(fn);
  }

  /**
   * Queue a change. Resolves once the server confirmed it, or as soon as it is safely queued on this device when
   * there is no network. Rejects only when the server refuses it right away (the change is then undone).
   */
  mutate(m: Mutation): Promise<void> {
    if (this.disposed) return Promise.reject(new Error('repo disposed'));
    const op: QueuedOp = { id: (m.t === 'intake' && m.once) || uuid(), m, at: new Date().toISOString() };
    if (m.t === 'inv.delete' || m.t === 'shop.delete') {
      const st = this.getState();
      const rows: Array<{ id: string; quantity: number | null }> = m.t === 'inv.delete' ? st.inventory : st.shopping;
      op.seen = Object.fromEntries(rows.filter((r) => m.ids.includes(r.id)).map((r) => [r.id, r.quantity]));
    }
    this.queue.push(op);
    this.persistQueue();
    this.changed();
    if (this.stalled || isOffline()) {
      this.goOffline();
      if (Date.now() - this.lastAttempt > 5_000) this.kick(); // the network may be back
      return Promise.resolve();
    }
    const settled = new Promise<void>((resolve, reject) => this.waiters.set(op.id, { resolve, reject }));
    this.kick();
    return settled;
  }

  /** Catch up with the server and send whatever is queued. Call when the app comes back to the foreground / online. */
  async refresh(): Promise<void> {
    if (this.disposed) return;
    this.kick();
    if (isOffline()) {
      this.goOffline();
      return;
    }
    const my = ++this.fetchSeq;
    if (!(await hasSession(this.sb, this.timeoutMs))) {
      if (!this.disposed && my === this.fetchSeq) this.goOffline();
      return;
    }
    if (this.disposed || my !== this.fetchSeq) return;
    this.touched.clear();
    const fid = this.familyId;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.timeoutMs);
    const s = ctl.signal;
    let res;
    try {
      // no library-level retries: offline should show at once, and the queue has its own backoff
      res = await Promise.all([
        this.sb.from('families').select('*').eq('id', fid).abortSignal(s).retry(false).maybeSingle(),
        this.sb.from('family_members').select('*').eq('family_id', fid).order('joined_at').abortSignal(s).retry(false),
        this.sb.from('inventory_items').select('*').eq('family_id', fid).order('created_at').abortSignal(s).retry(false),
        this.sb.from('shopping_items').select('*').eq('family_id', fid).order('created_at').abortSignal(s).retry(false),
        this.sb.from('recipes').select('*').eq('family_id', fid).order('created_at').abortSignal(s).retry(false),
        this.sb
          .from('meal_plans')
          .select('*')
          .eq('family_id', fid)
          .gte('day', addDays(todayStr(), -PLAN_DAYS_BACK))
          .order('day')
          .abortSignal(s)
          .retry(false),
        this.sb
          .from('cook_log')
          .select('*')
          .eq('family_id', fid)
          .order('cooked_at', { ascending: false })
          .limit(HISTORY_LIMIT)
          .abortSignal(s)
          .retry(false),
      ]);
    } finally {
      clearTimeout(timer);
    }
    if (this.disposed || my !== this.fetchSeq) return;
    const bad = res.find((r) => r.error);
    if (bad?.error) {
      report('sync.fetch', new SyncError(bad.error.message, bad.status, bad.error.code));
      if (isTransientStatus(bad.status)) {
        // keep showing what we have (possibly the offline copy) and try again later
        this.goOffline();
      } else {
        this.error = bad.error.message;
        this.changed();
      }
      return;
    }
    const [fam, mem, inv, shop, rec, plans, cooked] = res;
    if (!fam.data) {
      // removed from the family (or it was deleted): nothing queued for it can ever be applied
      this.lost ||= this.queue.length + this.refused;
      this.error = 'family-not-found';
      this.dropLocal();
      this.changed();
      return;
    }
    this.error = null;
    this.family = normFamily(fam.data);
    this.members = (mem.data ?? []) as Member[];
    this.replaceTable('inventory', inv.data ?? []);
    this.replaceTable('shopping', shop.data ?? []);
    this.replaceTable('recipes', rec.data ?? []);
    this.replaceTable('plans', plans.data ?? []);
    this.replaceTable('cooked', cooked.data ?? []);
    this.refused = 0;
    this.ready = true;
    this.backOnline(true);
    this.changed();
  }

  /** Remove the offline copy of this family from the device (signing out). Unsent changes stay queued for the next sign-in. */
  forgetLocalCopy(): void {
    this.keepCache = false;
    if (this.snapTimer) clearTimeout(this.snapTimer);
    this.snapTimer = null;
    try {
      this.opts.storage?.removeItem(this.keys.snapshot);
    } catch (e) {
      report('sync.copyForget', e);
    }
  }

  /** Write the offline copy now if one is due. Call when the app is left: it may be closed before the timer fires. */
  saveLocalCopy(): void {
    if (!this.snapTimer) return;
    clearTimeout(this.snapTimer);
    this.snapTimer = null;
    this.saveSnapshot();
  }

  dispose(): void {
    if (this.disposed) return;
    this.saveLocalCopy();
    this.disposed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    // anything unsent is in storage and goes out from the next instance
    for (const op of this.queue) this.settle(op);
    if (this.channel) void this.sb.removeChannel(this.channel);
    this.channel = null;
  }

  // ---- realtime ------------------------------------------------------------

  private connect() {
    const fid = this.familyId;
    // unique topic per repo instance: a disposed channel that is still closing must never be reused
    let ch = this.sb.channel(`family:${fid}:${Math.random().toString(36).slice(2, 10)}`);
    for (const key of Object.keys(TABLES) as TableKey[]) {
      const table = TABLES[key];
      ch = ch
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter: `family_id=eq.${fid}` }, (p: any) => this.onUpsert(key, p.new))
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table, filter: `family_id=eq.${fid}` }, (p: any) => this.onUpsert(key, p.new))
        // DELETE events cannot be filtered server-side; we only receive primary keys and ignore unknown ids
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table }, (p: any) => this.onDelete(key, p.old?.id));
    }
    ch = ch
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'families', filter: `id=eq.${fid}` }, (p: any) => {
        const f = normFamily(p.new);
        if (!this.family || tsMs(f.updated_at) >= tsMs(this.family.updated_at)) {
          this.family = f;
          this.changed();
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'family_members', filter: `family_id=eq.${fid}` }, () => void this.reloadMembers());
    this.channel = ch.subscribe((status, err) => {
      if (this.disposed) return;
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') report(`sync.live.${status}`, err ?? new Error(status), 'network');
      if (status === 'SUBSCRIBED') {
        this.setConnection('live');
        void this.refresh(); // catch up on anything missed while disconnected, and send the queue
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        this.setConnection('offline');
      }
    });
  }

  private setConnection(c: Connection) {
    if (this.connection === c) return;
    this.connection = c;
    this.opts.onConnection?.(c);
    this.changed();
  }

  private async reloadMembers() {
    const { data, error } = await this.sb.from('family_members').select('*').eq('family_id', this.familyId).order('joined_at');
    if (error) report('sync.members', error);
    if (!error && data && !this.disposed) {
      // no longer one of them: the full refresh finds out for certain and clears this device
      if (!data.some((m) => m.user_id === this.userId)) return void this.refresh();
      this.members = data as Member[];
      this.changed();
    }
  }

  private onUpsert(key: TableKey, row: any) {
    if (!row?.id) return;
    if (this.upsertRows(key, [row])) this.changed();
  }

  private onDelete(key: TableKey, id: string | undefined) {
    if (!id) return;
    this.tomb.add(id);
    if (this.maps[key].delete(id)) this.changed();
  }

  // ---- server-state merging -------------------------------------------------

  /** returns true if anything changed */
  private upsertRows(key: TableKey, rows: any[]): boolean {
    const map = this.maps[key];
    let changed = false;
    for (const raw of rows) {
      if (!raw?.id || this.tomb.has(raw.id)) continue;
      const row = NORM[key](raw) as Row;
      const cur = map.get(row.id) as Row | undefined;
      if (cur && tsMs(cur.updated_at) > tsMs(row.updated_at)) continue;
      map.set(row.id, row);
      this.touched.add(row.id);
      changed = true;
    }
    return changed;
  }

  private removeRows(key: TableKey, ids: string[]) {
    for (const id of ids) {
      this.tomb.add(id);
      this.maps[key].delete(id);
    }
  }

  /** Replace a table with a fresh fetch, keeping rows that realtime/acks delivered while the fetch was in flight. */
  private replaceTable(key: TableKey, rows: any[]) {
    const old = this.maps[key];
    const next = new Map<string, any>();
    for (const raw of rows) {
      if (this.tomb.has(raw.id)) continue;
      const row = NORM[key](raw) as Row;
      const cur = old.get(row.id) as Row | undefined;
      next.set(row.id, cur && this.touched.has(row.id) && tsMs(cur.updated_at) > tsMs(row.updated_at) ? cur : row);
    }
    for (const [id, row] of old) if (!next.has(id) && this.touched.has(id)) next.set(id, row);
    this.maps[key] = next;
  }

  private changed() {
    this.state = null;
    this.emitter.emit();
    if (this.ready && !this.error) this.scheduleSnapshot();
  }

  // ---- queue ----------------------------------------------------------------

  private kick() {
    if (!this.flushing && !this.disposed && this.queue.length) void this.flush();
  }

  /** Send queued changes one at a time, oldest first, until the queue is empty or the network gives out. */
  private async flush() {
    this.flushing = true;
    let resync = false;
    try {
      while (this.queue.length && !this.disposed) {
        if (isOffline()) return this.goOffline();
        if (!(await hasSession(this.sb, this.timeoutMs))) return this.goOffline();
        const op = this.queue[0];
        if (!op || this.disposed) return;
        this.lastAttempt = Date.now();
        let err: unknown = null;
        try {
          await this.send(op);
        } catch (e) {
          err = e;
        }
        if (err instanceof SyncError && isTransientStatus(err.status)) {
          report(`sync.send.${op.m.t}`, err);
          // a server that answers with errors must not block the queue forever
          if (err.status >= 500) op.fails = (op.fails ?? 0) + 1;
          if ((op.fails ?? 0) < MAX_SERVER_FAILS) {
            this.persistQueue();
            return this.goOffline();
          }
        }
        // confirmed, or refused by the server: either way it leaves the queue
        this.queue = this.queue.filter((o) => o !== op);
        this.done.add(op.id);
        this.persistQueue();
        this.backOnline(false);
        if (err) {
          report(`sync.refused.${op.m.t}`, err);
          this.refused++;
          resync = true; // the change was undone locally; make sure we show exactly what the server has
          this.fail(op, err);
        } else {
          this.settle(op);
        }
        this.changed();
      }
    } finally {
      this.flushing = false;
      if (resync && !this.disposed) void this.refresh();
    }
  }

  /** No network: everything queued is safe on this device, so callers can move on; retry with backoff. */
  private goOffline() {
    for (const op of this.queue) this.settle(op);
    if (!this.stalled) {
      this.stalled = true;
      this.changed();
    }
    if (this.retryTimer || this.disposed) return;
    this.retryDelay = Math.min(Math.max(this.retryDelay * 2, RETRY_MIN_MS), RETRY_MAX_MS);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.refresh();
    }, this.retryDelay);
  }

  /** A request got through. */
  private backOnline(fromRefresh: boolean) {
    this.retryDelay = 0;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    if (!this.stalled) return;
    this.stalled = false;
    this.changed();
    if (fromRefresh) this.kick();
    else void this.refresh(); // we were cut off: realtime events may have been missed
  }

  private settle(op: QueuedOp) {
    const w = this.waiters.get(op.id);
    if (!w) return;
    this.waiters.delete(op.id);
    w.resolve();
  }

  private fail(op: QueuedOp, e: unknown) {
    const err = e instanceof Error ? e : new Error(String(e));
    const w = this.waiters.get(op.id);
    if (w) {
      this.waiters.delete(op.id);
      w.reject(err);
    } else {
      this.opts.onRejected?.(op.m, err.message);
    }
  }

  // ---- device storage ---------------------------------------------------------

  private restore() {
    const st = this.opts.storage;
    if (!st) return;
    this.queue = readQueue(st, this.keys.queue);
    try {
      const raw = st.getItem(this.keys.snapshot);
      const snap = raw ? JSON.parse(raw) : null;
      if (snap?.v !== 1 || snap.family?.id !== this.familyId) return;
      this.family = normFamily(snap.family);
      this.members = Array.isArray(snap.members) ? snap.members : [];
      for (const key of Object.keys(TABLES) as TableKey[]) {
        const rows: any[] = Array.isArray(snap[key]) ? snap[key] : [];
        this.maps[key] = new Map(rows.map((r) => [r.id, NORM[key](r)]));
      }
      this.ready = true;
    } catch (e) {
      report('sync.copyRead', e);
      /* unreadable copy: start from the server */
    }
  }

  /**
   * Write the queue back. Other tabs of the same user may have queued changes under the same key, so their entries
   * are kept; a change that two tabs both send is applied once by the server.
   */
  private persistQueue() {
    const st = this.opts.storage;
    if (!st) return;
    try {
      const mine = new Set(this.queue.map((o) => o.id));
      const others = readQueue(st, this.keys.queue).filter((o) => !mine.has(o.id) && !this.done.has(o.id));
      const all = [...others, ...this.queue];
      if (all.length) st.setItem(this.keys.queue, JSON.stringify({ v: 1, ops: all }));
      else st.removeItem(this.keys.queue);
    } catch (e) {
      report('sync.queueWrite', e);
      /* storage full or blocked: the queue still lives in memory */
    }
  }

  private scheduleSnapshot() {
    if (!this.opts.storage || !this.keepCache || this.snapTimer || this.disposed) return;
    this.snapTimer = setTimeout(() => {
      this.snapTimer = null;
      this.saveSnapshot();
    }, 500);
  }

  private saveSnapshot() {
    const st = this.opts.storage;
    if (!st || !this.keepCache || !this.ready || !this.family) return;
    try {
      st.setItem(
        this.keys.snapshot,
        JSON.stringify({
          v: 1,
          at: new Date().toISOString(),
          family: this.family,
          members: this.members,
          ...Object.fromEntries((Object.keys(TABLES) as TableKey[]).map((k) => [k, [...this.maps[k].values()]])),
        }),
      );
    } catch (e) {
      report('sync.copyWrite', e);
      /* storage full: the offline copy is only a convenience */
    }
  }

  /** The family is gone for us: forget its offline copy and anything still queued for it. */
  private dropLocal() {
    for (const op of this.queue) {
      this.done.add(op.id);
      this.settle(op);
    }
    this.queue = [];
    this.persistQueue();
    this.forgetLocalCopy();
  }

  // ---- writes ---------------------------------------------------------------

  /** One request with a timeout; errors become SyncError (status 0 = no answer). */
  private async request<T>(build: (signal: AbortSignal) => PromiseLike<Res<T>>): Promise<T | null> {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.timeoutMs);
    try {
      const res = await build(ctl.signal);
      if (res.error) throw new SyncError(res.error.message, res.status, res.error.code ?? '');
      return res.data;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Insert rows with client-made ids. Sending the same insert twice is harmless (ON CONFLICT DO NOTHING). */
  private async insertRows(key: TableKey, rows: Array<{ id: string } & Record<string, unknown>>) {
    const table = TABLES[key];
    const got: any[] = (await this.request((s) => this.sb.from(table).upsert(rows, { onConflict: 'id', ignoreDuplicates: true }).select().abortSignal(s))) ?? [];
    this.upsertRows(key, got);
    const seen = new Set(got.map((r) => r.id));
    const missing = rows.map((r) => r.id).filter((id) => !seen.has(id));
    if (missing.length) {
      // a resend of an insert that had already landed: pick those rows up as they are now
      this.upsertRows(key, (await this.request((s) => this.sb.from(table).select('*').in('id', missing).abortSignal(s).retry(false))) ?? []);
    }
  }

  /**
   * Delete rows. A deletion that waited for the network takes away only what was there when it was made: two more
   * bottles that somebody put on the list meanwhile stay on it.
   */
  private async deleteRows(key: 'inventory' | 'shopping', bump: 'bump_inventory' | 'bump_shopping', ids: string[], op: QueuedOp) {
    const table = TABLES[key];
    const seen = op.seen ?? {};
    const counted = Date.now() - Date.parse(op.at) > LATE_MS ? ids.filter((id) => seen[id] != null) : [];
    const gone = ids.filter((id) => !counted.includes(id));
    const kept = new Set<string>();
    for (const id of counted) {
      // sent again after a lost answer, this is taken off only once
      const left: any = await this.request((s) => this.sb.rpc(bump, { p_id: id, p_delta: -seen[id]!, p_op: idFrom(`${op.id}:${id}`) }).abortSignal(s));
      if (!left?.id) continue; // gone already
      if (Number(left.quantity) > 0) {
        kept.add(id);
        this.upsertRows(key, [left]);
      } else await this.request((s) => this.sb.from(table).delete().eq('id', id).lte('quantity', 0).abortSignal(s));
    }
    if (gone.length) await this.request((s) => this.sb.from(table).delete().in('id', gone).abortSignal(s));
    this.removeRows(key, ids.filter((id) => !kept.has(id)));
  }

  /**
   * Change the family settings without losing a family member's change: read the row as it is now,
   * apply `change`, and write only if nobody wrote in between (else read again). The local copy may
   * be stale here, since a refresh sends the queue before its own read comes back.
   */
  private async writeSettings(change: (cur: FamilySettings) => FamilySettings, extra: Record<string, unknown> = {}): Promise<void> {
    const sb = this.sb;
    const fid = this.familyId;
    for (let attempt = 0; attempt < 5; attempt++) {
      const cur = await this.request((s) => sb.from('families').select('*').eq('id', fid).abortSignal(s).retry(false).maybeSingle());
      if (!cur) return; // not visible any more (left the family): nothing to change
      const fam = normFamily(cur);
      const row = await this.request((s) =>
        sb
          .from('families')
          .update({ ...extra, settings: change(fam.settings ?? {}) })
          .eq('id', fid)
          .eq('updated_at', fam.updated_at)
          .select()
          .abortSignal(s)
          .maybeSingle(),
      );
      if (row) {
        this.family = normFamily(row);
        return;
      }
    }
    throw new SyncError('family settings keep changing; try again', 409, 'conflict');
  }

  private async send(op: QueuedOp): Promise<void> {
    const { m } = op;
    const sb = this.sb;
    const fid = this.familyId;
    switch (m.t) {
      case 'inv.add':
        return this.insertRows('inventory', m.items.map((i) => ({ ...i, note: i.note ?? null, family_id: fid })));
      case 'inv.update': {
        const rows = await this.request((s) => sb.from('inventory_items').update(m.patch).eq('id', m.id).select().abortSignal(s));
        this.upsertRows('inventory', rows ?? []);
        return;
      }
      case 'inv.bump': {
        const row = await this.request((s) => sb.rpc('bump_inventory', { p_id: m.id, p_delta: m.delta, p_op: op.id }).abortSignal(s));
        this.upsertRows('inventory', row ? [row] : []);
        return;
      }
      case 'inv.delete': {
        return this.deleteRows('inventory', 'bump_inventory', m.ids, op);
      }
      case 'shop.add':
        return this.insertRows('shopping', m.items.map((i) => ({ ...i, family_id: fid })));
      case 'shop.update': {
        const rows = await this.request((s) => sb.from('shopping_items').update(m.patch).eq('id', m.id).select().abortSignal(s));
        this.upsertRows('shopping', rows ?? []);
        return;
      }
      case 'shop.bump': {
        const row = await this.request((s) => sb.rpc('bump_shopping', { p_id: m.id, p_delta: m.delta, p_op: op.id }).abortSignal(s));
        this.upsertRows('shopping', row ? [row] : []);
        return;
      }
      case 'shop.delete': {
        return this.deleteRows('shopping', 'bump_shopping', m.ids, op);
      }
      case 'intake': {
        const res = (await this.request((s) => sb.rpc('intake_items', { p_family: fid, p_ops: m.ops, p_op: op.id }).abortSignal(s))) as {
          inventory?: any[];
          deleted_shopping?: string[];
        } | null;
        this.upsertRows('inventory', res?.inventory ?? []);
        // ops whose shopping row was already gone were skipped by the server: drop them locally too
        this.removeRows('shopping', m.ops.map((o) => o.shopping_id).filter((x): x is string => !!x));
        return;
      }
      case 'cook': {
        const rows = (await this.request((s) =>
          sb
            .rpc('cook_recipe', {
              p_family: fid,
              p_recipe_id: m.recipe_id,
              p_title: m.title,
              p_servings: m.servings,
              p_deductions: m.deductions,
              // the history entry is stored under this id, so the one shown on screen is the one the server keeps
              p_op: m.log_id ?? op.id,
            })
            .abortSignal(s),
        )) as { inventory?: any[]; log?: any; duplicate?: boolean } | any[] | null;
        // 0002 returned the rows only; 0003 returns {inventory, log}
        this.upsertRows('inventory', Array.isArray(rows) ? rows : (rows?.inventory ?? []));
        if (rows && !Array.isArray(rows) && rows.log) this.upsertRows('cooked', [rows.log]);
        // our own, sent again because the answer got lost, is no news
        if (rows && !Array.isArray(rows) && rows.duplicate && rows.log?.cooked_by && rows.log.cooked_by !== this.userId) {
          if (m.log_id) this.cookedByOthers.add(m.log_id);
          this.opts.onCookedAlready?.(m);
        }
        return;
      }
      case 'plan.add':
        return this.insertRows('plans', m.items.map((p) => ({ ...p, note: p.note ?? null, family_id: fid })));
      case 'plan.update': {
        const rows = await this.request((s) => sb.from('meal_plans').update(m.patch).eq('id', m.id).select().abortSignal(s));
        this.upsertRows('plans', rows ?? []);
        return;
      }
      case 'plan.share': {
        const rows = await this.request((s) => sb.rpc('set_plan_share', { p_plan: m.id, p_who: m.who, p_pct: m.pct }).abortSignal(s));
        this.upsertRows('plans', (rows ?? []) as any[]);
        return;
      }
      case 'plan.delete': {
        await this.request((s) => sb.from('meal_plans').delete().in('id', m.ids).abortSignal(s));
        this.removeRows('plans', m.ids);
        return;
      }
      case 'feedback.send':
        await this.request((s) =>
          sb
            .rpc('send_feedback', { p_id: m.id, p_kind: m.kind, p_body: m.body, p_context: m.context, ...(m.images?.length ? { p_images: m.images } : {}) })
            .abortSignal(s),
        );
        return;
      case 'cook.unlog': {
        await this.request((s) => sb.from('cook_log').delete().eq('id', m.log_id).abortSignal(s));
        this.removeRows('cooked', [m.log_id]);
        return;
      }
      case 'recipe.save': {
        const r = m.recipe;
        const rows = await this.request((s) =>
          sb
            .from('recipes')
            .upsert({ id: r.id, family_id: fid, title: r.title, servings: r.servings, minutes: r.minutes, tags: r.tags, ingredients: r.ingredients, steps: r.steps, note: r.note ?? null })
            .select()
            .abortSignal(s),
        );
        this.upsertRows('recipes', rows ?? []);
        return;
      }
      case 'recipe.delete': {
        await this.request((s) => sb.from('recipes').delete().eq('id', m.id).abortSignal(s));
        this.removeRows('recipes', [m.id]);
        return;
      }
      case 'family.update': {
        const extra = m.name !== undefined ? { name: m.name } : {};
        if (!m.settings) {
          const row = await this.request((s) => sb.from('families').update(extra).eq('id', fid).select().abortSignal(s).maybeSingle());
          if (row) this.family = normFamily(row);
          return;
        }
        // a queued change only touches its own keys
        return this.writeSettings((cur) => ({ ...cur, ...m.settings }), extra);
      }
      case 'recipe.hide':
        return this.writeSettings((cur) => ({ ...cur, hiddenRecipes: withHidden(cur.hiddenRecipes, m.id, m.hidden) }));
      case 'name.set':
        return this.writeSettings((cur) => ({ ...cur, nicknames: withNickname(cur.nicknames, m.key, m.name) }));
      case 'kind.set':
        return this.writeSettings((cur) => ({ ...cur, dishKinds: withDishKind(cur.dishKinds, m.id, m.kinds) }));
      case 'pot.change':
        // what this phone sent was not taken, somebody else's was: it must not be written down either
        if (m.first && this.cookedByOthers.has(m.log_id)) return;
        return this.writeSettings((cur) => ({ ...cur, pots: withPotChange(cur.pots, m) }));
      case 'pot.forget':
        return this.writeSettings((cur) => ({ ...cur, pots: withoutPot(cur.pots, m.log_id) }));
      case 'people.set':
        return this.writeSettings((cur) => ({ ...cur, dayPeople: withDayPeople(cur.dayPeople, m.day, m.n) }));
      case 'avoid.set':
        return this.writeSettings((cur) => ({ ...cur, avoid: withAvoid(cur.avoid, m.name, m.on) }));
      case 'mine.set':
        return this.writeSettings((cur) => ({ ...cur, personal: withPersonal(cur.personal, m.user, m.settings) }));
      case 'alias.set':
        return this.writeSettings((cur) => ({ ...cur, aliases: withAlias(cur.aliases, m.key, m.name, m.on) }));
      case 'nutrients.set':
        return this.writeSettings((cur) => ({ ...cur, nutrients: withNutrients(cur.nutrients, m.key, m.values) }));
      case 'cat.set':
        return this.writeSettings((cur) => ({ ...cur, categories: withCategory(cur.categories, m.key, m.cat) }));
    }
  }
}
