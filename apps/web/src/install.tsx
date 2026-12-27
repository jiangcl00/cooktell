import type { MessageKey } from '@cooktell/core';
import { useState, useSyncExternalStore } from 'react';
import { safeStorage } from './config';
import { useI18n } from './i18n';
import { tipsLeft } from './tips';
import { Icon, Sheet, useFeedback } from './ui';

/*
 * Putting the app on the home screen. Chrome on Android can be asked to do it; everywhere else the way there is a menu
 * of the browser's own, so all we can do is say which one, for the browser that is open.
 */

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
const isInstalled = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

// the browser offers this once, soon after the page loads and before anything here is on screen
let offer: InstallPrompt | null = null;
let installed = isInstalled();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  offer = e as InstallPrompt;
  changed();
});
window.addEventListener('appinstalled', () => {
  installed = true;
  changed();
});
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

type How = 'ios' | 'iosOther' | 'android' | 'wechat';

/** Which instructions fit this phone; null on a computer. */
function howHere(): How | null {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1); // an iPad says it is a Mac
  if (!ios && !/Android/.test(ua)) return null;
  if (/MicroMessenger/i.test(ua)) return 'wechat';
  if (!ios) return 'android';
  return /CriOS|FxiOS|EdgiOS|OPT\/|DuckDuckGo/.test(ua) ? 'iosOther' : 'ios';
}

const STEPS: Record<How, MessageKey[]> = {
  ios: ['install.ios.1', 'install.ios.2', 'install.ios.3'],
  iosOther: ['install.iosOther.1', 'install.ios.2', 'install.ios.3'],
  android: ['install.android.1', 'install.android.2', 'install.android.3'],
  wechat: ['install.wechat.1', 'install.wechat.2', 'install.wechat.3'],
};

function useInstall() {
  const canAsk = useSyncExternalStore(subscribe, () => offer != null);
  const done = useSyncExternalStore(subscribe, () => installed);
  const [showing, setShowing] = useState(false);
  const how = howHere();
  async function start() {
    if (!offer) return setShowing(true);
    const o = offer;
    offer = null; // good for one question only; the written steps still work after a no
    await o.prompt();
    await o.userChoice;
    changed();
  }
  return { how, canAsk, possible: !done && (canAsk || !!how), showing, close: () => setShowing(false), start };
}

/** `account`: signed in, so an iPhone, which gives the home screen a memory of its own, will ask for that again */
function InstallSheet({ how, account, onClose }: { how: How; account: boolean; onClose(): void }) {
  const { t } = useI18n();
  return (
    <Sheet title={t('install.title')} onClose={onClose}>
      <p className="muted">{t('install.lead')}</p>
      <ol className="install-steps">
        {STEPS[how].map((k) => (
          <li key={k}>
            <span>{t(k)}</span>
            {(k === 'install.ios.1' || k === 'install.iosOther.1') && (
              <span className="install-share" aria-hidden="true">
                <Icon name="share" size={20} />
              </span>
            )}
          </li>
        ))}
      </ol>
      {account && (how === 'ios' || how === 'iosOther') && <p className="muted small">{t('install.again')}</p>}
    </Sheet>
  );
}

/** On the family page, for as long as it is not installed. */
export function InstallButton({ account }: { account: boolean }) {
  const { t } = useI18n();
  const i = useInstall();
  if (!i.possible) return null;
  return (
    <>
      <button className="btn ghost install-open" onClick={() => void i.start()}>
        <Icon name="phoneDown" size={16} /> {t('install.title')}
      </button>
      {i.showing && i.how && <InstallSheet how={i.how} account={account} onClose={i.close} />}
    </>
  );
}

const CLOSED_KEY = 'cooktell.install';

/** Said once on a phone, after the welcome and its tips; closing it is for good. */
export function InstallBanner({ account }: { account: boolean }) {
  const { t } = useI18n();
  const { toast } = useFeedback();
  const i = useInstall();
  const [closed, setClosed] = useState(() => !!safeStorage.getItem(CLOSED_KEY) || tipsLeft());
  if (closed || !i.how || !i.possible) return null;
  return (
    <section className="install-banner" aria-label={t('install.title')}>
      <Icon name="phoneDown" size={22} />
      <div>
        <strong>{t('install.title')}</strong>
        <small>{t('install.lead')}</small>
        <button className="btn tiny soft" onClick={() => void i.start()}>
          {t(i.canAsk ? 'install.now' : 'install.how')}
        </button>
      </div>
      <button
        className="icon-btn"
        aria-label={t('install.close')}
        onClick={() => {
          safeStorage.setItem(CLOSED_KEY, '1');
          setClosed(true);
          toast(t('install.closed'));
        }}
      >
        <Icon name="x" size={18} />
      </button>
      {i.showing && <InstallSheet how={i.how} account={account} onClose={i.close} />}
    </section>
  );
}
