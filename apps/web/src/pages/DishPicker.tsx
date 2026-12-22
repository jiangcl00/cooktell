import type { RecipeMatch } from '@cooktell/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { haptic } from '../interact';
import { Plate } from '../plate';
import { Icon, Sheet } from '../ui';

/**
 * "Pick one for me": the dishes flick past and slow down until one stays. Better-ranked dishes
 * (what you can make, what uses up food about to go off) come up more often; the last pick never
 * comes up twice in a row. Then either take it or spin again.
 */
export function DishPicker({
  heading,
  pool,
  chooseLabel,
  onChoose,
  onClose,
}: {
  heading: string;
  /** candidates, best first */
  pool: RecipeMatch[];
  chooseLabel: string;
  onChoose(m: RecipeMatch): void;
  onClose(): void;
}) {
  const { t, title, name } = useI18n();
  const [shown, setShown] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const last = useRef(-1);

  const spin = useCallback(() => {
    window.clearTimeout(timer.current);
    const end = draw(pool.length, last.current);
    last.current = end;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || pool.length < 2) {
      setShown(end);
      setSpinning(false);
      return;
    }
    // flick through the others, slowing down, and land on the drawn one
    const steps = 11 + Math.floor(Math.random() * 4);
    let i = 0;
    let at = Math.floor(Math.random() * pool.length);
    setSpinning(true);
    const tick = () => {
      i++;
      if (i >= steps) {
        setShown(end);
        setSpinning(false);
        haptic('success');
        return;
      }
      at = (at + 1) % pool.length;
      if (at === end && pool.length > 2) at = (at + 1) % pool.length; // the winner shows only at the end
      setShown(at);
      if (i % 2 === 0) haptic('tick');
      timer.current = window.setTimeout(tick, 45 + i * i * 2.4);
    };
    tick();
  }, [pool.length]);

  useEffect(() => {
    spin();
    return () => window.clearTimeout(timer.current);
  }, [spin]);

  const m = pool[shown];
  if (!m) return null;
  const uses = [...new Set(m.expiring.map((i) => name(i)))].slice(0, 2);

  return (
    <Sheet
      title={heading}
      onClose={onClose}
      footer={
        <div className="row gap">
          <button className="btn ghost grow" onClick={spin} disabled={spinning || pool.length < 2}>
            <Icon name="shuffle" size={18} /> {t('pick.again')}
          </button>
          <button className="btn primary grow" onClick={() => onChoose(m)} disabled={spinning}>
            {chooseLabel}
          </button>
        </div>
      }
    >
      <div className={`dish-pick${spinning ? ' spinning' : ' landed'}`} aria-live="polite" aria-busy={spinning}>
        <div className="dish-pick-plate" key={shown}>
          <Plate recipe={m.recipe} size={150} />
        </div>
        <h3 className="dish-pick-title">{title(m.recipe)}</h3>
        <p className="dish-pick-meta">
          {m.recipe.minutes != null && (
            <span>
              <Icon name="clock" size={14} /> {t('cook.minutes', { n: m.recipe.minutes })}
            </span>
          )}
          <span className={m.canMake ? 'ok' : 'warn'}>{m.canMake ? t('cook.ready') : t('cook.missingN', { n: m.missing.length })}</span>
        </p>
        {!spinning && uses.length > 0 && <p className="dish-pick-why">{t('pick.why', { names: uses.join(t('pick.and')) })}</p>}
      </div>
    </Sheet>
  );
}

/** a rank-weighted draw (the top of the list comes up more often), never the previous pick */
function draw(n: number, previous: number): number {
  if (n <= 1) return 0;
  const weights = Array.from({ length: n }, (_, i) => (i === previous ? 0 : 1 / (1 + i * 0.35)));
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < n; i++) {
    r -= weights[i];
    if (r <= 0) return i;
  }
  return n - 1;
}
