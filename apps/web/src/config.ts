import { SNAPSHOT_PREFIX } from '@cooktell/core';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

let client: SupabaseClient | null = null;

/** The Supabase client, or null when the build has no backend configured (→ local demo mode). */
export function getSupabase(): SupabaseClient | null {
  if (!url || !key) return null;
  if (!client) {
    client = createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'cooktell.auth' },
      realtime: { params: { eventsPerSecond: 20 } },
    });
  }
  return client;
}

export const APP_VERSION = '0.1.0';

/** localStorage that never throws (private mode, blocked storage, …). */
export const safeStorage = {
  getItem(k: string): string | null {
    try {
      return window.localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem(k: string, v: string): void {
    try {
      window.localStorage.setItem(k, v);
    } catch {
      /* ignore */
    }
  },
  removeItem(k: string): void {
    try {
      window.localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};

const OPEN_FAMILY = 'cooktell.family';

/** The family open here: `now` until the app is closed (a reload keeps it), `last` for good on this device. */
export const openFamily = {
  now(): string | null {
    try {
      return window.sessionStorage.getItem(OPEN_FAMILY);
    } catch {
      return null;
    }
  },
  last: (): string | null => safeStorage.getItem(OPEN_FAMILY),
  set(id: string): void {
    safeStorage.setItem(OPEN_FAMILY, id);
    try {
      window.sessionStorage.setItem(OPEN_FAMILY, id);
    } catch {
      /* ignore */
    }
  },
  forget(): void {
    safeStorage.removeItem(OPEN_FAMILY);
    try {
      window.sessionStorage.removeItem(OPEN_FAMILY);
    } catch {
      /* ignore */
    }
  },
};

export const familiesKey = (userId: string) => `cooktell.families.${userId}`;

/** Forget what this device cached for a user (signing out): family list and offline copies. Queued changes are kept. */
export function clearUserCache(userId: string): void {
  try {
    const ls = window.localStorage;
    const drop: string[] = [];
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (k && (k === familiesKey(userId) || k.startsWith(`${SNAPSHOT_PREFIX}${userId}:`))) drop.push(k);
    }
    for (const k of drop) ls.removeItem(k);
  } catch {
    /* storage blocked */
  }
}
