import { getIngredient, resolveIngredientKey, type Category, type Recipe } from '@cooktell/core';
import type { CSSProperties } from 'react';

/*
 * Every dish gets a small "plate": soft pools of its main ingredients' colours on a glazed
 * dish. Tomato & egg is red, yellow and a fleck of green; mapo tofu is cream and chili red.
 * There are no photos to show, so the colours are what make dishes recognisable at a glance.
 */

// natural, slightly muted food colours; seasonings appear only when they colour the dish
const COLOR: Record<string, string> = {
  tomato: '#d65a43',
  potato: '#dcb978',
  green_pepper: '#6f9a4c',
  chili: '#c8402f',
  cucumber: '#7aa35a',
  eggplant: '#6a4a72',
  cabbage: '#a9c08a',
  napa_cabbage: '#d4dcb0',
  bok_choy: '#5e8f45',
  spinach: '#4f7d3c',
  lettuce: '#9cc072',
  broccoli: '#4f7f3d',
  cauliflower: '#e6dcbd',
  carrot: '#e08a3c',
  white_radish: '#e9e2cf',
  onion: '#c9a0b4',
  scallion: '#79a854',
  ginger: '#d9b36a',
  garlic: '#e8dec5',
  shiitake: '#8a6446',
  enoki: '#ece2c8',
  celery: '#9fbe6a',
  chive: '#5f8f44',
  bean_sprout: '#ece3c2',
  green_bean: '#6c9a48',
  corn: '#efc04c',
  pumpkin: '#e39a3b',
  lotus_root: '#e3d4b9',
  yam: '#ebe1cb',
  wax_gourd: '#c9dbb8',
  bitter_melon: '#7da55a',
  zucchini: '#8db36a',
  sweet_potato: '#c96b3c',
  cilantro: '#5f9a4a',
  garlic_sprout: '#7fa756',
  apple: '#c94a3f',
  banana: '#ebd07a',
  lemon: '#eed35c',
  orange: '#ec9a3a',
  pork: '#d98c78',
  pork_belly: '#dfa08c',
  minced_pork: '#c97d68',
  pork_ribs: '#b9664f',
  beef: '#9e4a3a',
  beef_brisket: '#a65a40',
  lamb: '#a5614a',
  chicken: '#e1b18c',
  chicken_breast: '#e9c3a1',
  chicken_thigh: '#d9a27a',
  chicken_wing: '#c9834f',
  sausage: '#b8483c',
  ham: '#d98a86',
  bacon: '#c8705f',
  shrimp: '#ef9a78',
  fish: '#cfc6b8',
  fish_fillet: '#ebdfcd',
  salmon: '#ee8d63',
  clam: '#d9c3a3',
  squid: '#ebdccd',
  egg: '#f0bf45',
  milk: '#f1ebdc',
  butter: '#efd585',
  cheese: '#edc457',
  yogurt: '#f0eadc',
  tofu: '#ede2c6',
  dried_tofu: '#c9a46e',
  tofu_skin: '#e5d3a2',
  yuba: '#e0c98f',
  rice: '#eee8da',
  black_rice: '#5b3f58',
  cooked_rice: '#efe9dd',
  noodles: '#e6cf92',
  flour: '#efe9de',
  dumplings: '#e9dfc5',
  bread: '#d9a865',
  rice_cake: '#ece5d5',
  vermicelli: '#e8e2d3',
  wood_ear: '#3d3330',
  nori: '#2f3a2c',
  kelp: '#4c5a37',
  dried_shrimp: '#e59a72',
  peanut: '#c98f5a',
  sesame: '#d9c49a',
  red_dates: '#9e2f2a',
  // seasonings that change how a dish looks
  doubanjiang: '#a8432f',
  dried_chili: '#b93a2a',
  chili_oil: '#c2412b',
  ketchup: '#c43c2c',
  dark_soy: '#5a3322',
  oyster_sauce: '#6a4430',
  sweet_bean_sauce: '#5a3426',
  fermented_black_bean: '#3a2a22',
  sesame_paste: '#b98a55',
  cola: '#5a3020',
  beer: '#e2b04a',
};

export const BY_CATEGORY: Partial<Record<Category, string>> = {
  veg: '#7fa356',
  aromatic: '#c9b36a',
  fruit: '#e39a3b',
  meat: '#c97d68',
  seafood: '#ee9a78',
  egg_dairy: '#efd38a',
  soy: '#e9dec2',
  grain: '#e6d3a2',
  dry: '#8a6446',
  seasoning: '#a8432f',
  home: '#8fa9b8',
};

/** the colour an ingredient brings to a plate, if any */
export function ingredientColor(key: string | null | undefined): string | undefined {
  if (!key) return undefined;
  const def = getIngredient(key);
  if (COLOR[key]) return COLOR[key];
  if (!def || def.staple === 'seasoning') return undefined;
  return BY_CATEGORY[def.cat];
}

function colorsOf(recipe: Recipe): string[] {
  const main: string[] = [];
  const minor: string[] = [];
  for (const ing of recipe.ingredients) {
    const key = ing.key ?? resolveIngredientKey(ing.name);
    const c = ingredientColor(key);
    if (!c) continue;
    const def = getIngredient(key);
    (def?.staple ? minor : main).push(c);
  }
  const out = [...new Set([...main, ...minor])].slice(0, 3);
  return out.length ? out : ['#d9c9ad'];
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** a round spot of colour; radius as a fraction of the plate, centre as fractions from the middle */
function spot(color: string, radius: number, dx: number, dy: number, edge = 0.8): string {
  const x = (50 + dx * 100).toFixed(1);
  const y = (50 + dy * 100).toFixed(1);
  return `radial-gradient(circle calc(var(--size) * ${radius}) at ${x}% ${y}%, ${color} 0, ${color} ${edge * 100}%, transparent 100%)`;
}

/**
 * The plate's background: the main ingredient as one pool, the second as a few pieces on
 * top, the third as flecks, like a garnish. The arrangement turns with the dish's id, so two
 * dishes with the same ingredients still look different.
 */
export function plateStyle(recipe: Recipe): CSSProperties {
  const [main, second, third] = colorsOf(recipe);
  const h = hash(recipe.id);
  const turn = ((h % 360) * Math.PI) / 180;
  const at = (a: number, d: number): [number, number] => [d * Math.cos(a), d * Math.sin(a)];

  const layers: string[] = [];
  if (third) {
    for (let k = 0; k < 4; k++) layers.push(spot(third, 0.042, ...at(turn + 0.9 + k * 1.57, k % 2 ? 0.12 : 0.21), 0.6));
  }
  if (second) {
    for (let k = 0; k < 3; k++) layers.push(spot(second, 0.085, ...at(turn + k * 2.09, 0.15 + ((h >> (k * 3)) % 4) * 0.012), 0.72));
  }
  layers.push(spot(main, 0.29, ...at(turn + Math.PI, 0.03), 0.86));
  // the glaze catches the light above everything
  return {
    backgroundImage: ['radial-gradient(circle at 30% 24%, var(--glaze), transparent 30%)', ...layers].join(', '),
  };
}

export function Plate({ recipe, size = 52 }: { recipe: Recipe | null | undefined; size?: number }) {
  return (
    <span
      className="plate"
      aria-hidden="true"
      style={{ ...(recipe ? plateStyle(recipe) : {}), ['--size' as string]: `${size}px` }}
    />
  );
}
