import { changeCount, CHANGELOG, newestChanges, report, type ChangeDay } from '@cooktell/core';
import { useEffect, useState } from 'react';
import { useI18n } from './i18n';
import { useTimers } from './kitchen';
import { Icon } from './ui';

/** at most one look per this long when the app keeps coming back to the front */
const MIN_GAP = 60_000;
/** and one per hour while it just stays open */
const EVERY = 60 * 60_000;

/** The built files a page loads. Their names carry a content hash, so they change exactly when the app does. */
function filesOf(doc: Document): string {
  return [...doc.querySelectorAll('script[type="module"][src], link[rel="stylesheet"][href]')]
    .map((el) => (el.getAttribute('src') ?? el.getAttribute('href') ?? '').match(/assets\/[^?#]+$/)?.[0])
    .filter((f) => f != null)
    .sort()
    .join(' ');
}

/** The published version's files if it is not the one running here, else null. */
async function newerVersion(running: string): Promise<string | null> {
  if (!running || !navigator.onLine) return null;
  try {
    // "no-store" also tells our service worker to stay out of it
    const res = await fetch('./', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const files = filesOf(new DOMParser().parseFromString(await res.text(), 'text/html'));
    return files && files !== running ? files : null;
  } catch (e) {
    report('update.look', e);
    return null; // no network: ask again next time
  }
}

/** What the published version adds to this one, read before anything is reloaded. */
async function newsOf(): Promise<ChangeDay[]> {
  try {
    const res = await fetch('./changelog.json', { cache: 'no-store' });
    const log: unknown = res.ok ? await res.json() : [];
    return Array.isArray(log) ? (log as ChangeDay[]) : [];
  } catch (e) {
    report('update.news', e);
    return []; // the bar does without
  }
}

/**
 * "New version, tap to update". An app left open in the background never reloads by itself, so it looks for a new
 * version when it comes to the front. Nothing reloads until the user says so, and the bar stays away while a
 * kitchen timer runs, because a reload would lose it. (Sheets and cook mode cover the bar.)
 */
export function UpdateBar() {
  const { t, lang } = useI18n();
  const { timers } = useTimers();
  const [found, setFound] = useState<string | null>(null);
  const [log, setLog] = useState<ChangeDay[]>([]);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    const running = filesOf(document);
    let last = 0;
    let gone = false;
    const look = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < MIN_GAP) return;
      last = Date.now();
      void newerVersion(running).then((v) => {
        if (gone || !v) return;
        setFound(v);
        void newsOf().then((l) => !gone && setLog(l));
      });
    };
    look();
    const id = window.setInterval(look, EVERY);
    document.addEventListener('visibilitychange', look);
    window.addEventListener('online', look);
    return () => {
      gone = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener('online', look);
    };
  }, []);

  if (!found || found === dismissed || timers.length > 0) return null;
  const n = changeCount(log) - changeCount(CHANGELOG);
  const what = newestChanges(log, Math.min(n, 2), lang).join(lang === 'zh' ? '、' : ', ');
  return (
    <div className="update-bar" role="status">
      <button
        className="update-go"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          location.reload();
        }}
      >
        {t('update.ready')}
        {what && <small>{n > 2 ? t('update.newsMore', { what, n }) : t('update.news', { what })}</small>}
      </button>
      <button className="icon-btn" onClick={() => setDismissed(found)} aria-label={t('common.close')}>
        <Icon name="x" size={18} />
      </button>
    </div>
  );
}
