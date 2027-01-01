import { reportOnce } from '@cooktell/core';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useI18n } from './i18n';
import { Icon, useFeedback } from './ui';

/*
 * Small pieces that make the app answer a finger: list changes that animate, a buzz on
 * phones that can, rows you swipe, and steppers you can hold down.
 */

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

type WithTransitions = Document & { startViewTransition?: (update: () => void) => unknown };

/**
 * Apply a change so the browser animates what moved, appeared or went away. Rows carry a
 * view-transition-name (see `vt`), so a ticked-off item glides into "bought" and the rest
 * close the gap. Both repos update their state synchronously, which this relies on.
 */
export function animated(update: () => void): void {
  const d = document as WithTransitions;
  // with a sheet open, the named rows and bars of the page behind it would be painted over its backdrop: a flash
  const covered = document.querySelector('.sheet') !== null;
  if (!d.startViewTransition || covered || reducedMotion() || document.visibilityState !== 'visible') {
    update();
    return;
  }
  d.startViewTransition(() => flushSync(update));
}

/** the transition name that lets one element move smoothly between renders */
export function vt(kind: string, id: string): CSSProperties {
  return { viewTransitionName: `${kind}-${id.replace(/[^a-zA-Z0-9_-]/g, '_')}` } as CSSProperties;
}

/** a short buzz on phones that support it (Android); nothing elsewhere */
export function haptic(kind: 'tick' | 'tap' | 'success' | 'alarm' = 'tap'): void {
  const pattern = { tick: 6, tap: 12, success: [12, 50, 24], alarm: [200, 120, 200, 120, 400] }[kind];
  try {
    navigator.vibrate?.(pattern);
  } catch (e) {
    reportOnce('haptic', e);
    // some browsers throw before the first user gesture
  }
}

/** keep receiving a pointer's moves after it leaves the element; harmless if the browser refuses */
function capture(el: Element | null, pointerId: number) {
  try {
    el?.setPointerCapture(pointerId);
  } catch (e) {
    reportOnce('pointer.swipe', e);
    // e.g. the pointer is already gone
  }
}

// ---------------------------------------------------------------------------
// Swipeable list row
// ---------------------------------------------------------------------------

export interface SwipeAction {
  label: string;
  icon: string;
  tone: 'ok' | 'bad' | 'brand';
  run(): void;
  /** the row slides away before the action runs (delete); otherwise it springs back */
  leave?: boolean;
}

const HINT_KEY = 'cooktell.swipeHint';

/**
 * A list row that reveals an action when dragged sideways: `start` when pulled right, `end`
 * when pulled left. Past the threshold the action arms (with a tick) and runs on release.
 * Every swipe action also has a button in the row, so nothing depends on the gesture.
 */
export function SwipeRow({
  start,
  end,
  className = '',
  style,
  hint,
  'data-inv': dataInv,
  'data-plan': dataPlan,
  children,
}: {
  start?: SwipeAction;
  end?: SwipeAction;
  className?: string;
  style?: CSSProperties;
  /** once per device, nudge this row and say that it can be swiped */
  hint?: boolean;
  /** lets the page find the row again */
  'data-inv'?: string;
  /** makes the row a dish that can be dragged to another day (see planDrag) */
  'data-plan'?: string;
  children: ReactNode;
}) {
  const fg = useRef<HTMLDivElement>(null);
  const g = useRef({ id: -1, x0: 0, y0: 0, dx: 0, decided: false, active: false, armed: false, swallow: false });
  const [side, setSide] = useState<'start' | 'end' | null>(null);
  const [armed, setArmed] = useState(false);

  const move = (x: number, animate: boolean) => {
    const el = fg.current;
    if (!el) return;
    el.style.transition = animate ? 'transform 0.32s cubic-bezier(0.2, 0.8, 0.2, 1)' : 'none';
    el.style.transform = x ? `translateX(${x}px)` : '';
  };

  const { t } = useI18n();
  const { toast } = useFeedback();
  // a moving row on its own looks like a glitch, so it comes with a sentence
  const explain = () => start && end && toast(t('swipe.hint', { right: start.label, left: end.label }));
  const explainRef = useRef(explain);
  explainRef.current = explain;
  const nudge = !!hint && !!end;
  useEffect(() => {
    if (!nudge || reducedMotion() || !matchMedia('(pointer: coarse)').matches) return;
    const timer = window.setTimeout(() => {
      try {
        // the tips (tips.tsx) are about to explain this row; the nudge can come another day
        if (/stockRow|buyTick/.test(localStorage.getItem('cooktell.tips') ?? '')) return;
        if (localStorage.getItem(HINT_KEY)) return;
        localStorage.setItem(HINT_KEY, '1');
      } catch (e) {
        reportOnce('storage.hint', e);
        return;
      }
      explainRef.current();
      setSide('end');
      fg.current
        ?.animate(
          [
            { transform: 'translateX(0)' },
            { transform: 'translateX(-72px)', offset: 0.35 },
            { transform: 'translateX(-72px)', offset: 0.65 },
            { transform: 'translateX(0)' },
          ],
          { duration: 1400, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
        )
        .finished.then(() => setSide(null), () => setSide(null));
    }, 900);
    return () => window.clearTimeout(timer);
  }, [nudge]);

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('input, textarea, select, [data-noswipe]')) return;
    g.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, decided: false, active: false, armed: false, swallow: false };
  };

  const onMove = (e: React.PointerEvent) => {
    const s = g.current;
    if (e.pointerId !== s.id) return;
    if (!e.buttons) {
      // let go outside the row, which never heard of it: a passing mouse is not a swipe
      s.id = -1;
      return;
    }
    const dx = e.clientX - s.x0;
    const dy = e.clientY - s.y0;
    if (!s.decided) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      s.decided = true;
      s.active = Math.abs(dx) > Math.abs(dy) * 1.4 && Boolean(dx > 0 ? start : end);
      if (!s.active) return;
      capture(fg.current, e.pointerId);
    }
    if (!s.active) return;
    const width = fg.current?.offsetWidth ?? 320;
    // follow the finger, stiffening past the threshold; never past an edge with no action
    let x = dx > 0 ? (start ? dx : 0) : end ? dx : 0;
    const limit = Math.min(120, width * 0.34);
    if (Math.abs(x) > limit) x = Math.sign(x) * (limit + (Math.abs(x) - limit) * 0.45);
    s.dx = x;
    move(x, false);
    setSide(x > 0 ? 'start' : x < 0 ? 'end' : null);
    const arm = Math.abs(x) >= limit;
    if (arm !== s.armed) {
      s.armed = arm;
      setArmed(arm);
      if (arm) haptic('tick');
    }
  };

  const onUp = (e: React.PointerEvent) => {
    const s = g.current;
    if (e.pointerId !== s.id) return;
    s.id = -1;
    if (!s.active) return;
    s.swallow = true; // the click that follows a drag must not open the row
    const action = s.dx > 0 ? start : end;
    setArmed(false);
    if (s.armed && action && e.type === 'pointerup') {
      haptic('tap');
      if (action.leave) {
        const width = fg.current?.offsetWidth ?? 320;
        move(Math.sign(s.dx) * (width + 40), true);
        window.setTimeout(() => action.run(), 180);
        return;
      }
      move(0, true);
      window.setTimeout(() => {
        setSide(null);
        action.run();
      }, 120);
      return;
    }
    move(0, true);
    window.setTimeout(() => setSide(null), 320);
  };

  const act = (a: SwipeAction | undefined, at: 'start' | 'end') =>
    a && (
      <div className={`swipe-act ${at} ${a.tone}${side === at ? ' shown' : ''}${armed && side === at ? ' armed' : ''}`} aria-hidden="true">
        <Icon name={a.icon} size={20} />
        <span>{a.label}</span>
      </div>
    );

  return (
    <li className="swipe" data-inv={dataInv} style={style}>
      {act(start, 'start')}
      {act(end, 'end')}
      <div
        ref={fg}
        data-plan={dataPlan}
        className={`swipe-fg ${className}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onClickCapture={(e) => {
          if (g.current.swallow) {
            g.current.swallow = false;
            e.stopPropagation();
            e.preventDefault();
          }
        }}
      >
        {children}
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Hold-to-repeat stepper
// ---------------------------------------------------------------------------

/** how far a finger may wander before it is a scroll and not a press */
const PRESS_SLOP = 8;

/**
 * Tap for one step, hold to keep stepping (faster the longer you hold). Steps pile up
 * locally and are committed as one change when the finger lifts, so a long hold is one
 * write, not thirty. Nothing counts until then: a scroll that happens to start on the
 * button changes nothing, and one that takes over a hold throws its steps away.
 */
export function useHoldStep(commit: (delta: number) => void) {
  const [pending, setPending] = useState(0);
  const acc = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const commitRef = useRef(commit);
  commitRef.current = commit;

  const press = useRef<{ step: number; x: number; y: number } | null>(null);

  const drop = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    press.current = null;
    acc.current = 0;
    setPending(0);
  };

  const lift = () => {
    const p = press.current;
    const d = acc.current || (p ? p.step : 0); // lifted before the hold began: a tap
    drop();
    if (d) {
      if (p && d === p.step) haptic('tick');
      commitRef.current(d);
    }
  };

  const begin = (step: number, x: number, y: number) => {
    drop();
    press.current = { step, x, y };
    const tick = (n: number) => {
      acc.current += step;
      setPending(acc.current);
      haptic('tick');
      timer.current = window.setTimeout(() => tick(n + 1), Math.max(60, 160 - n * 8));
    };
    timer.current = window.setTimeout(() => tick(0), 400);
  };

  useEffect(() => () => window.clearTimeout(timer.current), []);

  /** props for a +/- button that steps by `step` */
  const button = (step: number) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      capture(e.currentTarget as HTMLElement, e.pointerId);
      begin(step, e.clientX, e.clientY);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const p = press.current;
      if (p && !acc.current && Math.hypot(e.clientX - p.x, e.clientY - p.y) > PRESS_SLOP) drop();
    },
    onPointerUp: lift,
    onPointerCancel: drop,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    // keyboard: Enter / Space arrive as a click with no pointer before it
    onClick: (e: React.MouseEvent) => {
      if (e.detail === 0) commitRef.current(step);
    },
  });

  return { pending, button };
}
