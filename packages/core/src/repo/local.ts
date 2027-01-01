import { addDays, todayStr } from '../dates';
import { report } from '../report';
import type { FamilyData, InventoryItem, PlanItem, ShoppingItem } from '../types';
import { applyMutation, type Mutation } from './mutations';
import { emptyData, Emitter, uuid, type FamilyRepo, type FamilyState, type KV } from './repo';

export interface LocalRepoOptions {
  storage: KV;
  key?: string;
  /** BroadcastChannel name; other tabs/windows of the same browser see changes instantly */
  channel?: string;
  userId?: string;
  seed?: () => FamilyData;
}

/**
 * Device-local family data (demo mode / no server configured).
 * Changes are mirrored to other tabs through BroadcastChannel so the "instant sync" UX can be tried without a backend.
 */
export class LocalFamilyRepo implements FamilyRepo {
  readonly mode = 'local' as const;
  private data: FamilyData;
  private state!: FamilyState;
  private emitter = new Emitter();
  private bc: BroadcastChannel | null = null;
  private readonly key: string;
  private readonly userId: string;

  constructor(private opts: LocalRepoOptions) {
    this.key = opts.key ?? 'cooktell.local.v1';
    this.userId = opts.userId ?? 'local-user';
    const saved = this.load();
    this.data = saved ?? (opts.seed ? opts.seed() : demoSeed(this.userId));
    // only what is new: writing back what was read could undo a change another tab is just making
    if (!saved) this.save();
    this.recompute();
    if (typeof BroadcastChannel !== 'undefined') {
      this.bc = new BroadcastChannel(opts.channel ?? 'cooktell-local');
      // the message can be here before the storage is, so it brings the data along
      this.bc.onmessage = (e: MessageEvent<{ data?: FamilyData } | null>) => (e.data?.data ? this.take({ ...emptyData(), ...e.data.data }) : this.reloadFromStorage());
    }
    // and for a message that came while this tab was still opening
    globalThis.addEventListener?.('storage', this.onStorage);
  }

  private onStorage = (e: Event) => {
    if ((e as StorageEvent).key === this.key) this.reloadFromStorage();
  };

  private load(): FamilyData | null {
    try {
      const raw = this.opts.storage.getItem(this.key);
      // data saved by older versions lacks the newer lists
      return raw ? { ...emptyData(), ...(JSON.parse(raw) as Partial<FamilyData>) } : null;
    } catch (e) {
      report('demo.read', e);
      return null;
    }
  }

  private save() {
    try {
      this.opts.storage.setItem(this.key, JSON.stringify(this.data));
    } catch (e) {
      report('demo.write', e);
      /* storage full or blocked: keep in memory */
    }
  }

  private reloadFromStorage() {
    const d = this.load();
    if (d) this.take(d);
  }

  private take(d: FamilyData) {
    this.data = d;
    this.recompute();
    this.emitter.emit();
  }

  private recompute() {
    this.state = { ...this.data, ready: true, error: null, connection: 'local', userId: this.userId, pending: 0 };
  }

  getState(): FamilyState {
    return this.state;
  }

  subscribe(fn: () => void): () => void {
    return this.emitter.on(fn);
  }

  async mutate(m: Mutation): Promise<void> {
    const familyId = this.data.family?.id ?? 'local';
    this.data = applyMutation(this.data, m, { now: new Date().toISOString(), userId: this.userId, familyId });
    this.save();
    this.recompute();
    this.emitter.emit();
    this.bc?.postMessage({ t: 'changed', data: this.data });
  }

  async refresh(): Promise<void> {
    this.reloadFromStorage();
  }

  /** Wipe and re-seed demo data. */
  reset(): void {
    this.data = this.opts.seed ? this.opts.seed() : demoSeed(this.userId);
    this.save();
    this.recompute();
    this.emitter.emit();
    this.bc?.postMessage({ t: 'changed', data: this.data });
  }

  dispose(): void {
    globalThis.removeEventListener?.('storage', this.onStorage);
    this.bc?.close();
    this.bc = null;
  }
}

/** Sample kitchen for demo mode. */
export function demoSeed(userId: string, today = todayStr()): FamilyData {
  const now = new Date().toISOString();
  const fid = 'local';
  const inv = (name: string, key: string, quantity: number, unit: string, location: InventoryItem['location'], days: number | null): InventoryItem => ({
    id: uuid(), family_id: fid, name, ingredient_key: key, quantity, unit, location,
    expires_on: days == null ? null : addDays(today, days), note: null, created_at: now, updated_at: now, updated_by: userId,
  });
  const shop = (name: string, key: string, quantity: number | null, unit: string | null, source: string | null): ShoppingItem => ({
    id: uuid(), family_id: fid, name, ingredient_key: key, quantity, unit, checked: false, checked_by: null, source,
    created_at: now, updated_at: now, updated_by: userId,
  });
  const plan = (inDays: number, recipe_id: string, servings: number): PlanItem => ({
    id: uuid(), family_id: fid, day: addDays(today, inDays), recipe_id, servings, done: false, note: null,
    created_at: now, updated_at: now, updated_by: userId,
  });
  return {
    family: { id: fid, name: '我家', invite_code: 'DEMO00', settings: { assumeStaples: true, assumeAromatics: false }, created_at: now, updated_at: now },
    members: [{ family_id: fid, user_id: userId, display_name: '我', role: 'owner', joined_at: now }],
    inventory: [
      inv('鸡蛋', 'egg', 8, 'pcs', 'fridge', 18),
      inv('番茄', 'tomato', 3, 'pcs', 'fridge', 2),
      inv('土豆', 'potato', 3, 'pcs', 'pantry', 20),
      inv('青椒', 'green_pepper', 2, 'pcs', 'fridge', 4),
      inv('猪肉', 'pork', 300, 'g', 'fridge', 1),
      inv('豆腐', 'tofu', 1, 'box', 'fridge', 1),
      inv('西兰花', 'broccoli', 1, 'head', 'fridge', 3),
      inv('葱', 'scallion', 5, 'stalk', 'fridge', 6),
      inv('蒜', 'garlic', 10, 'clove', 'pantry', 40),
      inv('姜', 'ginger', 1, 'piece', 'fridge', 20),
      inv('大米', 'rice', 5, 'kg', 'pantry', null),
      inv('面条', 'noodles', 500, 'g', 'pantry', null),
      inv('鸡翅', 'chicken_wing', 10, 'pcs', 'freezer', 60),
      inv('豆瓣酱', 'doubanjiang', 1, 'bottle', 'pantry', null),
      inv('蚝油', 'oyster_sauce', 1, 'bottle', 'pantry', null),
    ],
    shopping: [shop('牛奶', 'milk', 1, 'bottle', null), shop('可乐', 'cola', 1, 'can', '可乐鸡翅')],
    recipes: [],
    plans: [plan(0, 'builtin:tomato-egg', 2), plan(1, 'builtin:mapo-tofu', 2), plan(2, 'builtin:cola-wings', 3)],
    cooked: [],
  };
}
