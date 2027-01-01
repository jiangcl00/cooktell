import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorLog, levelOf, onReport, PRIVACY, report, scrub, sortProblems, SyncError, type ErrorEntry, type KV, type Problem, type SendResult } from '../src';

class MemKV implements KV {
  m = new Map<string, string>();
  getItem = (k: string) => this.m.get(k) ?? null;
  setItem = (k: string, v: string) => void this.m.set(k, v);
  removeItem = (k: string) => void this.m.delete(k);
}

const sent: ErrorEntry[][] = [];
let answer: SendResult = 'sent';
let online = true;
const make = (storage: KV = new MemKV()) =>
  new ErrorLog({ storage, context: () => ({ page: 'cook' }), online: () => online, send: async (e) => (sent.push(e), answer) });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime('2027-01-01T10:00:00Z');
  sent.length = 0;
  answer = 'sent';
  online = true;
});
afterEach(() => {
  vi.useRealTimers();
  onReport(null);
});

describe('what leaves the device', () => {
  it('has no addresses, codes, ids or names of food in it', () => {
    expect(scrub('no user mum.li+x@example.test')).toBe('no user <mail>');
    expect(scrub('invalid input syntax for type numeric: "红烧肉"')).toBe('invalid input syntax for type numeric: "…"');
    expect(scrub('bad value "milk"')).toBe('bad value "…"');
    expect(scrub('column "quantity" of relation "inventory_items"')).toBe('column "quantity" of relation "inventory_items"');
    expect(scrub('找不到 番茄炒蛋 here')).toBe('… … here');
    expect(scrub('GET https://x.test/a/b?email=a%40b.co&x=1 failed')).toBe('GET https://x.test/a/b failed');
    expect(scrub('at f (https://x.test/assets/index-ab.js:1:234)')).toBe('at f (https://x.test/assets/index-ab.js:1:234)');
    expect(scrub('https://x.test/#join=ABC234')).not.toContain('ABC234');
    expect(scrub('join=ABC234')).toBe('join=<code>');
    expect(scrub('code 12345678 id 11111111-1111-4111-8111-111111111111')).toBe('code <number> id <id>');
    expect(scrub('Bearer eyJhbGciOi.eyJzdWIi.sig-x')).toBe('Bearer <token>');
    expect(scrub("Cannot read properties of undefined (reading 'name')")).toBe("Cannot read properties of undefined (reading 'name')");
  });

  it('is scrubbed in the stack and the place as well', () => {
    const log = make();
    const e = new Error('x 鸡蛋');
    e.stack = 'Error: x 鸡蛋\n at a@b.co';
    log.add('page.库存', e);
    expect(JSON.stringify(log.waiting())).not.toMatch(/鸡蛋|库存|a@b/);
  });
});

describe('the error log', () => {
  it('sends once, and counts what comes again', async () => {
    const log = make();
    for (let i = 0; i < 5; i++) log.add('a', new Error('boom'));
    log.add('b', new TypeError('other thing'));
    await vi.advanceTimersByTimeAsync(3_000);
    expect(sent).toHaveLength(1);
    expect(sent[0].map((e) => [e.place, e.message, e.times])).toEqual([['a', 'boom', 5], ['b', 'TypeError: other thing', 1]]);
    expect(log.waiting()).toEqual([]);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(sent).toHaveLength(1);
  });

  it('takes one failure seen at several places for one', () => {
    const log = make();
    log.add('server.rpc.bump', Object.assign(new Error('not allowed'), { name: 'ServerError', status: 403, code: '42501' }));
    log.add('sync.refused.inv.bump', new SyncError('not allowed', 403, '42501'));
    log.add('change.inv.bump', new SyncError('not allowed', 403, '42501'));
    expect(log.waiting()).toHaveLength(1);
    expect(log.waiting()[0]).toMatchObject({ place: 'server.rpc.bump', level: 'error', context: { also: 'sync.refused.inv.bump change.inv.bump', code: '42501', status: '403', page: 'cook' } });
    vi.advanceTimersByTime(10_000);
    log.add('elsewhere', new Error('not allowed'));
    expect(log.waiting().length).toBeGreaterThanOrEqual(1);
  });

  it('keeps them over a restart and until there is a connection', async () => {
    const kv = new MemKV();
    answer = 'later';
    const log = make(kv);
    log.add('a', new Error('boom'));
    await vi.advanceTimersByTimeAsync(3_000);
    expect(sent).toHaveLength(1);
    const next = make(kv);
    answer = 'sent';
    online = false;
    await vi.advanceTimersByTimeAsync(3_000);
    expect(next.waiting()).toHaveLength(1);
    online = true;
    await next.flush();
    expect(next.waiting()).toEqual([]);
    expect(sent.at(-1)![0].id).toBe(sent[0][0].id); // the server knows it by this
    expect(kv.m.size).toBe(0);
  });

  it('says nothing about a missing connection, but does about a server that does not answer', () => {
    online = false;
    const log = make();
    log.add('x', new TypeError('Failed to fetch'));
    expect(log.waiting()).toEqual([]);
    log.add('x', new Error('a real one'));
    online = true;
    log.add('y', new TypeError('Failed to fetch'));
    expect(log.waiting().map((e) => e.level)).toEqual(['error', 'network']);
  });

  it('reports what went on while it was sending', async () => {
    const log = make();
    let arrived: () => void = () => undefined;
    const slow = new ErrorLog({ storage: new MemKV(), context: () => ({}), send: async (e) => (sent.push(e), new Promise((r) => (arrived = () => r('sent')))) });
    slow.add('a', new Error('boom'));
    const going = slow.flush();
    slow.add('a', new Error('boom'));
    slow.add('a', new Error('boom'));
    arrived();
    await going;
    expect(slow.waiting()).toHaveLength(1);
    expect(slow.waiting()[0].times).toBe(2);
    expect(slow.waiting()[0].id).not.toBe(sent[0][0].id);
    expect(log.waiting()).toEqual([]);
  });

  it('does not grow without end, and keeps crashes longest', () => {
    const log = make();
    online = true;
    log.add('first', new Error('the crash'), 'crash');
    for (let i = 0; i < 200; i++) log.add(`p${i}`, new Error(`number ${'x'.repeat(i + 4)}y`));
    expect(log.waiting().length).toBe(60);
    expect(log.waiting()[0].level).toBe('crash');
  });

  it('copes with blocked storage, a broken copy and anything thrown at it', () => {
    const blocked: KV = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); }, removeItem: () => { throw new Error('no'); } };
    const log = make(blocked);
    onReport((...a) => log.add(...a));
    for (const x of [undefined, null, 'text', 42, {}, { message: 7 }, Object.create(null)]) expect(() => report('odd', x)).not.toThrow();
    expect(log.waiting().length).toBeGreaterThan(0);
    const kv = new MemKV();
    kv.setItem('cooktell.errors', '{broken');
    expect(make(kv).waiting()).toEqual([]);
  });

  it('tells a server that is down from one that refuses', () => {
    expect(levelOf(new SyncError('', 0))).toBe('network');
    expect(levelOf(new SyncError('', 503))).toBe('network');
    expect(levelOf(new SyncError('', 429))).toBe('error');
    expect(levelOf(new SyncError('', 500))).toBe('error');
    expect(levelOf(new TypeError('Load failed'))).toBe('network');
    expect(levelOf(new TypeError('x is not a function'))).toBe('error');
  });
});

it('shows the admins crashes first, then what hits most people', () => {
  const p = (fingerprint: string, level: Problem['level'], people: number, last_at = '2027-01-01') => ({ fingerprint, level, people, last_at }) as Problem;
  expect(sortProblems([p('a', 'network', 9), p('b', 'error', 1), p('c', 'error', 3), p('d', 'crash', 0)]).map((x) => x.fingerprint)).toEqual(['d', 'c', 'b', 'a']);
});

it('says the same about privacy in both languages', () => {
  expect(PRIVACY.en.map((s) => s.lines.length)).toEqual(PRIVACY.zh.map((s) => s.lines.length));
});
