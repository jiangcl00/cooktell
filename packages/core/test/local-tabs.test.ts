import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocalFamilyRepo } from '../src';

/** One browser's storage as seen by two tabs: what one writes reaches the other only after `arrive()`. */
function browser() {
  const tab = () => {
    const m = new Map<string, string>();
    const writes: string[] = [];
    return { m, writes, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void (writes.push(k), m.set(k, v)), removeItem: (k: string) => void m.delete(k) };
  };
  const a = tab();
  const b = tab();
  return { a, b, arrive: () => a.m.forEach((v, k) => b.m.set(k, v)) };
}

const repos: LocalFamilyRepo[] = [];
let n = 0;
const open = (storage: ReturnType<typeof browser>['a'], channel: string) => {
  const r = new LocalFamilyRepo({ storage, channel, key: 'k' });
  repos.push(r);
  return r;
};
const add = (r: LocalFamilyRepo, name: string) =>
  r.mutate({ t: 'inv.add', items: [{ id: name, name, ingredient_key: null, quantity: 3, unit: 'pcs', location: 'fridge', expires_on: null }] });
const has = (r: LocalFamilyRepo, name: string) => r.getState().inventory.some((i) => i.name === name);

describe('two tabs of the demo', () => {
  afterEach(() => {
    repos.splice(0).forEach((r) => r.dispose());
    vi.unstubAllGlobals();
  });

  it('a change shows even when the word of it is faster than the storage', async () => {
    const { a, b, arrive } = browser();
    const channel = `t${n++}`;
    const one = open(a, channel);
    arrive();
    const two = open(b, channel);
    await add(one, '苹果');
    await vi.waitFor(() => expect(has(two, '苹果')).toBe(true));
    await add(two, '梨');
    await vi.waitFor(() => expect(has(one, '梨')).toBe(true));
    expect(has(one, '苹果')).toBe(true);
  });

  it('a tab that was still opening catches up, and does not write old data back', async () => {
    const page = new EventTarget();
    vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
    vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page));
    const { a, b, arrive } = browser();
    const one = open(a, `t${n++}`);
    arrive();
    await add(one, '苹果');
    const two = open(b, `t${n++}`); // missed the message
    expect(b.writes).toEqual([]);
    expect(has(two, '苹果')).toBe(false);
    arrive();
    page.dispatchEvent(Object.assign(new Event('storage'), { key: 'other' }));
    expect(has(two, '苹果')).toBe(false);
    page.dispatchEvent(Object.assign(new Event('storage'), { key: 'k' }));
    expect(has(two, '苹果')).toBe(true);
  });
});
