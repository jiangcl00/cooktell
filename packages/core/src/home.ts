import type { Lang } from './types';
import type { UnitCode } from './units';

/*
 * Things kept at home that nobody eats: paper, soap, bin bags. They live among the stock like food does, under the
 * category 'home'. Nothing in here may import the catalog, which asks it about names.
 */

export interface HomeGood {
  zh: string;
  en: string;
  /** what one usually buys of it */
  qty: number;
  unit: UnitCode;
  /** other names of exactly this: counted together */
  alias?: string[];
  /** names that most likely mean this but may not: said when adding to the list, never counted together */
  maybe?: string[];
}
const g = (zh: string, en: string, qty: number, unit: UnitCode, alias: string[] = [], maybe: string[] = []): HomeGood => ({ zh, en, qty, unit, alias, maybe });

/** the ones to tick after shopping, most often bought first */
export const HOME_GOODS: HomeGood[] = [
  g('纸巾', 'Tissues', 3, 'pack', ['抽纸', '面巾纸', '餐巾纸', '手帕纸', 'tissue', 'facial tissue', 'facial tissues', 'kleenex', 'napkins']),
  g('卫生纸', 'Toilet paper', 12, 'roll', ['厕纸', '手纸', 'bath tissue', 'toilet rolls'], ['卷纸', '卷筒纸']),
  g('厨房纸', 'Paper towels', 6, 'roll', ['厨房纸巾', '厨房用纸', '厨房卷纸', '厨房卷筒纸', 'paper towel', 'kitchen paper', 'kitchen towel', 'kitchen roll']),
  g('湿巾', 'Wet wipes', 1, 'pack', ['湿纸巾', 'wipes', 'baby wipes']),
  g('洗洁精', 'Dish soap', 1, 'bottle', ['洗碗液', '洗涤灵', 'dishwashing liquid', 'dish liquid']),
  g('洗碗块', 'Dishwasher pods', 1, 'pack', ['洗碗机块', '洗碗凝珠', 'dishwasher tablets', 'dishwasher detergent']),
  g('洗衣液', 'Laundry detergent', 1, 'bottle', ['洗衣粉', '洗衣凝珠', 'detergent', 'laundry pods']),
  g('柔顺剂', 'Fabric softener', 1, 'bottle', ['柔软剂', '护衣留香珠', 'softener']),
  g('垃圾袋', 'Trash bags', 1, 'box', ['trash bag', 'garbage bags', 'bin bags']),
  g('保鲜膜', 'Plastic wrap', 1, 'roll', ['cling film', 'cling wrap', 'saran wrap']),
  g('保鲜袋', 'Zip bags', 1, 'box', ['密封袋', '自封袋', 'ziploc bags', 'ziplock bags', 'freezer bags']),
  g('铝箔纸', 'Aluminum foil', 1, 'roll', ['锡纸', '锡箔纸', 'foil', 'tin foil']),
  g('烘焙纸', 'Parchment paper', 1, 'roll', ['油纸', '吸油纸', 'baking paper']),
  g('海绵擦', 'Sponges', 1, 'pack', ['洗碗海绵', '百洁布', '洗碗布', 'sponge']),
  g('洗手液', 'Hand soap', 1, 'bottle'),
  g('洗发水', 'Shampoo', 1, 'bottle', ['洗头膏', '洗发露']),
  g('护发素', 'Conditioner', 1, 'bottle'),
  g('沐浴露', 'Body wash', 1, 'bottle', ['沐浴液', 'shower gel']),
  g('香皂', 'Bar soap', 1, 'pcs', ['肥皂', 'soap']),
  g('牙膏', 'Toothpaste', 1, 'pcs'),
  g('牙刷', 'Toothbrushes', 1, 'pcs', ['toothbrush']),
  g('牙线', 'Dental floss', 1, 'box', ['牙线棒', 'floss']),
  g('卫生巾', 'Pads', 1, 'pack', ['姨妈巾', 'sanitary pads']),
  g('纸尿裤', 'Diapers', 1, 'pack', ['尿不湿', '尿布', 'diaper', 'nappies']),
  g('棉签', 'Cotton swabs', 1, 'box', ['棉棒', 'q-tips']),
  g('口罩', 'Face masks', 1, 'box', ['masks']),
  g('创可贴', 'Bandages', 1, 'box', ['band-aids']),
  g('电池', 'Batteries', 1, 'pack', ['battery']),
  g('灯泡', 'Light bulbs', 1, 'pcs', ['light bulb']),
  g('消毒液', 'Disinfectant', 1, 'bottle', ['漂白水', '84消毒液', 'bleach']),
  g('猫砂', 'Cat litter', 1, 'bag'),
];

const flat = (s: string) => s.trim().toLowerCase().replace(/[\s·・,，。.]+/g, '');
const BY_NAME = new Map<string, HomeGood>();
const MAYBE = new Map<string, HomeGood>();
for (const x of HOME_GOODS) {
  for (const w of [x.zh, x.en, ...(x.alias ?? [])]) BY_NAME.set(flat(w), x);
  for (const w of x.maybe ?? []) MAYBE.set(flat(w), x);
}
const KITCHEN_PAPER = BY_NAME.get('厨房纸')!;
const PAPER = [BY_NAME.get('纸巾'), BY_NAME.get('卫生纸')];

/** One of HOME_GOODS by any of its names, in either language. */
export function homeGood(name: string): HomeGood | undefined {
  return BY_NAME.get(flat(name));
}

/** Is it a name from HOME_GOODS, the unsure ones too? */
export const isHomeName = (name: string): boolean => BY_NAME.has(flat(name)) || MAYBE.has(flat(name));

function find(name: string): { good: HomeGood; sure: boolean } | undefined {
  const n = flat(name).replace(/[（(].*?[)）]/g, '');
  for (let i = 0; i < n.length - 1; i++) {
    const w = n.slice(i);
    const good = BY_NAME.get(w) ?? MAYBE.get(w);
    if (!good) continue;
    // 厨房用卷纸, 厨房抽纸: paper for the kitchen, whatever its shape
    if (PAPER.includes(good) && /厨房|kitchen/.test(n)) return { good: KITCHEN_PAPER, sure: true };
    return { good, sure: BY_NAME.has(w) };
  }
  return undefined;
}

/** The same with a brand or a kind in front of it: 维达纸巾, Tide laundry detergent. */
export function homeKind(name: string): HomeGood | undefined {
  return find(name)?.good;
}

/** 卷纸 may be for the toilet or for the kitchen: homeKind only guesses. */
export const homeKindUnsure = (name: string): boolean => find(name)?.sure === false;

/** how a home good is called in the language of the app */
export const homeGoodName = (x: HomeGood, lang: Lang): string => x[lang];

const ZH =
  /(抽纸|纸巾|厕纸|卫生纸|卷纸|厨房纸|餐巾纸|湿巾|纸杯|纸盘|纸碗|一次性.*(筷|杯|盘|碗|勺|手套)|洗衣|洗碗|洗洁|洗手|洗发|洗面|洁面|洁厕|清洁|清洗剂|去污|去渍|消毒|杀虫|驱蚊|蚊香|除湿|除臭|空气清新|柔顺|柔软剂|护发|沐浴|身体乳|护手霜|面霜|面膜|防晒|化妆棉|卸妆|牙膏|牙刷|牙线|漱口|剃须|刮胡|卫生巾|护垫|棉条|纸尿裤|尿不湿|尿布|棉签|口罩|创可贴|垃圾袋|保鲜膜|保鲜袋|密封袋|自封袋|锡纸|锡箔|铝箔|烘焙纸|吸油纸|海绵(?!蛋糕)|百洁布|抹布|拖把|钢丝球|手套|电池|灯泡|打火机|胶带|滤芯|滤纸|猫砂|香薰|樟脑)/;
const EN =
  /(tissues?|toiletpaper|papertowels?|napkins|wipes|detergent|softener|dryersheets|dishsoap|handsoap|barsoap|bodywash|shampoo|conditioner(?!s)|lotion|sunscreen|toothpaste|toothbrush(es)?|mouthwash|dentalfloss|razors?|deodorant|diapers|tampons|(laundry|tide|gain|dishwasher)pods|trashbags?|garbagebags?|ziplocbags?|freezerbags?|plasticwrap|parchmentpaper|(aluminum|tin)foil|sponges?|batter(y|ies)|lightbulbs?|bleach|disinfectant|cleaner|catlitter|paper(plates|cups))$/;

/** Does a name the catalog does not know say it is not for eating? `n` as normalizeName returns it. */
export function looksLikeHomeGood(n: string): boolean {
  return !!homeKind(n) || (/[一-鿿]/.test(n) ? ZH : EN).test(n);
}
