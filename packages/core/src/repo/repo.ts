import type { FamilyData } from '../types';
import type { Mutation } from './mutations';

export type Connection = 'connecting' | 'live' | 'offline' | 'local';

/** Synchronous key-value storage (localStorage on the web; MMKV or similar on mobile). */
export interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface FamilyState extends FamilyData {
  ready: boolean;
  error: string | null;
  connection: Connection;
  userId: string | null;
  /** changes made on this device that the server has not confirmed yet (queued while offline, or in flight) */
  pending: number;
  /** removed from the family with so many changes still waiting: they are lost */
  lost?: number;
}

/**
 * The single data interface the UI talks to. Implemented by
 *  - LocalFamilyRepo: this device only (demo / offline), syncs across tabs
 *  - SupabaseFamilyRepo: cloud, realtime sync across every member's devices
 * A React Native client can reuse both unchanged.
 */
export interface FamilyRepo {
  readonly mode: 'local' | 'cloud';
  getState(): FamilyState;
  subscribe(listener: () => void): () => void;
  mutate(m: Mutation): Promise<void>;
  refresh(): Promise<void>;
  dispose(): void;
}

export type Listener = () => void;

export class Emitter {
  private listeners = new Set<Listener>();
  on(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit(): void {
    for (const fn of [...this.listeners]) fn();
  }
}

export function emptyData(): FamilyData {
  return { family: null, members: [], inventory: [], shopping: [], recipes: [], plans: [], cooked: [] };
}

export function uuid(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  const b = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
