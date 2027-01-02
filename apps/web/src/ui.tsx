import { reportOnce } from '@cooktell/core';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from './i18n';

// ---------------------------------------------------------------------------
// Icons (inline, stroke = currentColor)
// ---------------------------------------------------------------------------

const PATHS: Record<string, ReactNode> = {
  pot: (
    <>
      <path d="M4 10h16v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-5Z" />
      <path d="M2 10h2M20 10h2M9 6c0-1 1-1.5 1-2.5M13 6c0-1 1-1.5 1-2.5" />
    </>
  ),
  box: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M5 10h14M9 6.5v1M9 13v2.5" />
    </>
  ),
  cart: (
    <>
      <path d="M3 4h2l2.2 10.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.1L21 8H6.2" />
      <circle cx="9.5" cy="19.5" r="1.3" />
      <circle cx="17" cy="19.5" r="1.3" />
    </>
  ),
  home: (
    <>
      <path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1v-8Z" />
    </>
  ),
  snow: <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  grip: <path d="M9 6v.01M15 6v.01M9 12v.01M15 12v.01M9 18v.01M15 18v.01" strokeWidth={2.6} />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  alert: (
    <>
      <path d="M12 4 2.8 19.5h18.4L12 4Z" />
      <path d="M12 10v4.5M12 17.2v.3" />
    </>
  ),
  edit: <path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4" />,
  trash: <path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13" />,
  share: (
    <>
      <path d="M12 15V4M8 8l4-4 4 4" />
      <path d="M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" />
    </>
  ),
  chevron: <path d="m9 6 6 6-6 6" />,
  back: <path d="m15 6-6 6 6 6" />,
  message: <path d="M5 5h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 17h-7l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 5 5ZM8 9.5h8M8 12.8h5" />,
  shuffle: <path d="M16 4h4v4M4 20 20 4M20 16v4h-4M14.5 14.5 20 20M4 4l5 5" />,
  play: <path d="M8 5.5v13a.6.6 0 0 0 .9.5l10.2-6.5a.6.6 0 0 0 0-1L8.9 5a.6.6 0 0 0-.9.5Z" />,
  timer: (
    <>
      <circle cx="12" cy="13.5" r="7" />
      <path d="M12 10v3.5l2 1.5M10 3h4M12 3v3.5" />
    </>
  ),
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
    </>
  ),
  phoneDown: (
    <>
      <path d="M17 10v9a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="M17.5 3v0M14 6.5h7M17.5 3v7M9.5 17.5h3" />
    </>
  ),
  camera: (
    <>
      <path d="M4 8h3.2l1.6-2.5h6.4L16.8 8H20a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 20 19H4a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 4 8z" />
      <circle cx="12" cy="13" r="3.4" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 19c.6-3.3 3-5 6-5s5.4 1.7 6 5" />
      <path d="M16 5.2a3 3 0 0 1 0 5.6M18 14.3c1.6.8 2.6 2.4 3 4.7" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M10.6 5.6c.5-.1.9-.1 1.4-.1 6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.6 3.4M6.6 6.6C4 8.3 2.5 12 2.5 12S6 18.5 12 18.5c1.9 0 3.5-.6 4.9-1.5" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2" />
    </>
  ),
  sparkle: <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" />,
};

export function Icon({ name, size = 20, className }: { name: keyof typeof PATHS | string; size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Bottom sheet / dialog
// ---------------------------------------------------------------------------

const sheetStack: { id: number; close(): void }[] = [];
let sheetSeq = 0;

/**
 * The phone's back button closes what is open on top instead of leaving the app. While something is open there is one
 * extra entry in the browser's history; going back uses it up, and closing it any other way takes it out again.
 */
let extra = typeof window !== 'undefined' && !!history.state?.layer;
let leaving = false;
/** the address as the app last set it: an older entry may still have the one from before */
let here = typeof window === 'undefined' ? '' : location.href;

/** Put `hash` in the address bar. Going back never changes the page, so no entry is added. */
export function setHash(hash: string) {
  history.replaceState(history.state, '', hash);
  here = location.href;
}

function keepEntry() {
  if (leaving) return; // looked at again once that is through
  if (sheetStack.length && !extra) {
    extra = true;
    here = location.href;
    history.pushState({ layer: true }, '');
  } else if (!sheetStack.length && extra) {
    extra = false;
    leaving = true;
    history.back();
  }
}
if (typeof window !== 'undefined') {
  window.addEventListener(
    'popstate',
    () => {
      if (!leaving && (!extra || history.state?.layer)) return;
      // the page may have been changed since the sheet was opened: stay on that one
      if (here !== location.href) history.replaceState(history.state, '', here);
      if (leaving) {
        leaving = false;
        return keepEntry();
      }
      extra = false;
      sheetStack[sheetStack.length - 1]?.close();
      if (sheetStack.length > 1) keepEntry();
      window.setTimeout(keepEntry, 400); // what would not close, or asked first, is still there
    },
    true,
  );
  // The second tap of a double tap is not meant for whatever has just appeared under the finger
  let last = { at: 0, x: 0, y: 0, on: null as Element | null };
  window.addEventListener(
    'click',
    (e) => {
      if (!e.detail) return; // from the keyboard
      const on = (e.target as Element).closest?.('button, a, label, select, input') ?? null;
      const again = e.timeStamp - last.at < 250 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 14;
      if (again && on && on !== last.on && !(on instanceof HTMLInputElement) && !(last.on?.contains(on) || on.contains(last.on))) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      last = { at: e.timeStamp, x: e.clientX, y: e.clientY, on };
    },
    true,
  );
}

/** true while a sheet or cook mode is open (page shortcuts stay quiet then) */
export function layerOpen(): boolean {
  return sheetStack.length > 0;
}

/**
 * An overlay layer (a sheet, cook mode): while it is open the page behind is locked, and
 * Escape closes only the topmost layer.
 */
export function useLayer(onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const id = ++sheetSeq;
    sheetStack.push({ id, close: () => closeRef.current() });
    keepEntry();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && sheetStack[sheetStack.length - 1]?.id === id) closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    document.body.classList.add('locked');
    return () => {
      window.removeEventListener('keydown', onKey);
      sheetStack.splice(sheetStack.findIndex((x) => x.id === id), 1);
      window.setTimeout(keepEntry, 0); // one sheet may be making way for the next
      if (sheetStack.length === 0) document.body.classList.remove('locked');
    };
  }, []);
}

/**
 * The iPhone keyboard covers the page instead of shrinking it, and pushes fixed things about. While something is being
 * typed, sheets are kept inside the part of the screen that is still visible (see --vv-* in the styles).
 */
if (typeof window !== 'undefined' && window.visualViewport) {
  const vv = window.visualViewport;
  const fit = () => {
    const root = document.documentElement;
    const keyboard = vv.scale < 1.05 && window.innerHeight - vv.height > 120;
    if (keyboard) {
      root.style.setProperty('--vv-top', `${vv.offsetTop}px`);
      root.style.setProperty('--vv-height', `${vv.height}px`);
    } else {
      root.style.removeProperty('--vv-top');
      root.style.removeProperty('--vv-height');
    }
  };
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
}

export function Sheet({
  title,
  onClose,
  children,
  footer,
  actions,
  full,
}: {
  title: ReactNode;
  onClose(): void;
  children: ReactNode;
  footer?: ReactNode;
  actions?: ReactNode;
  /** as tall as a sheet gets, whatever is in it: for one whose contents are switched */
  full?: boolean | 'scroll';
}) {
  const { t } = useI18n();
  const sheet = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const closing = useRef<Animation | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  /** slide the sheet away (from wherever a drag left it), then let the owner unmount it */
  const close = useCallback(() => {
    const el = sheet.current;
    const bd = backdrop.current;
    // on its way out; but once it is down and its owner asked first, it can be closed again
    if (closing.current && closing.current.playState !== 'finished') return;
    closing.current?.cancel();
    if (!el || !bd || matchMedia('(prefers-reduced-motion: reduce)').matches) return closeRef.current();
    bd.classList.add('closing');
    const wide = matchMedia('(min-width: 700px)').matches;
    const from = getComputedStyle(el).transform;
    const anim = el.animate(
      wide
        ? [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.97)' }]
        : [{ transform: from === 'none' ? 'translateY(0)' : from }, { transform: 'translateY(100%)' }],
      { duration: wide ? 150 : 230, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' },
    );
    closing.current = anim;
    anim.onfinish = () => {
      if (!sheet.current) return; // gone already: something else was opened meanwhile, and that one stays
      closeRef.current();
      // an owner that keeps the sheet open after all gets it back
      window.setTimeout(() => {
        if (!sheet.current || closing.current !== anim) return;
        anim.cancel();
        backdrop.current?.classList.remove('closing');
        closing.current = null;
      }, 60);
    };
  }, []);
  useLayer(close);
  const drag = useSheetDrag(sheet, backdrop, close);

  return createPortal(
    <div ref={backdrop} className="sheet-backdrop" onClick={close}>
      <div ref={sheet} className={full ? `sheet full${full === 'scroll' ? ' scroll' : ''}` : 'sheet'} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" aria-hidden="true" {...drag} />
        <div className="sheet-head" {...drag}>
          <h2>{title}</h2>
          <div className="sheet-actions">
            {actions}
            <button className="icon-btn" onClick={close} aria-label={t('common.close')}>
              <Icon name="x" />
            </button>
          </div>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/**
 * Pull a bottom sheet down by its header to dismiss it: past a third of its height, or with a
 * quick flick, it goes; otherwise it springs back. The page behind brightens as it moves.
 */
function useSheetDrag(sheet: React.RefObject<HTMLDivElement | null>, backdrop: React.RefObject<HTMLDivElement | null>, close: () => void) {
  const st = useRef<{ id: number; y0: number; dy: number; t: number; v: number } | null>(null);

  const place = (dy: number, settle: boolean) => {
    const el = sheet.current;
    if (!el) return;
    el.style.transition = settle ? 'transform 0.32s var(--ease)' : 'none';
    el.style.transform = dy ? `translateY(${dy}px)` : '';
    backdrop.current?.style.setProperty('--dim', String(1 - Math.min(1, Math.max(0, dy) / el.offsetHeight)));
  };

  const end = (e: React.PointerEvent) => {
    const d = st.current;
    if (!d || d.id !== e.pointerId) return;
    st.current = null;
    const h = sheet.current?.offsetHeight ?? 400;
    if (d.dy > Math.min(160, h * 0.3) || (d.dy > 24 && d.v > 0.6)) close();
    else place(0, true);
  };

  return {
    onPointerDown(e: React.PointerEvent<HTMLElement>) {
      if (e.button !== 0 || (e.target as HTMLElement).closest('button, a, input, select, textarea')) return;
      if (matchMedia('(min-width: 700px)').matches) return; // a centred dialog there, nothing to pull
      st.current = { id: e.pointerId, y0: e.clientY, dy: 0, t: e.timeStamp, v: 0 };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch (e) {
        reportOnce('pointer.sheet', e);
        // the pointer is already gone
      }
    },
    onPointerMove(e: React.PointerEvent) {
      const d = st.current;
      if (!d || d.id !== e.pointerId) return;
      const raw = e.clientY - d.y0;
      const dy = raw >= 0 ? raw : -Math.sqrt(-raw) * 2; // a little give upwards, no more
      const dt = e.timeStamp - d.t;
      if (dt > 0) d.v = 0.8 * ((dy - d.dy) / dt) + 0.2 * d.v;
      d.dy = dy;
      d.t = e.timeStamp;
      place(dy, false);
    },
    onPointerUp: end,
    onPointerCancel: end,
  };
}

// ---------------------------------------------------------------------------
// Toasts + confirm
// ---------------------------------------------------------------------------

interface ToastMsg {
  id: number;
  text: string;
  tone: 'info' | 'error';
  actions: ToastAction[];
  /** how long it stays, in ms */
  life: number;
}

interface ToastAction {
  label: string;
  run(): void;
}

interface Feedback {
  toast(text: string, opts?: { life?: number; tone?: 'info' | 'error'; action?: ToastAction | ToastAction[] }): void;
  confirm(text: string, opts?: { danger?: boolean; ok?: string }): Promise<boolean>;
}

const FeedbackCtx = createContext<Feedback | null>(null);

function Dialog({ text, danger, ok, answer }: { text: string; danger?: boolean; ok?: string; answer(v: boolean): void }) {
  const { t } = useI18n();
  useLayer(() => answer(false));
  return (
    <div className="sheet-backdrop center" onClick={() => answer(false)}>
      <div className="dialog" role="alertdialog" onClick={(e) => e.stopPropagation()}>
        <p>{text}</p>
        <div className="row end gap">
          <button className="btn ghost" onClick={() => answer(false)}>
            {t('common.cancel')}
          </button>
          <button className={`btn ${danger ? 'danger' : 'primary'}`} onClick={() => answer(true)} autoFocus>
            {ok ?? t('common.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Closing something with words in it that were not saved asks first. */
export function useDiscard(unsaved: boolean, onClose: () => void): () => void {
  const { t } = useI18n();
  const { confirm } = useFeedback();
  return () => {
    if (!unsaved) return onClose();
    void confirm(t('common.discard'), { danger: true, ok: t('common.discardOk') }).then((yes) => yes && onClose());
  };
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const [paused, setPaused] = useState(false);
  const [ask, setAsk] = useState<{ text: string; danger?: boolean; ok?: string; resolve(v: boolean): void } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const left = useRef({ ms: 0, since: 0 });
  const seq = useRef(0);

  const arm = useCallback((id: number, ms: number) => {
    window.clearTimeout(timer.current);
    left.current = { ms, since: Date.now() };
    timer.current = window.setTimeout(() => setToast((cur) => (cur?.id === id ? null : cur)), ms);
  }, []);

  const show = useCallback<Feedback['toast']>(
    (text, opts) => {
      const actions = opts?.action ? ([] as ToastAction[]).concat(opts.action) : [];
      const msg: ToastMsg = { id: ++seq.current, text, tone: opts?.tone ?? 'info', actions, life: opts?.life ?? (actions.length ? 6000 : Math.min(5000, Math.max(3200, text.length * 180))) };
      setToast(msg);
      setPaused(false);
      arm(msg.id, msg.life);
    },
    [arm],
  );

  // a finger (or the mouse) on the toast holds it, so "undo" never runs out while you reach for it
  const hold = () => {
    if (!toast || paused) return;
    window.clearTimeout(timer.current);
    left.current.ms -= Date.now() - left.current.since;
    setPaused(true);
  };
  const release = () => {
    if (!toast || !paused) return;
    setPaused(false);
    arm(toast.id, Math.max(1200, left.current.ms));
  };

  const confirm = useCallback<Feedback['confirm']>(
    (text, opts) => new Promise<boolean>((resolve) => setAsk({ text, ...opts, resolve })),
    [],
  );

  const answer = (v: boolean) => {
    ask?.resolve(v);
    setAsk(null);
  };

  return (
    <FeedbackCtx.Provider value={{ toast: show, confirm }}>
      {children}
      {toast && (
        <div
          className={`toast ${toast.tone}${paused ? ' paused' : ''}`}
          role="status"
          key={toast.id}
          style={{ ['--life' as string]: `${toast.life}ms` }}
          onPointerEnter={hold}
          onPointerLeave={release}
        >
          <span>{toast.text}</span>
          {toast.actions.map((a) => (
            <button
              key={a.label}
              className="toast-action"
              onClick={() => {
                a.run();
                setToast(null);
              }}
            >
              {a.label}
            </button>
          ))}
          {toast.actions.length > 0 && <span className="toast-life" aria-hidden="true" />}
        </div>
      )}
      {ask && (
        <Dialog {...ask} answer={answer} />
      )}
    </FeedbackCtx.Provider>
  );
}

export function useFeedback(): Feedback {
  const v = useContext(FeedbackCtx);
  if (!v) throw new Error('FeedbackProvider missing');
  return v;
}

// ---------------------------------------------------------------------------
// Small controls
// ---------------------------------------------------------------------------

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  small,
  tabs,
}: {
  value: T;
  options: Array<{ value: T; label: ReactNode; count?: number }>;
  onChange(v: T): void;
  small?: boolean;
  /** page-level filter: text tabs with an underline instead of a pill switch */
  tabs?: boolean;
}) {
  // more tabs than fit: the chosen one is in sight
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const on = row.current?.querySelector<HTMLElement>('[aria-selected=true]');
    if (!tabs || !row.current || !on) return;
    const [box, tab] = [row.current.getBoundingClientRect(), on.getBoundingClientRect()];
    // only as far as it takes
    row.current.scrollLeft += Math.max(0, tab.right - box.right) + Math.min(0, tab.left - box.left);
  }, [tabs, value]);
  return (
    <div
      ref={row}
      className={`segmented${small ? ' small' : ''}${tabs ? ' tabs' : ''}${options.length > 4 ? ' many' : ''}`}
      role="tablist"
    >
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={o.value === value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
          {o.count != null && <span className="seg-count">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange(v: boolean): void; label: ReactNode }) {
  return (
    <label className="toggle">
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-track" aria-hidden="true">
        <span className="toggle-thumb" />
      </span>
    </label>
  );
}

export function Empty({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} size={36} />
      <p>{children}</p>
    </div>
  );
}
