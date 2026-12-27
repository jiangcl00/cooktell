// Cuts the handful of Chinese characters used in page titles and the plan's day names out of
// Noto Serif SC SemiBold. The mastheads get a real serif for a few KB, instead of the
// megabytes a full CJK web font costs. Runs before dev and build, so the font always covers
// the current strings; add a key to KEYS when a new string should use the title face.
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import subsetFont from 'subset-font';

const KEYS = [
  'cook.title',
  'plan.title',
  'tab.inventory',
  'shop.title',
  'tab.family',
  'auth.title',
  'auth.invitedTitle',
  'setup.title',
  'setup.invited',
  'setup.choose',
  'welcome.food.title',
  'welcome.avoid.title',
  'welcome.tonight.title',
  'welcome.invite.title',
  'welcome.join.title',
  'day.today',
  'day.tomorrow',
  'day.after',
  ...Array.from({ length: 7 }, (_, i) => `day.w${i}`),
];

const here = new URL('.', import.meta.url);
const i18n = await readFile(new URL('../../../packages/core/src/i18n.ts', here), 'utf8');
const zh = i18n.slice(i18n.indexOf('const zh = {'), i18n.indexOf('const en:'));
const text = KEYS.map((k) => {
  const m = zh.match(new RegExp(`'${k.replace('.', '\\.')}': '([^']*)'`));
  if (!m) throw new Error(`title-font: no zh string for ${k}`);
  return m[1];
}).join('');
const chars = [...new Set(text)].filter((c) => c.codePointAt(0) > 0x2e80).sort().join('');

const require = createRequire(import.meta.url);
const src = await readFile(require.resolve('@fontsource/noto-serif-sc/files/noto-serif-sc-chinese-simplified-600-normal.woff2'));
const out = await subsetFont(src, chars, { targetFormat: 'woff2' });
const dest = new URL('../src/fonts/title-zh.woff2', here);
const old = await readFile(dest).catch(() => null);
if (!old || !old.equals(out)) await writeFile(dest, out);
console.log(`title-font: ${chars.length} glyphs, ${out.length} bytes`);
