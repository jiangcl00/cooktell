import { expect, it } from 'vitest';
import { applyMutation, emptyData, familyLabel, hasToured, primaryFamily, type Family, type PersonalSettings } from '../src';

const family = (id: string, personal: Record<string, PersonalSettings> = {}, created_by = 'x') =>
  ({ id, name: `家 ${id}`, settings: { personal }, created_by, created_at: `2026-12-0${id === 'f' ? 1 : id}T00:00:00Z` }) as unknown as Family;

it("a member's own name for the family is theirs alone", () => {
  let d = { ...emptyData(), family: family('f', { a: { health: true } }) };
  const ctx = { now: '', userId: 'a', familyId: 'f' };
  d = applyMutation(d, { t: 'mine.set', user: 'a', settings: { familyNick: '爸妈家' } }, ctx) as typeof d;
  expect(familyLabel(d.family, 'a')).toBe('爸妈家');
  expect(familyLabel(d.family, 'b')).toBe('家 f');
  expect(d.family.name).toBe('家 f');
  expect(d.family.settings.personal!.a.health).toBe(true);
  d = applyMutation(d, { t: 'mine.set', user: 'a', settings: { familyNick: '' } }, ctx) as typeof d;
  expect(familyLabel(d.family, 'a')).toBe('家 f');
});

it('the family that opens first: the latest choice counts', () => {
  expect(primaryFamily([], 'a')).toBeNull();
  const one = family('1', { a: { primary: true, primaryAt: 10 }, b: { primary: true, primaryAt: 99 } });
  const two = family('2', { a: { primary: true, primaryAt: 20 } });
  expect(primaryFamily([one, two], 'a')?.id).toBe('2');
  expect(primaryFamily([two, one], 'a')?.id).toBe('2');
  expect(primaryFamily([one, two], 'b')?.id).toBe('1');
});

it('nobody has to choose: it is the family they created, else the oldest', () => {
  expect(primaryFamily([family('1'), family('2', {}, 'a'), family('3', {}, 'a')], 'a')?.id).toBe('2');
  expect(primaryFamily([family('3', {}, 'a'), family('2', {}, 'a')], 'a')?.id).toBe('2');
  expect(primaryFamily([family('2'), family('1')], 'a')?.id).toBe('1');
  // a choice goes before what they created; switched off in an earlier version, it is as if they never chose
  const mine = family('2', {}, 'a');
  expect(primaryFamily([family('1', { a: { primary: true, primaryAt: 10 } }), mine], 'a')?.id).toBe('1');
  expect(primaryFamily([family('1', { a: { primary: false, primaryAt: 30 } }), mine], 'a')?.id).toBe('2');
});

it('the welcome is once per person, whichever family it was in', () => {
  const seen = family('1', { a: { toured: true } });
  const other = family('2', { a: { health: true } });
  expect(hasToured([other, seen], 'a')).toBe(true);
  expect(hasToured([other], 'a')).toBe(false);
  expect(hasToured([other, seen], 'b')).toBe(false);
  expect(hasToured([null, seen], null)).toBe(false);
});
