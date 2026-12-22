import { clock, stepTimers, type LineMatch, type Recipe } from '@cooktell/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../i18n';
import { haptic } from '../interact';
import { secondsLeft, useTimers, useWakeLock } from '../kitchen';
import { Plate } from '../plate';
import { Icon, useLayer } from '../ui';

/** where each recipe was left, so closing cook mode by mistake (or to check the pantry) loses nothing */
const progress = new Map<string, { page: number; ready: number[] }>();

/** the step cook mode would reopen at for this recipe, if it was left part-way */
export function cookProgress(recipeId: string): number {
  return progress.get(recipeId)?.page ?? 0;
}

/**
 * Cook along: one step at a time in large type, for a phone propped against the backsplash.
 * The first page is the mise en place, ticked off item by item. Durations in a step become
 * tap-to-start timers that ring (sound + buzz) when done, and the screen stays on throughout.
 * Swipe or use the arrow keys to move between steps; the last page hands over to the
 * "cooked it" sheet that updates the pantry.
 */
export function CookMode({
  recipe,
  lines,
  onClose,
  onFinish,
}: {
  recipe: Recipe;
  /** the ingredient lines, already scaled to the chosen servings */
  lines: LineMatch[];
  onClose(): void;
  onFinish(): void;
}) {
  const { t, title, steps, name, amount } = useI18n();
  const all = steps(recipe);
  const last = all.length; // page 0 is the prep list, then one page per step
  const saved = progress.get(recipe.id);
  const [page, setPage] = useState(() => Math.min(saved?.page ?? 0, last));
  const [dir, setDir] = useState<1 | -1>(1);
  const [ready, setReady] = useState<ReadonlySet<number>>(() => new Set(saved?.ready));
  const { timers, now, start, stop } = useTimers();
  useWakeLock(true);

  // remember where we are
  useEffect(() => {
    progress.set(recipe.id, { page, ready: [...ready] });
  }, [recipe.id, page, ready]);

  const go = useCallback(
    (d: 1 | -1) => {
      setPage((p) => {
        const next = Math.min(last, Math.max(0, p + d));
        if (next !== p) haptic('tick');
        return next;
      });
      setDir(d);
    },
    [last],
  );

  // Escape leaves cook mode only (not the recipe sheet underneath); arrows turn the page
  useLayer(onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  function toggleReady(i: number) {
    haptic('tick');
    setReady((cur) => {
      const next = new Set(cur);
      if (!next.delete(i)) next.add(i);
      return next;
    });
  }

  // horizontal swipe on the page turns it
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    swipe.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const onUp = (e: React.PointerEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.5) go(dx < 0 ? 1 : -1);
  };

  const step = page > 0 ? all[page - 1] : '';
  const found = page > 0 ? stepTimers(step) : [];

  return createPortal(
    <div className="cookmode" role="dialog" aria-modal="true" aria-label={title(recipe)}>
      <header className="cm-head">
        <button className="icon-btn" onClick={onClose} aria-label={t('common.close')}>
          <Icon name="x" />
        </button>
        <div className="cm-title">
          <strong>{title(recipe)}</strong>
          <span>{page === 0 ? t('cookMode.prep') : t('cookMode.stepOf', { n: page, total: all.length })}</span>
        </div>
        <Plate recipe={recipe} size={38} />
      </header>

      <div className="cm-progress" aria-hidden="true">
        {Array.from({ length: last + 1 }, (_, i) => (
          <span key={i} className={i < page ? 'done' : i === page ? 'here' : ''} />
        ))}
      </div>

      {timers.length > 0 && (
        <div className="cm-timers" role="timer" aria-live="polite">
          {timers.map((tm) => {
            const left = secondsLeft(tm, now);
            return (
              <span key={tm.key} className={`cm-timer${left <= 0 ? ' done' : ''}`}>
                <Icon name="timer" size={16} />
                <span className="cm-timer-label">{tm.dish === title(recipe) ? tm.label : `${tm.dish} · ${tm.label}`}</span>
                <strong>{left > 0 ? clock(left) : t('cookMode.timeUp')}</strong>
                <button onClick={() => stop(tm.key)} aria-label={t('cookMode.stopTimer')}>
                  <Icon name="x" size={14} />
                </button>
              </span>
            );
          })}
        </div>
      )}

      <main className="cm-body" onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => (swipe.current = null)}>
        <div key={page} className={`cm-page ${dir > 0 ? 'from-right' : 'from-left'}`}>
          {page === 0 ? (
            <>
              <h2 className="cm-lead">{t('cookMode.prepLead')}</h2>
              <p className="cm-hint">{t('cookMode.prepCount', { n: ready.size, total: lines.length })}</p>
              <ul className="cm-prep">
                {lines.map((l, i) => (
                  <li key={i}>
                    <button className={ready.has(i) ? 'on' : ''} aria-pressed={ready.has(i)} onClick={() => toggleReady(i)}>
                      <span className="cm-check">{ready.has(i) && <Icon name="check" size={14} />}</span>
                      <span className="grow">{name(l.ing)}</span>
                      <span className="cm-amt">{amount(l.need, l.ing.unit)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <span className="cm-num">{page}</span>
              <p className="cm-step">{step}</p>
              {found.length > 0 && (
                <div className="cm-start">
                  {found.map((f) => {
                    const key = `${recipe.id}:${page}:${f.label}`;
                    const running = timers.find((tm) => tm.key === key);
                    return (
                      <button
                        key={key}
                        className={`btn soft${running ? ' running' : ''}`}
                        disabled={!!running}
                        onClick={() => start({ key, label: f.label, dish: title(recipe), seconds: f.seconds })}
                      >
                        <Icon name="timer" size={18} />
                        {running ? clock(secondsLeft(running, now)) : t('cookMode.startTimer', { label: f.label })}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </main>

      <footer className="cm-foot">
        <button className="btn ghost" disabled={page === 0} onClick={() => go(-1)} aria-label={t('cookMode.prev')}>
          <Icon name="back" size={18} />
        </button>
        {page < last ? (
          <button className="btn primary grow" onClick={() => go(1)}>
            {page === 0 ? t('cookMode.begin') : t('cookMode.next')} <Icon name="chevron" size={18} />
          </button>
        ) : (
          <button
            className="btn primary grow"
            onClick={() => {
              progress.delete(recipe.id);
              onFinish();
            }}
          >
            <Icon name="check" size={18} /> {t('recipe.cooked')}
          </button>
        )}
      </footer>
    </div>,
    document.body,
  );
}
