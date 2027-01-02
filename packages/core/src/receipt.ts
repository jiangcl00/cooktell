import { getIngredient, INGREDIENTS, resolveIngredientKey, type IngredientDef } from './catalog';
import type { ParsedLine } from './parse';
import type { UnitCode } from './units';

/**
 * Receipts of US shops, from a photo (see boxesToLines) or pasted text.
 *
 *   Costco    E 1068083 KS ORG EGGS 7.99 E        number in front; "2 @ 8.99" stands ABOVE its item;
 *             0000378216 / 1068083 2.00-          a coupon, not something bought
 *   Walmart   BANANAS 000000004011KF              code behind, price on the next line for things sold by weight
 *               2.21 lb @ 1 lb /0.46 1.02 R
 *   T&T       (SALE) SHANGHAI BOK CHOY FP $2.58, under headings like PRODUCE
 *   others    EGGS LARGE 3.99 F / 2 @ $1.99       amount below its item
 */

/** A piece of text found in a photo; corners clockwise from the top left, as the text reads. */
export interface TextBox {
  text: string;
  poly: ReadonlyArray<readonly [number, number]>;
}

/** Put the pieces back into lines. Follows the slope of the text: receipts are never quite straight. */
export function boxesToLines(boxes: readonly TextBox[]): string[] {
  const b = boxes.map(({ text, poly: [tl, tr, br, bl] }) => ({
    text,
    w: Math.hypot(tr[0] - tl[0], tr[1] - tl[1]),
    h: Math.hypot(bl[0] - tl[0], bl[1] - tl[1]),
    slope: Math.max(-1, Math.min(1, (tr[1] - tl[1]) / (tr[0] - tl[0] || 1))),
    l: [(tl[0] + bl[0]) / 2, (tl[1] + bl[1]) / 2],
    r: [(tr[0] + br[0]) / 2, (tr[1] + br[1]) / 2],
  }));
  const left = new Set([...b].sort((x, y) => x.l[0] - y.l[0]));
  const lines: Array<{ y: number; text: string }> = [];
  for (const first of left) {
    left.delete(first);
    const line = [first];
    for (let cur = first; ; ) {
      let next: (typeof b)[number] | undefined;
      for (const o of left) {
        if (o.l[0] < cur.r[0] - cur.h) continue;
        // short pieces have no reliable slope of their own
        const slope = cur.w > cur.h * 3 ? cur.slope : o.w > o.h * 3 ? o.slope : first.slope;
        const off = Math.abs(o.l[1] - (cur.r[1] + slope * (o.l[0] - cur.r[0])));
        if (off < cur.h * 0.6 && (!next || o.l[0] < next.l[0])) next = o;
      }
      if (!next) break;
      left.delete(next);
      line.push(next);
      cur = next;
    }
    lines.push({ y: first.l[1] - first.slope * first.l[0], text: line.map((x) => x.text).join(' ') });
  }
  return lines.sort((x, y) => x.y - y.y).map((x) => x.text);
}

const words = (s: string) => s.split(/\s+/).filter(Boolean);
const table = (s: string) =>
  new Map(s.split(';').flatMap((e) => {
    const [from, to] = e.split('=');
    return words(from).map((f) => [f, to.trim()] as [string, string]);
  }));

/** what the till makes of words */
const SHORT = table(
  `CK CKN CHKN CHK CHIC CHCKN=CHICKEN; BRST BRSTS BRS BREASTS=BREAST; THG THGH THGHS THIGHS=THIGH; WNG WNGS WING=WINGS; DRMSTK DRMSTKS DRUMSTICKS=DRUMSTICK;
  BF=BEEF; GRD GRND=GROUND; PRK=PORK; TNDRLN TENDRLN TNDLN TENDERLN=TENDERLOIN; SHLDR=SHOULDER; RBYE RIBEYES=RIBEYE; STK STKS STEAKS=STEAK; SLMN SALM=SALMON; SHRMP SHRP=SHRIMP;
  MLK=MILK; BTR BUTR BTTR=BUTTER; CHS CHSE CHEES=CHEESE; CHED CHDR CHEDD=CHEDDAR; MOZZ MOZZA=MOZZARELLA; PARM=PARMESAN; YOG YGRT YGT YOGRT=YOGURT; EGS EGG=EGGS; CRM=CREAM;
  TOM TOMS TOMATOE TOMATOES TOMATOS=TOMATO; PTATO POTATOES POTATOS=POTATO; ONN ONIO ONIN ONIONS=ONION; GRN=GREEN; YLW YEL=YELLOW; PPR PEPPR PEPPERS=PEPPER; BN BNS=BEANS;
  BNNA BANA BNANA=BANANA; STRWB STRAWB STRAWBERR STRAWBERRY STRWBRY STRW=STRAWBERRIES; BLUEB BLUEBERRY BLUBRY BLUEBRY=BLUEBERRIES; BROC BROCC BRCLI=BROCCOLI; CAUL CAULI=CAULIFLOWER;
  CRRT CARRT CRRTS CARROT=CARROTS; CUKE CUKES CUCMBR CUCUM CUCUMBERS=CUCUMBER; ROMNE ROMAIN=ROMAINE; SPNCH SPIN=SPINACH; CLNTRO=CILANTRO; GRLC=GARLIC; AVO AVOC AVOCADOS=AVOCADO;
  PNAPL PINEAPL PINEAPPL=PINEAPPLE; ORNG ORNGS ORANGES=ORANGE; LMN LEMONS=LEMON; APL APLS APPL APPLES=APPLE; MUSHRM MUSHRMS MUSH MSHRM MUSHROOM=MUSHROOMS; ZUCC=ZUCCHINI; GRP GRPS GRAPE=GRAPES;
  PCH PEACHES=PEACH; CHRY=CHERRY; ALMD ALMND=ALMOND; PNUT PNT=PEANUT; SAUS=SAUSAGE; JCE JC=JUICE; BRD=BREAD; OLV=OLIVE; HNY=HONEY; FLR=FLOUR; SGR=SUGAR; WTR=WATER; NDL NDLS=NOODLES; FZN FRZ FRZN=FROZEN; FLRT FLRTS FLORET=FLORETS; MANGOS MANGOES=MANGO`,
);

/** house brands: they say nothing about what it is */
const BRANDS = new Set(words('GV KS KIRKLAND SIGNATURE MM KV TJ TJS WF FT GG'));
/** how it was grown, cut or sold; left out when looking for the ingredient */
const EXTRAS = new Set(
  words(`ORG ORGANIC ORGNC OG FRESH FRSH LARGE LRG LG MED MEDIUM SMALL XL JUMBO WHOLE WHL BNLS BNLESS BONELESS SKNLS SKINLESS B/S BLSL BS SL HALF REDUCED LOWFAT NONFAT SKIM FAT FREE
  CROWNS CROWN FLORETS HEARTS BABY MINI CAGE PASTURE RAISED FARM FARMED WILD ATL ATLANTIC AA GRADE LEAN BULK LOOSE BAG BAGGED PACK PK FAMILY VALUE NATURAL NAT USDA CHOICE PRIME SLICED PEELED SHREDDED
  ENGLISH SEEDLESS SWT FROZEN FRZ FZN FRZN PETITE HOTHOUSE VINE ON THE RIPE ROMA LB LBS OZ CT
  CUT BONEIN BONE-IN TRUNATURAL`),
);
const FROZEN = /\b(?:FROZEN|FRZ|FZN|FRZN)\b/;

/** things American shops sell under names the catalog does not have */
const PHRASES: Record<string, string> = {
  'CAGE FREE': 'egg', 'ST LOUIS RIB': 'pork_ribs', 'ST LOUIS RIBS': 'pork_ribs', 'PORK FEET': 'pork_trotter', PORKFEET: 'pork_trotter', 'PORK HOCK': 'pork_trotter',
  'SHANGHAI BOK CHOY': 'bok_choy', 'BOK CHOY SPROUT': 'bok_choy', 'SHANGHAI BOK CHOY SPROUT': 'bok_choy', 'BABY BOK CHOY': 'bok_choy', 'RED CHILI': 'chili', 'GREEN CHILI': 'chili', 'KING OYSTER MUSHROOMS': 'king_oyster',
  'GREEN ONION': 'scallion', 'GROUND BEEF': 'beef', 'GROUND CHUCK': 'beef', 'BEEF CHUCK ROAST': 'beef', 'CHUCK ROAST': 'beef', 'STEW BEEF': 'beef', 'FLAP MEAT': 'beef',
  RIBEYE: 'beef_steak', 'RIBEYE STEAK': 'beef_steak', 'NY STRIP': 'beef_steak', 'NY STEAK': 'beef_steak', 'NY STRIP STEAK': 'beef_steak', 'STRIP STEAK': 'beef_steak', SIRLOIN: 'beef_steak', 'TOP SIRLOIN': 'beef_steak', 'SIRLOIN STEAK': 'beef_steak', 'FLANK STEAK': 'beef_steak',
  'SHORT RIBS': 'beef_ribs', 'BEEF SHORT RIB': 'beef_ribs', BRISKET: 'beef_brisket', 'BABY BACK RIBS': 'pork_ribs', 'BACK RIBS': 'pork_ribs', SPARERIBS: 'pork_ribs', 'PORK LOIN': 'pork_tenderloin',
  'CHICKEN TENDERS': 'chicken_breast', 'CHICKEN DRUMSTICK': 'chicken', DRUMSTICK: 'chicken', 'ROTISSERIE CHICKEN': 'chicken', TILAPIA: 'fish_fillet', COD: 'fish_fillet', 'COD FILLET': 'fish_fillet', 'SALMON FILLET': 'salmon', 'RAW SHRIMP': 'shrimp',
  ROMAINE: 'lettuce', 'ROMAINE LETTUCE': 'lettuce', ICEBERG: 'lettuce', 'ICEBERG LETTUCE': 'lettuce', 'GREEN LEAF LETTUCE': 'lettuce', 'GREEN LEAF': 'lettuce',
  'CHERRY TOMATO': 'tomato', 'GRAPES TOMATO': 'tomato', 'RUSSET POTATO': 'potato', 'YUKON POTATO': 'potato', 'GOLD POTATO': 'potato', 'YUKON GOLD POTATO': 'potato', 'RED POTATO': 'potato',
  'YELLOW ONION': 'onion', 'RED ONION': 'onion', 'WHITE ONION': 'onion', 'BELL PEPPER': 'green_pepper', 'GREEN BELL PEPPER': 'green_pepper', 'RED BELL PEPPER': 'green_pepper', 'WHITE MUSHROOMS': 'shiitake',
  'GALA APPLE': 'apple', 'FUJI APPLE': 'apple', 'HONEYCRISP APPLE': 'apple', HONEYCRISP: 'apple', 'NAVEL ORANGE': 'orange', 'GREEN GRAPES': 'grape', 'RED GRAPES': 'grape',
  'CHEDDAR CHEESE': 'cheese', CHEDDAR: 'cheese', MOZZARELLA: 'cheese', 'MOZZARELLA CHEESE': 'cheese', 'PARMESAN CHEESE': 'cheese', 'GREEK YOGURT': 'yogurt', '2% MILK': 'milk', '1% MILK': 'milk', 'SALTED BUTTER': 'butter', 'UNSALTED BUTTER': 'butter',
  'WHITE BREAD': 'bread', 'WHEAT BREAD': 'bread', SOURDOUGH: 'bread', 'JASMINE RICE': 'rice', 'WHITE RICE': 'rice', 'AP FLOUR': 'flour', 'ALL PURPOSE FLOUR': 'flour',
  'OLIVE OIL': 'oil', 'EVOO': 'oil', 'CANOLA OIL': 'oil', 'VEGETABLE OIL': 'oil', 'AVOCADO OIL': 'oil',
};

const SIZE_UNIT: Record<string, [UnitCode, number]> = {
  LB: ['lb', 1], LBS: ['lb', 1], OZ: ['oz', 1], KG: ['kg', 1], G: ['g', 1], ML: ['ml', 1], L: ['l', 1], LTR: ['l', 1], GAL: ['ml', 3785], QT: ['ml', 946], CT: ['pcs', 1], DZ: ['pcs', 12], DOZ: ['pcs', 12],
};
const SIZE = /(?:^|\s)(\d+(?:\.\d+)?)\s?(LBS?|OZ|KG|G|ML|LTR|L|GAL|QT|CT|DZ|DOZ)(?=\s|$)/;

let known: Set<string> | null = null;
/** all the words a till may print that mean something here */
const knownWords = () =>
  (known ??= new Set([
    ...SHORT.keys(), ...SHORT.values(), ...EXTRAS, ...Object.keys(PHRASES).flatMap(words),
    ...INGREDIENTS.flatMap((i) => [i.en, ...(i.alias ?? [])]).flatMap((x) => words(x.toUpperCase())),
  ]));

/** "ATLSALMON" → "ATL SALMON": faint gaps between words are easily lost */
function unglue(w: string): string[] {
  const all = knownWords();
  if (w.length < 6 || !/^[A-Z]+$/.test(w) || all.has(w)) return [w];
  for (let i = 3; i <= w.length - 3; i++) if (all.has(w.slice(0, i)) && all.has(w.slice(i))) return [w.slice(0, i), w.slice(i)];
  return [w];
}

let vocabulary: string[] | null = null;
/** One misread letter in a long word ("HUSHROOMS") is put right when only one word comes close. */
function spell(w: string): string {
  if (w.length < 6 || !/^[A-Z]+$/.test(w)) return w;
  vocabulary ??= [...knownWords()].filter((x) => x.length >= 6 && /^[A-Z]+$/.test(x));
  if (vocabulary.includes(w)) return w;
  const near = vocabulary.filter((v) => v.length === w.length && [...v].filter((c, i) => c !== w[i]).length === 1);
  return near.length === 1 ? near[0] : w;
}

/** how many letters differ, counting missing and extra ones */
function apart(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

function understand(raw: string): { name: string; key: string | null; size: { qty: number; unit: UnitCode } | null; frozen: boolean } {
  const m = SIZE.exec(raw);
  const size = m ? { qty: Number(m[1]) * SIZE_UNIT[m[2]][1], unit: SIZE_UNIT[m[2]][0] } : null;
  const expand = (ws: string[]) => ws.map(spell).map((w) => SHORT.get(w) ?? w).filter((w, _i, all) => !BRANDS.has(w) || all.length === 1);
  const printed = words(m ? raw.replace(m[0], ' ') : raw);
  const full = expand(printed);
  const find = (ws: string[]) => {
    const s = ws.join(' ');
    if (/\bA2 (?:PR|PROTEIN|WHL|WHOLE|2%|MILK)\b/.test(s)) return 'milk'; // nothing else is sold as A2
    const known = PHRASES[s] ?? resolveIngredientKey(s);
    if (known || s.length < 10) return known;
    const close = Object.keys(PHRASES).find((p) => p.length >= 10 && apart(p, s) === 1);
    return close ? PHRASES[close] : null;
  };
  // the whole name has to fit: "ORANGE JUICE" is no orange and "BANANA CHIPS" are no bananas
  const match = (ws: string[]) => find(ws) ?? find(ws.filter((w) => !EXTRAS.has(w) && !/^\d+%?$|^\d+\/\d+$/.test(w)));
  const key = match(full) ?? match(expand(printed.flatMap(unglue)));
  const text = full.join(' ').toLowerCase();
  return { name: key ? raw : text.charAt(0).toUpperCase() + text.slice(1), key, size, frozen: FROZEN.test(raw) };
}

const PRICE_END = /(-)?\s*(?:\b[FPT]{1,2}\s*(?=\$))?\$?\s*(\d{1,4})[.,:]\s?(\d{2})(?!\d{2})\s*(-)?\s*[A-Z0-9]{0,2}\W*$/;
const WEIGHT = /^\W*(\d{1,2}[.,]\d{2})\s*[1LIT][B6]/;
const COUNT = /^\W*(\d{1,3})(?:\s*(?:@|©|®|日|AT\b|AT(?=\d)|[EQO](?=\s*\$?\d+[.,]))|\s+0(?=\s+\$?\d+[.,]))\s*(?:\d?\s*FOR\s*)?\$?\s*(\d+[.,]\d{2})?/;
const END = /\bSUB\s*-?\s*TOTAL|^\W*(?:TOTAL|BALANCE|AMOUNT DUE)\b/;
const ADDRESS = /^\W*\d+\s.*\b(?:RD|ROAD|ST|STREET|AVE|AVENUE|BLVD|DR|DRIVE|HWY|PKWY|LN|LANE|WAY)\W*$/;
const SKIP =
  /\b(?:TAX|CASH|CHANGE|VISA|MASTERCARD|AMEX|DEBIT|CREDIT|APPROVED|MEMBER|SAVED|SAVINGS|COUPON|DISCOUNT|TPD|CRV|DEP[OA]S[I1L]T|BAG FEE|REG PRICE|REGULAR PRICE|MGR|THANK|WWW|HTTPS?|STORE|WHOLESALE|SUPERCENTER|SELF.?CHECKOUT|YOU SAVED|BOTTOM OF BASKET|BOB COUNT)\b|\b[A-Z]{2}\s?#|\d{3}[-. ]\d{3}[-. ]\d{4}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d:\d{2}/;

/** what shops put above a group of items */
const HEADING = /^\W*(?:GROCERY|FOOD|MEAT|PRODUCE|DAIRY|FROZEN|BAKERY|DELI|SEAFOOD|BEVERAGES?|LIQUOR|HOUSEHOLD|GENERAL MERCHANDISE|HEALTH (?:&|AND) BEAUTY|FLORAL|HOT FOOD)\W*$/;
/** in the same shops, but not for the fridge */
const HOUSEHOLD =
  /\b(?:DOWNY|TIDE|CHARMIN|BOUNTY|KLEENEX|PAPER TOWELS?|BATH TISSUE|TOILET PAPER|FACIAL TISSUE|NAPKINS?|PADS?(?! THAI)|TAMPONS?|DIAPERS?|WIPES|DETERGENT|SOFTENER|DRYER SHEETS|SHAMPOO|BODY WASH|TOOTHPASTE|TRASH BAGS?|BATTER(?:Y|IES)|DISH SOAP|HAND SOAP)\b/;
/** "0000378216 / 1068083": a coupon and the item it is for. The slash is often read as a 1. */
const COUPON = /^[^A-DF-Z\d]*(?:0{3,}\d{3,}\b|(?:\d+\s*)?\/\s*\d{4,})/;
const FRONT = /^(?:[^A-DF-Z\d]+\s)?(\d[\d-]{2,})\s+(?:\d\s+(?=[A-Z]{3}))?(?=\d*[A-Z%])/;

interface Bought {
  code: string | null;
  name: string;
  price: number | null;
  qty: number;
  weight: number | null;
  /** the line it stood on */
  at: number;
  /** a name without any price or number: only counts with other signs that it was bought */
  bare?: boolean;
}

const near = (a: number | null | undefined, b: number) => a != null && Math.abs(a - b) < 0.015;

/** The things bought, from the lines of a US receipt. A few will be wrong; callers show the list before adding it. */
export function parseUsReceipt(text: string, home = false): ParsedLine[] {
  const all = text.split(/\n+/).map(tidy);
  // the name of the shop is a drawing, often not read; the numbers in front of everything give it away too
  const costco = /COSTCO|WHOLESALE/i.test(text) || all.filter((s) => /^(?:E+\s+)?\d{4,7}\s+[A-Z]{2}/.test(s)).length >= 3;
  // On a curled receipt prices slip to the line above or below, the minus of a coupon too. So a minus next to a name
  // means "taken back" only when there are more of them than coupons.
  const returns = all.filter((s) => { const p = PRICE_END.exec(s); return p && (p[1] || p[4]); }).length > all.filter((s) => COUPON.test(s)).length;
  /** lines with a price that belongs to a name nearby */
  const loose: number[] = [];
  const out: Bought[] = [];
  let ahead: { n: number } | null = null;
  let voided = false;

  for (const [at, s] of all.entries()) {
    if (END.test(s)) {
      if (out.length) break;
      continue;
    }
    if (/VOID/.test(s)) {
      voided = true;
      continue;
    }
    const last = out[out.length - 1];

    const w = WEIGHT.exec(s);
    if (w && !/[A-Z]{4}/.test(s)) {
      if (last && last.weight == null) last.weight = Number(w[1].replace(',', '.'));
      continue;
    }
    const c = COUNT.exec(s);
    if (c && !/[A-Z]{4}/.test(s)) {
      const n = Number(c[1]);
      const each = c[2] ? Number(c[2].replace(',', '.')) : null;
      const below = last && (last.price == null || (each != null && near(last.price, n * each)));
      if (n < 1) continue;
      if (last && last.qty === 1 && (costco ? below && last.price != null : true)) last.qty = n;
      else ahead = { n };
      continue;
    }

    const p = PRICE_END.exec(s);
    const minus = !!p && !!(p[1] || p[4]);
    if (COUPON.test(s)) continue;
    const code = FRONT.exec(s);
    const front = code && code[1].length >= (costco ? 3 : 5) ? code[1] : null;
    if (minus && (returns || !front)) {
      // a coupon names the item it is for; the item itself with a minus was taken back
      const i = front ? out.map((x) => x.code).lastIndexOf(front) : -1;
      if (i >= 0) out.splice(i, 1);
      continue;
    }
    let name = p ? s.slice(0, p.index) : s;
    if (HEADING.test(name)) {
      // what came before the first heading was the address
      if (out.every((x) => x.bare)) out.length = 0;
      if (p) loose.push(at);
      continue;
    }
    if (p && !/[A-Z]{2}/.test(name)) loose.push(at);
    if (SKIP.test(name)) continue;
    name = name.replace(/^\W*SA[A-Z]{1,4}\)\s*/, '');
    if (front) name = name.slice(code![0].length);
    const back = /\s*\d{5,}.*$/.exec(name);
    if (back) name = name.slice(0, back.index);
    name = name.replace(/[:;]/g, ' ').replace(/^[^A-Z0-9]+|[^A-Z0-9%]+$/g, '').replace(/\s+(?:F|NF|N|T|E|R|Y|X)$/, '').replace(/\s+/g, ' ').trim();
    if (!/[A-Z]{3}|[A-Z]{2}.*[A-Z]{2}/.test(name)) continue;
    // a name alone is a heading or an address, unless the amount follows below
    if (!p && ADDRESS.test(s)) continue;
    const priced = p != null || front != null || /\d{8,}/.test(s);
    if (voided) {
      voided = false;
      continue;
    }
    const item: Bought = { code: front, name, price: p ? Number(`${p[2]}.${p[3]}`) : null, qty: 1, weight: null, at };
    if (!home && HOUSEHOLD.test(name)) {
      ahead = null;
      continue;
    }
    if (!priced) {
      out.push({ ...item, bare: true });
      continue;
    }
    if (ahead) item.qty = ahead.n;
    ahead = null;
    out.push(item);
  }

  return merge(
    out.filter((x) => {
      if (!x.bare || x.weight != null || x.qty > 1) return true;
      const i = loose.findIndex((l) => Math.abs(l - x.at) <= 2);
      if (i >= 0) loose.splice(i, 1); // one price speaks for one name
      return i >= 0;
    }),
  );
}

const tidy = (line: string) =>
  line
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    // zeros read for the letter O, in words that have no other digit
    .replace(/[A-Z0-9]{3,}/g, (w) => (/[A-Z].*[A-Z]/.test(w) && !/[1-9]/.test(w) ? w.replace(/0/g, 'O') : w))
    // and the other way round in amounts: "1OLB"
    .replace(/\b(\d+)O(?=\s?(?:LBS?|OZ|CT)\b)/g, '$10')
    .replace(/[*|]+/g, ' ')
    .trim();

/** nobody buys one mushroom or one chicken wing: without a weight or an amount it was a pack */
const byThePack = (d: IngredientDef) => d.unit === 'pcs' && (d.cat === 'meat' || (d.cat === 'veg' && (d.per?.pcs ?? 999) <= 80));

function merge(items: Bought[]): ParsedLine[] {
  const out: ParsedLine[] = [];
  for (const it of items) {
    const { name, key, size, frozen } = understand(it.name);
    // a smudge: letters, but no word even with the short forms written out
    if (!key && (!/[aeiou]/i.test(name) || /[<>=]/.test(name))) continue;
    const def = getIngredient(key);
    let qty = it.qty;
    let unit: UnitCode | null = null;
    if (it.weight != null) [qty, unit] = [it.weight, 'lb'];
    // "40CT" of tea is one box, but 24CT of eggs are 24 eggs
    else if (size && (size.unit !== 'pcs' || def?.unit === 'pcs')) [qty, unit] = [size.qty * it.qty, size.unit];
    // a carton of eggs, when it does not say how many
    else if (key === 'egg') [qty, unit] = [12 * it.qty, 'pcs'];
    else if (def) unit = ['g', 'kg', 'ml', 'l', 'slice', 'clove'].includes(def.unit) || byThePack(def) ? ((['bottle', 'box', 'bag', 'pack'] as UnitCode[]).find((u) => def.per?.[u]) ?? 'pack') : def.unit;
    const same = out.find((x) => (key ? x.key === key : !x.key && apart(x.name, name) <= name.length * 0.12) && x.unit === unit && x.qty != null);
    if (same) same.qty = Math.round((same.qty! + qty) * 100) / 100;
    else out.push({ name, key, qty, unit, optional: false, ...(frozen ? { location: 'freezer' as const } : {}) });
  }
  return out;
}
