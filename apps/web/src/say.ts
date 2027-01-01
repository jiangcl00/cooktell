import { expiryState, type InventoryItem, type MessageKey } from '@cooktell/core';

/** What servers and browsers say in English, and what it means for the one who reads it */
const KNOWN: [RegExp, MessageKey][] = [
  [/token has expired|otp.*(?:expired|invalid)|invalid otp/i, 'err.code'],
  [/invalid invite code/i, 'err.invite'],
  [/for security purposes|rate limit|too many requests/i, 'err.tooSoon'],
  [/error sending/i, 'err.mail'],
  [/validate email|email address.*invalid|invalid.*email/i, 'err.email'],
  [/failed to fetch|networkerror|load failed|network request failed|aborted|timed? ?out/i, 'err.network'],
  [/not a member of this family/i, 'err.notMember'],
  [/not signed in|sign in first|jwt/i, 'err.signIn'],
];

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

/** How long something keeps, in words; null when nobody knows */
export function sayKeeps(t: T, item: Pick<InventoryItem, 'expires_on'>, today: string): string | null {
  const { state, days } = expiryState(item, today);
  if (days == null) return null;
  if (state === 'expired') return t('inv.expired');
  if (state === 'today') return t('inv.expiresToday');
  if (state === 'soon') return days === 1 ? t('inv.expiresTomorrow') : t('inv.expiresIn', { n: days });
  return days <= 60 ? t('inv.keepsDays', { n: days }) : t('inv.keepsMonths', { n: Math.round(days / 30) });
}

export function sayError(t: T, e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  const key = KNOWN.find(([re]) => re.test(msg))?.[1];
  return key ? t(key) : t('common.error', { msg });
}
