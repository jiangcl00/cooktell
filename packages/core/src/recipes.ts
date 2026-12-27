import { getIngredient, isAvoided } from './catalog';
import type { FamilySettings, Recipe, RecipeIngredient } from './types';

/**
 * Compact ingredient spec: "key qty unit[?]" or "key[?]" (= 适量 / to taste). "?" marks optional.
 */
export function recipeIngredients(spec: string): RecipeIngredient[] {
  return spec.split(';').map((raw) => {
    const s = raw.trim();
    const optional = s.endsWith('?');
    const [key, qty, unit] = s.replace(/\?$/, '').trim().split(/\s+/);
    const def = getIngredient(key);
    if (!def) throw new Error(`unknown ingredient key in built-in recipe: ${key}`);
    return {
      key,
      name: def.zh,
      qty: qty ? Number(qty) : null,
      unit: unit ?? 'some',
      ...(optional ? { optional: true } : {}),
    };
  });
}

function r(
  id: string,
  title: string,
  title_en: string,
  servings: number,
  minutes: number,
  tags: string[],
  spec: string,
  steps: string[],
  steps_en: string[],
): Recipe {
  return { id: `builtin:${id}`, family_id: null, title, title_en, servings, minutes, tags, ingredients: recipeIngredients(spec), steps, steps_en };
}

export const RECIPE_TAGS = ['quick', 'home', 'veg', 'meat', 'seafood', 'spicy', 'soup', 'staple'] as const;

export const BUILTIN_RECIPES: Recipe[] = [
  r('tomato-egg', '番茄炒蛋', 'Tomato & egg stir-fry', 2, 10, ['quick', 'home'],
    'tomato 2 pcs; egg 3 pcs; scallion 1 stalk?; salt; sugar; oil',
    ['番茄切块，鸡蛋加少许盐打散。', '热锅多放油，倒入蛋液炒至刚凝固盛出。', '余油下番茄翻炒出汁，加少许糖和盐。', '倒回鸡蛋翻匀，撒葱花出锅。'],
    ['Cut tomatoes into wedges; beat the eggs with a pinch of salt.', 'Scramble the eggs in plenty of hot oil until just set, then set aside.', 'Stir-fry the tomatoes until juicy; season with a little sugar and salt.', 'Return the eggs, toss together and top with scallion.']),

  r('hot-sour-potato', '酸辣土豆丝', 'Hot & sour shredded potato', 2, 15, ['quick', 'veg', 'spicy'],
    'potato 2 pcs; garlic 2 clove; dried_chili; vinegar; salt; oil',
    ['土豆去皮切细丝，清水冲洗两遍去淀粉，沥干。', '热油爆香蒜末和干辣椒。', '大火下土豆丝快速翻炒1–2分钟。', '沿锅边淋醋，加盐炒匀出锅，保持脆爽。'],
    ['Peel and julienne the potatoes; rinse twice to remove starch and drain.', 'Fry garlic and dried chilies in hot oil until fragrant.', 'Add the potatoes and stir-fry on high heat for 1–2 minutes.', 'Splash vinegar around the wok, season with salt and serve while crisp.']),

  r('pepper-pork', '青椒肉丝', 'Shredded pork with green pepper', 2, 20, ['home', 'meat'],
    'pork 200 g; green_pepper 2 pcs; garlic 2 clove; ginger 1 piece?; soy_sauce; cooking_wine; starch; salt; oil',
    ['猪肉切丝，加生抽、料酒、淀粉抓匀腌10分钟。', '青椒去籽切丝，姜蒜切末。', '热油滑炒肉丝至变色盛出。', '爆香姜蒜，下青椒炒至断生，倒回肉丝，加盐炒匀。'],
    ['Slice the pork into strips; marinate with soy sauce, cooking wine and starch for 10 minutes.', 'Seed and slice the peppers; mince ginger and garlic.', 'Stir-fry the pork in hot oil until it changes color; set aside.', 'Fry ginger and garlic, add the peppers until just tender, return the pork and season with salt.']),

  r('mapo-tofu', '麻婆豆腐', 'Mapo tofu', 2, 20, ['home', 'spicy'],
    'tofu 1 box; minced_pork 100 g; doubanjiang; garlic 3 clove; ginger 1 piece?; scallion 1 stalk?; sichuan_pepper; starch; soy_sauce; oil',
    ['豆腐切小块，放进加盐的开水中焯1分钟捞出。', '热油炒散肉末至酥香，下豆瓣酱、姜蒜末炒出红油。', '加一小碗水和生抽，放入豆腐小火煮3分钟。', '水淀粉分两次勾芡，撒花椒粉和葱花出锅。'],
    ['Cube the tofu and blanch in salted boiling water for 1 minute.', 'Fry the minced pork until crisp; add doubanjiang, ginger and garlic until the oil turns red.', 'Add a small bowl of water and soy sauce; simmer the tofu gently for 3 minutes.', 'Thicken with starch slurry in two additions; finish with ground Sichuan pepper and scallion.']),

  r('kungpao-chicken', '宫保鸡丁', 'Kung pao chicken', 2, 25, ['home', 'meat', 'spicy'],
    'chicken_breast 300 g; peanut 50 g; scallion 2 stalk; garlic 3 clove; ginger 1 piece?; dried_chili; sichuan_pepper; soy_sauce; vinegar; sugar; starch; cooking_wine; oil',
    ['鸡胸肉切丁，用生抽、料酒、淀粉腌10分钟。', '调碗汁：生抽、醋、糖、淀粉加少许水。', '小火炸香花生米盛出；再爆香干辣椒和花椒。', '下鸡丁炒至变白，加葱段姜蒜，倒入碗汁收浓，最后拌入花生。'],
    ['Dice the chicken; marinate with soy sauce, cooking wine and starch for 10 minutes.', 'Mix the sauce: soy sauce, vinegar, sugar, starch and a little water.', 'Fry the peanuts on low heat and set aside; then fry dried chilies and Sichuan pepper.', 'Stir-fry the chicken until white, add scallion, ginger, garlic and the sauce; toss in the peanuts at the end.']),

  r('braised-pork', '红烧肉', 'Red-braised pork belly', 3, 90, ['home', 'meat'],
    'pork_belly 500 g; ginger 1 piece; scallion 2 stalk; rock_sugar 30 g; star_anise; cooking_wine; soy_sauce; dark_soy; oil',
    ['五花肉切块，冷水下锅加姜片、料酒焯水，捞出洗净。', '少油小火炒化冰糖至枣红色，下肉块翻炒上色。', '加生抽、老抽、八角、葱姜和没过肉的热水。', '小火炖60分钟，大火收汁至浓稠。'],
    ['Cut the pork belly into cubes; blanch from cold water with ginger and cooking wine, then rinse.', 'Melt rock sugar in a little oil on low heat until amber; add the pork and coat.', 'Add soy sauce, dark soy, star anise, scallion, ginger and hot water to cover.', 'Simmer for 60 minutes, then reduce on high heat until glossy.']),

  r('cola-wings', '可乐鸡翅', 'Cola chicken wings', 2, 30, ['home', 'meat'],
    'chicken_wing 10 pcs; cola 330 ml; ginger 1 piece?; cooking_wine; soy_sauce; dark_soy; oil',
    ['鸡翅两面划刀，冷水加姜片、料酒焯水后沥干。', '少油将鸡翅煎至两面金黄。', '倒入可乐、生抽、老抽，没过鸡翅。', '中小火煮20分钟，大火收汁。'],
    ['Score the wings; blanch from cold water with ginger and cooking wine, then drain.', 'Pan-fry the wings in a little oil until golden on both sides.', 'Pour in cola, soy sauce and dark soy to cover.', 'Simmer for 20 minutes, then reduce the sauce on high heat.']),

  r('garlic-broccoli', '蒜蓉西兰花', 'Garlic broccoli', 2, 10, ['quick', 'veg'],
    'broccoli 1 head; garlic 4 clove; oyster_sauce?; salt; oil',
    ['西兰花切小朵，开水加盐和几滴油焯1分钟。', '热油炒香蒜末。', '下西兰花大火翻炒，加盐（可加少许蚝油）炒匀。'],
    ['Cut the broccoli into florets; blanch for 1 minute in salted water with a few drops of oil.', 'Fry minced garlic in hot oil until fragrant.', 'Add the broccoli, stir-fry on high heat and season with salt (and a little oyster sauce if you like).']),

  r('yuxiang-pork', '鱼香肉丝', 'Yuxiang shredded pork', 2, 25, ['home', 'meat', 'spicy'],
    'pork 200 g; wood_ear 10 g; carrot 1 pcs; green_pepper 1 pcs?; garlic 3 clove; ginger 1 piece?; scallion 1 stalk; doubanjiang; sugar; vinegar; soy_sauce; starch; oil',
    ['木耳泡发切丝，胡萝卜、青椒切丝；肉丝用生抽和淀粉腌好。', '调鱼香汁：糖、醋、生抽、淀粉、水大约等量。', '滑炒肉丝盛出；下豆瓣酱和姜蒜炒出红油。', '放入配菜炒软，倒回肉丝和鱼香汁，翻炒收汁，撒葱花。'],
    ['Soak and slice the wood ear; julienne the carrot and pepper; marinate the pork with soy sauce and starch.', 'Mix the yuxiang sauce: sugar, vinegar, soy sauce, starch and water in roughly equal parts.', 'Stir-fry the pork and set aside; fry doubanjiang with ginger and garlic until red.', 'Add the vegetables until soft, return the pork with the sauce, toss until glossy and top with scallion.']),

  r('egg-fried-rice', '蛋炒饭', 'Egg fried rice', 2, 10, ['quick', 'staple'],
    'cooked_rice 2 bowl; egg 2 pcs; scallion 2 stalk; ham 50 g?; salt; oil',
    ['隔夜米饭打散；鸡蛋打散；葱切花。', '热油炒蛋至半凝固，倒入米饭快速翻炒。', '（可加火腿丁）炒到米粒松散跳动，加盐、撒葱花出锅。'],
    ['Break up day-old rice; beat the eggs; chop the scallion.', 'Scramble the eggs until half set, add the rice and stir-fry quickly.', 'Add diced ham if using; fry until the grains separate, season with salt and finish with scallion.']),

  r('seaweed-egg-soup', '紫菜蛋花汤', 'Seaweed & egg drop soup', 2, 10, ['quick', 'soup'],
    'nori 5 g; egg 1 pcs; dried_shrimp 5 g?; scallion 1 stalk?; salt; sesame_oil',
    ['锅中烧开约600毫升水，放入紫菜（和虾皮）。', '转小火，把蛋液细细淋入，稍等成形再推动。', '加盐调味，滴香油，撒葱花。'],
    ['Bring about 600 ml of water to a boil; add the nori (and dried shrimp).', 'Lower the heat and drizzle in the beaten egg; let it set before stirring.', 'Season with salt, add a few drops of sesame oil and scallion.']),

  r('tomato-egg-noodles', '番茄鸡蛋面', 'Tomato & egg noodles', 2, 15, ['quick', 'staple'],
    'noodles 200 g; tomato 2 pcs; egg 2 pcs; scallion 1 stalk?; soy_sauce; salt; oil',
    ['鸡蛋炒熟盛出；番茄切块炒出汁。', '加两碗水煮开，加生抽和盐调味。', '下面条煮熟，倒回鸡蛋，撒葱花。'],
    ['Scramble the eggs and set aside; stir-fry the tomatoes until juicy.', 'Add two bowls of water, bring to a boil and season with soy sauce and salt.', 'Cook the noodles in the soup, return the eggs and top with scallion.']),

  r('di-san-xian', '地三鲜', 'Di san xian (potato, eggplant & pepper)', 2, 25, ['home', 'veg'],
    'potato 1 pcs; eggplant 1 pcs; green_pepper 1 pcs; garlic 3 clove; oyster_sauce?; soy_sauce; sugar; starch; oil',
    ['土豆、茄子切滚刀块，青椒切片。', '土豆煎至金黄，茄子裹薄淀粉煎软，分别盛出。', '爆香蒜末，加生抽、糖、少许水和淀粉调成的汁。', '倒入三样翻炒均匀，汁裹匀即可。'],
    ['Cut the potato and eggplant into chunks; slice the pepper.', 'Pan-fry the potato until golden; toss the eggplant in a little starch and fry until soft.', 'Fry garlic, then add soy sauce, sugar and a little water mixed with starch.', 'Return all three vegetables and toss until coated.']),

  r('twice-cooked-pork', '回锅肉', 'Twice-cooked pork', 2, 35, ['home', 'meat', 'spicy'],
    'pork_belly 300 g; green_pepper 1 pcs; ginger 1 piece; garlic 2 clove; doubanjiang; sugar; soy_sauce; cooking_wine; oil',
    ['五花肉整块冷水下锅，加姜片、料酒煮20分钟至筷子能扎透。', '放凉切薄片，青椒切块。', '少油煸肉片至卷曲出油，下豆瓣酱炒出红油。', '加青椒、蒜片、少许糖和生抽，翻炒均匀出锅。'],
    ['Simmer the whole pork belly from cold water with ginger and cooking wine for 20 minutes.', 'Cool and slice thinly; cut the pepper into pieces.', 'Fry the slices in a little oil until they curl, then add doubanjiang until the oil turns red.', 'Add the pepper, garlic, a pinch of sugar and soy sauce; toss and serve.']),

  r('sweet-sour-ribs', '糖醋排骨', 'Sweet & sour ribs', 2, 45, ['home', 'meat'],
    'pork_ribs 500 g; ginger 1 piece; scallion 1 stalk?; sesame 5 g?; vinegar; sugar; soy_sauce; dark_soy; cooking_wine; oil',
    ['排骨冷水下锅加姜片、料酒焯水，洗净沥干。', '少油煎至两面微黄。', '加料酒、生抽、老抽、糖、醋（约1:2:0.5:3:4）和没过排骨的热水。', '小火炖30分钟，大火收汁，撒芝麻。'],
    ['Blanch the ribs from cold water with ginger and cooking wine; rinse and drain.', 'Pan-fry until lightly browned.', 'Add cooking wine, soy sauce, dark soy, sugar and vinegar (about 1:2:0.5:3:4) plus hot water to cover.', 'Simmer for 30 minutes, reduce on high heat and sprinkle with sesame.']),

  r('garlic-greens', '蒜蓉炒青菜', 'Garlic stir-fried greens', 2, 8, ['quick', 'veg'],
    'bok_choy 300 g; garlic 3 clove; salt; oil',
    ['青菜洗净沥干，大棵的对半切开。', '热油爆香蒜末。', '大火下青菜快炒至变软，加盐出锅。'],
    ['Wash and drain the greens; halve the larger ones.', 'Fry minced garlic in hot oil.', 'Stir-fry the greens on high heat until wilted; season with salt.']),

  r('mushroom-greens', '香菇青菜', 'Shiitake with greens', 2, 15, ['home', 'veg'],
    'bok_choy 300 g; shiitake 6 pcs; garlic 2 clove; oyster_sauce; starch; salt; oil',
    ['青菜焯水后摆盘；香菇切片。', '爆香蒜末，下香菇炒软。', '加蚝油和少许水，水淀粉勾芡，浇在青菜上。'],
    ['Blanch the greens and arrange them on a plate; slice the shiitake.', 'Fry garlic, then the mushrooms until soft.', 'Add oyster sauce and a little water, thicken with starch slurry and pour over the greens.']),

  r('steamed-egg', '蒸鸡蛋羹', 'Steamed egg custard', 2, 15, ['quick', 'home'],
    'egg 2 pcs; scallion 1 stalk?; soy_sauce; sesame_oil; salt',
    ['鸡蛋加少许盐打散，加1.5倍温水搅匀。', '过筛去泡，盖盘子或保鲜膜。', '水开后中小火蒸10分钟，淋生抽、香油，撒葱花。'],
    ['Beat the eggs with a pinch of salt and mix in 1.5 times their volume of warm water.', 'Strain out the bubbles and cover with a plate or film.', 'Steam on medium-low heat for 10 minutes; top with soy sauce, sesame oil and scallion.']),

  r('scallion-oil-noodles', '葱油拌面', 'Scallion oil noodles', 1, 15, ['quick', 'staple'],
    'noodles 150 g; scallion 6 stalk; soy_sauce; dark_soy; sugar; oil',
    ['小葱切段，葱白、葱绿分开。', '多放油，小火先炸葱白再炸葱绿，至焦黄捞出。', '关火加生抽、老抽、糖搅匀成葱油汁。', '面条煮熟沥干，拌入葱油汁。'],
    ['Cut the scallions into lengths, separating whites and greens.', 'Slowly fry the whites, then the greens, in plenty of oil until deep golden.', 'Off the heat, stir in soy sauce, dark soy and sugar.', 'Cook and drain the noodles, then toss with the scallion oil.']),

  r('smashed-cucumber', '拍黄瓜', 'Smashed cucumber salad', 2, 5, ['quick', 'veg'],
    'cucumber 2 pcs; garlic 3 clove; chili_oil?; vinegar; soy_sauce; sugar; salt; sesame_oil',
    ['黄瓜拍裂切段，加少许盐腌5分钟，倒掉水。', '加蒜末、醋、生抽、糖、香油（喜辣加辣椒油）。', '拌匀即可。'],
    ['Smash the cucumbers, cut into pieces, salt for 5 minutes and drain.', 'Add garlic, vinegar, soy sauce, sugar and sesame oil (and chili oil if you like).', 'Toss and serve.']),

  r('minced-pork-eggplant', '肉末茄子', 'Eggplant with minced pork', 2, 20, ['home'],
    'eggplant 2 pcs; minced_pork 80 g; garlic 3 clove; doubanjiang?; soy_sauce; sugar; starch; oil',
    ['茄子切条，用淡盐水泡一下挤干。', '少油把茄子煎软盛出。', '炒散肉末，下蒜末（和豆瓣酱）炒香。', '倒回茄子，加生抽、糖和少许水，勾薄芡出锅。'],
    ['Cut the eggplant into strips, soak briefly in salted water and squeeze dry.', 'Fry the eggplant in a little oil until soft; set aside.', 'Fry the minced pork, then garlic (and doubanjiang) until fragrant.', 'Return the eggplant, add soy sauce, sugar and a little water; thicken lightly.']),

  r('beef-potato-stew', '土豆炖牛肉', 'Beef & potato stew', 3, 100, ['home', 'meat'],
    'beef_brisket 500 g; potato 2 pcs; carrot 1 pcs; onion 1 pcs?; ginger 1 piece; scallion 2 stalk; star_anise; cooking_wine; soy_sauce; dark_soy; salt; oil',
    ['牛腩切块，冷水下锅焯水，洗净。', '爆香葱姜和八角，下牛肉翻炒，加料酒、生抽、老抽。', '加热水没过，小火炖60分钟。', '放入土豆、胡萝卜（和洋葱）再炖25分钟，加盐收汁。'],
    ['Cut the brisket into chunks, blanch from cold water and rinse.', 'Fry scallion, ginger and star anise; add the beef with cooking wine, soy sauce and dark soy.', 'Cover with hot water and simmer for 60 minutes.', 'Add potato, carrot (and onion), simmer 25 more minutes, season with salt and reduce.']),

  r('poached-shrimp', '白灼虾', 'Poached shrimp', 2, 10, ['quick', 'seafood'],
    'shrimp 300 g; ginger 1 piece; scallion 2 stalk; cooking_wine; soy_sauce',
    ['水中加姜片、葱段和料酒烧开。', '下虾煮至变红弯曲（约2分钟），捞出过凉。', '用生抽加姜丝调成蘸汁食用。'],
    ['Bring water to a boil with ginger, scallion and cooking wine.', 'Cook the shrimp until pink and curled (about 2 minutes); chill briefly.', 'Serve with a dip of soy sauce and shredded ginger.']),

  r('wintermelon-rib-soup', '冬瓜排骨汤', 'Winter melon & rib soup', 3, 70, ['soup', 'meat'],
    'pork_ribs 300 g; wax_gourd 500 g; ginger 1 piece; scallion 1 stalk?; cooking_wine; salt',
    ['排骨焯水洗净，冬瓜去皮切块。', '排骨加姜片和足量水，小火炖45分钟。', '放入冬瓜再煮15分钟，加盐，撒葱花。'],
    ['Blanch and rinse the ribs; peel and cube the winter melon.', 'Simmer the ribs with ginger in plenty of water for 45 minutes.', 'Add the winter melon for 15 more minutes; season with salt and top with scallion.']),

  r('hand-torn-cabbage', '手撕包菜', 'Hand-torn cabbage', 2, 10, ['quick', 'veg', 'spicy'],
    'cabbage 0.5 head; pork_belly 50 g?; garlic 3 clove; dried_chili; vinegar; soy_sauce; salt; oil',
    ['包菜用手撕成片，洗净沥干。', '（可先煸香五花肉片）爆香蒜片和干辣椒。', '大火下包菜快炒至微软。', '沿锅边淋醋和生抽，加盐翻匀出锅。'],
    ['Tear the cabbage into pieces by hand; wash and drain well.', '(Optionally render sliced pork belly first.) Fry garlic and dried chilies.', 'Add the cabbage and stir-fry on high heat until just wilted.', 'Splash vinegar and soy sauce around the wok, season with salt and toss.']),

  r('chive-egg', '韭菜炒鸡蛋', 'Garlic chives with egg', 2, 10, ['quick', 'home'],
    'chive 200 g; egg 3 pcs; salt; oil',
    ['韭菜洗净切段；鸡蛋加盐打散。', '炒蛋至凝固盛出。', '大火快炒韭菜至变色，倒回鸡蛋，加盐炒匀。'],
    ['Cut the garlic chives into lengths; beat the eggs with salt.', 'Scramble the eggs until set and remove.', 'Quickly stir-fry the chives on high heat, return the eggs and season.']),

  r('steamed-fish', '清蒸鱼', 'Steamed whole fish', 2, 20, ['home', 'seafood'],
    'fish 1 strip; ginger 1 piece; scallion 3 stalk; cooking_wine; soy_sauce; oil',
    ['鱼处理干净，两面划刀，抹料酒，铺姜片和葱段。', '水开后大火蒸8–10分钟，倒掉盘中汤汁。', '铺新鲜葱丝，淋生抽（或蒸鱼豉油），浇一勺热油。'],
    ['Clean and score the fish, rub with cooking wine, and top with ginger and scallion.', 'Steam on high heat for 8–10 minutes; pour off the liquid.', 'Top with fresh scallion shreds, drizzle soy sauce and pour over sizzling oil.']),

  r('zucchini-egg', '西葫芦炒鸡蛋', 'Zucchini with egg', 2, 10, ['quick', 'veg'],
    'zucchini 1 pcs; egg 2 pcs; garlic 2 clove; salt; oil',
    ['西葫芦切片，鸡蛋打散。', '炒蛋至凝固盛出。', '爆香蒜片，下西葫芦炒软，倒回鸡蛋加盐炒匀。'],
    ['Slice the zucchini; beat the eggs.', 'Scramble the eggs until set and remove.', 'Fry garlic, add the zucchini until soft, return the eggs and season with salt.']),

  r('vinegar-napa', '醋溜白菜', 'Vinegar-glazed napa cabbage', 2, 10, ['quick', 'veg'],
    'napa_cabbage 0.5 head; garlic 3 clove; dried_chili; vinegar; sugar; soy_sauce; starch; salt; oil',
    ['白菜帮斜刀切片，菜叶撕块。', '调汁：醋、糖、生抽、淀粉和少许水。', '爆香蒜和干辣椒，先炒菜帮再下菜叶。', '倒入碗汁快速翻匀，加盐出锅。'],
    ['Slice the cabbage stems on the bias and tear the leaves.', 'Mix the sauce: vinegar, sugar, soy sauce, starch and a little water.', 'Fry garlic and dried chilies, then the stems, then the leaves.', 'Pour in the sauce, toss quickly and season with salt.']),

  // plain staples, to go with the dishes
  r('plain-rice', '白米饭', 'Steamed white rice', 2, 35, ['staple'],
    'rice 200 g',
    ['大米淘洗两遍，沥干。', '放进电饭锅，加米的1.2倍左右的水（也可以按锅内刻度）。', '按煮饭键，跳到保温后再焖10分钟，打松。'],
    ['Rinse the rice twice and drain.', 'Put it in the rice cooker with about 1.2 times its volume of water (or up to the mark in the pot).', 'Start the cooker; when it is done, rest for 10 minutes and fluff.']),

  r('purple-rice', '紫米饭', 'Purple rice', 2, 50, ['staple'],
    'black_rice 60 g; rice 140 g',
    ['紫米快速冲洗，用水泡2小时以上（天热放冰箱）。', '大米淘洗后和紫米一起放进电饭锅，加米的1.3倍左右的水，泡米水也可以用。', '按煮饭键，跳到保温后再焖10分钟，拌匀。'],
    ['Rinse the black rice briefly and soak for at least 2 hours (in the fridge when it is warm).', 'Rinse the white rice and put both in the rice cooker with about 1.3 times their volume of water; the soaking water can be used.', 'Start the cooker; when it is done, rest for 10 minutes and mix.']),

  r('plain-noodles', '素面', 'Plain noodle soup', 1, 10, ['quick', 'staple'],
    'noodles 100 g; bok_choy 50 g?; scallion 1 stalk?; soy_sauce; salt; sesame_oil',
    ['碗里放生抽、少许盐、香油和葱花。', '水烧开下面条，按包装时间煮熟，最后1分钟放青菜。', '舀一勺面汤冲开调料，捞入面条和青菜。'],
    ['Put soy sauce, a little salt, sesame oil and scallion in a bowl.', 'Boil the noodles for the time on the packet; add the greens for the last minute.', 'Pour some of the noodle water over the seasonings, then add the noodles and greens.']),

  r('boiled-dumplings', '水煮饺子', 'Boiled dumplings', 1, 15, ['quick', 'staple'],
    'dumplings 10 pcs; vinegar; soy_sauce; chili_oil?',
    ['水烧开，饺子不用解冻直接下锅，轻推几下防粘。', '再次煮开后加半碗冷水，重复两次，煮到饺子浮起、馅熟透，按包装时间为准。', '醋和生抽调成蘸汁（喜辣加辣椒油）。'],
    ['Drop the frozen dumplings into boiling water and stir gently so they do not stick.', 'When it boils again add half a bowl of cold water; do this twice, until they float and the filling is cooked through. Follow the time on the packet.', 'Mix vinegar and soy sauce for dipping (with chili oil if you like).']),
];

const PLAIN_STAPLES = new Set(['plain-rice', 'purple-rice', 'plain-noodles', 'boiled-dumplings'].map((id) => `builtin:${id}`));

/** Rice, noodles, dumplings as they are: they go with a meal, so they are never put forward as the dish to cook. */
export const isPlainStaple = (r: Pick<Recipe, 'id'>): boolean => PLAIN_STAPLES.has(r.id);

export function recipeTitle(r: Recipe, lang: 'zh' | 'en'): string {
  return lang === 'en' && r.title_en ? r.title_en : r.title;
}

export function recipeSteps(r: Recipe, lang: 'zh' | 'en'): string[] {
  return lang === 'en' && r.steps_en?.length ? r.steps_en : r.steps;
}

/** The hidden-recipe list with `id` hidden or shown again (order kept, no duplicates). */
export function withHidden(list: readonly string[] | undefined, id: string, hidden: boolean): string[] {
  const rest = (list ?? []).filter((x) => x !== id);
  return hidden ? [...rest, id] : rest;
}

/** Does the dish need something the family does not eat? What is optional can be left out, so it does not count. */
export function usesAvoided(recipe: Recipe, avoid: readonly string[] | undefined): boolean {
  return recipe.ingredients.some((i) => !i.optional && isAvoided(i, avoid));
}

/** a copy of `list` with `name` on it or taken off */
export function withAvoid(list: readonly string[] | undefined, name: string, on: boolean): string[] {
  const n = name.trim();
  const rest = (list ?? []).filter((x) => x !== n);
  return on && n ? [...rest, n] : rest;
}

/** The recipes to offer when choosing what to cook: the family's own, plus the built-ins it has not hidden. */
export function visibleRecipes(familyRecipes: Recipe[], settings: FamilySettings): Recipe[] {
  const hidden = new Set(settings.hiddenRecipes ?? []);
  const all = settings.hideBuiltin ? familyRecipes : [...familyRecipes, ...BUILTIN_RECIPES.filter((r) => !hidden.has(r.id))];
  return settings.avoid?.length ? all.filter((r) => !usesAvoided(r, settings.avoid)) : all;
}
