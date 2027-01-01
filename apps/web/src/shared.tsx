import { adminProblemsOpen, adminWaiting, mySubmissions, publishedRecipes, report, shareNews, toldShared, type ShareNews, type SharedRecipe, type Submission } from '@cooktell/core';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { safeStorage, sharedKey } from './config';

/** What people offered for Explore, as far as it concerns whoever is signed in. */
export interface Shared {
  sb: SupabaseClient | null;
  /** the last list this device got, so that Explore looks the same without a connection */
  published: SharedRecipe[];
  /** what the user offered; null while that is not known, or in the demo */
  mine: Submission[] | null;
  /** how much waits for an admin; null for everybody else */
  waiting: number | null;
  /** kinds of errors nobody has dealt with yet; null for everybody who is not an admin */
  problems: number | null;
  /** what became of it that the user has not seen yet */
  news: ShareNews[];
  /** the user has seen it */
  heard(): void;
  refresh(): Promise<void>;
}

const NONE: Shared = { sb: null, published: [], mine: null, waiting: null, problems: null, news: [], heard: () => undefined, refresh: async () => undefined };
const Ctx = createContext<Shared>(NONE);
export const SharedProvider = Ctx.Provider;
export const useShared = () => useContext(Ctx);

const STALE_MS = 10 * 60_000;

function cached(key: string): SharedRecipe[] {
  try {
    const list = JSON.parse(safeStorage.getItem(key) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch (e) {
    report('shared.read', e);
    return [];
  }
}

/** Asked for when the app opens and when it comes back after a while; none of it is urgent enough for more. */
export function useSharedState(sb: SupabaseClient | null, userId: string | null): Shared {
  const key = sharedKey(userId ?? '');
  const [published, setPublished] = useState(() => (sb ? cached(key) : []));
  const [mine, setMine] = useState<Submission[] | null>(null);
  const [waiting, setWaiting] = useState<number | null>(null);
  const [problems, setProblems] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    if (!sb) return;
    // each on its own: without a connection, what is known stays
    await Promise.all([
      publishedRecipes(sb).then((list) => {
        setPublished(list);
        safeStorage.setItem(key, JSON.stringify(list));
      }),
      mySubmissions(sb).then(setMine),
      adminWaiting(sb).then(async (n) => {
        setWaiting(n);
        if (n != null) setProblems(await adminProblemsOpen(sb)); // an admin
      }),
    ].map((p) => p.catch((e) => report('shared.load', e))));
  }, [sb, key]);

  useEffect(() => {
    if (!sb) return;
    let last = Date.now();
    void refresh();
    const on = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < STALE_MS) return;
      last = Date.now();
      void refresh();
    };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [sb, refresh]);

  const news = useMemo(() => shareNews(mine ?? []), [mine]);
  const heard = useCallback(() => {
    if (!sb || !news.length) return;
    const ids = new Set(news.map((n) => n.sub.id));
    setMine((list) => list && list.map((x) => (ids.has(x.id) ? { ...x, told: true, told_families: x.families } : x)));
    void toldShared(sb, news).catch((e) => report('shared.told', e)); // it is told once more another time
  }, [sb, news]);

  return useMemo(() => ({ sb, published, mine, waiting, problems, news, heard, refresh }), [sb, published, mine, waiting, problems, news, heard, refresh]);
}
