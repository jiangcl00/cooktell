import { expect, it } from 'vitest';
import { applyMutation, emptyData, familyLabel, primaryFamily, type Family, type PersonalSettings } from '../src';

const family = (id: string, personal: Record<string, PersonalSettings> = {}) => ({ id, name: `家 ${id}`, settings: { personal } }) as unknown as Family;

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

it('one family at most opens first: the latest answer counts', () => {
  expect(primaryFamily([], 'a')).toBeNull();
  expect(primaryFamily([family('1'), family('2')], 'a')).toBeNull();
  const one = family('1', { a: { primary: true, primaryAt: 10 }, b: { primary: true, primaryAt: 99 } });
  const two = family('2', { a: { primary: true, primaryAt: 20 } });
  expect(primaryFamily([one, two], 'a')?.id).toBe('2');
  expect(primaryFamily([two, one], 'a')?.id).toBe('2');
  expect(primaryFamily([one, two], 'b')?.id).toBe('1');
  expect(primaryFamily([one, two], null)).toBeNull();
  // turned off again: none, not the one chosen before
  expect(primaryFamily([one, family('2', { a: { primary: false, primaryAt: 30 } })], 'a')).toBeNull();
});
