import type { MessageKey } from '@cooktell/core';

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

export function sayError(t: (key: MessageKey, vars?: Record<string, string | number>) => string, e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  const key = KNOWN.find(([re]) => re.test(msg))?.[1];
  return key ? t(key) : t('common.error', { msg });
}
