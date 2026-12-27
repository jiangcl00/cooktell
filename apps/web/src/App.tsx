import { listMyFamilies, LocalFamilyRepo, normFamily, SupabaseFamilyRepo, type Family } from '@cooktell/core';
import { isAuthRetryableFetchError, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { clearUserCache, familiesKey, getSupabase, safeStorage } from './config';
import { I18nProvider, useI18n } from './i18n';
import { TimerProvider } from './kitchen';
import { FamilySetup, Login } from './pages/AuthPages';
import { markWelcome, type WelcomeKind } from './pages/Welcome';
import { Shell, Splash } from './Shell';
import { startTips } from './tips';
import { FeedbackProvider, useFeedback } from './ui';
import { UpdateBar } from './update';

export function App() {
  return (
    <I18nProvider>
      <FeedbackProvider>
        <TimerProvider>
          <Root />
          <UpdateBar />
        </TimerProvider>
      </FeedbackProvider>
    </I18nProvider>
  );
}

function Root() {
  const sb = getSupabase();
  const [demo, setDemo] = useState(() => !sb || safeStorage.getItem('cooktell.mode') === 'demo');
  if (demo || !sb) {
    return (
      <LocalApp
        signIn={
          sb
            ? () => {
                safeStorage.removeItem('cooktell.mode');
                setDemo(false);
              }
            : undefined
        }
      />
    );
  }
  return (
    <CloudApp
      sb={sb}
      onTryDemo={() => {
        safeStorage.setItem('cooktell.mode', 'demo');
        startTips();
        setDemo(true);
      }}
    />
  );
}

function LocalApp({ signIn }: { signIn?: () => void }) {
  const [repo, setRepo] = useState<LocalFamilyRepo | null>(null);
  useEffect(() => {
    const r = new LocalFamilyRepo({ storage: safeStorage });
    setRepo(r);
    return () => r.dispose();
  }, []);
  if (!repo) return <Splash />;
  return <Shell repo={repo} account={{ mode: 'local', reset: () => repo.reset(), signIn }} />;
}

/** The session as last saved by supabase-js (its access token may have expired). */
function storedSession(): Session | null {
  try {
    const raw = safeStorage.getItem('cooktell.auth');
    const s = raw ? JSON.parse(raw) : null;
    return s?.user?.id ? (s as Session) : null;
  } catch {
    return null;
  }
}

function CloudApp({ sb, onTryDemo }: { sb: SupabaseClient; onTryDemo(): void }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void sb.auth.getSession().then(({ data, error }) => {
      if (!alive) return;
      // Opened without signal after the access token expired: renewing it failed for lack of network, which is not
      // a sign-out. Carry on as that user (offline copy + queue); supabase-js renews the token once online.
      if (!data.session && error && isAuthRetryableFetchError(error)) setSession(storedSession());
      else setSession(data.session);
    });
    const { data } = sb.auth.onAuthStateChange((event, s) => {
      if (event !== 'INITIAL_SESSION') setSession(s); // the initial state comes from getSession above
    });
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, [sb]);
  if (session === undefined) return <Splash />;
  if (!session) return <Login sb={sb} onTryDemo={onTryDemo} />;
  return <FamilyGate key={session.user.id} sb={sb} session={session} />;
}

function readJoinCode(): string | null {
  const m = /^#join=([A-Za-z0-9]{6})/.exec(location.hash);
  return m ? m[1].toUpperCase() : null;
}

function FamilyGate({ sb, session }: { sb: SupabaseClient; session: Session }) {
  const { t } = useI18n();
  const userId = session.user.id;
  const email = session.user.email ?? '';
  // the last known list opens the app at once (also without network); it is refreshed right after
  const [families, setFamilies] = useState<Family[] | null>(() => cachedFamilies(userId));
  const [current, setCurrent] = useState<string | null>(() => safeStorage.getItem('cooktell.family'));
  const [choosing, setChoosing] = useState(false);
  const [joinCode, setJoinCode] = useState<string | null>(readJoinCode);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setErr(null);
      const list = await listMyFamilies(sb);
      safeStorage.setItem(familiesKey(userId), JSON.stringify(list));
      setFamilies(list);
    } catch (e) {
      // offline: keep going with the cached list; the family itself opens from its offline copy
      if (!cachedFamilies(userId)) setErr((e as Error).message);
    }
  }, [sb, userId]);
  useEffect(() => void load(), [load]);

  const pick = useCallback(
    (f: Family, kind?: WelcomeKind) => {
      if (kind) markWelcome(f.id, kind);
      safeStorage.setItem('cooktell.family', f.id);
      setFamilies((prev) => (prev && !prev.some((x) => x.id === f.id) ? [...prev, f] : prev));
      setCurrent(f.id);
      setChoosing(false);
      setJoinCode(null);
      if (location.hash.startsWith('#join=')) history.replaceState(null, '', '#/cook');
      void load();
    },
    [load],
  );

  // opened an invite link for a family we already belong to → just switch to it
  useEffect(() => {
    if (!families || !joinCode) return;
    const f = families.find((x) => x.invite_code === joinCode);
    if (f) pick(f);
  }, [families, joinCode, pick]);

  if (err) {
    return (
      <Splash>
        {t('common.error', { msg: err })}
        <br />
        <button className="btn ghost" onClick={() => void load()}>
          {t('common.retry')}
        </button>
      </Splash>
    );
  }
  if (!families) return <Splash />;

  const active = families.find((f) => f.id === current) ?? (families.length === 1 ? families[0] : null);
  if (joinCode || !active || choosing) {
    return (
      <FamilySetup
        sb={sb}
        email={email}
        families={choosing || !active ? families : []}
        initialCode={joinCode ?? undefined}
        current={active}
        onBack={() => {
          setChoosing(false);
          setJoinCode(null);
          if (location.hash.startsWith('#join=')) history.replaceState(null, '', '#/cook');
        }}
        onDone={pick}
        onSignOut={() => {
          clearUserCache(userId);
          void sb.auth.signOut({ scope: 'local' });
        }}
      />
    );
  }
  return (
    <CloudFamily
      key={active.id}
      sb={sb}
      userId={userId}
      email={email}
      family={active}
      onSwitch={() => setChoosing(true)}
      onLeft={() => {
        safeStorage.removeItem('cooktell.family');
        setCurrent(null);
        setFamilies((prev) => prev?.filter((f) => f.id !== active.id) ?? null);
        void load();
      }}
    />
  );
}

function cachedFamilies(userId: string): Family[] | null {
  try {
    const raw = safeStorage.getItem(familiesKey(userId));
    const list = raw ? JSON.parse(raw) : null;
    return Array.isArray(list) && list.length ? list.map(normFamily) : null;
  } catch {
    return null;
  }
}

function CloudFamily({
  sb,
  userId,
  email,
  family,
  onSwitch,
  onLeft,
}: {
  sb: SupabaseClient;
  userId: string;
  email: string;
  family: Family;
  onSwitch(): void;
  onLeft(): void;
}) {
  const [repo, setRepo] = useState<SupabaseFamilyRepo | null>(null);
  const { toast } = useFeedback();
  const { t } = useI18n();
  const say = useRef({ toast, t });
  say.current = { toast, t };
  useEffect(() => {
    const r = new SupabaseFamilyRepo(sb, family.id, userId, {
      // the offline queue and the last synced copy live in localStorage
      storage: safeStorage,
      onRejected: (_m, msg) => say.current.toast(say.current.t('sync.rejected', { msg }), { tone: 'error' }),
    });
    setRepo(r);
    // phones suspend background tabs: catch up (and send the queue) whenever the app or the network comes back
    const wake = () => {
      if (document.visibilityState === 'visible') void r.refresh();
      else r.saveLocalCopy();
    };
    const leave = () => r.saveLocalCopy();
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    window.addEventListener('offline', wake);
    return () => {
      r.dispose();
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      window.removeEventListener('offline', wake);
    };
  }, [sb, family.id, userId]);
  if (!repo) return <Splash />;
  const signOut = () => {
    // remove this user's offline copies from the device; unsent changes stay queued for the next sign-in
    repo.forgetLocalCopy();
    clearUserCache(userId);
    void sb.auth.signOut({ scope: 'local' });
  };
  return <Shell repo={repo} account={{ mode: 'cloud', sb, email, userId, switchFamily: onSwitch, signOut, afterLeave: onLeft }} />;
}
