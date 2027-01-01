import { reportOnce } from '@cooktell/core';
import { useEffect, useRef, useState } from 'react';
import { haptic } from './interact';

/** how long a finger rests on a dish before it comes loose; a shorter touch scrolls, swipes or opens */
const HOLD_MS = 350;
/** movement that turns a press into a scroll (finger) or a drag (mouse, grip) */
const SLOP = 6;
/** this close to the top or bottom of the screen the page scrolls along */
const EDGE = 90;

interface Press {
  pointerId: number;
  row: HTMLElement;
  /** pressed on the grip or with a mouse: moving is enough, no need to hold */
  direct: boolean;
  grip: boolean;
  x: number;
  y: number;
  timer?: number;
}

interface Drag {
  pointerId: number;
  row: HTMLElement;
  id: string;
  ghost: HTMLElement;
  dx: number;
  dy: number;
  x: number;
  y: number;
  frame: number;
  day: string | null;
}

/**
 * Drag a planned dish to another day. Inside `root`, a dish is an element with `data-plan` (its id), a place to drop
 * it one with `data-day`, and `data-grip` a handle that needs no holding. The dish itself comes along after a short
 * hold (finger) or by pulling it up or down (mouse); sideways stays the row's swipe.
 *
 * A copy of the row follows the finger while the list stays as it is, so nothing moves until the dish is dropped.
 */
export function usePlanDrag(onDrop: (id: string, day: string) => void) {
  const root = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; day: string | null } | null>(null);
  const drop = useRef(onDrop);
  drop.current = onDrop;

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let press: Press | null = null;
    let d: Drag | null = null;

    const release = () => {
      window.clearTimeout(press?.timer);
      press = null;
    };

    const dayAt = (y: number): string | null => {
      for (const day of el.querySelectorAll<HTMLElement>('[data-day]')) {
        const r = day.getBoundingClientRect();
        if (y >= r.top && y < r.bottom) return day.dataset.day!;
      }
      return null;
    };

    const follow = () => {
      if (!d) return;
      d.ghost.style.transform = `translate(${d.x - d.dx}px, ${d.y - d.dy}px)`;
      const day = dayAt(d.y);
      if (day === d.day) return;
      d.day = day;
      if (day) haptic('tick');
      setDrag({ id: d.id, day });
    };

    const scroll = () => {
      if (!d) return;
      const past = d.y < EDGE ? d.y - EDGE : d.y > innerHeight - EDGE ? d.y - (innerHeight - EDGE) : 0;
      if (past) {
        window.scrollBy({ top: past / 6, behavior: 'instant' });
        follow();
      }
      d.frame = requestAnimationFrame(scroll);
    };

    const start = (x: number, y: number) => {
      const p = press!;
      release();
      if (!p.row.isConnected) return;
      const box = p.row.getBoundingClientRect();
      const ghost = document.createElement(p.row.tagName);
      ghost.className = `${p.row.className} plan-ghost`;
      ghost.innerHTML = p.row.innerHTML;
      ghost.setAttribute('aria-hidden', 'true');
      ghost.style.width = `${box.width}px`;
      document.body.append(ghost);
      d = { pointerId: p.pointerId, row: p.row, id: p.row.dataset.plan!, ghost, dx: p.x - box.left, dy: p.y - box.top, x, y, frame: 0, day: null };
      try {
        // takes the finger away from the row's own swipe
        el.setPointerCapture(p.pointerId);
      } catch (e) {
        reportOnce('pointer.plan', e);
        // the pointer is already gone; its "up" still arrives at the window
      }
      haptic('tap');
      setDrag({ id: d.id, day: null });
      follow();
      d.frame = requestAnimationFrame(scroll);
    };

    const stop = (dropped: boolean) => {
      release();
      if (!d) return;
      const { id, day, ghost, frame } = d;
      d = null;
      cancelAnimationFrame(frame);
      ghost.remove();
      setDrag(null);
      // the click that follows a drag must not open the dish
      const swallow = (e: Event) => {
        e.stopPropagation();
        e.preventDefault();
      };
      window.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 50);
      if (dropped && day) drop.current(id, day);
    };

    const onDown = (e: PointerEvent) => {
      if (d || press) {
        // a second finger: not a drag
        if (e.pointerId !== (d ?? press)!.pointerId) stop(false);
        return;
      }
      const at = e.target as HTMLElement;
      const row = at.closest<HTMLElement>('[data-plan]');
      if (!row || e.button !== 0) return;
      const grip = Boolean(at.closest('[data-grip]'));
      if (!grip && at.closest('[data-nodrag]')) return;
      const direct = grip || e.pointerType === 'mouse';
      press = { pointerId: e.pointerId, row, direct, grip, x: e.clientX, y: e.clientY };
      if (!direct) press.timer = window.setTimeout(() => press && start(press.x, press.y), HOLD_MS);
    };

    const onMove = (e: PointerEvent) => {
      if (d) {
        if (e.pointerId !== d.pointerId) return;
        d.x = e.clientX;
        d.y = e.clientY;
        follow();
        return;
      }
      if (!press || e.pointerId !== press.pointerId) return;
      const dx = Math.abs(e.clientX - press.x);
      const dy = Math.abs(e.clientY - press.y);
      if (Math.max(dx, dy) <= SLOP) return;
      if (press.direct && (press.grip || dy > dx)) start(e.clientX, e.clientY);
      else release();
    };

    const onUp = (e: PointerEvent) => {
      if (e.pointerId === (d ?? press)?.pointerId) stop(e.type === 'pointerup');
    };
    // once the dish is loose the finger moves it, not the page
    const onTouchMove = (e: TouchEvent) => d && e.cancelable && e.preventDefault();
    const onMenu = (e: Event) => (d || press) && e.preventDefault();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && stop(false);

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('contextmenu', onMenu);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKey);
    return () => {
      stop(false);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('contextmenu', onMenu);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  return { root, drag };
}
