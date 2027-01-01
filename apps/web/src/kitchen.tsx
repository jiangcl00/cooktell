import { clock, reportOnce } from '@cooktell/core';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useI18n } from './i18n';
import { haptic } from './interact';
import { Icon } from './ui';

export interface KitchenTimer {
  /** unique per recipe step and duration, so the same timer cannot run twice */
  key: string;
  /** what the step said, e.g. "10分钟" */
  label: string;
  /** the dish it belongs to */
  dish: string;
  endsAt: number;
}

interface Timers {
  timers: KitchenTimer[];
  now: number;
  start(t: { key: string; label: string; dish: string; seconds: number }): void;
  stop(key: string): void;
}

const Ctx = createContext<Timers | null>(null);

/** rings this many times, this far apart, until someone stops it */
const RINGS = 4;
const RING_EVERY = 20_000;

/**
 * Kitchen timers that outlive cook mode: start one while marinating, go check the pantry, and it
 * still counts down in a dock above the tab bar and rings (sound + buzz) when it is time. While
 * any runs the screen stays on (a sleeping phone would also stop the clock) and the browser tab
 * title shows the countdown.
 */
export function TimerProvider({ children }: { children: ReactNode }) {
  const [timers, setTimers] = useState<KitchenTimer[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const audio = useRef<AudioContext | null>(null);
  const rung = useRef(new Map<string, number>());

  useEffect(() => {
    if (!timers.length) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [timers.length]);

  useEffect(() => {
    for (const tm of timers) {
      const n = rung.current.get(tm.key) ?? 0;
      if (n >= RINGS || now < tm.endsAt + n * RING_EVERY) continue;
      rung.current.set(tm.key, n + 1);
      haptic('alarm');
      ring(audio.current);
    }
  }, [now, timers]);

  useEffect(() => () => void audio.current?.close().catch((e) => reportOnce('timer.soundClose', e)), []);
  useWakeLock(timers.length > 0);
  useTitleCountdown(timers, now);

  const start = useCallback<Timers['start']>(({ key, label, dish, seconds }) => {
    try {
      // made inside the tap, so the browser lets it play later
      audio.current ??= new AudioContext();
      audio.current.resume().catch((e) => reportOnce('timer.sound', e));
    } catch (e) {
      reportOnce('timer.sound', e);
      // no sound on this browser; the buzz and the screen still tell
    }
    haptic('tap');
    setNow(Date.now());
    setTimers((ts) => (ts.some((t) => t.key === key) ? ts : [...ts, { key, label, dish, endsAt: Date.now() + seconds * 1000 }]));
  }, []);

  const stop = useCallback((key: string) => {
    rung.current.delete(key);
    setTimers((ts) => ts.filter((t) => t.key !== key));
  }, []);

  const value = useMemo(() => ({ timers, now, start, stop }), [timers, now, start, stop]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <TimerDock timers={timers} now={now} stop={stop} />
    </Ctx.Provider>
  );
}

export function useTimers(): Timers {
  const v = useContext(Ctx);
  if (!v) throw new Error('TimerProvider missing');
  return v;
}

/** seconds left, never below zero */
export function secondsLeft(t: KitchenTimer, now: number): number {
  return Math.max(0, (t.endsAt - now) / 1000);
}

function TimerDock({ timers, now, stop }: { timers: KitchenTimer[]; now: number; stop(key: string): void }) {
  const { t } = useI18n();
  const dock = useRef<HTMLDivElement>(null);
  // toasts and the end of the page move up by the dock's height
  useLayoutEffect(() => {
    const root = document.documentElement.style;
    if (dock.current) root.setProperty('--dock-h', `${dock.current.offsetHeight + 8}px`);
    else root.removeProperty('--dock-h');
    return () => void root.removeProperty('--dock-h');
  }, [timers.length]);
  if (!timers.length) return null;
  const sorted = [...timers].sort((a, b) => a.endsAt - b.endsAt);
  return (
    <div ref={dock} className="timer-dock" role="timer" aria-live="polite">
      {sorted.map((tm) => {
        const done = tm.endsAt <= now;
        return (
          <div key={tm.key} className={`dock-timer${done ? ' done' : ''}`}>
            <Icon name="timer" size={16} />
            <span className="dock-label">
              <span>{tm.dish}</span>
              <span>{tm.label}</span>
            </span>
            <strong>{done ? t('cookMode.timeUp') : clock(secondsLeft(tm, now))}</strong>
            <button onClick={() => stop(tm.key)} aria-label={t('cookMode.stopTimer')}>
              <Icon name="x" size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** keeps the screen on while `on`; re-asks when the page comes back (the browser drops it when hidden) */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on) return;
    let lock: { release(): Promise<void> } | null = null;
    let alive = true;
    const nav = navigator as Navigator & { wakeLock?: { request(kind: 'screen'): Promise<{ release(): Promise<void> }> } };
    const get = () =>
      nav.wakeLock
        ?.request('screen')
        .then((l) => {
          if (alive) lock = l;
          else void l.release();
        })
        .catch((e) => reportOnce('wakeLock', e));
    void get();
    const onVisible = () => document.visibilityState === 'visible' && void get();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release().catch((e) => reportOnce('wakeLock.release', e));
    };
  }, [on]);
}

/** the browser tab shows the next timer, handy when the app sits in a background tab */
function useTitleCountdown(timers: KitchenTimer[], now: number) {
  const base = useRef<string | null>(null);
  const next = timers.length ? timers.reduce((a, b) => (a.endsAt <= b.endsAt ? a : b)) : null;
  const { t } = useI18n();
  const text = next ? `${next.endsAt <= now ? `⏰ ${t('cookMode.timeUp')}` : `⏱ ${clock(secondsLeft(next, now))}`} · ${next.label}` : null;
  useEffect(() => {
    if (text == null) {
      if (base.current != null) document.title = base.current;
      base.current = null;
      return;
    }
    base.current ??= document.title;
    document.title = text;
  }, [text]);
  useEffect(
    () => () => {
      if (base.current != null) document.title = base.current;
    },
    [],
  );
}

/** three soft beeps */
function ring(ctx: AudioContext | null) {
  if (!ctx) return;
  try {
    const t0 = ctx.currentTime;
    for (const at of [0, 0.28, 0.56]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, t0 + at);
      gain.gain.exponentialRampToValueAtTime(0.22, t0 + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0 + at);
      osc.stop(t0 + at + 0.24);
    }
  } catch (e) {
    reportOnce('timer.ring', e);
    // sound is a nicety
  }
}
