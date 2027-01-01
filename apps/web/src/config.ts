import { QUEUE_PREFIX, report, REPORT_CALL, reportOnce, SNAPSHOT_PREFIX } from '@cooktell/core';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

let client: SupabaseClient | null = null;

/** The server answered, but not with what was asked for. */
class ServerError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = 'ServerError';
  }
}

/** https://…/rest/v1/rpc/cook_recipe?… → server.rpc.cook_recipe */
const placeOf = (address: string) => `server.${new URL(address).pathname.replace(/^\/rest\/v1\//, '').replace(/^\/auth\/v1\//, 'auth/').replace(/\//g, '.')}`;

/** fetch for everything the app asks the server: whoever asked may cope with a failure quietly, it is noted down anyway. */
const watchedFetch: typeof fetch = async (input, init) => {
  const address = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const place = placeOf(address);
  const quiet = place.endsWith(`.${REPORT_CALL}`);
  let res: Response;
  try {
    res = await fetch(input, init);
  } catch (e) {
    if (!quiet) report(place, e);
    throw e;
  }
  // signing out of a session that is over already is no failure
  if (!res.ok && !quiet && !(place === 'server.auth.logout' && res.status < 500)) {
    void res
      .clone()
      .text()
      .then((body) => {
        let said: { message?: string; msg?: string; error_description?: string; code?: unknown; error_code?: string } = {};
        try {
          said = JSON.parse(body) ?? {};
        } catch {
          /* an error page of something in between */
        }
        report(place, new ServerError(said.message ?? said.msg ?? said.error_description ?? `HTTP ${res.status}`, res.status, String(said.error_code ?? said.code ?? '')));
      })
      .catch((e) => report(place, e));
  }
  return res;
};

/** The Supabase client, or null when the build has no backend configured (→ local demo mode). */
export function getSupabase(): SupabaseClient | null {
  if (!url || !key) return null;
  if (!client) {
    client = createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'cooktell.auth' },
      realtime: { params: { eventsPerSecond: 20 } },
      global: { fetch: watchedFetch },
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
    } catch (e) {
      reportOnce('storage.read', e);
      return null;
    }
  },
  setItem(k: string, v: string): void {
    try {
      window.localStorage.setItem(k, v);
    } catch (e) {
      reportOnce(`storage.write.${k.split(/[.:]/)[1] ?? ''}`, e);
    }
  },
  removeItem(k: string): void {
    try {
      window.localStorage.removeItem(k);
    } catch (e) {
      reportOnce('storage.remove', e);
    }
  },
};

const OPEN_FAMILY = 'cooktell.family';

/** The family open here until the app is closed; a reload keeps it. */
export const openFamily = {
  now(): string | null {
    try {
      return window.sessionStorage.getItem(OPEN_FAMILY);
    } catch (e) {
      reportOnce('storage.session', e);
      return null;
    }
  },
  set(id: string): void {
    try {
      window.sessionStorage.setItem(OPEN_FAMILY, id);
    } catch (e) {
      reportOnce('storage.session', e);
    }
  },
  forget(): void {
    try {
      window.sessionStorage.removeItem(OPEN_FAMILY);
    } catch (e) {
      reportOnce('storage.session', e);
    }
  },
};

export const familiesKey = (userId: string) => `cooktell.families.${userId}`;
/** what people published for Explore, as this user last got it */
export const sharedKey = (userId: string) => `cooktell.shared.${userId}`;

const HINTS_OFF = 'cooktell.shareHint';
/** Stop suggesting to share after this many "no thanks", whatever the dish. */
const HINTS_MAX = 3;

/** Suggestions to share a dish that were turned down on this device: recipe ids, or 'explore'. */
export const shareHints = {
  off(): string[] {
    return (safeStorage.getItem(HINTS_OFF) ?? '').split(',').filter(Boolean);
  },
  wanted(what: string): boolean {
    const off = this.off();
    return off.length < HINTS_MAX && !off.includes(what);
  },
  decline(what: string): void {
    safeStorage.setItem(HINTS_OFF, [...new Set([...this.off(), what])].join(','));
  },
};

/**
 * Forget what this device cached for a user (signing out): family list and offline copies. Queued changes are kept,
 * unless the account itself is gone (`all`).
 */
export function clearUserCache(userId: string, all = false): void {
  try {
    const ls = window.localStorage;
    const drop: string[] = [];
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (k && (k === familiesKey(userId) || k === sharedKey(userId) || k.startsWith(`${SNAPSHOT_PREFIX}${userId}:`) || (all && k.startsWith(`${QUEUE_PREFIX}${userId}:`)))) drop.push(k);
    }
    for (const k of drop) ls.removeItem(k);
  } catch (e) {
    reportOnce('storage.clear', e);
  }
}
