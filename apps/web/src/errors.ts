import { ErrorLog, onReport, report, sendErrors, type KV } from '@cooktell/core';
import { getSupabase } from './config';

/*
 * Notes down everything that goes wrong here, for the admins (see core/report.ts for what is left out of it).
 * Imported before anything else, so that it is there when the rest fails to start.
 */

/** not safeStorage: that one reports its own failures, here */
const storage: KV = {
  getItem: (k) => window.localStorage.getItem(k),
  setItem: (k, v) => window.localStorage.setItem(k, v),
  removeItem: (k) => window.localStorage.removeItem(k),
};

/** the published build this is, as its files are named */
const VERSION = /index-([\w-]+)\.js/.exec(import.meta.url)?.[1] ?? 'dev';

const stored = (k: string): string | null => {
  try {
    return window.localStorage.getItem(k);
  } catch {
    return null;
  }
};

let leaving = false;

const log = new ErrorLog({
  storage,
  context: () => ({
    version: VERSION,
    page: /^#\/(\w+)/.exec(location.hash)?.[1] ?? '',
    lang: document.documentElement.lang,
    mode: stored('cooktell.mode') === 'demo' ? 'demo' : stored('cooktell.auth') ? 'signed-in' : 'signed-out',
    screen: `${window.innerWidth}x${window.innerHeight}`,
    installed: String(matchMedia('(display-mode: standalone)').matches),
    device: navigator.userAgent.slice(0, 250),
  }),
  send: async (entries) => {
    const sb = getSupabase();
    return sb ? sendErrors(sb, entries) : 'drop'; // the local demo has nowhere to send them
  },
  // requests are cut off when the page is left or the phone puts it to sleep: nothing went wrong then
  online: () => navigator.onLine && !leaving && document.visibilityState !== 'hidden',
});

onReport((place, error, level) => {
  if (import.meta.env.DEV) console.warn(`[${place}]`, error);
  log.add(place, error, level);
});

window.addEventListener('pagehide', () => (leaving = true));
window.addEventListener('pageshow', () => (leaving = false));
window.addEventListener('online', () => void log.flush());
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void log.flush());

window.addEventListener(
  'error',
  (e) => {
    const el = e.target;
    if (el instanceof HTMLElement) {
      // a script, style or picture that did not load
      const src = el.getAttribute('src') ?? el.getAttribute('href') ?? '';
      if (src) report(`load.${el.tagName.toLowerCase()}`, new Error(src.slice(0, 200)));
      return;
    }
    if (/ResizeObserver loop/.test(e.message)) return; // browsers say so when layout takes two rounds; harmless
    report('window', e.error ?? new Error(`${e.message} (${e.filename}:${e.lineno}:${e.colno})`));
  },
  true, // what does not load is not told to the window otherwise
);
window.addEventListener('unhandledrejection', (e) => report('promise', e.reason ?? new Error('rejected without a reason')));
