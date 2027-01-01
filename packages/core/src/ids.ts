import { tsMs } from './dates';
import type { PlanItem } from './types';

/** The same id for the same text on every phone, in the form of a UUID. Not for secrets. */
export function idFrom(text: string): string {
  let [a, b, c, d] = [1779033703, 3144134277, 1013904242, 2773480762];
  for (let i = 0; i < text.length; i++) {
    const k = text.charCodeAt(i);
    a = b ^ Math.imul(a ^ k, 597399067);
    b = c ^ Math.imul(b ^ k, 2869860233);
    c = d ^ Math.imul(c ^ k, 951274213);
    d = a ^ Math.imul(d ^ k, 2716044179);
  }
  a = Math.imul(c ^ (a >>> 18), 597399067);
  b = Math.imul(d ^ (b >>> 22), 2869860233);
  c = Math.imul(a ^ (c >>> 17), 951274213);
  d = Math.imul(b ^ (d >>> 19), 2716044179);
  a ^= b ^ c ^ d;
  const hex = [a, b ^ a, c ^ a, d ^ a].map((n) => (n >>> 0).toString(16).padStart(8, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Id for cooking this planned dish now. Two phones that tap "cooked" on the same dish make the same one, and the server
 * applies an id once: the food is taken off once. Taking the cooking back changes the row, and with it the next id.
 */
export function cookingId(plan: Pick<PlanItem, 'id' | 'updated_at'>): string {
  return idFrom(`cook:${plan.id}:${tsMs(plan.updated_at)}`);
}
