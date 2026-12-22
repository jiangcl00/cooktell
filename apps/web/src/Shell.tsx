import { expiryState, type FamilyRepo, type FamilyState } from '@cooktell/core';
import { useEffect, useState, type ReactNode } from 'react';
import { useI18n } from './i18n';
import { CookPage } from './pages/CookPage';
import { FamilyPage, type Account } from './pages/FamilyPage';
import { InventoryPage } from './pages/InventoryPage';
import { ShoppingPage } from './pages/ShoppingPage';
import { RepoProvider, useFamilyState, useToday } from './store';
import { Icon, useFeedback } from './ui';

const TABS = ['cook', 'inventory', 'shopping', 'family'] as const;
type Tab = (typeof TABS)[number];
const ICONS: Record<Tab, string> = { cook: 'pot', inventory: 'box', shopping: 'cart', family: 'users' };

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
  const { t } = useI18n();
  const today = useToday();
  const [tab, setTabState] = useState<Tab>(readTab);

  useEffect(() => {
    const on = () => setTabState(readTab());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const setTab = (next: Tab) => {
    setTabState(next);
    history.replaceState(null, '', `#/${next}`);
    window.scrollTo({ top: 0 });
  };

  useEffect(() => {
    if (account.mode === 'cloud' && s.error === 'family-not-found') account.afterLeave();
  }, [s.error, account]);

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

  const toBuy = s.shopping.filter((i) => !i.checked).length;
  const expiring = s.inventory.filter((i) => i.quantity > 0 && ['expired', 'today', 'soon'].includes(expiryState(i, today, 2).state)).length;
  const badges: Partial<Record<Tab, number>> = { shopping: toBuy, inventory: expiring };

  return (
    <RepoProvider repo={repo}>
      <div className="app">
        <header className="topbar">
          <div className="brand">
            <img src="./favicon.svg" alt="" width={28} height={28} />
            <div>
              <strong>Cooktell</strong>
              <span className="family-name">{s.family ? s.family.name : ''}</span>
            </div>
          </div>
          <ConnectionPill s={s} />
        </header>
        <main>
          {tab === 'cook' && <CookPage />}
          {tab === 'inventory' && <InventoryPage />}
          {tab === 'shopping' && <ShoppingPage goCook={() => setTab('cook')} />}
          {tab === 'family' && <FamilyPage account={account} />}
        </main>
        <nav className="tabbar" aria-label="main">
          {TABS.map((k) => (
            <button key={k} className={k === tab ? 'on' : ''} onClick={() => setTab(k)} aria-current={k === tab ? 'page' : undefined}>
              <span className="tab-icon">
                <Icon name={ICONS[k]} size={24} />
                {!!badges[k] && <span className={`tab-badge ${k === 'inventory' ? 'warn' : ''}`}>{badges[k]}</span>}
              </span>
              <span>{t(`tab.${k}`)}</span>
            </button>
          ))}
        </nav>
      </div>
    </RepoProvider>
  );
}
