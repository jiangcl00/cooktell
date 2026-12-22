/**
 * Timers hidden in recipe steps: "腌10分钟", "大火蒸8–10分钟", "simmer for 20 minutes".
 * Cook mode turns each into a tap-to-start countdown. A range starts at its low end, the
 * moment worth checking the pot.
 */
export interface StepTimer {
  /** the words as the step wrote them, e.g. "8–10分钟" */
  label: string;
  seconds: number;
}

const DURATION =
  /(\d+(?:\.\d+)?)(?:\s*[-–~～至到]\s*(\d+(?:\.\d+)?))?\s*(小时|分钟|秒钟?|hours?|hrs?|minutes?|mins?|seconds?|secs?)(?![a-z])/gi;

const UNIT_SECONDS: Array<[RegExp, number]> = [
  [/^(小时|hours?|hrs?)$/i, 3600],
  [/^(分钟|minutes?|mins?)$/i, 60],
  [/^(秒钟?|seconds?|secs?)$/i, 1],
];

export function stepTimers(text: string): StepTimer[] {
  const out: StepTimer[] = [];
  for (const m of text.matchAll(DURATION)) {
    const unit = UNIT_SECONDS.find(([re]) => re.test(m[3]))?.[1];
    if (!unit) continue;
    const seconds = Math.round(Number(m[1]) * unit);
    // a few seconds is not worth a timer; overnight is not a countdown
    if (seconds < 10 || seconds > 6 * 3600) continue;
    const label = m[0].trim();
    if (!out.some((t) => t.label === label)) out.push({ label, seconds });
  }
  return out;
}

/** 90 → "1:30", 3725 → "1:02:05" */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
