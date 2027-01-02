import { resolveIngredientKey } from './catalog';
import { addDays, todayStr } from './dates';
import { isHomeName } from './home';
import { parseUsReceipt } from './receipt';
import type { Location } from './types';
import { parseUnit, unitWords, type UnitCode } from './units';

export interface ParsedLine {
  name: string;
  key: string | null;
  qty: number | null;
  unit: UnitCode | null;
  optional: boolean;
  /** said along with it: "牛腱 2个 冷冻" */
  location?: Location;
  /** and how long it keeps: "牛奶 1瓶 1月10日到期" */
  expires?: string;
}

const CN_DIGIT: Record<string, number> = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

/** 一 / 两 / 十二 / 二十 / 半 → number */
export function parseChineseNumber(s: string): number | null {
  if (s === '半') return 0.5;
  if (s.length === 1 && s in CN_DIGIT) return CN_DIGIT[s];
  const hundred = /^([一二两三四五六七八九])百(?:([一二三四五六七八九])十?)?$/.exec(s);
  if (hundred) return CN_DIGIT[hundred[1]] * 100 + (hundred[2] ? CN_DIGIT[hundred[2]] * 10 : 0);
  const m = /^([一二两三四五六七八九])?十([一二三四五六七八九])?$/.exec(s);
  if (m) return (m[1] ? CN_DIGIT[m[1]] : 1) * 10 + (m[2] ? CN_DIGIT[m[2]] : 0);
  const half = /^([一二两三四五六七八九])个?半$/.exec(s);
  if (half) return CN_DIGIT[half[1]] + 0.5;
  return null;
}

/**
 * A number typed into a box meant for one: 1.5, 1,5, 1/2, 1 1/2, 半, 两个半, 3个. null when it is not one, so that nobody's
 * stock turns into nothing because of a word.
 */
export function readNumber(text: string): number | null {
  const s = text.normalize('NFKC').replace(/⁄/g, '/').trim();
  const frac = /^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/.exec(s);
  if (frac && Number(frac[3])) return Number(frac[1] ?? 0) + Number(frac[2]) / Number(frac[3]);
  const plain = /^(\d+(?:[.,]\d+)?|[.,]\d+)$/.exec(s);
  if (plain) return Number(plain[1].replace(',', '.'));
  const words = unitWords().map(([w]) => w).join('|');
  const said = new RegExp(`^(\\d+(?:\\.\\d+)?|[零一二两三四五六七八九十百半]+?)\\s*(?:${words})?(半)?$`, 'i').exec(s);
  const n = said && (/\d/.test(said[1]) ? Number(said[1]) : parseChineseNumber(said[1]));
  return n == null ? null : n + (said![2] ? 0.5 : 0);
}

/** "ground turkey 1 lb in the freezer", "ice cream frozen" */
const ENGLISH_PLACE = /^(.*\S)\s+(?:\(?(?:in|into|to)\s+(?:the\s+|my\s+)?(freezer|fridge|refrigerator|pantry|cupboard)\)?|(frozen))$/i;
function placedEnglish(line: string): { rest: string; location: Location } | null {
  const m = CJK.test(line) ? null : ENGLISH_PLACE.exec(line.trim());
  if (!m) return null;
  const at = (m[2] ?? m[3]).toLowerCase();
  return { rest: m[1], location: /^fr(?:ee|oz)/.test(at) ? 'freezer' : /ridge/.test(at) ? 'fridge' : 'pantry' };
}

const PLACE_WORDS: Record<string, Location> = { 冷冻: 'freezer', 冷藏: 'fridge', 常温: 'pantry' };

const NUM_TAIL = /(\d+(?:\.\d+)?|\d*\.\d+)$/;
const CN_TAIL = /([零一二两三四五六七八九十百半]+)$/;

function splitTrailingNumber(s: string): { rest: string; qty: number } | null {
  const m = NUM_TAIL.exec(s);
  if (m) return { rest: s.slice(0, m.index), qty: parseFloat(m[1]) };
  const c = CN_TAIL.exec(s);
  if (c) {
    // try the longest numeral suffix that parses, shrinking from the left
    for (let i = 0; i < c[1].length; i++) {
      const word = c[1].slice(i);
      const v = parseChineseNumber(word);
      if (v != null) return { rest: s.slice(0, s.length - word.length), qty: v };
    }
  }
  return null;
}

const SAID = '(?:\\d+(?:\\.\\d+)?|[一二两三四五六七八九十百半]+)';
const UNIT_AFTER = unitWords().map(([w]) => w).filter((w) => /[一-鿿]/.test(w) && w !== '勺').join('|');
const SIZED = new RegExp(`(${SAID}\\s*)[大小整](?=${UNIT_AFTER})`, 'g');
const COUNTER = new RegExp(`(${SAID}\\s*)([盘碟份串朵粒])`, 'g');
const numberOf = (w: string) => (/\d/.test(w) ? parseFloat(w) : parseChineseNumber(w));

/** "牛奶 1瓶 1月10日到期", "牛奶 1瓶 保质期到1/10", "酸奶 3天后过期", "milk exp 1/10": the date, and the rest without it. The day nearest to now when no year is said. */
function dated(line: string): { rest: string; expires: string } | null {
  const m =
    /^(.*?)[\s(（]*(?:到期[日是]?\s*[:：]?\s*)?(?:(\d{4})\s*[-/.年]\s*)?(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*[日号]?\s*(?:之?前吃完|到期|过期)[)）]?\s*$/.exec(line) ??
    /^(.*?)[\s(（]*(?:\bexp(?:ires?|iry)?\b\.?|\bbest (?:before|by)\b|\b(?:use|sell)[ -]by\b|\bgood until\b|到期[日是]?|保质期?[到至是]?)\s*(?:on\s+|[:：]\s*)?(?:(\d{4})\s*[-/.年]\s*)?(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*[日号]?[)）]?\s*$/i.exec(line);
  const today = todayStr();
  if (m?.[1].trim()) {
    const at = (year: number) => `${year}-${m[3].padStart(2, '0')}-${m[4].padStart(2, '0')}`;
    let expires = at(Number(m[2] ?? today.slice(0, 4)));
    if (!m[2] && expires < addDays(today, -60)) expires = at(Number(today.slice(0, 4)) + 1);
    // there is no February 30th: the last day of the month is meant
    const last = new Date(Date.UTC(Number(expires.slice(0, 4)), Number(m[3]), 0)).getUTCDate();
    if (Number(m[4]) > last && Number(m[4]) <= 31) expires = `${expires.slice(0, 8)}${last}`;
    const real = new Date(`${expires}T00:00:00Z`);
    if (!Number.isNaN(real.getTime()) && real.toISOString().slice(0, 10) === expires) return { rest: m[1].trim(), expires };
  }
  const soon = /^(.*?)[\s(（]*(?:(\d{1,3}|[一二两三四五六七八九十]+)\s*天[之以]?后?|(前天|昨天|今天|明天|后天))\s*(?:就|刚|已经?)?(?:到期|过期)了?[)）]?\s*$/.exec(line);
  const days = soon && (soon[3] ? ['前天', '昨天', '今天', '明天', '后天'].indexOf(soon[3]) - 2 : numberOf(soon[2]));
  return soon?.[1].trim() && days != null ? { rest: soon[1].trim(), expires: addDays(today, days) } : null;
}

/** Ways of counting that are not units here: 俩, 一打, 一板鸡蛋 (a tray of thirty), 一小把, 两盘肥牛, 五串, 三朵. */
function plainCount(s: string): string {
  const times = (n: number) => (all: string, w: string) => {
    const q = numberOf(w.trim());
    return q == null ? all : `${q * n}个`;
  };
  if (CJK.test(s)) {
    s = s
      .replace(/(\d?)\s*([½¼¾⅓⅔⅛])/g, (_all, d: string, f: string) => `${d} ${SIGNS[f]}`.trimEnd())
      .replace(/(?:(\d+)\s+)?(\d+)\s*[/⁄]\s*(\d+)(?![\d/])/g, (all, whole: string | undefined, a: string, b: string) => (Number(b) ? String(Math.round((Number(whole ?? 0) + Number(a) / Number(b)) * 1000) / 1000) : all));
  }
  return s
    .replace(/[０-９Ａ-Ｚａ-ｚ．]/g, (c) => c.normalize('NFKC'))
    // 两三个: enough for either, as with 2-3 cloves
    .replace(new RegExp(`[一二两三四五六七八]([二三四五六七八九])(?=\\s*(?:${UNIT_AFTER}))`, 'g'), (all: string, b: string) => (CN_DIGIT[all[0]] + 1 === CN_DIGIT[b] ? b : all))
    .replace(/俩个?/g, '两个')
    .replace(/仨个?/g, '三个')
    .replace(SIZED, '$1')
    .replace(COUNTER, (_all: string, w: string, c: string) => `${w}${/[盘碟份]/.test(c) ? '盒' : c === '串' ? '根' : '个'}`)
    .replace(new RegExp(`(${SAID}\\s*)打(?!卤|糕)`, 'g'), times(12))
    .replace(new RegExp(`(${SAID}\\s*)板(?!栗|鸭|筋|油)`, 'g'), /蛋/.test(s) ? times(30) : (_all: string, w: string) => `${w}盒`);
}

const SIGNS: Record<string, string> = { '½': '1/2', '¼': '1/4', '¾': '3/4', '⅓': '1/3', '⅔': '2/3', '⅛': '1/8' };
const CUT = '(?:(?:finely|roughly|thinly|freshly|coarsely)\\s+)?(?:chopped|minced|diced|sliced|shredded|grated|crushed|peeled|cubed|drained|rinsed|melted|softened|divided|beaten|halved|quartered|juiced|trimmed)';

/** An ingredient the way American recipes and shoppers write it, with amounts this file can read: "1 (14 oz) can …", "1/2 tsp …", "1 dozen …" */
function plainEnglish(line: string): string {
  if (CJK.test(line)) return line;
  const num = '(\\d+(?:\\.\\d+)?)';
  const re = (src: string) => new RegExp(src, 'gi');
  const by = (n: number, unit: string) => (_all: string, q: string) => `${Math.round((/\d/.test(q) ? Number(q) : 1) * n * 100) / 100}${unit}`;
  let s = line
    .replace(/^\s*[-•*·▢]\s+/, '')
    .trim()
    .replace(/^half\s+(?:an?\s+)?(?!an?\b|dozen|and\b|&)(?=[a-z])/i, '0.5 ')
    .replace(/^(?:an?\s+)?([a-z]+)\s+of\s+(?=[a-z])/i, (all, w: string) => (parseUnit(w) ? `1 ${w} of ` : all))
    .replace(/(\d?)\s*([½¼¾⅓⅔⅛])/g, (_all, d: string, f: string) => `${d} ${SIGNS[f]}`.trim())
    .replace(/(?:\b(\d+)[\s-]+)?\b(\d+)\s*[/⁄]\s*(\d+)(?![\d/])/g, (all, whole: string | undefined, a: string, b: string) => (Number(b) ? String(Math.round((Number(whole ?? 0) + Number(a) / Number(b)) * 1000) / 1000) : all))
    // 2-3 cloves: enough for either
    .replace(re(`^${num}\\s*(?:-|–|to)\\s*${num}(?=\\s*[a-z])`), '$2')
    .replace(re(`^${num}\\s*\\([^)]*\\)\\s*(?=[a-z])`), '$1 ')
    .replace(re(`^${num}\\s+${num}[\\s-]*(?:oz|ounces?|g|ml|lbs?)\\.?\\s+(?=(?:cans?|bottles?|jars?|bags?|box(?:es)?|packs?|packages?|cartons?|containers?)\\b)`), '$1 ')
    .replace(/\b(?:fl\.?|fluid)\s*(?:oz|ounces?)\b\.?/gi, 'floz')
    .replace(/\b(oz|lbs?|tbsps?|tsps?|gal)\.(?=\s|$)/gi, '$1')
    .replace(/\bhalf an? dozen\b/gi, '6')
    .replace(re(`(?:${num}|\\b(?:an?|one))\\s+dozen\\b`), by(12, ''))
    .replace(re(`(?:${num}|\\b(?:an?|one))\\s*(?:quarts?|qts?)\\b`), by(4, ' cups'))
    .replace(re(`(?:${num}|\\b(?:an?|one))\\s*pints?\\b`), by(2, ' cups'));
  // a 5 lb bag of chicken is five pounds of chicken
  s = s.replace(re(`^(${num}[\\s-]*(?:lbs?|oz|ounces?|pounds?|g|kg))\\s+(?:bags?|packs?|packages?|box(?:es)?|containers?|tubs?|blocks?)\\s+(?:of\\s+)?(?=[a-z])`), '$1 ');
  if (/butter/i.test(s)) s = s.replace(re(`(?:${num}|\\b(?:an?|one))\\s*sticks?\\b`), by(113, 'g'));
  s = s.replace(re(`^(${num}\\s*[a-z]+)\\s+of\\s+`), '$1 ');
  const pinch = /^(?:an?\s+|\d+\s+)?(?:(?:small|big|large|good|generous)\s+)?(?:pinch|dash|sprinkle|handful|drizzle|splash)(?:es)?\s+(?:of\s+)?(.+)$/i.exec(s);
  if (pinch) s = `${pinch[1]} some`;
  return s.replace(/,?\s+(?:or\s+)?to taste$/i, ' some');
}

const HOW = new RegExp(`^(?:${CUT}|fresh|large|medium|small|extra|boneless|skinless|ripe|organic|cold|warm|packed|lean|baby|whole|skim|frozen|\\d(?:\\.\\d)?%)\\s+`, 'i');

/** "garlic, minced" and "large fresh eggs" are garlic and eggs; what is in a can is something else than the fresh food */
function keyOf(name: string, unit: UnitCode | null): string | null {
  const as = resolveIngredientKey(name);
  if (as || CJK.test(name) || unit === 'can') return as;
  let s = name.replace(/\s*[,(].*$/, '').trim();
  for (;;) {
    const key = resolveIngredientKey(s);
    if (key) return key;
    const less = s.replace(HOW, '');
    if (less === s || !less) return null;
    s = less;
  }
}

function cleanName(s: string): string {
  return s.replace(/[\s:：xX×*\-–—−]+$/u, '').replace(/^[\s:：-]+/u, '').trim();
}

function result(name: string, qty: number | null, unit: UnitCode | null, optional: boolean): ParsedLine | null {
  const n = cleanName(name);
  if (!n) return null;
  return { name: n, key: keyOf(n, unit), qty, unit, optional };
}

/**
 * Parse one free-text item: "鸡蛋 6个", "猪肉半斤", "番茄x3", "500g pork", "6 eggs", "葱 1根?", "盐 适量".
 */
export function parseItemLine(raw: string): ParsedLine | null {
  const date = dated(raw);
  if (date) {
    const p = parseItemLine(date.rest);
    return p && { ...p, expires: date.expires };
  }
  const put = placedEnglish(raw);
  if (put) {
    const p = parseItemLine(put.rest);
    return p && { ...p, location: put.location };
  }
  raw = plainEnglish(plainCount(raw));
  const where = /^(.*[^\s（(放存])[\s（(]*[放存]?(冷冻|冷藏|常温)[)）]?$/.exec(raw.trim());
  if (where) {
    const p = parseItemLine(where[1]);
    return p && { ...p, location: PLACE_WORDS[where[2]] };
  }
  let s = raw.trim();
  if (!s) return null;
  let optional = false;
  s = s.replace(/[（(]\s*(可选|选用|optional)\s*[)）]/iu, () => {
    optional = true;
    return '';
  }).trim();
  if (/[?？]$/.test(s)) {
    optional = true;
    s = s.slice(0, -1).trim();
  }
  if (!s) return null;

  // said the other way round: "六个鸡蛋", "半只鸡"
  const lead = CJK.test(s) && !resolveIngredientKey(s) ? amountsIn(s) : [];
  if (lead.length === 1 && lead[0].start === 0 && CJK.test(s.slice(lead[0].end))) {
    return result(tidySpoken(s.slice(lead[0].end)), lead[0].qty, lead[0].unit, optional);
  }

  // English order: "500g pork", "6 eggs", "1 bottle soy sauce"
  const en = /^(\d+(?:\.\d+)?)\s*([a-zA-Z]*)\s+(.+)$/.exec(s);
  if (en) {
    const unit = parseUnit(en[2]);
    if (unit || !en[2]) return result(en[3], parseFloat(en[1]), unit, optional);
    return result(`${en[2]} ${en[3]}`, parseFloat(en[1]), null, optional);
  }

  // "猪肉一斤半", "番茄三个半"
  if (/[一-鿿]半$/.test(s)) {
    const a = amountsIn(s);
    if (a.length === 1 && a[0].end === s.length && cleanName(s.slice(0, a[0].start))) return result(s.slice(0, a[0].start), a[0].qty, a[0].unit, optional);
  }

  const lower = s.toLowerCase();
  // "盐 适量" / "葱 少许"
  for (const [word, code] of unitWords()) {
    if (code !== 'some') continue;
    if (lower.endsWith(word)) return result(s.slice(0, s.length - word.length), null, 'some', optional);
  }
  // Suffix unit with a number before it: "鸡蛋 6个", "猪肉二两", "可乐330ml"
  for (const [word, code] of unitWords()) {
    if (code === 'some' || !lower.endsWith(word)) continue;
    const before = s.slice(0, s.length - word.length).trimEnd();
    const num = splitTrailingNumber(before);
    if (num && cleanName(num.rest)) return result(num.rest, num.qty, code, optional);
  }
  // Bare trailing number: "鸡蛋 6", "番茄x3"
  const num = splitTrailingNumber(s);
  if (num && /\d/.test(s.slice(num.rest.length)) && cleanName(num.rest)) return result(num.rest, num.qty, null, optional);
  return result(s, null, null, optional);
}

const CJK = /[一-鿿]/;

interface Amount {
  start: number;
  end: number;
  qty: number;
  unit: UnitCode;
}
let amountPattern: string | null = null;

/** every number with a unit in a Chinese phrase: 六个, 500克, 两斤半 */
function amountsIn(s: string): Amount[] {
  const words = unitWords().filter(([, code]) => code !== 'some');
  amountPattern ??= `(\\d+(?:\\.\\d+)?|[一二两三四五六七八九十百半]+)\\s*(${words.map(([w]) => (CJK.test(w) ? w : `${w}(?![a-z])`)).join('|')})`;
  const re = new RegExp(amountPattern, 'gi');
  const out: Amount[] = [];
  for (let m = re.exec(s); m; m = re.exec(s)) {
    let qty = /\d/.test(m[1]) ? parseFloat(m[1]) : parseChineseNumber(m[1]);
    const unit = parseUnit(m[2]);
    if (qty == null || !unit) continue;
    let end = m.index + m[0].length;
    // 两斤半, but not 一斤 半只鸡
    const next = new RegExp(amountPattern, 'i').exec(s.slice(end));
    if (s[end] === '半' && next?.index !== 0) {
      qty += 0.5;
      end++;
    }
    re.lastIndex = end;
    out.push({ start: m.index, end, qty, unit });
  }
  return out;
}

const FILLER_FRONT = /^(?:\s|的|剩了[点些]?|剩下|还?剩[点些]|还?有[点些]|一[点些]儿?|和(?!牛)|跟|还有|还剩|以及|然后(?:是)?|再来|加上|家里有|我家有|有(?!机)|嗯|呃|大概|大约|差不多)+/;
const FILLER_BACK = /(?:\s|和|跟|还有|还剩|剩|以及|然后|加上|有|嗯|呃|大概|大约|差不多)+$/;

/** a name that stands for one thing, as it is */
const isKnown = (name: string) => !!resolveIngredientKey(name) || isHomeName(name);

/** what people say around the name of a food; nothing goes when it is the name of a food as it stands */
function tidySpoken(s: string): string {
  const t = s.trim();
  return isKnown(t) ? t : t.replace(FILLER_FRONT, '').replace(FILLER_BACK, '').trim();
}

/** `parts` put together into foods we know, the longest first, or null when something is left over */
function cover(parts: string[], glue: string, alone: (name: string) => boolean): string[] | null {
  if (!parts.length) return [];
  for (let n = parts.length; n > 0; n--) {
    const name = parts.slice(0, n).join(glue);
    if (!alone(name) || !isKnown(name)) continue;
    const rest = cover(parts.slice(n), glue, alone);
    if (rest) return [name, ...rest];
  }
  return null;
}

/**
 * "鸡蛋 番茄和土豆" or "鸡蛋番茄土豆" as separate foods. Run together it takes three of them, all known: 土豆牛腩 or
 * egg noodles is one thing.
 */
function namesIn(text: string): string[] {
  const s = tidySpoken(text);
  if (!s || isKnown(s)) return s ? [s] : [];
  const cjk = CJK.test(s);
  const parts = s.split(cjk ? /\s+|还有|以及|和|跟/ : /\s+(?:and|plus)\s+/i).map((x) => x.trim()).filter(Boolean);
  if (parts.length > 1 && parts.every(isKnown)) return parts;
  const run = s.length > 60 ? null : cjk ? cover([...s.replace(/\s+/g, '')], '', (x) => x.length > 1 || '葱姜蒜'.includes(x)) : cover(s.split(/\s+/).filter((w) => !/^and$/i.test(w)), ' ', () => true);
  return run && run.length >= 3 ? run : [s];
}

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

/** "six eggs three tomatoes and a pound of pork", "eggs 6 tomatoes 3" */
function spokenEnglish(seg: string): ParsedLine[] | null {
  const said = seg
    .replace(/\bhalf an? dozen\b/gi, '6')
    .replace(/\b(?:an? |one )?dozen\b/gi, '12')
    .replace(/\bhalf an?\b/gi, '0.5')
    .replace(new RegExp(`\\b(?:${NUMBER_WORDS.slice(1).join('|')})\\b`, 'gi'), (w) => String(NUMBER_WORDS.indexOf(w.toLowerCase())))
    .replace(/\ban?\s+([a-z]+)/gi, (all, w: string) => (parseUnit(w) ? `1 ${w}` : all));
  const words = said.split(/\s+/).filter(Boolean);
  while (/^(?:and|plus|also|then|some)$/i.test(words[0] ?? '')) words.shift();
  const isAmount = (w: string) => {
    const m = /^\d+(?:\.\d+)?([a-z]*)$/i.exec(w);
    return !!m && (!m[1] || !!parseUnit(m[1]));
  };
  const at = words.flatMap((w, i) => (isAmount(w) ? [i] : []));
  if (!at.length) {
    const names = namesIn(words.join(' '));
    return names.length > 1 ? names.map((n) => result(n, null, null, false)!) : null;
  }
  const before = at[0] === 0;
  if (!before && at.length < 2) return null;
  const out: ParsedLine[] = [];
  let from = 0; // of the name, when the amount comes after it
  for (const [n, i] of at.entries()) {
    const [, num, glued] = /^([\d.]+)([a-z]*)$/i.exec(words[i])!;
    let next = i + 1;
    let unit = parseUnit(glued);
    if (!unit && next < words.length && (unit = parseUnit(words[next]))) next++;
    const name = before ? words.slice(next, at[n + 1]) : words.slice(from, i);
    from = next;
    while (/^(?:of|and|plus)$/i.test(name[0] ?? '')) name.shift();
    while (/^(?:and|plus|also|then)$/i.test(name[name.length - 1] ?? '')) name.pop();
    const [first, ...more] = namesIn(name.join(' '));
    if (!first) return null;
    const amount = (x: string, mine: boolean) => out.push(result(x, mine ? parseFloat(num) : null, mine ? unit : null, false)!);
    // six eggs and milk: the number is for what it stands next to
    [first, ...more].forEach((x, k) => amount(x, before ? k === 0 : k === more.length));
  }
  return !before && from < words.length ? null : out;
}

/**
 * Several foods said in one go, the way a phone's dictation writes them down, with nothing between them:
 * "鸡蛋六个番茄三个猪肉一斤", "六个鸡蛋两斤猪肉". null when it is one food, or not clear.
 */
function parseSpoken(seg: string): ParsedLine[] | null {
  if (/[?？(（]/.test(seg)) return null;
  if (!CJK.test(seg)) return spokenEnglish(seg);
  const amounts = amountsIn(seg);
  const make = (names: string[], a?: Amount, which = names.length - 1) => names.map((n, i) => result(n, a && i === which ? a.qty : null, a && i === which ? a.unit : null, false)!);
  if (!amounts.length) {
    const names = namesIn(seg);
    return names.length > 1 || (names.length === 1 && names[0] !== seg && isKnown(names[0])) ? make(names) : null;
  }
  const between = amounts.map((a, i) => seg.slice(i ? amounts[i - 1].end : 0, a.start));
  const tail = namesIn(seg.slice(amounts[amounts.length - 1].end));
  const lead = tidySpoken(between[0]);
  let out: ParsedLine[];
  if (!lead) {
    // the amount first, then the food
    const names = [...between.slice(1).map(namesIn), tail];
    if (names.some((n) => !n.length)) return null;
    out = names.flatMap((n, i) => make(n, amounts[i], 0));
  } else {
    const names = between.map(namesIn);
    if (names.some((n) => !n.length)) return null;
    if (tail.length && (tail[0] in PLACE_WORDS || (amounts.length === 1 && !tail.every(isKnown)))) return null;
    out = [...names.flatMap((n, i) => make(n, amounts[i])), ...make(tail)];
  }
  return out.length > 1 || !lead ? placed(out) : null;
}

/** "半斤虾冷冻 三个玉米", "虾半斤冷冻 鸡蛋6个": where it is kept is not part of a name */
function placed(lines: ParsedLine[]): ParsedLine[] {
  return lines.map((p, i) => {
    const own = /^(.+?)[\s（(]*[放存]?(冷冻|冷藏|常温)[)）]?$/.exec(p.name);
    const before = i > 0 ? /^(?:冷冻|冷藏|常温)\s+(.+)$/.exec(p.name) : null;
    const next = /^(冷冻|冷藏|常温)\s+/.exec(lines[i + 1]?.name ?? '');
    const name = own?.[1] ?? before?.[1];
    const word = own?.[2] ?? next?.[1];
    return { ...p, ...(name && { name, key: keyOf(name, p.unit) }), ...(word && { location: PLACE_WORDS[word] }) };
  });
}

const SEP = /[,，、;；。！\n]+/;

/** Parse a list typed or dictated in one box: "鸡蛋6个，番茄3个、猪肉 500g", "六个鸡蛋三个番茄" or one item per line. */
export function parseItemList(text: string): ParsedLine[] {
  const out: ParsedLine[] = [];
  // "garlic, minced" is one thing
  for (const seg of text.replace(new RegExp(`,\\s*${CUT}(?:\\s+and\\s+${CUT})?(?=\\s*(?:[,;\\n]|$))`, 'gi'), '').split(SEP)) {
    const date = dated(seg);
    if (date) {
      const p = parseItemLine(seg);
      if (p) out.push(p);
      continue;
    }
    const put = placedEnglish(seg);
    if (put) {
      // said of the last one
      const some = parseItemList(put.rest);
      out.push(...some.slice(0, -1), ...some.slice(-1).map((p) => ({ ...p, location: put.location })));
      continue;
    }
    const t = plainEnglish(plainCount(seg.trim().replace(/([a-z])[.!]$/i, '$1')));
    if (!t) continue;
    const spoken = parseSpoken(t);
    if (spoken) {
      out.push(...spoken);
      continue;
    }
    const tokens = t.split(/\s+/);
    if (tokens.length > 1) {
      // "鸡蛋6个 番茄3个" → two items, but "鸡蛋 6个" stays one
      const parsed = tokens.map(parseItemLine);
      const allStandalone = parsed.every(
        (p, i) => p && (p.qty != null || p.unit === 'some') && !/^\d/.test(tokens[i]) && p.name !== tokens[i],
      );
      if (allStandalone) {
        out.push(...(parsed as ParsedLine[]));
        continue;
      }
    }
    const p = parseItemLine(t);
    if (p) out.push(p);
  }
  return out;
}

const PRICE = /[¥￥$]?\s*-?\d+[.,]\d{2}(?!\d|\s*(?:kg|g|l|ml|公斤|千克|克|斤|两|升|毫升)(?![a-z]))\s*(?:元|[A-Z]{1,2}(?![A-Za-z]))?/g;
const NOT_FOOD =
  /\b(?:sub ?total|total|tax|cash|change|visa|master ?card|amex|debit|credit|balance|card|approved|auth|receipt|store|cashier|thank|tel|phone|www|https?|member|savings?|saved|coupon|discount|date|time|tender|items? sold|qty|price|amount)\b|合计|小计|总计|总额|总价|实收|实付|应收|应付|找零|优惠|折扣|会员|积分|收银|小票|单号|订单|流水|电话|地址|门店|时间|日期|欢迎|谢谢|微信|支付|现金|银行卡|数量|单价|金额|品名|税|超市|购物袋|塑料袋/i;

/** A shop receipt rather than a list someone typed: it has several prices in it. */
export function looksLikeReceipt(text: string): boolean {
  return (text.match(PRICE) ?? []).length >= 2;
}

/**
 * The things bought, from the text of a receipt (copied out of a photo). Prices, codes, totals and shop details go;
 * what is left still needs a look, so callers show it before adding anything. Paper and soap only for families that
 * keep track of them (`home`).
 */
export function parseReceipt(text: string, opts: { home?: boolean } = {}): ParsedLine[] {
  // a photo of an English receipt may still have the odd Chinese character misread into it
  if ((text.match(/[一-鿿]/g) ?? []).length * 20 < (text.match(/[a-z]/gi) ?? []).length) return parseUsReceipt(text, opts.home);
  const out: ParsedLine[] = [];
  for (const raw of text.split(/\n+/)) {
    if (NOT_FOOD.test(raw) || /@|\/\s*(?:lb|kg|斤|ea)\b/i.test(raw) || /\d{1,4}[-/:]\d{1,2}[-/:]\d{1,4}/.test(raw)) continue;
    const s = raw
      .replace(PRICE, ' ')
      .replace(/\b\d{5,}\b/g, ' ')
      .replace(/[*#|]+/g, ' ')
      .replace(/^\s*\d{1,3}[.、)]\s*/, '')
      .replace(/\s+[A-Z]$/, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!/[a-z]{2}|[一-鿿]/i.test(s)) continue;
    const p = parseItemLine(s);
    if (p && /[a-z]{2}|[一-鿿]/i.test(p.name)) out.push(p);
  }
  return out;
}
