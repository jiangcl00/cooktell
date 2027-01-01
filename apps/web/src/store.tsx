import { report, settingsOf, todayStr, type FamilyRepo, type FamilyState, type Mutation } from '@cooktell/core';
import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { useI18n } from './i18n';
import { useFeedback } from './ui';

const RepoCtx = createContext<FamilyRepo | null>(null);

export function RepoProvider({ repo, children }: { repo: FamilyRepo; children: ReactNode }) {
  return <RepoCtx.Provider value={repo}>{children}</RepoCtx.Provider>;
}

export function useRepo(): FamilyRepo {
  const r = useContext(RepoCtx);
  if (!r) throw new Error('RepoProvider missing');
  return r;
}

export function useFamilyState(repo: FamilyRepo): FamilyState {
  const subscribe = useCallback((cb: () => void) => repo.subscribe(cb), [repo]);
  const get = useCallback(() => repo.getState(), [repo]);
  return useSyncExternalStore(subscribe, get, get);
}

export function useFamily(): FamilyState {
  return useFamilyState(useRepo());
}

export function useSettings() {
  const s = useFamily();
  return settingsOf(s.family, s.userId);
}

/** Run one or more mutations; errors become a toast. Resolves to true on success. */
export function useRun() {
  const repo = useRepo();
  const { toast } = useFeedback();
  const { t } = useI18n();
  return useCallback(
    async (...ms: Array<Mutation | null | undefined | false>): Promise<boolean> => {
      let doing = '';
      try {
        for (const m of ms) {
          if (!m) continue;
          doing = m.t;
          await repo.mutate(m);
        }
        return true;
      } catch (e) {
        report(`change.${doing}`, e);
        toast(t('common.error', { msg: e instanceof Error ? e.message : String(e) }), { tone: 'error' });
        return false;
      }
    },
    [repo, toast, t],
  );
}

/** Show `text` with an Undo button that runs `restore`. */
export function useUndo() {
  const run = useRun();
  const { toast } = useFeedback();
  const { t } = useI18n();
  return useCallback(
    (text: string, restore: Mutation[]) => {
      if (restore.length === 0) return toast(text);
      toast(text, { action: { label: t('common.undo'), run: () => void run(...restore) } });
    },
    [run, toast, t],
  );
}

/** userId → display name ("我" for yourself). */
export function useWho() {
  const s = useFamily();
  const { t } = useI18n();
  return useMemo(() => {
    const names = new Map(s.members.map((m) => [m.user_id, m.display_name]));
    return (userId: string | null | undefined): string => {
      if (!userId) return '';
      if (userId === s.userId) return t('fam.me');
      return names.get(userId) || t('common.someone');
    };
  }, [s.members, s.userId, t]);
}

export function useToday(): string {
  // recomputed on every render; cheap and rolls over at midnight
  return todayStr();
}
