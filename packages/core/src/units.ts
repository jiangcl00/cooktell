import type { Lang } from './types';

export type UnitCode =
  | 'g' | 'kg' | 'jin' | 'liang' | 'lb' | 'oz'
  | 'ml' | 'l' | 'tbsp' | 'tsp'
  | 'pcs' | 'stalk' | 'head' | 'whole' | 'strip' | 'bunch' | 'piece' | 'slice' | 'clove'
  | 'box' | 'bag' | 'pack' | 'roll' | 'multi' | 'bottle' | 'can' | 'bowl' | 'meal'
  | 'some';

export type Dim = 'mass' | 'volume' | 'count' | 'none';

export interface UnitDef {
  zh: string;
  en: string;
  dim: Dim;
  /** size of one unit in the base unit of its dimension (g or ml) */
  f?: number;
  /** words accepted when parsing free text (lower-case for latin) */
  alias: string[];
}

export const UNITS: Record<UnitCode, UnitDef> = {
  g: { zh: '克', en: 'g', dim: 'mass', f: 1, alias: ['g', '克', 'gram', 'grams'] },
  kg: { zh: '公斤', en: 'kg', dim: 'mass', f: 1000, alias: ['kg', '千克', '公斤'] },
  jin: { zh: '斤', en: 'jin', dim: 'mass', f: 500, alias: ['斤', 'jin'] },
  liang: { zh: '两', en: 'liang', dim: 'mass', f: 50, alias: ['两', 'liang'] },
  lb: { zh: '磅', en: 'lb', dim: 'mass', f: 453.6, alias: ['lb', 'lbs', '磅', 'pound', 'pounds'] },
  oz: { zh: '盎司', en: 'oz', dim: 'mass', f: 28.35, alias: ['oz', '盎司', 'ounce', 'ounces'] },
  ml: { zh: '毫升', en: 'ml', dim: 'volume', f: 1, alias: ['ml', '毫升'] },
  l: { zh: '升', en: 'L', dim: 'volume', f: 1000, alias: ['l', '升', '公升', 'liter', 'litre'] },
  tbsp: { zh: '勺', en: 'tbsp', dim: 'volume', f: 15, alias: ['勺', '大勺', '汤匙', 'tbsp'] },
  tsp: { zh: '小勺', en: 'tsp', dim: 'volume', f: 5, alias: ['小勺', '茶匙', 'tsp'] },
  pcs: { zh: '个', en: 'pcs', dim: 'count', alias: ['个', '枚', 'pcs', 'pc'] },
  stalk: { zh: '根', en: 'stalk', dim: 'count', alias: ['根', '支', '枝', 'stalk', 'stalks'] },
  head: { zh: '颗', en: 'head', dim: 'count', alias: ['颗', '棵', '头', 'head', 'heads'] },
  whole: { zh: '只', en: 'whole', dim: 'count', alias: ['只', 'whole'] },
  strip: { zh: '条', en: 'whole', dim: 'count', alias: ['条'] },
  bunch: { zh: '把', en: 'bunch', dim: 'count', alias: ['把', '捆', '扎', 'bunch', 'bunches'] },
  piece: { zh: '块', en: 'piece', dim: 'count', alias: ['块', 'piece', 'pieces'] },
  slice: { zh: '片', en: 'slice', dim: 'count', alias: ['片', 'slice', 'slices'] },
  clove: { zh: '瓣', en: 'clove', dim: 'count', alias: ['瓣', 'clove', 'cloves'] },
  box: { zh: '盒', en: 'box', dim: 'count', alias: ['盒', 'box', 'boxes'] },
  bag: { zh: '袋', en: 'bag', dim: 'count', alias: ['袋', 'bag', 'bags'] },
  pack: { zh: '包', en: 'pack', dim: 'count', alias: ['包', 'pack', 'packs'] },
  roll: { zh: '卷', en: 'rolls', dim: 'count', alias: ['卷', 'roll', 'rolls'] },
  // several packs or rolls sold as one: 一提纸
  multi: { zh: '提', en: 'multipacks', dim: 'count', alias: ['提', 'multipack', 'multipacks'] },
  bottle: { zh: '瓶', en: 'bottle', dim: 'count', alias: ['瓶', '桶', 'bottle', 'bottles', 'jug', 'jugs'] },
  can: { zh: '罐', en: 'can', dim: 'count', alias: ['罐', '听', 'can', 'cans'] },
  bowl: { zh: '碗', en: 'bowl', dim: 'count', alias: ['碗', 'bowl', 'bowls'] },
  // "enough for so many meals": for leftovers and cooked dishes; it converts to nothing else
  meal: { zh: '顿', en: 'meals', dim: 'count', alias: ['顿', 'meal', 'meals'] },
  some: { zh: '适量', en: 'to taste', dim: 'none', alias: ['适量', '少许', '若干', 'some'] },
};

export const UNIT_CODES = Object.keys(UNITS) as UnitCode[];

export type UnitGroup = 'usual' | 'count' | 'pack' | 'mass' | 'volume';

/** Units offered in pickers, like with like. */
const PICKER_GROUPS: Array<[UnitGroup, UnitCode[]]> = [
  ['count', ['pcs', 'whole', 'strip', 'stalk', 'head', 'bunch', 'piece', 'slice', 'clove']],
  ['pack', ['box', 'bag', 'pack', 'roll', 'multi', 'bottle', 'can', 'bowl', 'meal']],
  ['mass', ['g', 'liang', 'jin', 'kg', 'lb', 'oz']],
  ['volume', ['ml', 'l', 'tsp', 'tbsp']],
];

/** The units for one ingredient: the ones it usually comes in first, then the rest by kind. */
export function unitChoices(current: string, ing?: Convertible & { unit?: UnitCode }): Array<{ group: UnitGroup; units: string[] }> {
  const usual = [...new Set([current, ...(ing?.unit ? [ing.unit] : []), ...Object.keys(ing?.per ?? {})])].filter((u) => u && u !== 'some');
  return [
    { group: 'usual' as const, units: usual },
    ...PICKER_GROUPS.map(([group, units]) => ({ group, units: units.filter((u) => !usual.includes(u)) as string[] })),
  ].filter((g) => g.units.length > 0);
}

export function isUnit(u: string | null | undefined): u is UnitCode {
  return !!u && Object.prototype.hasOwnProperty.call(UNITS, u);
}

export function unitLabel(u: string | null | undefined, lang: Lang): string {
  if (!u) return '';
  return isUnit(u) ? UNITS[u][lang] : u;
}

const ALIAS_TO_UNIT: Array<[string, UnitCode]> = UNIT_CODES.flatMap((code) => {
  const d = UNITS[code];
  const words = new Set([...d.alias, d.zh, d.en.toLowerCase()]);
  return [...words].map((w) => [w.toLowerCase(), code] as [string, UnitCode]);
}).sort((a, b) => b[0].length - a[0].length);

/** Every accepted unit word, longest first (for suffix matching). */
export function unitWords(): ReadonlyArray<[string, UnitCode]> {
  return ALIAS_TO_UNIT;
}

export function parseUnit(word: string | null | undefined): UnitCode | null {
  if (!word) return null;
  const w = word.trim().toLowerCase();
  for (const [alias, code] of ALIAS_TO_UNIT) if (alias === w) return code;
  return null;
}

/** Per-ingredient knowledge needed to convert count units (个/根/瓶…) into grams or ml. */
export interface Convertible {
  /** amount of base (g, or ml when base === 'ml') in one of the given unit */
  per?: Partial<Record<UnitCode, number>>;
  base?: 'g' | 'ml';
}

function toBase(q: number, u: string, ing?: Convertible): { dim: string; v: number } {
  const d = isUnit(u) ? UNITS[u] : undefined;
  if (d && (d.dim === 'mass' || d.dim === 'volume')) return { dim: d.dim, v: q * (d.f ?? 1) };
  const per = isUnit(u) ? ing?.per?.[u] : undefined;
  if (per) return { dim: ing?.base === 'ml' ? 'volume' : 'mass', v: q * per };
  return { dim: 'u:' + u, v: q };
}

/**
 * Convert a quantity between units. Returns null when the units are not comparable
 * (e.g. 个 → 克 for an ingredient without a known per-piece weight).
 */
export function convert(q: number, from: string, to: string, ing?: Convertible): number | null {
  if (from === to) return q;
  if (from === 'some' || to === 'some') return null;
  const a = toBase(q, from, ing);
  const b = toBase(1, to, ing);
  if (a.dim !== b.dim || b.v === 0) return null;
  return a.v / b.v;
}

export function unitDim(u: string | null | undefined): Dim {
  return isUnit(u) ? UNITS[u].dim : 'count';
}

export function roundQty(q: number): number {
  const a = Math.abs(q);
  if (a >= 100) return Math.round(q);
  if (a >= 10) return Math.round(q * 10) / 10;
  return Math.round(q * 100) / 100;
}

export function formatQty(q: number | null | undefined): string {
  if (q == null || Number.isNaN(q)) return '';
  return String(roundQty(q));
}

/** Format "3 个" / "500g" / "适量" for display. */
export function formatAmount(q: number | null | undefined, unit: string | null | undefined, lang: Lang): string {
  if (unit === 'some' || (q == null && !unit)) return unitLabel('some', lang);
  if (q == null) return unitLabel(unit, lang);
  const n = formatQty(q);
  const label = unitLabel(unit, lang);
  if (lang === 'en') {
    const d = unitDim(unit);
    return (d === 'mass' || d === 'volume') && label.length <= 3 ? `${n}${label}` : `${n} ${label}`;
  }
  return `${n}${label}`;
}

/** Round a shortage up to something you can actually buy. */
export function roundUpForShopping(q: number, unit: string): number {
  const dim = unitDim(unit);
  if (dim === 'mass' || dim === 'volume') {
    if (unit === 'g' || unit === 'ml') return q >= 50 ? Math.ceil(q / 10 - 1e-9) * 10 : Math.ceil(q - 1e-9);
    return Math.ceil(q * 2 - 1e-9) / 2;
  }
  return Math.max(1, Math.ceil(q - 1e-9));
}

/** Sensible +/- step for a stepper in this unit. */
export function stepFor(unit: string): number {
  if (unit === 'g' || unit === 'ml') return 50;
  if (unit === 'kg' || unit === 'l' || unit === 'jin' || unit === 'lb') return 0.5;
  return 1;
}
