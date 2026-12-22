/** Local calendar date as YYYY-MM-DD. */
export function todayStr(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function utc(date: string): number {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / 86_400_000);
}

export function addDays(date: string, n: number): string {
  const t = new Date(utc(date) + n * 86_400_000);
  return t.toISOString().slice(0, 10);
}

/** Robust timestamp → ms for ordering rows from PostgREST and Realtime (which format timestamptz differently). */
export function tsMs(ts: string | null | undefined): number {
  if (!ts) return 0;
  let s = ts.trim().replace(' ', 'T');
  s = s.replace(/(\.\d{3})\d+/, '$1');
  if (/[+-]\d\d$/.test(s)) s += ':00';
  const v = Date.parse(s);
  return Number.isNaN(v) ? Number.MAX_SAFE_INTEGER : v;
}
