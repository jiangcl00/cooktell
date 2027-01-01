import { dateLine, expiryState, familyLabel, hasToured, report, setAliases, setCategories, setNicknames, settingsOf, type FamilyRepo, type FamilyState, type MessageKey } from '@cooktell/core';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Boundary } from './crash';
import { useI18n } from './i18n';
import { InstallBanner } from './install';
import { startNews, useUnseen } from './news';
import { CookPage } from './pages/CookPage';
import { FamilyPage, type Account } from './pages/FamilyPage';
import { FeedbackSheet } from './pages/FeedbackSheet';
import { InventoryPage } from './pages/InventoryPage';
import { outlookOf, PlanPage } from './pages/PlanPage';
import { ShareNewsBanner } from './pages/ShareSheet';
import { ShoppingPage } from './pages/ShoppingPage';
import { clearWelcome, isBlank, markWelcome, pendingWelcome, Welcome } from './pages/Welcome';
import { RepoProvider, useFamilyState, useToday } from './store';
import { SharedProvider, useSharedState } from './shared';
import { startTips, stopTips, Tips } from './tips';
import { Icon, layerOpen, useFeedback, setHash } from './ui';

const TABS = ['cook', 'plan', 'inventory', 'shopping', 'family'] as const;
type Tab = (typeof TABS)[number];
const ICONS: Record<Tab, string> = { cook: 'pot', plan: 'calendar', inventory: 'box', shopping: 'cart', family: 'users' };
const WARN_BADGE: ReadonlySet<Tab> = new Set(['inventory', 'plan']);
const TITLES: Record<Tab, MessageKey> = {
  cook: 'cook.title',
  plan: 'plan.title',
  inventory: 'tab.inventory',
  shopping: 'shop.title',
  family: 'tab.family',
};

function readTab(): Tab {
  const h = location.hash.replace(/^#\/?/, '');
  return (TABS as readonly string[]).includes(h) ? (h as Tab) : 'cook';
}

function ConnectionPill({ s }: { s: FamilyState }) {
  const { t } = useI18n();
  const { toast } = useFeedback();
  const offline = s.connection === 'offline';
  const label =
    s.connection === 'local' || s.pending === 0
      ? t(`conn.${s.connection}`)
      : offline
        ? t('conn.queued', { n: s.pending })
        : t('conn.saving');
  const hint = offline ? (s.pending > 0 ? t('conn.queuedHint', { n: s.pending }) : t('conn.offlineHint')) : label;
  return (
    <button type="button" className={`conn ${s.connection}`} title={hint} onClick={() => offline && toast(hint)}>
      <span className="conn-dot" aria-hidden="true" />
      {label}
    </button>
  );
}

/** For people who have not had the welcome and have a filled kitchen already, so it must not get in their way. */
function GuideBanner({ onStart, onClose }: { onStart(): void; onClose(): void }) {
  const { t } = useI18n();
  return (
    <section className="install-banner" aria-label={t('guide.title')}>
      <Icon name="sparkle" size={22} />
      <div>
        <strong>{t('guide.title')}</strong>
        <small>{t('guide.text')}</small>
        <button className="btn tiny soft" onClick={onStart}>
          {t('guide.go')}
        </button>
      </div>
      <button className="icon-btn" aria-label={t('guide.close')} onClick={onClose}>
        <Icon name="x" size={18} />
      </button>
    </section>
  );
}

export function Splash({ children }: { children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="splash">
      <img src="./favicon.svg" alt="" width={56} height={56} />
      <p className="muted">{children ?? t('common.loading')}</p>
    </div>
  );
}

export function Shell({ repo, account }: { repo: FamilyRepo; account: Account }) {
  const s = useFamilyState(repo);
  const shared = useSharedState(account.mode === 'cloud' ? account.sb : null, account.mode === 'cloud' ? account.userId : null);
  // before the pages render, so every name on them is already the family's own
  setNicknames(settingsOf(s.family).nicknames);
  setAliases(settingsOf(s.family).aliases);
  setCategories(settingsOf(s.family).categories);
  const { t, lang } = useI18n();
  const { toast } = useFeedback();
  const say = useRef({ t, toast });
  say.current = { t, toast };
  const today = useToday();
  const [tab, setTabState] = useState<Tab>(readTab);
  const [writing, setWriting] = useState(false);
  const [welcome, setWelcome] = useState(pendingWelcome);
  const welcoming = !!welcome && welcome.id === s.family?.id;
  // The device that made the family knows a welcome is due. Any other one (signed up inside WeChat, opened in Safari;
  // the home screen of an iPhone) goes by the account: a family of theirs with nothing in it, and no word of a welcome in any of their families.
  const newHere = account.mode === 'cloud' && !!s.userId && !hasToured([s.family, ...account.families], s.userId);
  const [looked, setLooked] = useState(false);
  if (s.ready && s.family && !looked) {
    setLooked(true);
    if (newHere && !welcoming && isBlank(s)) {
      markWelcome(s.family.id, 'create');
      setWelcome({ id: s.family.id, kind: 'create' });
    }
  }
  const toured = () => void (account.mode === 'cloud' && s.userId && repo.mutate({ t: 'mine.set', user: s.userId, settings: { toured: true } }).catch((e) => report('toured', e)));
  const unseen = useUnseen();
  const isNew = s.ready && (welcoming || account.mode === 'local');
  useEffect(() => {
    if (isNew) startNews();
  }, [isNew]);
  const welcomingRef = useRef(welcoming);
  welcomingRef.current = welcoming;

  useEffect(() => {
    const on = () => setTabState(readTab());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const setTab = (next: Tab) => {
    setTabState(next);
    setHash(`#/${next}`);
    window.scrollTo({ top: 0 });
  };

  useEffect(() => {
    if (account.mode !== 'cloud' || s.error !== 'family-not-found') return;
    // otherwise the family would just vanish from the screen of someone who was removed
    if (s.family) say.current.toast(say.current.t(s.lost ? 'fam.goneLost' : 'fam.gone', { name: familyLabel(s.family, s.userId), n: s.lost ?? 0 }), { life: 9000 });
    account.afterLeave();
  }, [s.error, s.family, s.lost, account]);

  // keyboard: 1–5 switch pages, / jumps to the page's search or add field
  const setTabRef = useRef(setTab);
  setTabRef.current = setTab;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || layerOpen() || welcomingRef.current) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= TABS.length) {
        e.preventDefault();
        setTabRef.current(TABS[n - 1]);
      } else if (e.key === '/') {
        const field = document.querySelector<HTMLInputElement>('main .search input, main .addbar input');
        if (field) {
          e.preventDefault();
          field.focus();
          field.select();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!s.ready) {
    return (
      <Splash>
        {!s.error && s.connection === 'offline' ? (
          t('conn.offlineNoData')
        ) : s.error ? (
          <>
            {t('common.error', { msg: s.error })}
            <br />
            <button className="btn ghost" onClick={() => void repo.refresh()}>
              {t('common.retry')}
            </button>
          </>
        ) : undefined}
      </Splash>
    );
  }

  if (welcoming) {
    return (
      <RepoProvider repo={repo}>
        <Welcome
          kind={welcome.kind}
          invite={account.mode === 'cloud'}
          onDone={(to, skipped) => {
            clearWelcome();
            toured();
            if (skipped) stopTips();
            else startTips();
            setWelcome(null);
            setTab(to);
          }}
        />
      </RepoProvider>
    );
  }

  const otherFamilies = account.mode === 'cloud' ? account.families.filter((f) => f.id !== s.family?.id) : [];
  const others = account.mode === 'cloud' && otherFamilies.length > 0 ? { sb: account.sb, families: otherFamilies } : undefined;
  const toBuy = s.shopping.filter((i) => !i.checked).length;
  const expiring = s.inventory.filter((i) => i.quantity > 0 && ['expired', 'today', 'soon'].includes(expiryState(i, today, 2).state)).length;
  const planMissing = outlookOf(s, today).meals.filter((m) => m.status === 'missing').length;
  const badges: Partial<Record<Tab, number>> = { shopping: toBuy, inventory: expiring, plan: planMissing, family: (shared.waiting ?? 0) + (shared.problems ?? 0) };

  return (
    <RepoProvider repo={repo}>
      <SharedProvider value={shared}>
        <div className="app">
          <header className="topbar">
            <div className="brand-text">
              <span className="family-name">
                {dateLine(lang, today)}
                {s.family && ` · ${familyLabel(s.family, s.userId)}`}
              </span>
              <h1 className="page-title">{t(TITLES[tab])}</h1>
            </div>
            <ConnectionPill s={s} />
            {/* the local demo has nowhere to send feedback; in development it is shown there to work on it */}
            {(account.mode === 'cloud' || import.meta.env.DEV) && (
              <button className="topbar-fb" onClick={() => setWriting(true)} aria-label={t('fb.title')} title={t('fb.title')}>
                <Icon name="message" size={17} />
                <span>{t('fb.button')}</span>
              </button>
            )}
          </header>
          {writing && <FeedbackSheet sb={account.mode === 'cloud' ? account.sb : null} page={tab} onClose={() => setWriting(false)} />}
          <main>
            <Boundary key={tab} place={`page.${tab}`} page>
            {newHere && tab !== 'family' && <GuideBanner onStart={() => s.family && setWelcome({ id: s.family.id, kind: 'create' })} onClose={toured} />}
            {!newHere && tab === 'cook' && s.inventory.length > 0 && <InstallBanner account={account.mode === 'cloud'} />}
            {tab === 'cook' && <ShareNewsBanner />}
            {tab === 'cook' && <CookPage goPantry={() => setTab('inventory')} others={others} />}
            {tab === 'plan' && <PlanPage goShopping={() => setTab('shopping')} />}
            {tab === 'inventory' && <InventoryPage />}
            {tab === 'shopping' && <ShoppingPage goCook={() => setTab('cook')} />}
            {tab === 'family' && <FamilyPage account={account} replayWelcome={() => s.family && setWelcome({ id: s.family.id, kind: 'create' })} />}
            </Boundary>
          </main>
          <nav className="tabbar" aria-label="main" style={{ ['--n' as string]: TABS.length, ['--i' as string]: TABS.indexOf(tab) }}>
            <span className="tab-indicator" aria-hidden="true" />
            {TABS.map((k) => (
              <button
                key={k}
                className={k === tab ? 'on' : ''}
                onClick={() => setTab(k)}
                aria-current={k === tab ? 'page' : undefined}
                aria-keyshortcuts={String(TABS.indexOf(k) + 1)}
                title={`${t(`tab.${k}`)} (${TABS.indexOf(k) + 1})`}
              >
                <span className="tab-icon">
                  <Icon name={ICONS[k]} size={24} />
                  {!!badges[k] && <span className={`tab-badge ${WARN_BADGE.has(k) ? 'warn' : ''}`}>{badges[k]}</span>}
                  {k === 'family' && !badges.family && unseen > 0 && <span className="tab-badge tab-dot" aria-hidden="true" />}
                </span>
                <span>{t(`tab.${k}`)}</span>
              </button>
            ))}
          </nav>
          <Tips key={tab} page={tab} />
        </div>
      </SharedProvider>
    </RepoProvider>
  );
}
