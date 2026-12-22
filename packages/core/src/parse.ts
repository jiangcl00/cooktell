import { resolveIngredientKey } from './catalog';
import { parseUnit, unitWords, type UnitCode } from './units';

export interface ParsedLine {
  name: string;
  key: string | null;
  qty: number | null;
  unit: UnitCode | null;
  optional: boolean;
}

const CN_DIGIT: Record<string, number> = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

/** 一 / 两 / 十二 / 二十 / 半 → number */
export function parseChineseNumber(s: string): number | null {
  if (s === '半') return 0.5;
  if (s.length === 1 && s in CN_DIGIT) return CN_DIGIT[s];
  const m = /^([一二两三四五六七八九])?十([一二三四五六七八九])?$/.exec(s);
  if (m) return (m[1] ? CN_DIGIT[m[1]] : 1) * 10 + (m[2] ? CN_DIGIT[m[2]] : 0);
  const half = /^([一二两三四五六七八九])个?半$/.exec(s);
  if (half) return CN_DIGIT[half[1]] + 0.5;
  return null;
}

const NUM_TAIL = /(\d+(?:\.\d+)?|\d*\.\d+)$/;
const CN_TAIL = /([零一二两三四五六七八九十半]+)$/;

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

function cleanName(s: string): string {
  return s.replace(/[\s:：xX×*]+$/u, '').replace(/^[\s:：-]+/u, '').trim();
}

function result(name: string, qty: number | null, unit: UnitCode | null, optional: boolean): ParsedLine | null {
  const n = cleanName(name);
  if (!n) return null;
  return { name: n, key: resolveIngredientKey(n), qty, unit, optional };
}

/**
 * Parse one free-text item: "鸡蛋 6个", "猪肉半斤", "番茄x3", "500g pork", "6 eggs", "葱 1根?", "盐 适量".
 */
export function parseItemLine(raw: string): ParsedLine | null {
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

  // English order: "500g pork", "6 eggs", "1 bottle soy sauce"
  const en = /^(\d+(?:\.\d+)?)\s*([a-zA-Z]*)\s+(.+)$/.exec(s);
  if (en) {
    const unit = parseUnit(en[2]);
    if (unit || !en[2]) return result(en[3], parseFloat(en[1]), unit, optional);
    return result(`${en[2]} ${en[3]}`, parseFloat(en[1]), null, optional);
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

const SEP = /[,，、;；\n]+/;

/** Parse a list typed in one box: "鸡蛋6个，番茄3个、猪肉 500g" or one item per line. */
export function parseItemList(text: string): ParsedLine[] {
  const out: ParsedLine[] = [];
  for (const seg of text.split(SEP)) {
    const t = seg.trim();
    if (!t) continue;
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
