import { report, SNAPSHOT_PREFIX, translate, type MessageKey } from '@cooktell/core';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { safeStorage } from './config';

const AGAIN = 'cooktell.crashed';
/** crashing again this soon after starting anew: starting anew does not help */
const SOON_MS = 5 * 60_000;

/** When it crashed last in this tab; notes down that it did now. */
function crashedBefore(): boolean {
  try {
    const last = Number(sessionStorage.getItem(AGAIN) ?? 0);
    sessionStorage.setItem(AGAIN, String(Date.now()));
    return Date.now() - last < SOON_MS;
  } catch {
    return false;
  }
}

/** Drop what this device keeps only for speed. Unsent changes, the sign-in and the demo's data stay. */
async function startClean() {
  try {
    const ls = window.localStorage;
    const keys = Array.from({ length: ls.length }, (_, i) => ls.key(i) ?? '');
    for (const k of keys) if (k.startsWith(SNAPSHOT_PREFIX) || /^cooktell\.(shared|families)\./.test(k)) ls.removeItem(k);
    for (const k of await caches.keys()) await caches.delete(k);
  } catch (e) {
    report('crash.clean', e);
  }
  location.reload();
}

interface Props {
  place: string;
  /** one page of the app: the rest stays usable */
  page?: boolean;
  children: ReactNode;
}

/**
 * Shows something instead of a white screen when drawing a page fails, and notes it down. Uses nothing of the app
 * around it, which may be what failed.
 */
export class Boundary extends Component<Props, { failed: boolean; again: boolean }> {
  state = { failed: false, again: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidMount() {
    document.documentElement.dataset.started = ''; // see index.html
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    const stack = `${(error as Error)?.stack ?? ''}\n--${info.componentStack ?? ''}`;
    report(this.props.place, { name: (error as Error)?.name, message: (error as Error)?.message ?? String(error), stack }, 'crash');
    if (!this.props.page) this.setState({ again: crashedBefore() });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const lang = safeStorage.getItem('cooktell.lang') === 'en' ? 'en' : 'zh';
    const t = (k: MessageKey) => translate(lang, k);
    return (
      <div className={this.props.page ? 'crash card' : 'crash splash'} role="alert">
        {!this.props.page && <img src="./favicon.svg" alt="" width={56} height={56} />}
        <h2>{t(this.props.page ? 'crash.pageTitle' : 'crash.title')}</h2>
        <p className="muted">{t('crash.body')}</p>
        {this.props.page ? (
          <button className="btn primary" onClick={() => this.setState({ failed: false })}>
            {t('common.retry')}
          </button>
        ) : (
          <button className="btn primary" onClick={() => location.reload()}>
            {t('crash.reload')}
          </button>
        )}
        {this.state.again && (
          <>
            <p className="muted small">{t('crash.cleanHint')}</p>
            <button className="btn ghost" onClick={() => void startClean()}>
              {t('crash.clean')}
            </button>
          </>
        )}
      </div>
    );
  }
}
