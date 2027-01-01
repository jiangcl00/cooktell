import { categoryKey, categoryOfItem, getIngredient, type Category } from '@cooktell/core';
import { BY_CATEGORY, ingredientColor } from './plate';

/*
 * A small picture in front of every pantry row, so a long list can be scanned without reading it. Only pictures that
 * really show the thing, and only ones phones have had for years; everything else gets the first character of its name.
 */
const PICTURE: Record<string, string> = {
  tomato: '🍅', potato: '🥔', chili: '🌶️', cucumber: '🥒', eggplant: '🍆', napa_cabbage: '🥬', bok_choy: '🥬',
  spinach: '🥬', lettuce: '🥬', broccoli: '🥦', carrot: '🥕', onion: '🧅', garlic: '🧄', shiitake: '🍄', corn: '🌽', pumpkin: '🎃',
  sweet_potato: '🍠', cilantro: '🌿', apple: '🍎', banana: '🍌', lemon: '🍋', orange: '🍊', pork: '🥩', pork_belly: '🥓', minced_pork: '🥩',
  pork_ribs: '🍖', beef: '🥩', beef_brisket: '🥩', lamb: '🍖', chicken: '🍗', chicken_breast: '🍗', chicken_thigh: '🍗', chicken_wing: '🍗',
  sausage: '🌭', ham: '🍖', bacon: '🥓', shrimp: '🦐', fish: '🐟', fish_fillet: '🐟', salmon: '🐟', clam: '🐚', squid: '🦑', egg: '🥚',
  milk: '🥛', butter: '🧈', cheese: '🧀', rice: '🍚', black_rice: '🍚', cooked_rice: '🍚', noodles: '🍜', dumplings: '🥟', bread: '🍞', peanut: '🥜',
  pork_tenderloin: '🥩', pork_shoulder: '🥩', pork_leg: '🥩', pork_trotter: '🍖', beef_shank: '🥩', beef_tenderloin: '🥩', beef_steak: '🥩',
  beef_rolls: '🥓', beef_ribs: '🍖', lamb_rolls: '🥓', lamb_chop: '🍖', lamb_leg: '🍖', chicken_feet: '🍗',
  salt: '🧂', beer: '🍺', cola: '🥤',
  cabbage: '🥬', cauliflower: '🥦', king_oyster: '🍄', enoki: '🍄', celery: '🥬', chive: '🌿', bean_sprout: '🌱',
  zucchini: '🥒', bitter_melon: '🥒', wax_gourd: '🍈', garlic_sprout: '🌿', scallion: '🌿',
  strawberry: '🍓', grape: '🍇', peach: '🍑', mango: '🥭', avocado: '🥑', pineapple: '🍍',
  chicken_heart: '🍗', yogurt: '🥛', vermicelli: '🍜', flour: '🌾',
  wood_ear: '🍄', white_fungus: '🍄', dried_shiitake: '🍄', dried_shrimp: '🦐', dried_scallop: '🐚', mei_cai: '🥬', tangerine_peel: '🍊',
  raisin: '🍇', walnut: '🌰', cashew: '🥜',
  soy_sauce: '🍶', dark_soy: '🍶', vinegar: '🍶', cooking_wine: '🍶', ketchup: '🍅', chili_oil: '🌶️', dried_chili: '🌶️', rock_sugar: '🍬', bay_leaf: '🍃',
};
/** names the catalog does not know, by a word in them */
const BY_WORD: Array<[RegExp, string]> = [
  [/龙虾|lobster/i, '🦞'], [/虾|shrimp|prawn/i, '🦐'], [/蟹/, '🦀'], [/蚝|贝|蛤|蚬|蛏/, '🐚'], [/鱿|章鱼|墨/, '🦑'], [/鱼|鳟|鳕/, '🐟'],
  [/(炸|烤)?鸡(块|腿|翅|排)|鸭腿/, '🍗'], [/牛奶|羊奶/, '🥛'], [/蛋糕|\bcake\b/i, '🍰'], [/蛋$/, '🥚'], [/汉堡|burger/i, '🍔'], [/披萨|比萨|pizza/i, '🍕'],
  [/奶茶/, '🥤'], [/寿司|刺身|sushi/i, '🍣'], [/饭团/, '🍙'], [/咖喱|curry/i, '🍛'], [/三明治|sandwich/i, '🥪'], [/薯条|fries/i, '🍟'],
  [/汤圆|丸子|团子/, '🍡'], [/布丁|pudding/i, '🍮'], [/月饼/, '🥮'], [/煎饼|松饼|葱油饼|手抓饼|pancake/i, '🥞'], [/华夫|waffle/i, '🧇'],
  [/甜甜圈|donut|doughnut/i, '🍩'], [/糖果|软糖|棒棒糖|candy/i, '🍬'], [/沙拉|色拉|salad/i, '🥗'], [/栗/, '🌰'], [/坚果|杏仁|开心果|夏威夷果|\b(nuts?|almonds?|pistachios?)\b/i, '🥜'],
  [/黄油|奶油/, '🧈'], [/奶酪|芝士|cheese/i, '🧀'], [/贝果|bagel/i, '🥯'], [/可颂|牛角包|croissant/i, '🥐'], [/法棍|baguette/i, '🥖'],
  [/麦片|燕麦|cereal|oats?\b/i, '🥣'], [/青柠|柠檬|\blimes?\b/i, '🍋'], [/辣椒/, '🌶️'],
  [/火鸡|turkey/i, '🦃'], [/红酒|葡萄酒|\bwine\b/i, '🍷'], [/汽水|雪碧|苏打|\bsoda\b/i, '🥤'], [/罐头/, '🥫'],
  [/西瓜|watermelon/i, '🍉'], [/草莓/, '🍓'], [/葡萄|提子/, '🍇'], [/桃/, '🍑'], [/梨/, '🍐'], [/樱桃|车厘子/, '🍒'], [/芒果/, '🥭'],
  [/菠萝|凤梨/, '🍍'], [/猕猴桃|奇异果/, '🥝'], [/牛油果/, '🥑'], [/瓜$/, '🍈'], [/橘|柑|橙|柚/, '🍊'], [/椰/, '🥥'],
  [/包子|馒头/, '🥟'], [/饺|馄饨|云吞/, '🥟'], [/面$|粉$/, '🍜'], [/面包|吐司|\bbread\b/i, '🍞'], [/菇|菌/, '🍄'], [/菜$/, '🥬'],
  [/茶|\btea\b/i, '🍵'], [/咖啡|coffee/i, '☕'], [/冰淇淋|冰激凌|雪糕|ice cream/i, '🍦'], [/巧克力|chocolate/i, '🍫'], [/饼干|曲奇|cookies?\b/i, '🍪'], [/蜂蜜|\bhoney\b/i, '🍯'], [/酒$/, '🍶'], [/汁$|\bjuice\b/i, '🧃'],
  [/牛|猪|肉|排$/, '🥩'], [/鸡|鸭|鹅/, '🍗'],
];

/** seasonings and dried things, by what they are rather than what they taste of */
const BY_WORD_DRY: Array<[RegExp, string]> = [
  [/蜂蜜|honey/i, '🍯'], [/辣椒|辣酱|chili/i, '🌶️'], [/酱油|醋$|料酒|vinegar|soy sauce/i, '🍶'], [/番茄酱|ketchup/i, '🍅'], [/盐$|\bsalt$/i, '🧂'],
  [/菇|菌/, '🍄'], [/坚果|花生|杏仁|开心果|瓜子/, '🥜'], [/栗/, '🌰'], [/虾/, '🦐'], [/罐头/, '🥫'],
];

/** household goods; the first picture that fits */
const BY_WORD_HOME: Array<[RegExp, string]> = [
  [/牙|tooth|floss/i, '🦷'], [/锡纸|铝箔|烘焙|油纸|保鲜|foil|wrap|parchment|\bzip|口罩|mask/i, ''], [/纸|巾|tissue|towel|wipes|napkin/i, '🧻'],
  [/海绵|百洁布|洗碗布|sponge/i, '🧽'], [/皂|soap$/i, '🧼'], [/电池|batter/i, '🔋'], [/灯泡|bulb/i, '💡'], [/垃圾袋|trash|garbage|bin bag/i, '🗑️'], [/猫|\bcat\b/i, '🐱'],
  [/液|水|露|剂|素|霜|detergent|shampoo|conditioner|wash|lotion|softener|bleach|cleaner|disinfectant/i, '🧴'],
];

function pictureOf(item: { name: string; ingredient_key?: string | null }, cat: Category): string | undefined {
  const key = categoryKey(item);
  if (getIngredient(key)) return PICTURE[key];
  if (cat === 'home') return BY_WORD_HOME.find(([re]) => re.test(item.name))?.[1] || undefined;
  // a seasoning such as 牛肉酱 is not a piece of beef
  if (cat === 'seasoning' || cat === 'dry' || cat === 'soy') return BY_WORD_DRY.find(([re]) => re.test(item.name))?.[1];
  return BY_WORD.find(([re]) => re.test(item.name))?.[1];
}

export function categoryColor(cat: Category): string {
  return BY_CATEGORY[cat] ?? '#a99f92';
}

export function FoodTile({ item, label }: { item: { name: string; ingredient_key?: string | null }; label: string }) {
  const cat = categoryOfItem(item);
  const color = ingredientColor(item.ingredient_key) ?? categoryColor(cat);
  const picture = pictureOf(item, cat);
  return (
    // the colour is laid on by hand (hex + alpha): WeChat's browser has no color-mix
    <span className={`food-tile${picture ? '' : ' word'}`} style={{ backgroundColor: `${color}40` }} aria-hidden="true">
      {picture ?? [...label][0]}
    </span>
  );
}
