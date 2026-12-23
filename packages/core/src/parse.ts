import { resolveIngredientKey } from './catalog';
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

const PLACE_WORDS: Record<string, Location> = { 冷冻: 'freezer', 冷藏: 'fridge', 常温: 'pantry' };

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

const PRICE = /[¥￥$]?\s*-?\d+[.,]\d{2}(?!\d|\s*(?:kg|g|l|ml|公斤|千克|克|斤|两|升|毫升)(?![a-z]))\s*(?:元|[A-Z]{1,2}(?![A-Za-z]))?/g;
const NOT_FOOD =
  /\b(?:sub ?total|total|tax|cash|change|visa|master ?card|amex|debit|credit|balance|card|approved|auth|receipt|store|cashier|thank|tel|phone|www|https?|member|savings?|saved|coupon|discount|date|time|tender|items? sold|qty|price|amount)\b|合计|小计|总计|总额|总价|实收|实付|应收|应付|找零|优惠|折扣|会员|积分|收银|小票|单号|订单|流水|电话|地址|门店|时间|日期|欢迎|谢谢|微信|支付|现金|银行卡|数量|单价|金额|品名|税|超市|购物袋|塑料袋/i;

/** A shop receipt rather than a list someone typed: it has several prices in it. */
export function looksLikeReceipt(text: string): boolean {
  return (text.match(PRICE) ?? []).length >= 2;
}

/**
 * The things bought, from the text of a receipt (copied out of a photo). Prices, codes, totals and shop details go;
 * what is left still needs a look, so callers show it before adding anything.
 */
export function parseReceipt(text: string): ParsedLine[] {
  // a photo of an English receipt may still have the odd Chinese character misread into it
  if ((text.match(/[一-鿿]/g) ?? []).length * 20 < (text.match(/[a-z]/gi) ?? []).length) return parseUsReceipt(text);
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
