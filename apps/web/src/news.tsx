import { changeCount, CHANGELOG } from '@cooktell/core';
import { useState, useSyncExternalStore } from 'react';
import { safeStorage } from './config';
import { useI18n } from './i18n';
import { Icon, Sheet } from './ui';

/** how many lines of the change log this device has shown */
const KEY = 'cooktell.news';
const TOTAL = changeCount(CHANGELOG);
const listeners = new Set<() => void>();

function unseen(): number {
  const saved = safeStorage.getItem(KEY);
  // used the app before there was a log: the latest day is news, the rest is history
  const seen = saved == null ? TOTAL - (CHANGELOG[0]?.items.length ?? 0) : Number(saved) || 0;
  return Math.max(0, TOTAL - seen);
}

function markSeen() {
  safeStorage.setItem(KEY, String(TOTAL));
  listeners.forEach((f) => f());
}

/** To someone new everything is new, so nothing is. */
export function startNews() {
  if (safeStorage.getItem(KEY) == null) markSeen();
}

export const useUnseen = () =>
  useSyncExternalStore((f) => {
    listeners.add(f);
    return () => listeners.delete(f);
  }, unseen);

/** "What's new": a card at the top of the page while there is something to read, a plain button otherwise. */
export function NewsButton({ card }: { card?: boolean }) {
  const { t } = useI18n();
  const n = useUnseen();
  const [open, setOpen] = useState<number | null>(null); // how many lines were new when it was opened
  const show = () => {
    setOpen(n);
    markSeen();
  };
  return (
    <>
      {!card ? (
        <button className="btn ghost" onClick={show}>
          {t('news.title')}
        </button>
      ) : (
        n > 0 && (
          <button className="pick-me quick-entry" onClick={show}>
            <Icon name="sparkle" size={20} />
            <span>
              {t('news.title')}
              <small>{t('news.unseen', { n })}</small>
            </span>
            <Icon name="chevron" size={16} />
          </button>
        )
      )}
      {open != null && <NewsSheet fresh={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function NewsSheet({ fresh, onClose }: { fresh: number; onClose(): void }) {
  const { t, lang } = useI18n();
  const date = new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
  let at = 0;
  return (
    <Sheet title={t('news.title')} onClose={onClose}>
      {CHANGELOG.map((d) => (
        <section key={d.day} className="news-day">
          <h4 className="section-title">{date.format(new Date(d.day))}</h4>
          <ul>
            {d.items.map((i) => (
              <li key={i.zh[0]}>
                <b>{i[lang][0]}</b>
                {at++ < fresh && <span className="news-new">{t('news.new')}</span>}
                <p>{i[lang][1]}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Sheet>
  );
}
