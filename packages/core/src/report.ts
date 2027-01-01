import type { SupabaseClient } from '@supabase/supabase-js';
import { uuid, type KV } from './repo/repo';

/*
 * What goes wrong on people's devices, noted down and sent to the admins. Anything that catches an error calls
 * report(), also when the app copes with it: a failure nobody is told about is never repaired.
 *
 * Nobody's data goes along. Addresses, codes, ids and anything in Chinese (dish and food names) are taken out first.
 */

/** crash: a page could not be shown. network: no answer, or a server too busy to give one. */
export type ErrorLevel = 'crash' | 'error' | 'network';

export interface ErrorEntry {
  id: string;
  /** where in the app, e.g. "sync.refused.inv.add" */
  place: string;
  level: ErrorLevel;
  message: string;
  stack: string | null;
  context: Record<string, string>;
  times: number;
  /** ISO */
  at: string;
}

type Sink = (place: string, error: unknown, level?: ErrorLevel) => void;
let sink: Sink | null = null;

/** Where report() goes. Nothing is noted down until this was called. */
export function onReport(fn: Sink | null): void {
  sink = fn;
}

/** Note that something went wrong. Never throws, whatever it is given. */
export function report(place: string, error: unknown, level?: ErrorLevel): void {
  try {
    sink?.(place, error, level);
  } catch {
    /* an error about errors helps nobody */
  }
}

/** report() for what would come back at every turn, such as blocked storage: once until the app is opened again. */
const said = new Set<string>();
export function reportOnce(place: string, error: unknown, level?: ErrorLevel): void {
  if (said.has(place)) return;
  said.add(place);
  report(place, error, level);
}

/** `text` without anything that says who somebody is or what they have at home */
export function scrub(text: string): string {
  return text
    .replace(/\b(https?|blob|capacitor):\/\/[^\s"'()<>]+/g, (u) => u.replace(/[?#][^:\s]*/, ''))
    .replace(/[\w.+-]+(@|%40)[\w-]+(\.[\w-]+)+/g, '<mail>')
    .replace(/\beyJ[\w-]+(\.[\w-]*)*/g, '<token>')
    .replace(/\bsb_(publishable|secret)_[\w-]+/g, '<key>')
    .replace(/\bdata:[^\s"')]+/g, '<data>')
    .replace(/\b(join|code|token)=\w+/gi, '$1=<code>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<id>')
    .replace(/\b\d{6,}\b/g, '<number>')
    // the database quotes values the same way as names of its own; only those after one of these words are kept
    .replace(/(\b(?:relation|column|table|constraint|function|policy|role|type|schema|index) )?"([^"\n]*)"/g, (all, kind: string | undefined) => (kind ? all : '"…"'))
    .replace(/[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]+/g, '…');
}

const text = (x: unknown): string => {
  if (typeof x === 'string') return x;
  const m = (x as { message?: unknown } | null)?.message;
  if (typeof m === 'string' && m) return m;
  return String(x);
};

const NO_ANSWER = /failed to fetch|fetch failed|load failed|networkerror|network request failed|network connection was lost|the internet connection appears|timed? ?out|aborted|importing a module script failed|dynamically imported module/i;

export function levelOf(error: unknown): ErrorLevel {
  const e = error as { name?: unknown; status?: unknown } | null;
  if (e?.name === 'SyncError' || e?.name === 'ServerError') {
    const status = Number(e.status);
    if (!status || [408, 425, 502, 503, 504].includes(status)) return 'network';
    return 'error';
  }
  if (e?.name === 'AbortError' || e?.name === 'AuthRetryableFetchError' || NO_ANSWER.test(text(error))) return 'network';
  return 'error';
}

/** names that say nothing the message does not */
const OURS = /^(Error|SyncError|ServerError|Postgrest\w*|Auth\w*|Object)$/;

const KEY = 'cooktell.errors';
/** kept until they are sent */
const KEEP = 60;
const BATCH = 20;
/** the same thing again within this long only counts */
const SAME_MS = 10 * 60_000;
/** one failure passes several places on its way up; later ones within this long belong to the first */
const ECHO_MS = 3_000;
const SEND_AFTER_MS = 2_000;
const RETRY_MS = 60_000;

/** sent: they arrived. drop: the server will never take them. later: try again. */
export type SendResult = 'sent' | 'drop' | 'later';

export interface ErrorLogOptions {
  storage: KV;
  /** about the device and the page, as it is when something goes wrong */
  context(): Record<string, string>;
  send(entries: ErrorEntry[]): Promise<SendResult>;
  online?(): boolean;
  now?(): number;
}

/** Errors on their way to the server. They survive closing the app, which is often what follows. */
export class ErrorLog {
  private entries: ErrorEntry[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private sending = false;

  constructor(private opts: ErrorLogOptions) {
    try {
      const old = JSON.parse(opts.storage.getItem(KEY) ?? '[]');
      if (Array.isArray(old)) this.entries = old.filter((e) => typeof e?.id === 'string' && typeof e.place === 'string').slice(-KEEP);
    } catch {
      /* unreadable: start anew */
    }
    if (this.entries.length) this.plan(SEND_AFTER_MS);
  }

  private now = () => this.opts.now?.() ?? Date.now();
  private online = () => this.opts.online?.() !== false;

  add(place: string, error: unknown, level: ErrorLevel = levelOf(error)): void {
    // without a connection nothing can be reached, and that is no fault of anything
    if (level === 'network' && !this.online()) return;
    const name = (error as { name?: unknown } | null)?.name;
    const plain = text(error);
    const message = scrub(typeof name === 'string' && !OURS.test(name) && !plain.startsWith(name) ? `${name}: ${plain}` : plain).slice(0, 500);
    const now = this.now();
    const age = (e: ErrorEntry) => now - Date.parse(e.at);

    const same = this.entries.find((e) => e.place === place && e.message === message && age(e) < SAME_MS);
    if (same) {
      same.times++;
      this.save();
      return;
    }
    const echo = (a: string, b: string) => b.length > 3 && a.endsWith(b);
    const first = this.entries.find((e) => age(e) < ECHO_MS && (echo(e.message, message) || echo(message, e.message)));
    if (first) {
      const also = (first.context.also ?? '').split(' ').filter(Boolean);
      if (!also.includes(place)) first.context.also = [...also, place].join(' ').slice(0, 300);
      if (level === 'crash') first.level = 'crash';
      this.save();
      return;
    }

    const stack = (error as { stack?: unknown } | null)?.stack;
    let context: Record<string, string> = {};
    try {
      context = this.opts.context();
    } catch {
      /* better without than not at all */
    }
    const code = (error as { code?: unknown } | null)?.code;
    const status = (error as { status?: unknown } | null)?.status;
    if (code) context.code = String(code).slice(0, 40);
    if (status) context.status = String(status).slice(0, 10);
    this.entries.push({
      id: uuid(),
      place: scrub(place).slice(0, 80),
      level,
      message,
      stack: typeof stack === 'string' ? scrub(stack).slice(0, 3000) : null,
      context,
      times: 1,
      at: new Date(now).toISOString(),
    });
    if (this.entries.length > KEEP) {
      // what matters least goes first
      const order: ErrorLevel[] = ['network', 'error', 'crash'];
      const drop = order.map((l) => this.entries.findIndex((e) => e.level === l)).find((i) => i >= 0)!;
      this.entries.splice(drop, 1);
    }
    this.save();
    this.plan(SEND_AFTER_MS);
  }

  /** Send what there is now, e.g. when the connection is back. */
  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.sending || !this.entries.length || !this.online()) return;
    this.sending = true;
    const batch = this.entries.slice(0, BATCH).map((e) => ({ ...e, context: { ...e.context } }));
    let result: SendResult = 'later';
    try {
      result = await this.opts.send(batch);
    } catch {
      /* later */
    }
    this.sending = false;
    if (result === 'later') return this.plan(RETRY_MS);
    const was = new Map(batch.map((e) => [e.id, e.times]));
    this.entries = this.entries.flatMap((e) => {
      const times = was.get(e.id);
      if (times === undefined) return [e];
      // it went on happening meanwhile: the rest is a report of its own
      return e.times > times ? [{ ...e, id: uuid(), times: e.times - times }] : [];
    });
    this.save();
    if (this.entries.length) this.plan(SEND_AFTER_MS);
  }

  /** still to be sent */
  waiting(): readonly ErrorEntry[] {
    return this.entries;
  }

  private plan(ms: number) {
    this.timer ??= setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, ms);
  }

  private save() {
    try {
      if (this.entries.length) this.opts.storage.setItem(KEY, JSON.stringify(this.entries));
      else this.opts.storage.removeItem(KEY);
    } catch {
      /* storage full or blocked: they are still sent if the app stays open */
    }
  }
}

// ---- the server ------------------------------------------------------------------------------------------------

/** Never to be reported itself: a failure to report would report itself for ever. */
export const REPORT_CALL = 'report_errors';

export async function sendErrors(sb: SupabaseClient, entries: ErrorEntry[]): Promise<SendResult> {
  const { error, status } = await sb.rpc(REPORT_CALL, { p_items: entries });
  if (!error) return 'sent';
  return status === 400 || status === 413 || status === 422 ? 'drop' : 'later';
}

/** One kind of error with all its reports, as the admins see it. */
export interface Problem {
  fingerprint: string;
  place: string;
  level: ErrorLevel;
  message: string;
  stack: string | null;
  context: Record<string, string>;
  times: number;
  /** signed-in people who had it */
  people: number;
  first_at: string;
  last_at: string;
  last_received: string;
  handled_at: string | null;
  open: boolean;
}

const LEVELS: ErrorLevel[] = ['crash', 'error', 'network'];

/** Worst first: crashes, then what hit most people, then what happened last. */
export function sortProblems(list: readonly Problem[]): Problem[] {
  return [...list].sort(
    (a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || b.people - a.people || b.last_at.localeCompare(a.last_at),
  );
}

async function call<T>(sb: SupabaseClient, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

export const adminProblems = async (sb: SupabaseClient) => (await call<Problem[] | null>(sb, 'admin_errors')) ?? [];
/** null for everybody who is not an admin */
export const adminProblemsOpen = (sb: SupabaseClient) => call<number | null>(sb, 'admin_errors_open');
/** `handled` false takes it back. What arrives after this report opens it again. */
export const handleProblem = (sb: SupabaseClient, p: Problem, handled: boolean) =>
  call<boolean>(sb, 'admin_error_handled', { p_fingerprint: p.fingerprint, p_seen: handled ? p.last_received : null });

/** Delete the account of whoever is signed in, for good. */
export const deleteAccount = (sb: SupabaseClient) => call<void>(sb, 'delete_my_account');
