import { expect, it } from 'vitest';
import { changeCount, CHANGELOG, newestChanges } from '../src';

it('the newest day comes first, and every line is in both languages', () => {
  const days = CHANGELOG.map((d) => d.day);
  expect(days).toEqual([...new Set(days)].sort().reverse());
  for (const i of CHANGELOG.flatMap((d) => d.items)) for (const s of [...i.zh, ...i.en]) expect(s.trim()).not.toBe('');
});

it('names the lines someone has not seen', () => {
  const log = [
    { day: '2026-01-02', items: [{ zh: ['丙', ''], en: ['c', ''] }] },
    { day: '2026-01-01', items: [{ zh: ['乙', ''], en: ['b', ''] }, { zh: ['甲', ''], en: ['a', ''] }] },
  ] as typeof CHANGELOG;
  expect(changeCount(log)).toBe(3);
  expect(newestChanges(log, 2, 'zh')).toEqual(['丙', '乙']);
  expect(newestChanges(log, -1, 'zh')).toEqual([]);
});
