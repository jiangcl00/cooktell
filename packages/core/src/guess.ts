import { looksLikeHomeGood } from './home';
import type { Category } from './types';

/*
 * Chinese food names say what they are: 牛腱 is beef, 虹鳟鱼 is fish, 鸡毛菜 ends in "vegetable". The rules run from
 * the top and the first match wins, so the exceptions (牛奶, 鱼香酱, 贝贝南瓜) come before the general ones.
 * No lookbehind in here: Safari before 16.4 cannot read it.
 */
const RULES: Array<[RegExp, Category]> = [
  [/(豆腐|豆干|香干|豆皮|豆腐皮|腐皮|千张|素鸡|面筋|豆浆)/, 'soy'],
  [/(饼干|薯片|薯条|虾条|虾片|辣条|蛋糕|蛋挞|月饼|巧克力|雪糕|冰淇淋|冰激凌|果冻|零食|奶茶|咖啡|可乐|雪碧|汽水|饮料|果酒|啤酒|白酒|红酒|米酒|猫粮|狗粮)/, 'other'],
  [/(黄油|奶油|芝士|奶酪|酸奶|炼乳|奶粉)/, 'egg_dairy'],
  [/(酱|酱油|醋|油|鱼露|盐|味精|鸡精|底料|调料|香料|卤料|蘸料|咖喱|咖喱块|孜然|芥末|椒粉|香粉|孜然粉|咖喱粉|辣椒面|泡打粉|小苏打|酵母|白糖|红糖|黑糖|砂糖|蜂蜜)$/, 'seasoning'],
  [/(汁|茶|酒|水|苏打|糖)$/, 'other'],
  [/(肉干|肉脯|肉松)$/, 'meat'],
  [/^(风|晒|烘)?干|(干|枣|枸杞|桂圆|仁|坚果|开心果|白果|松子|瓜子|栗子)$/, 'dry'],
  [/(蛋|奶)$/, 'egg_dairy'],
  [/(面|粉|米|饭|粥|饼|面条|馒头|包子|包|饺|饺子|馄饨|云吞|抄手|面包|吐司|意面|麦片|燕麦|贝果|粽|粽子|汤圆|元宵|糕|馍|花卷|烧卖|烧麦|油条|披萨|饺子皮|馄饨皮)$/, 'grain'],
  [/(西瓜|蜜瓜|密瓜|木瓜|甜瓜|香瓜|莓|桃|桃子|梨|橘|橘子|柑|橙|柚|柚子|葡萄|提子|樱桃|车厘子|芒果|荔枝|龙眼|榴莲|菠萝|凤梨|石榴|山竹|柿|柿子|李子|杏|杏子|枇杷|杨梅|甘蔗|椰子|果)$/, 'fruit'],
  [/^(红|干|小)?(葱头|葱白|葱段|沙姜|仔姜|嫩姜|姜|蒜|独蒜)$|^(大|小|香|青|红)葱$/, 'aromatic'],
  [/(菜|椒|瓜|笋|菇|菌|蘑|豆|豆角|葱|蒜|姜|萝卜|薯|芋|芋头|芋艿|藕|苗|芽|莴苣|莴笋|茼蒿|苋|茄|茄子|茭白|荸荠|马蹄|叶|草|茎|芦笋|秋葵|百合)$/, 'veg'],
  [/(鱼|虾|蟹|贝|蛤|蚝|鱿|鳗|鳕|鲈|鳟|鲑|鲷|螺|海参|鲍|墨斗|蛏|蚬|带子|鱼丸|海胆|海蜇)/, 'seafood'],
  [/(牛|猪|羊|鸡|鸭|鹅|鸽|兔|驴|肉|排骨|肋排|小排|大排|腱|腩|里脊|蹄|翅|腿|爪|肚|肝|肠|培根|火腿|腊|丸|舌|蛙|毛肚|黄喉|血)/, 'meat'],
];

const ENGLISH: Array<[RegExp, Category]> = [
  [/(sauce|vinegar|oil|salt|sugar|powder|seasoning|spice|syrup|honey|paste)$/, 'seasoning'],
  [/(juice|tea|coffee|wine|soda|water|chips|cookies?|chocolate|icecream|cake)$/, 'other'],
  [/(milk|cheese|cream|yogh?urt|eggs?)$/, 'egg_dairy'],
  [/(noodles?|pasta|bread|buns?|bagels?|tortillas?|oats|oatmeal|cereal|rice|pizza|dumplings?)$/, 'grain'],
  [/(fish|trout|cod|tuna|tilapia|halibut|crab|lobster|scallops?|oysters?|mussels?|shrimps?|prawns?)$/, 'seafood'],
  [/(beef|pork|lamb|veal|chicken|duck|turkey|steak|ribs|shank|sausages?|bacon|meatballs?)/, 'meat'],
  [/(berry|berries|grapes?|melon|peach(es)?|pears?|plums?|mango(es)?|pineapple|kiwis?|cherry|cherries)$/, 'fruit'],
  [/(lettuce|greens|kale|asparagus|peas|beans|mushrooms?|peppers?|squash|radish(es)?|okra|cabbage)$/, 'veg'],
];

/** The category a name the catalog does not know seems to belong to, or null. `n` as normalizeName returns it. */
export function guessCategory(n: string): Category | null {
  if (looksLikeHomeGood(n)) return 'home';
  const s = n.replace(/[（(].*?[)）]/g, '').replace(/^(冷冻|速冻|急冻|冰鲜|新鲜|有机|进口|frozen|fresh|organic)/, '');
  for (const [re, cat] of /[一-鿿]/.test(s) ? RULES : ENGLISH) if (re.test(s)) return cat;
  return null;
}
