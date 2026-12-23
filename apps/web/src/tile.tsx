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
  milk: '🥛', butter: '🧈', cheese: '🧀', rice: '🍚', cooked_rice: '🍚', noodles: '🍜', dumplings: '🥟', bread: '🍞', peanut: '🥜',
  pork_tenderloin: '🥩', pork_shoulder: '🥩', pork_leg: '🥩', pork_trotter: '🍖', beef_shank: '🥩', beef_tenderloin: '🥩', beef_steak: '🥩',
  beef_rolls: '🥓', beef_ribs: '🍖', lamb_rolls: '🥓', lamb_chop: '🍖', lamb_leg: '🍖', chicken_feet: '🍗',
  salt: '🧂', beer: '🍺', cola: '🥤',
};
/** names the catalog does not know, by a word in them */
const BY_WORD: Array<[RegExp, string]> = [
  [/虾/, '🦐'], [/蟹/, '🦀'], [/蚝|贝|蛤|蚬|蛏/, '🐚'], [/鱿|章鱼|墨/, '🦑'], [/鱼|鳟|鳕/, '🐟'],
  [/(炸|烤)?鸡(块|腿|翅|排)|鸭腿/, '🍗'], [/牛奶|羊奶/, '🥛'], [/蛋糕/, '🍰'], [/蛋$/, '🥚'], [/汉堡/, '🍔'], [/披萨/, '🍕'],
  [/西瓜/, '🍉'], [/草莓/, '🍓'], [/葡萄|提子/, '🍇'], [/桃/, '🍑'], [/梨/, '🍐'], [/樱桃|车厘子/, '🍒'], [/芒果/, '🥭'],
  [/菠萝|凤梨/, '🍍'], [/猕猴桃|奇异果/, '🥝'], [/牛油果/, '🥑'], [/瓜$/, '🍈'], [/橘|柑|橙|柚/, '🍊'], [/椰/, '🥥'],
  [/包子|馒头/, '🥟'], [/饺|馄饨|云吞/, '🥟'], [/面$|粉$/, '🍜'], [/面包|吐司|贝果/, '🍞'], [/菇|菌/, '🍄'], [/菜$/, '🥬'],
  [/茶/, '🍵'], [/咖啡/, '☕'], [/冰淇淋|雪糕/, '🍦'], [/巧克力/, '🍫'], [/饼干/, '🍪'], [/蜂蜜/, '🍯'], [/酒$/, '🍶'], [/汁$/, '🧃'],
  [/牛|猪|肉|排$/, '🥩'], [/鸡|鸭|鹅/, '🍗'],
];

function pictureOf(item: { name: string; ingredient_key?: string | null }, cat: Category): string | undefined {
  const key = categoryKey(item);
  if (getIngredient(key)) return PICTURE[key];
  // a seasoning such as 牛肉酱 is not a piece of beef
  if (cat === 'seasoning' || cat === 'dry' || cat === 'soy') return undefined;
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
