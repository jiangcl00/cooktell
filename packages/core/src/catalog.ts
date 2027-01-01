import { guessCategory } from './guess';
import { homeGood } from './home';
import type { Category, Lang, Location } from './types';
import type { Convertible, UnitCode } from './units';

export interface IngredientDef extends Convertible {
  key: string;
  zh: string;
  en: string;
  cat: Category;
  /** default unit when buying / adding */
  unit: UnitCode;
  alias?: string[];
  /** seasoning = 盐糖油酱醋等; aromatic = 葱姜蒜 — can be assumed present via family settings */
  staple?: 'seasoning' | 'aromatic';
  /** typical shelf life in days after purchase (null = long-lasting) */
  shelf?: number | null;
  loc?: Location;
  /** a cut of this meat: a recipe that asks for 牛肉 takes 牛腱 too, but the pantry keeps them apart */
  of?: string;
}

type Extra = Partial<Omit<IngredientDef, 'key' | 'zh' | 'en' | 'cat' | 'unit'>>;
const d = (key: string, zh: string, en: string, cat: Category, unit: UnitCode, extra: Extra = {}): IngredientDef => ({
  key, zh, en, cat, unit, ...extra,
});

export const CATEGORY_DEFAULTS: Record<Category, { loc: Location; shelf: number | null }> = {
  veg: { loc: 'fridge', shelf: 5 },
  aromatic: { loc: 'fridge', shelf: 14 },
  fruit: { loc: 'fridge', shelf: 7 },
  meat: { loc: 'fridge', shelf: 3 },
  seafood: { loc: 'fridge', shelf: 2 },
  egg_dairy: { loc: 'fridge', shelf: 7 },
  soy: { loc: 'fridge', shelf: 4 },
  grain: { loc: 'pantry', shelf: null },
  dry: { loc: 'pantry', shelf: null },
  seasoning: { loc: 'pantry', shelf: null },
  home: { loc: 'pantry', shelf: null },
  other: { loc: 'pantry', shelf: null },
  unsorted: { loc: 'fridge', shelf: null },
};

export const CATEGORY_ORDER: Category[] = ['veg', 'aromatic', 'meat', 'seafood', 'egg_dairy', 'soy', 'fruit', 'grain', 'dry', 'seasoning', 'home', 'other', 'unsorted'];

const S = 'seasoning' as const;

export const INGREDIENTS: IngredientDef[] = [
  // 蔬菜 veg
  d('tomato', '番茄', 'Tomato', 'veg', 'pcs', { alias: ['西红柿', '番茄', 'tomatoes'], per: { pcs: 150 }, shelf: 7 }),
  d('potato', '土豆', 'Potato', 'veg', 'pcs', { alias: ['马铃薯', '洋芋', 'potatoes'], per: { pcs: 200 }, shelf: 30, loc: 'pantry' }),
  d('green_pepper', '青椒', 'Green pepper', 'veg', 'pcs', { alias: ['菜椒', '柿子椒', '甜椒', 'bell pepper', 'green bell pepper'], per: { pcs: 120 } }),
  d('chili', '鲜辣椒', 'Fresh chili', 'veg', 'pcs', { alias: ['小米辣', '尖椒', '红辣椒', '辣椒', 'chili pepper', 'chilli'], per: { pcs: 15 } }),
  d('cucumber', '黄瓜', 'Cucumber', 'veg', 'pcs', { alias: ['青瓜', 'cucumbers'], per: { pcs: 250, strip: 250, stalk: 250 } }),
  d('eggplant', '茄子', 'Eggplant', 'veg', 'pcs', { alias: ['紫茄子', '长茄子', 'aubergine', 'eggplants'], per: { pcs: 300, stalk: 300, strip: 300 } }),
  d('cabbage', '包菜', 'Cabbage', 'veg', 'head', { alias: ['卷心菜', '圆白菜', '洋白菜', '甘蓝', '高丽菜'], per: { head: 1000, pcs: 1000 }, shelf: 14 }),
  d('napa_cabbage', '大白菜', 'Napa cabbage', 'veg', 'head', { alias: ['白菜', 'chinese cabbage'], per: { head: 2000, pcs: 2000 }, shelf: 14 }),
  d('bok_choy', '小青菜', 'Bok choy', 'veg', 'g', { alias: ['青菜', '上海青', '小白菜', '油菜', '小油菜', 'baby bok choy', 'greens'], per: { bunch: 300, pcs: 60, head: 60 }, shelf: 4 }),
  d('spinach', '菠菜', 'Spinach', 'veg', 'g', { per: { bunch: 300 }, shelf: 3 }),
  d('lettuce', '生菜', 'Lettuce', 'veg', 'head', { alias: ['球生菜', '罗马生菜'], per: { head: 400, pcs: 400 }, shelf: 5 }),
  d('broccoli', '西兰花', 'Broccoli', 'veg', 'head', { alias: ['西蓝花', '绿花菜', '青花菜'], per: { head: 400, pcs: 400 } }),
  d('cauliflower', '花菜', 'Cauliflower', 'veg', 'head', { alias: ['菜花', '花椰菜', '有机花菜'], per: { head: 600, pcs: 600 } }),
  d('carrot', '胡萝卜', 'Carrot', 'veg', 'pcs', { alias: ['红萝卜', 'carrots'], per: { pcs: 150, stalk: 150 }, shelf: 14 }),
  d('white_radish', '白萝卜', 'Daikon', 'veg', 'pcs', { alias: ['萝卜', 'radish', 'daikon radish'], per: { pcs: 800, stalk: 800 }, shelf: 14 }),
  d('onion', '洋葱', 'Onion', 'veg', 'pcs', { alias: ['onions', 'yellow onion', 'red onion', 'white onion', 'sweet onion'], per: { pcs: 200, head: 200, cup: 150 }, shelf: 30, loc: 'pantry' }),
  d('scallion', '葱', 'Scallion', 'aromatic', 'stalk', { alias: ['小葱', '香葱', '大葱', '葱花', '青葱', 'green onion', 'spring onion', 'scallions'], per: { stalk: 15, bunch: 150 }, staple: 'aromatic', shelf: 7 }),
  d('ginger', '姜', 'Ginger', 'aromatic', 'piece', { alias: ['生姜', '老姜', '姜片', '姜丝', '姜末'], per: { piece: 20, slice: 3 }, staple: 'aromatic', shelf: 30 }),
  d('garlic', '蒜', 'Garlic', 'aromatic', 'clove', { alias: ['大蒜', '蒜头', '蒜瓣', '蒜末', '蒜蓉', 'garlic clove'], per: { clove: 5, head: 50, pcs: 50 }, staple: 'aromatic', shelf: 60, loc: 'pantry' }),
  d('shiitake', '香菇', 'Shiitake', 'veg', 'pcs', { alias: ['鲜香菇', '冬菇', '蘑菇', 'mushroom', 'mushrooms', 'shiitake mushroom'], per: { pcs: 20 }, shelf: 5 }),
  d('king_oyster', '杏鲍菇', 'King oyster mushroom', 'veg', 'pcs', { alias: ['king oyster', 'king trumpet mushroom'], per: { pcs: 80, pack: 250 }, shelf: 7 }),
  d('enoki', '金针菇', 'Enoki', 'veg', 'pack', { alias: ['enoki mushroom'], per: { pack: 150, bag: 150 }, shelf: 5 }),
  d('celery', '芹菜', 'Celery', 'veg', 'g', { alias: ['西芹'], per: { stalk: 50, bunch: 400 }, shelf: 7 }),
  d('chive', '韭菜', 'Garlic chives', 'veg', 'g', { alias: ['chinese chives', 'chives'], per: { bunch: 250 }, shelf: 3 }),
  d('bean_sprout', '豆芽', 'Bean sprouts', 'veg', 'g', { alias: ['绿豆芽', '黄豆芽', 'bean sprout'], per: { bag: 300 }, shelf: 2 }),
  d('green_bean', '四季豆', 'Green beans', 'veg', 'g', { alias: ['豆角', '扁豆', '芸豆', 'green bean', 'string beans'], shelf: 5 }),
  d('corn', '玉米', 'Corn', 'veg', 'pcs', { alias: ['甜玉米', '玉米棒', 'sweet corn'], per: { pcs: 250, stalk: 250 } }),
  d('pumpkin', '南瓜', 'Pumpkin', 'veg', 'g', { alias: ['老南瓜', 'squash'], shelf: 30, loc: 'pantry' }),
  d('lotus_root', '莲藕', 'Lotus root', 'veg', 'g', { alias: ['藕'], per: { piece: 300, stalk: 300 }, shelf: 7 }),
  d('yam', '山药', 'Chinese yam', 'veg', 'g', { alias: ['铁棍山药', 'yam'], per: { stalk: 300 }, shelf: 14 }),
  d('wax_gourd', '冬瓜', 'Winter melon', 'veg', 'g', { alias: ['wax gourd'], per: { piece: 500 }, shelf: 7 }),
  d('bitter_melon', '苦瓜', 'Bitter melon', 'veg', 'pcs', { per: { pcs: 300, stalk: 300, strip: 300 } }),
  d('zucchini', '西葫芦', 'Zucchini', 'veg', 'pcs', { alias: ['角瓜', 'courgette'], per: { pcs: 300 } }),
  d('sweet_potato', '红薯', 'Sweet potato', 'veg', 'pcs', { alias: ['地瓜', '番薯', '红苕', 'sweet potatoes'], per: { pcs: 250 }, shelf: 30, loc: 'pantry' }),
  d('cilantro', '香菜', 'Cilantro', 'veg', 'bunch', { alias: ['芫荽', 'coriander'], per: { bunch: 50, stalk: 5 }, shelf: 5 }),
  d('garlic_sprout', '蒜苗', 'Garlic sprouts', 'veg', 'g', { alias: ['青蒜', '蒜苔', '蒜薹'], per: { stalk: 20, bunch: 250 }, shelf: 7 }),

  // 水果 fruit
  d('apple', '苹果', 'Apple', 'fruit', 'pcs', { alias: ['apples'], per: { pcs: 200 }, shelf: 21 }),
  d('banana', '香蕉', 'Banana', 'fruit', 'pcs', { alias: ['bananas'], per: { pcs: 120 }, shelf: 5, loc: 'pantry' }),
  d('lemon', '柠檬', 'Lemon', 'fruit', 'pcs', { alias: ['lemons'], per: { pcs: 100 }, shelf: 21 }),
  d('strawberry', '草莓', 'Strawberries', 'fruit', 'box', { alias: ['strawberry'], per: { box: 450, pcs: 15, pack: 450 }, shelf: 4 }),
  d('blueberry', '蓝莓', 'Blueberries', 'fruit', 'box', { alias: ['blueberry'], per: { box: 300, pack: 300 }, shelf: 7 }),
  d('grape', '葡萄', 'Grapes', 'fruit', 'g', { alias: ['提子', '青提', '红提', 'grape'], per: { bunch: 500, bag: 900, box: 900 }, shelf: 7 }),
  d('peach', '桃子', 'Peaches', 'fruit', 'pcs', { alias: ['桃', '水蜜桃', '黄桃', 'peach'], per: { pcs: 170 }, shelf: 5 }),
  d('mango', '芒果', 'Mango', 'fruit', 'pcs', { alias: ['mangos', 'mangoes'], per: { pcs: 300 }, shelf: 5 }),
  d('avocado', '牛油果', 'Avocado', 'fruit', 'pcs', { alias: ['鳄梨', 'avocados'], per: { pcs: 200 }, shelf: 5 }),
  d('pineapple', '菠萝', 'Pineapple', 'fruit', 'pcs', { alias: ['凤梨'], per: { pcs: 1000 }, shelf: 5 }),
  d('orange', '橙子', 'Orange', 'fruit', 'pcs', { alias: ['橙', 'oranges'], per: { pcs: 200 }, shelf: 14 }),

  // 肉类 meat
  d('pork', '猪肉', 'Pork', 'meat', 'g', { alias: ['猪瘦肉', '瘦肉', '肉丝', 'lean pork'] }),
  d('pork_belly', '五花肉', 'Pork belly', 'meat', 'g', { alias: ['猪五花', '三层肉', '带皮五花肉'], per: { piece: 300 } }),
  d('minced_pork', '猪肉末', 'Ground pork', 'meat', 'g', { alias: ['肉末', '肉馅', '猪肉馅', '猪绞肉', 'minced pork'] }),
  d('pork_ribs', '排骨', 'Pork ribs', 'meat', 'g', { alias: ['猪排骨', '小排', '肋排', 'spare ribs', 'ribs'] }),
  d('beef', '牛肉', 'Beef', 'meat', 'g', { alias: ['牛肉片'] }),
  d('minced_beef', '牛肉末', 'Ground beef', 'meat', 'g', { of: 'beef', alias: ['牛肉馅', '牛绞肉', '牛肉糜', 'minced beef'], per: { cup: 225 } }),
  d('beef_brisket', '牛腩', 'Beef brisket', 'meat', 'g', { alias: ['brisket'] }),
  d('lamb', '羊肉', 'Lamb', 'meat', 'g', { alias: ['mutton'] }),
  d('chicken', '鸡肉', 'Chicken', 'meat', 'g', { alias: ['整鸡', '三黄鸡', '鸡块', 'whole chicken'], per: { whole: 1200 } }),
  d('chicken_breast', '鸡胸肉', 'Chicken breast', 'meat', 'g', { alias: ['鸡胸', '鸡脯肉', 'chicken breasts'], per: { piece: 250, pcs: 250 } }),
  d('chicken_thigh', '鸡腿', 'Chicken thigh', 'meat', 'pcs', { alias: ['鸡腿肉', '琵琶腿', '大鸡腿', 'chicken leg', 'drumstick'], per: { pcs: 200, whole: 200 } }),
  d('chicken_wing', '鸡翅', 'Chicken wings', 'meat', 'pcs', { alias: ['鸡中翅', '鸡翅中', '翅中', 'chicken wing', 'wings'], per: { pcs: 40, whole: 40 } }),
  d('sausage', '香肠', 'Chinese sausage', 'meat', 'stalk', { alias: ['腊肠', '广式香肠', 'sausage', 'sausages'], per: { stalk: 50, pcs: 50 }, shelf: 60 }),
  d('ham', '火腿', 'Ham', 'meat', 'g', { alias: ['火腿肠', '午餐肉', 'spam'], per: { stalk: 50, pcs: 50, can: 340 }, shelf: 30 }),
  d('pork_tenderloin', '猪里脊', 'Pork tenderloin', 'meat', 'g', { of: 'pork', alias: ['里脊', '里脊肉', 'pork loin'], per: { strip: 400, piece: 300 } }),
  d('pork_shoulder', '梅花肉', 'Pork shoulder', 'meat', 'g', { of: 'pork', alias: ['梅肉', '猪梅花肉', '猪梅肉', '前腿肉'], per: { piece: 400 } }),
  d('pork_leg', '后腿肉', 'Pork leg', 'meat', 'g', { of: 'pork', alias: ['猪后腿肉', '猪腿肉'], per: { piece: 400 } }),
  d('pork_trotter', '猪蹄', 'Pork trotters', 'meat', 'pcs', { alias: ['猪手', '猪脚'], per: { pcs: 600, whole: 600 } }),
  d('beef_shank', '牛腱', 'Beef shank', 'meat', 'g', { of: 'beef', alias: ['牛腱子', '牛腱肉', '牛腱子肉'], per: { pcs: 500, piece: 500, strip: 500 } }),
  d('beef_tenderloin', '牛里脊', 'Beef tenderloin', 'meat', 'g', { of: 'beef', alias: ['牛柳', '牛里脊肉'], per: { strip: 500, piece: 300 } }),
  d('beef_steak', '牛排', 'Steak', 'meat', 'piece', { of: 'beef', alias: ['西冷', '眼肉', '肉眼', '菲力', 'beef steak'], per: { piece: 200, pcs: 200 } }),
  d('beef_rolls', '肥牛', 'Sliced beef (hot pot)', 'meat', 'g', { of: 'beef', alias: ['肥牛卷', '肥牛片', '牛肉卷', 'beef rolls'], per: { box: 400, pack: 400, bag: 400 } }),
  d('beef_ribs', '牛仔骨', 'Beef short ribs', 'meat', 'g', { alias: ['牛排骨', '牛小排', '牛肋条', 'short ribs'], per: { piece: 100, pcs: 100 } }),
  d('lamb_rolls', '羊肉卷', 'Sliced lamb (hot pot)', 'meat', 'g', { of: 'lamb', alias: ['羊肉片', 'lamb rolls'], per: { box: 400, pack: 400, bag: 400 } }),
  d('lamb_chop', '羊排', 'Lamb chops', 'meat', 'g', { alias: ['羊小排', 'lamb chop'], per: { piece: 100, pcs: 100 } }),
  d('lamb_leg', '羊腿肉', 'Leg of lamb', 'meat', 'g', { of: 'lamb', alias: ['羊腿', '羊后腿'], per: { whole: 2000, pcs: 2000 } }),
  d('chicken_heart', '鸡心', 'Chicken hearts', 'meat', 'g', { alias: ['chicken heart'], per: { pcs: 10, pack: 450 }, shelf: 2 }),
  d('chicken_feet', '鸡爪', 'Chicken feet', 'meat', 'pcs', { alias: ['凤爪', '鸡脚'], per: { pcs: 35, whole: 35 } }),
  d('bacon', '培根', 'Bacon', 'meat', 'slice', { per: { slice: 15, pack: 150 }, shelf: 10 }),

  // 水产 seafood
  d('shrimp', '虾', 'Shrimp', 'seafood', 'g', { alias: ['大虾', '鲜虾', '虾仁', '基围虾', '对虾', 'prawn', 'prawns'], per: { pcs: 20, whole: 20 } }),
  d('fish', '鱼', 'Fish', 'seafood', 'strip', { alias: ['鲈鱼', '草鱼', '鲫鱼', '鳊鱼', '黄鱼', 'whole fish', 'sea bass'], per: { strip: 700, whole: 700 } }),
  d('fish_fillet', '鱼片', 'Fish fillet', 'seafood', 'g', { alias: ['龙利鱼', '巴沙鱼', '鱼柳', 'fillet'] }),
  d('salmon', '三文鱼', 'Salmon', 'seafood', 'g', { alias: ['鲑鱼'] }),
  d('clam', '花甲', 'Clams', 'seafood', 'g', { alias: ['蛤蜊', '花蛤', 'clam'], shelf: 1 }),
  d('squid', '鱿鱼', 'Squid', 'seafood', 'g', { alias: ['墨鱼', '鱿鱼须'] }),

  // 蛋奶 egg & dairy
  d('egg', '鸡蛋', 'Egg', 'egg_dairy', 'pcs', { alias: ['蛋', '土鸡蛋', '柴鸡蛋', 'eggs'], per: { pcs: 50, whole: 50 }, shelf: 30 }),
  d('milk', '牛奶', 'Milk', 'egg_dairy', 'ml', { alias: ['纯牛奶', '鲜奶', '鲜牛奶', 'whole milk', 'skim milk', 'low fat milk'], base: 'ml', per: { bottle: 1000, box: 250, bag: 200, can: 250 }, shelf: 7 }),
  d('butter', '黄油', 'Butter', 'egg_dairy', 'g', { alias: ['unsalted butter', 'salted butter'], per: { piece: 10, box: 200, cup: 227 }, shelf: 60 }),
  d('cheese', '奶酪', 'Cheese', 'egg_dairy', 'slice', { alias: ['芝士', '芝士片', '奶酪片', 'cheddar', 'cheddar cheese', 'mozzarella', 'mozzarella cheese', 'sliced cheese', 'shredded cheese'], per: { slice: 20, cup: 113 }, shelf: 30 }),
  d('yogurt', '酸奶', 'Yogurt', 'egg_dairy', 'box', { alias: ['yoghurt'], base: 'ml', per: { box: 200, bottle: 200, can: 200 }, shelf: 14 }),

  // 豆制品 soy
  d('tofu', '豆腐', 'Tofu', 'soy', 'box', { alias: ['嫩豆腐', '老豆腐', '北豆腐', '南豆腐', '内酯豆腐', 'bean curd'], per: { box: 400, piece: 400 }, shelf: 3 }),
  d('dried_tofu', '豆干', 'Pressed tofu', 'soy', 'piece', { alias: ['香干', '豆腐干', 'dried tofu'], per: { piece: 50, pack: 250 }, shelf: 5 }),
  d('tofu_skin', '千张', 'Tofu skin', 'soy', 'g', { alias: ['豆皮', '百叶', '干豆腐'], per: { slice: 30, pack: 250 }, shelf: 4 }),

  // 主食 grain & staple food
  d('rice', '大米', 'Rice', 'grain', 'kg', { alias: ['米', '东北大米', '泰国香米', 'raw rice', 'uncooked rice', 'white rice', 'jasmine rice'], per: { bag: 5000, bowl: 100, cup: 185 } }),
  d('black_rice', '紫米', 'Black rice', 'grain', 'g', { alias: ['黑米', '血糯米', '黑糯米', 'purple rice', 'forbidden rice'], per: { bag: 1000, bowl: 100 } }),
  d('cooked_rice', '米饭', 'Cooked rice', 'grain', 'bowl', { alias: ['剩饭', '隔夜饭', '白米饭', 'leftover rice'], per: { bowl: 200 }, shelf: 2, loc: 'fridge' }),
  d('noodles', '面条', 'Noodles', 'grain', 'g', { alias: ['挂面', '面', '鲜面条', '拉面', 'noodle'], per: { pack: 500, bag: 500, bowl: 150 } }),
  d('flour', '面粉', 'Flour', 'grain', 'kg', { alias: ['中筋面粉', '普通面粉', '高筋面粉', '低筋面粉', 'all-purpose flour'], per: { bag: 2500, cup: 125 } }),
  d('dumplings', '速冻饺子', 'Frozen dumplings', 'grain', 'bag', { alias: ['饺子', '水饺', 'dumpling'], per: { bag: 500, pcs: 20 }, shelf: 90, loc: 'freezer' }),
  d('bread', '面包', 'Bread', 'grain', 'slice', { alias: ['吐司', '切片面包', 'toast'], per: { slice: 30, pack: 400, bag: 400 }, shelf: 5 }),
  d('rice_cake', '年糕', 'Rice cake', 'grain', 'g', { alias: ['水磨年糕', 'nian gao'], per: { pack: 500, bag: 500 }, shelf: 30, loc: 'fridge' }),
  d('vermicelli', '粉丝', 'Glass noodles', 'grain', 'g', { alias: ['龙口粉丝', '绿豆粉丝', 'mung bean noodles', 'vermicelli'], per: { bunch: 50, pack: 250 } }),

  // 干货 dry goods
  d('wood_ear', '木耳', 'Wood ear', 'dry', 'g', { alias: ['黑木耳', '干木耳', 'black fungus', 'wood ear mushroom'], per: { pack: 100 } }),
  d('nori', '紫菜', 'Nori', 'dry', 'g', { alias: ['海苔', 'seaweed', 'dried seaweed'], per: { piece: 5, slice: 3, pack: 50 } }),
  d('kelp', '海带', 'Kelp', 'dry', 'g', { alias: ['海带丝', '昆布'] }),
  d('dried_shrimp', '虾皮', 'Dried shrimp', 'dry', 'g', { alias: ['虾米', '海米'], shelf: 60, loc: 'fridge' }),
  d('peanut', '花生米', 'Peanuts', 'dry', 'g', { alias: ['花生', '生花生', 'peanut'] }),
  d('sesame', '芝麻', 'Sesame seeds', 'dry', 'g', { alias: ['白芝麻', '熟芝麻', 'sesame seed'] }),
  d('red_dates', '红枣', 'Red dates', 'dry', 'g', { alias: ['大枣', 'jujube'] }),
  d('dried_shiitake', '干香菇', 'Dried shiitake', 'dry', 'g', { alias: ['香菇干', '干冬菇', '花菇', 'dried mushroom', 'dried mushrooms'], per: { pcs: 5, pack: 100, bag: 250 } }),
  d('mei_cai', '梅干菜', 'Preserved mustard greens', 'dry', 'g', { alias: ['霉干菜', '梅菜', '梅菜干', '干梅菜', 'mei cai'], per: { pack: 200, bag: 200 } }),
  d('daylily', '黄花菜', 'Dried daylily', 'dry', 'g', { alias: ['干黄花菜', '金针菜'] }),
  d('white_fungus', '银耳', 'White fungus', 'dry', 'g', { alias: ['白木耳', '雪耳', 'snow fungus'], per: { pcs: 15 } }),
  d('yuba', '腐竹', 'Dried tofu sticks', 'dry', 'g', { alias: ['豆腐皮干', '枝竹'], per: { pack: 200, bag: 200 } }),
  d('dried_scallop', '干贝', 'Dried scallops', 'dry', 'g', { alias: ['瑶柱', 'conpoy'] }),
  d('dried_radish', '萝卜干', 'Dried radish', 'dry', 'g', { alias: ['菜脯'] }),
  d('goji', '枸杞', 'Goji berries', 'dry', 'g', { alias: ['枸杞子', 'goji', 'wolfberry'] }),
  d('lotus_seed', '莲子', 'Lotus seeds', 'dry', 'g', { alias: ['干莲子'] }),
  d('dried_longan', '桂圆干', 'Dried longan', 'dry', 'g', { alias: ['桂圆', '龙眼干'] }),
  d('tangerine_peel', '陈皮', 'Dried tangerine peel', 'dry', 'g', { alias: ['新会陈皮'] }),
  d('red_bean', '红豆', 'Red beans', 'dry', 'g', { alias: ['赤小豆', '赤豆', 'adzuki beans'] }),
  d('mung_bean', '绿豆', 'Mung beans', 'dry', 'g', { alias: ['mung bean'] }),
  d('soybean', '黄豆', 'Soybeans', 'dry', 'g', { alias: ['大豆', 'soybean'] }),
  d('raisin', '葡萄干', 'Raisins', 'dry', 'g', { alias: ['提子干', 'raisin'] }),
  d('walnut', '核桃', 'Walnuts', 'dry', 'g', { alias: ['核桃仁', 'walnut'] }),
  d('cashew', '腰果', 'Cashews', 'dry', 'g', { alias: ['cashew'] }),

  // 调味料 seasoning (staple = assumed if the family says so)
  d('salt', '盐', 'Salt', 'seasoning', 'pack', { alias: ['食盐', '精盐', '海盐', 'kosher salt', 'sea salt', 'table salt'], staple: S }),
  d('sugar', '糖', 'Sugar', 'seasoning', 'pack', { alias: ['白糖', '白砂糖', '砂糖', 'white sugar'], staple: S }),
  d('oil', '食用油', 'Cooking oil', 'seasoning', 'bottle', { alias: ['油', '植物油', '花生油', '菜籽油', '玉米油', '调和油', 'vegetable oil', 'oil'], staple: S, base: 'ml', per: { bottle: 1800 } }),
  d('soy_sauce', '生抽', 'Light soy sauce', 'seasoning', 'bottle', { alias: ['酱油', '味极鲜', 'soy sauce', 'light soy'], staple: S, base: 'ml', per: { bottle: 500 } }),
  d('dark_soy', '老抽', 'Dark soy sauce', 'seasoning', 'bottle', { alias: ['dark soy'], staple: S, base: 'ml', per: { bottle: 500 } }),
  d('vinegar', '醋', 'Vinegar', 'seasoning', 'bottle', { alias: ['香醋', '陈醋', '米醋', '白醋', '镇江香醋', 'black vinegar', 'rice vinegar'], staple: S, base: 'ml', per: { bottle: 500 } }),
  d('cooking_wine', '料酒', 'Cooking wine', 'seasoning', 'bottle', { alias: ['黄酒', '绍兴酒', '花雕', 'shaoxing wine', 'rice wine'], staple: S, base: 'ml', per: { bottle: 500 } }),
  d('starch', '淀粉', 'Starch', 'seasoning', 'pack', { alias: ['生粉', '玉米淀粉', '水淀粉', '土豆淀粉', 'cornstarch', 'corn starch'], staple: S }),
  d('white_pepper', '胡椒粉', 'White pepper', 'seasoning', 'bottle', { alias: ['白胡椒粉', '白胡椒', 'pepper'], staple: S }),
  d('chicken_essence', '鸡精', 'Chicken bouillon', 'seasoning', 'pack', { alias: ['味精', '鸡粉', 'msg'], staple: S }),
  d('sesame_oil', '香油', 'Sesame oil', 'seasoning', 'bottle', { alias: ['芝麻油', '麻油'], staple: S, base: 'ml', per: { bottle: 250 } }),
  d('sichuan_pepper', '花椒', 'Sichuan pepper', 'seasoning', 'pack', { alias: ['花椒粒', '花椒粉', '麻椒'], staple: S }),
  d('dried_chili', '干辣椒', 'Dried chili', 'seasoning', 'pack', { alias: ['干辣椒段', '辣椒干', 'dried chilies', 'dried chilli'], staple: S }),
  d('star_anise', '八角', 'Star anise', 'seasoning', 'pack', { alias: ['大料', '大茴香'], staple: S }),
  d('oyster_sauce', '蚝油', 'Oyster sauce', 'seasoning', 'bottle', { base: 'ml', per: { bottle: 500 } }),
  d('doubanjiang', '豆瓣酱', 'Doubanjiang', 'seasoning', 'bottle', { alias: ['郫县豆瓣', '郫县豆瓣酱', '辣豆瓣酱', 'chili bean paste', 'broad bean paste'] }),
  d('ketchup', '番茄酱', 'Ketchup', 'seasoning', 'bottle', { alias: ['番茄沙司', 'tomato ketchup'] }),
  d('rock_sugar', '冰糖', 'Rock sugar', 'seasoning', 'pack', { alias: ['老冰糖', '黄冰糖'], per: { pack: 400 } }),
  d('chili_oil', '辣椒油', 'Chili oil', 'seasoning', 'bottle', { alias: ['红油', '油泼辣子', '辣椒油', 'chilli oil', 'laoganma', '老干妈'] }),
  d('sesame_paste', '芝麻酱', 'Sesame paste', 'seasoning', 'bottle', { alias: ['麻酱', 'tahini'] }),
  d('sweet_bean_sauce', '甜面酱', 'Sweet bean sauce', 'seasoning', 'bottle', { alias: ['黄豆酱', '大酱', 'hoisin'] }),
  d('fermented_black_bean', '豆豉', 'Fermented black beans', 'seasoning', 'pack', { alias: ['阳江豆豉', 'fermented black bean'] }),
  d('bay_leaf', '香叶', 'Bay leaf', 'seasoning', 'pack', { alias: ['月桂叶', 'bay leaves'] }),
  d('cinnamon', '桂皮', 'Cinnamon bark', 'seasoning', 'pack', { alias: ['肉桂', 'cinnamon'] }),

  // 其他 other
  d('cola', '可乐', 'Cola', 'other', 'can', { alias: ['可口可乐', '百事可乐', 'coke'], base: 'ml', per: { can: 330, bottle: 500 } }),
  d('beer', '啤酒', 'Beer', 'other', 'can', { base: 'ml', per: { can: 330, bottle: 500 } }),
];

const BY_KEY = new Map(INGREDIENTS.map((i) => [i.key, i]));

/** what to offer when someone just says "牛肉": the cuts shops sell, most common first */
const CUTS: Record<string, string[]> = {
  pork: ['pork_belly', 'pork_ribs', 'pork_tenderloin', 'pork_shoulder', 'pork_leg', 'minced_pork', 'pork_trotter'],
  beef: ['minced_beef', 'beef_shank', 'beef_brisket', 'beef_steak', 'beef_rolls', 'beef_tenderloin', 'beef_ribs'],
  lamb: ['lamb_rolls', 'lamb_chop', 'lamb_leg'],
  chicken: ['chicken_wing', 'chicken_thigh', 'chicken_breast', 'chicken_feet'],
};
const MEAT_WORDS: Record<string, string> = { 猪: 'pork', 牛: 'beef', 羊: 'lamb', 鸡: 'chicken' };

/** The more specific kinds of a meat named only in general, or none. */
export function cutsOf(name: string, key?: string | null): IngredientDef[] {
  const k = key ?? MEAT_WORDS[name.trim()] ?? resolveIngredientKey(name);
  return (k && CUTS[k] ? CUTS[k] : []).map((c) => BY_KEY.get(c)!);
}

/** Can stock of `have` be used where a recipe says `need`? The same thing, or a cut of it, either way round. */
export function canStandIn(need: string, have: string): boolean {
  return need === have || BY_KEY.get(have)?.of === need || BY_KEY.get(need)?.of === have;
}

/** Lower-case, strip whitespace and punctuation used around names. */
export function normalizeName(s: string): string {
  return s.trim().toLowerCase().replace(/[\s·・,，。.]+/g, '');
}

const PREFIXES = ['新鲜', '有机', '冷冻', '速冻', '急冻', '进口', '鲜', 'fresh', 'organic', 'frozen'];
const FROZEN = /^(冷冻|速冻|急冻|冻|frozen)/;
/** how long things keep in the freezer, unless they keep longer anyway */
export const FREEZER_DAYS = 90;
/** and in the fridge, for things we know nothing about */
export const FRIDGE_DAYS = 7;

const ALIAS = new Map<string, string>();
for (const ing of INGREDIENTS) {
  // main names win over aliases of other ingredients
  for (const w of [ing.zh, ing.en]) ALIAS.set(normalizeName(w), ing.key);
}
for (const ing of INGREDIENTS) {
  for (const w of [ing.en + 's', ...(ing.alias ?? [])]) {
    const n = normalizeName(w);
    if (!ALIAS.has(n)) ALIAS.set(n, ing.key);
  }
}

// What this family calls things ("上海青" → "青菜"). Set from the family settings before anything renders;
// kept here because every place that shows or reads an ingredient name goes through this file.
let NICKNAMES: Readonly<Record<string, string>> = {};
let NICK_TO_KEY = new Map<string, string>();

export function setNicknames(map: Readonly<Record<string, string>>): void {
  if (map === NICKNAMES) return;
  NICKNAMES = map;
  NICK_TO_KEY = new Map(Object.entries(map).map(([key, nick]) => [normalizeName(nick), key]));
}

/** a copy of `map` with the nickname for `key` set, or removed when it is empty */
export function withNickname(map: Readonly<Record<string, string>> | undefined, key: string, nick: string | null): Record<string, string> {
  const next = { ...map };
  delete next[key];
  if (nick?.trim()) next[key] = nick.trim();
  return next;
}

// Other names this family uses, for anything: "上海青", "小油菜" → bok_choy, "老干妈" → n:辣酱. By foodKey, like the categories.
let OWN_NAMES: Readonly<Record<string, readonly string[]>> = {};
let OWN_TO_KEY = new Map<string, string>();

export function setAliases(map: Readonly<Record<string, readonly string[]>>): void {
  if (map === OWN_NAMES) return;
  OWN_NAMES = map;
  OWN_TO_KEY = new Map(Object.entries(map).flatMap(([key, names]) => names.map((n) => [normalizeName(n), key] as [string, string])));
}

/**
 * A copy of `map` with `name` as another name for `key`, or without it. A name means one thing: it leaves whatever it
 * stood for before, and brings along the names that stood for it.
 */
export function withAlias(map: Readonly<Record<string, readonly string[]>> | undefined, key: string, name: string, on: boolean): Record<string, string[]> {
  const n = normalizeName(name);
  const next: Record<string, string[]> = {};
  for (const [k, names] of Object.entries(map ?? {})) next[k] = names.filter((x) => normalizeName(x) !== n);
  if (on && n && 'n:' + n !== key) {
    const along = (next['n:' + n] ?? []).filter((x) => 'n:' + normalizeName(x) !== key);
    delete next['n:' + n];
    next[key] = [...(next[key] ?? []), name.trim(), ...along];
  }
  return Object.fromEntries(Object.entries(next).filter(([, names]) => names.length));
}

export function getIngredient(key: string | null | undefined): IngredientDef | undefined {
  return key ? BY_KEY.get(key) : undefined;
}

/** Map a user-typed name to a catalog key, or null if unknown. */
export function resolveIngredientKey(name: string | null | undefined): string | null {
  if (!name) return null;
  const n = normalizeName(name);
  if (!n) return null;
  const nick = NICK_TO_KEY.get(n);
  if (nick) return nick;
  const own = OWN_TO_KEY.get(n);
  if (own) return BY_KEY.has(own) ? own : null;
  const hit = ALIAS.get(n);
  if (hit) return hit;
  for (const p of PREFIXES) {
    if (n.startsWith(p) && n.length > p.length) {
      const o = OWN_TO_KEY.get(n.slice(p.length));
      const h = o && BY_KEY.has(o) ? o : ALIAS.get(n.slice(p.length));
      if (h) return h;
    }
  }
  if (/^[a-z ]+$/.test(n)) {
    if (n.endsWith('es') && ALIAS.has(n.slice(0, -2))) return ALIAS.get(n.slice(0, -2))!;
    if (n.endsWith('s') && ALIAS.has(n.slice(0, -1))) return ALIAS.get(n.slice(0, -1))!;
  }
  return null;
}

export function ingredientName(key: string, lang: Lang): string {
  const ing = BY_KEY.get(key);
  return ing ? ing[lang] : key;
}

/** Display name for an item that may or may not be linked to the catalog. */
export function displayName(item: { name: string; ingredient_key?: string | null; key?: string | null }, lang: Lang): string {
  const ing = getIngredient(item.ingredient_key ?? item.key ?? null);
  if (!ing) return item.name;
  if (Object.prototype.hasOwnProperty.call(NICKNAMES, ing.key)) return NICKNAMES[ing.key];
  // Keep what the user typed when it is more specific than the catalog name (e.g. "鲈鱼" → 鱼)
  const typed = item.name?.trim();
  if (lang === 'zh' && typed && /[一-鿿]/.test(typed) && typed !== ing.zh) return typed;
  return ing[lang];
}

/** "冷冻鸡翅", "速冻包子": bought frozen, so it belongs in the freezer whatever it is */
export function isFrozenName(name: string): boolean {
  return FROZEN.test(normalizeName(name));
}

// The categories this family chose, by categoryKey. Set together with the nicknames, for the same reason.
let CATEGORIES: Readonly<Record<string, string>> = {};

export function setCategories(map: Readonly<Record<string, string>>): void {
  CATEGORIES = map;
}

/** a copy of `map` with the category for `key` set, or back to the usual one when it is null */
export function withCategory(map: Readonly<Record<string, string>> | undefined, key: string, cat: Category | null): Record<string, string> {
  const next = { ...map };
  delete next[key];
  if (cat && cat !== 'unsorted') next[key] = cat;
  return next;
}

/** What makes two things the same food, whatever they are called: the ingredient, or "n:" and the name when the catalog does not know it. */
export function foodKey(name: string, key?: string | null): string {
  if (key) return key;
  const n = normalizeName(name);
  // 厕纸 and 卫生纸 are one thing too, or the cupboard fills up with both
  return resolveIngredientKey(name) || OWN_TO_KEY.get(n) || 'n:' + (homeGood(name)?.zh ?? n);
}

/** What a chosen category is remembered by: the ingredient, or the name when the catalog does not know it. */
export function categoryKey(item: { name: string; ingredient_key?: string | null }): string {
  return foodKey(item.name, item.ingredient_key);
}

function chosenCategory(key: string | null | undefined): Category | null {
  if (!key || !Object.prototype.hasOwnProperty.call(CATEGORIES, key)) return null;
  const c = CATEGORIES[key];
  return CATEGORY_ORDER.includes(c as Category) ? (c as Category) : null;
}

/** The category the app would give something by itself; `key` as made by categoryKey. */
function usualByKey(key: string | null | undefined): Category {
  return getIngredient(key)?.cat ?? (key?.startsWith('n:') ? guessCategory(key.slice(2)) : null) ?? 'unsorted';
}

/** Where a thing usually goes; `key` as made by categoryKey. */
export function defaultLocation(key: string | null | undefined): Location {
  const ing = getIngredient(key);
  if (ing) return ing.loc ?? CATEGORY_DEFAULTS[ing.cat].loc;
  return CATEGORY_DEFAULTS[chosenCategory(key) ?? usualByKey(key)].loc;
}

/** How many days it keeps where it is put: months in the freezer, and a week in the fridge when nothing more is known. */
export function shelfDays(key: string | null | undefined, loc: Location): number | null {
  const ing = getIngredient(key);
  const cat = ing?.cat ?? chosenCategory(key) ?? usualByKey(key);
  const days = ing?.shelf !== undefined ? ing.shelf : cat === 'unsorted' && loc === 'fridge' ? FRIDGE_DAYS : CATEGORY_DEFAULTS[cat].shelf;
  return loc === 'freezer' ? Math.max(days ?? 0, FREEZER_DAYS) : days;
}

export function usualCategory(item: { name: string; ingredient_key?: string | null }): Category {
  return usualByKey(categoryKey(item));
}

/** Category of an item: what the family chose, else the usual one. */
export function categoryOfItem(item: { name: string; ingredient_key?: string | null }): Category {
  return chosenCategory(categoryKey(item)) ?? usualCategory(item);
}

/**
 * Is this ingredient on the family's list of things it does not eat? Covers the same thing under another name, every
 * cut of a meat, and names that contain it (虾 → 虾皮). One character only counts inside the names of meat, fish and
 * dried goods, or 葱 would rule out 洋葱 and 牛 would rule out 牛奶.
 */
export function isAvoided(item: { name: string; ingredient_key?: string | null; key?: string | null }, avoid: readonly string[] | undefined): boolean {
  if (!avoid?.length) return false;
  const it = { name: item.name, ingredient_key: item.ingredient_key ?? item.key };
  const key = categoryKey(it);
  const cat = usualCategory(it);
  const names = [item.name, getIngredient(key)?.zh ?? '', getIngredient(key)?.en ?? ''].map(normalizeName);
  return avoid.some((a) => {
    const w = normalizeName(a);
    if (!w) return false;
    if (/^(海鲜|水产|seafood)$/.test(w)) return cat === 'seafood' || key === 'dried_shrimp' || key === 'dried_scallop' || key === 'oyster_sauce';
    const ak = categoryKey({ name: a });
    if (ak === key || cutsOf(a).some((c) => c.key === key) || (getIngredient(key)?.of ?? '-') === ak) return true;
    if (/^[a-z]+$/.test(w)) return false;
    return names.some((n) => n.includes(w)) && (w.length > 1 || ['meat', 'seafood', 'dry'].includes(cat));
  });
}

/** Autocomplete over the catalog (both languages + aliases). */
export function searchIngredients(q: string, lang: Lang, limit = 6): IngredientDef[] {
  const n = normalizeName(q);
  if (!n) return [];
  const scored: Array<[number, IngredientDef]> = [];
  for (const ing of INGREDIENTS) {
    const names = [ing[lang], lang === 'zh' ? ing.en : ing.zh, ...(ing.alias ?? []), ...(OWN_NAMES[ing.key] ?? [])].map(normalizeName);
    let best = Infinity;
    names.forEach((w, i) => {
      if (w === n) best = Math.min(best, i === 0 ? 0 : 1);
      else if (w.startsWith(n)) best = Math.min(best, i === 0 ? 2 : 3);
      else if (w.includes(n)) best = Math.min(best, 4);
    });
    if (best < Infinity) scored.push([best, ing]);
  }
  scored.sort((a, b) => a[0] - b[0] || a[1][lang].length - b[1][lang].length);
  return scored.slice(0, limit).map((s) => s[1]);
}
