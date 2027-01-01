import { reportOnce } from '@cooktell/core';
import type { MessageKey } from '@cooktell/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { safeStorage } from './config';
import { useI18n } from './i18n';
import { useFamily } from './store';
import { layerOpen, useLayer } from './ui';

/*
 * How the app works, shown in the app: the first time a page is opened it dims, and the one or two things worth
 * knowing there are ringed and explained. A tip whose subject is not on the page yet (ticking things off an empty
 * shopping list) waits until it is.
 */

type Page = 'cook' | 'plan' | 'inventory' | 'shopping' | 'family';

/** `on` is what gets ringed, the first match on the page; texts are tip.<id>.title and tip.<id>.text */
const TIPS = [
  { id: 'filter', page: 'cook', on: 'main .segmented.tabs' },
  { id: 'dish', page: 'cook', on: 'main .card.recipe' },
  { id: 'meal', page: 'plan', on: 'main .meal:not(.done)' },
  { id: 'day', page: 'plan', on: 'main .agenda-day:nth-child(2)' },
  { id: 'stockAdd', page: 'inventory', on: 'main .addbar' },
  { id: 'stockRow', page: 'inventory', on: 'main .list .item' },
  { id: 'buyAdd', page: 'shopping', on: 'main .addbar' },
  { id: 'buyTick', page: 'shopping', on: 'main .item.shop' },
  { id: 'family', page: 'family', on: 'main .invite, main .members' },
  // closes the first page that is opened, whichever it is
  { id: 'nav', page: null, on: '.tabbar' },
] as const satisfies ReadonlyArray<{ id: string; page: Page | null; on: string }>;
type Tip = (typeof TIPS)[number];

/** the tips this device has yet to show; nothing stored: none (people who know the app are left alone) */
const KEY = 'cooktell.tips';

function unseen(): string[] {
  try {
    const v = JSON.parse(safeStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch (e) {
    reportOnce('tips.read', e);
    return [];
  }
}

/** still some to show: anything else that wants attention waits */
export const tipsLeft = (): boolean => unseen().length > 0;

function keep(ids: string[]): void {
  if (ids.length) safeStorage.setItem(KEY, JSON.stringify(ids));
  else safeStorage.removeItem(KEY);
}

/** Show every tip (again), each when its page is next opened. */
export function startTips(): void {
  keep(TIPS.map((x) => x.id));
}

export function stopTips(): void {
  keep([]);
}

/** Mounted afresh for every page. */
export function Tips({ page }: { page: Page }) {
  const s = useFamily();
  const [queue, setQueue] = useState<Tip[]>([]);

  // once the page has settled; again when the family's data changes, for the tips that had nothing to point at
  useEffect(() => {
    if (queue.length || !unseen().length) return;
    const timer = window.setTimeout(() => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '');
      if (layerOpen() || typing) return;
      const left = unseen();
      setQueue(TIPS.filter((x) => (!x.page || x.page === page) && left.includes(x.id) && document.querySelector(x.on)));
    }, 500);
    return () => window.clearTimeout(timer);
  }, [page, s, queue.length]);

  if (!queue.length) return null;
  return (
    <Tour
      tips={queue}
      onSeen={(id) => keep(unseen().filter((x) => x !== id))}
      onDone={() => setQueue([])}
      onStop={() => {
        stopTips();
        setQueue([]);
      }}
    />
  );
}

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}
const GAP = 14;

function Tour({ tips, onSeen, onDone, onStop }: { tips: Tip[]; onSeen(id: string): void; onDone(): void; onStop(): void }) {
  const { t } = useI18n();
  const [at, setAt] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [height, setHeight] = useState(0);
  const tip = tips[at];

  const next = () => {
    onSeen(tip.id);
    if (at + 1 < tips.length) return setAt(at + 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    onDone();
  };
  useLayer(next);

  // stay on the thing pointed at, wherever the page moves it (pictures loading, a family member's change, rotation)
  useEffect(() => {
    document.querySelector(tip.on)?.scrollIntoView({ block: 'center' });
    button.current?.focus({ preventScroll: true });
    let frame = 0;
    let last = '';
    const follow = () => {
      const el = document.querySelector(tip.on);
      if (el) {
        const r = el.getBoundingClientRect();
        const b = { top: r.top - 6, left: Math.max(6, r.left - 6), width: Math.min(r.width + 12, window.innerWidth - 12), height: r.height + 12 };
        const now = JSON.stringify(b);
        if (now !== last) setBox(b);
        last = now;
      }
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [tip]);
  useLayoutEffect(() => setHeight(card.current?.offsetHeight ?? 0), [tip, box]);

  if (!box) return null;
  const below = box.top + box.height + GAP;
  const fits = below + height + GAP <= window.innerHeight;
  const top = fits ? below : Math.max(GAP, box.top - GAP - height);
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tip-title" aria-describedby="tip-text">
      <div className="tour-ring" style={{ transform: `translate(${box.left}px, ${box.top}px)`, width: box.width, height: box.height }} />
      <div className="tour-card" ref={card} key={tip.id} style={{ top }}>
        <h2 id="tip-title">{t(`tip.${tip.id}.title` as MessageKey)}</h2>
        <p id="tip-text">{t(`tip.${tip.id}.text` as MessageKey)}</p>
        <div className="tour-foot">
          <button className="tour-stop" onClick={onStop}>
            {t('tip.stop')}
          </button>
          {tips.length > 1 && (
            <span className="tour-dots" aria-hidden="true">
              {tips.map((x, i) => (
                <span key={x.id} className={i === at ? 'on' : ''} />
              ))}
            </span>
          )}
          <button className="btn primary" ref={button} onClick={next}>
            {t(at + 1 < tips.length ? 'tip.next' : 'tip.ok')}
          </button>
        </div>
      </div>
    </div>
  );
}
