/**
 * What 100 g of an ingredient holds, uncooked, mostly from USDA FoodData Central (SR Legacy, public domain):
 * kcal, protein g, fat g, carbohydrate g, sugar g, starch g, fiber g, cholesterol mg, calcium mg, iron mg.
 *
 * Where the USDA did not measure starch, grains, pulses and starchy roots get what is left of the carbohydrate without
 * fiber and sugar.
 *
 * Chinese foods the USDA does not have, at the end of the list:
 *  - CFCT: China Food Composition 2002 (Chinese CDC), as published by the Hong Kong Centre for Food Safety,
 *    https://www.cfs.gov.hk/english/nutrient/
 *  - MEXT: Standard Tables of Food Composition in Japan (8th edition, 2023), https://fooddb.mext.go.jp/
 * They measured neither sugar nor starch; where it is not clear which one the carbohydrate is, both are 0.
 *
 * An ingredient with no close match anywhere is left out rather than guessed.
 */
export const PER_100G: Readonly<Record<string, readonly number[]>> = {
  tomato: [18, 0.88, 0.2, 3.9, 2.6, 0, 1.2, 0, 10, 0.27], // Tomatoes, red, ripe, raw, year round average
  potato: [77, 2, 0.09, 17.5, 0.82, 15.3, 2.1, 0, 12, 0.81], // Potatoes, flesh and skin, raw
  green_pepper: [20, 0.86, 0.17, 4.6, 2.4, 0, 1.7, 0, 10, 0.34], // Peppers, sweet, green, raw
  chili: [40, 1.9, 0.44, 8.8, 5.3, 0, 1.5, 0, 14, 1], // Peppers, hot chili, red, raw
  cucumber: [15, 0.65, 0.11, 3.6, 1.7, 0.83, 0.5, 0, 16, 0.28], // Cucumber, with peel, raw
  eggplant: [25, 0.98, 0.18, 5.9, 3.5, 0, 3, 0, 9, 0.23], // Eggplant, raw
  cabbage: [25, 1.3, 0.1, 5.8, 3.2, 0, 2.5, 0, 40, 0.47], // Cabbage, raw
  napa_cabbage: [16, 1.2, 0.2, 3.2, 1.4, 0, 1.2, 0, 77, 0.31], // Cabbage, chinese (pe-tsai), raw
  bok_choy: [13, 1.5, 0.2, 2.2, 1.2, 0, 1, 0, 105, 0.8], // Cabbage, chinese (pak-choi), raw
  spinach: [23, 2.9, 0.39, 3.6, 0.42, 0, 2.2, 0, 99, 2.7], // Spinach, raw
  lettuce: [15, 1.4, 0.15, 2.9, 0.78, 0, 1.3, 0, 36, 0.86], // Lettuce, green leaf, raw
  broccoli: [34, 2.8, 0.37, 6.6, 1.7, 0, 2.6, 0, 47, 0.73], // Broccoli, raw
  cauliflower: [25, 1.9, 0.28, 5, 1.9, 0, 2, 0, 22, 0.42], // Cauliflower, raw
  carrot: [41, 0.93, 0.24, 9.6, 4.7, 1.4, 2.8, 0, 33, 0.3], // Carrots, raw
  white_radish: [18, 0.6, 0.1, 4.1, 2.5, 0, 1.6, 0, 27, 0.4], // Radishes, oriental, raw
  onion: [40, 1.1, 0.1, 9.3, 4.2, 0, 1.7, 0, 23, 0.21], // Onions, raw
  scallion: [32, 1.8, 0.19, 7.3, 2.3, 0, 2.6, 0, 72, 1.5], // Onions, spring or scallions (includes tops and bulb), raw
  ginger: [80, 1.8, 0.75, 17.8, 1.7, 0, 2, 0, 16, 0.6], // Ginger root, raw
  garlic: [149, 6.4, 0.5, 33.1, 1, 0, 2.1, 0, 181, 1.7], // Garlic, raw
  shiitake: [34, 2.2, 0.49, 6.8, 2.4, 0, 2.5, 0, 2, 0.41], // Mushrooms, shiitake, raw
  king_oyster: [33, 3.3, 0.41, 6.1, 1.1, 0, 2.3, 0, 3, 1.3], // Mushrooms, oyster, raw
  enoki: [37, 2.7, 0.29, 7.8, 0.22, 0, 2.7, 0, 0, 1.1], // Mushrooms, enoki, raw
  celery: [14, 0.69, 0.17, 3, 1.3, 0, 1.6, 0, 40, 0.2], // Celery, raw
  chive: [30, 3.3, 0.73, 4.3, 1.9, 0, 2.5, 0, 92, 1.6], // Chives, raw
  bean_sprout: [30, 3, 0.18, 5.9, 4.1, 0, 1.8, 0, 13, 0.91], // Mung beans, mature seeds, sprouted, raw
  green_bean: [31, 1.8, 0.22, 7, 3.3, 0.88, 2.7, 0, 37, 1], // Beans, snap, green, raw
  corn: [86, 3.3, 1.4, 18.7, 6.3, 5.7, 2, 0, 2, 0.52], // Corn, sweet, yellow, raw
  pumpkin: [26, 1, 0.1, 6.5, 2.8, 3.2, 0.5, 0, 21, 0.8], // Pumpkin, raw
  lotus_root: [74, 2.6, 0.1, 17.2, 0, 12.3, 4.9, 0, 45, 1.2], // Lotus root, raw
  yam: [67, 1.3, 0.1, 16.3, 0.31, 13.5, 2.5, 0, 26, 0.44], // Mountain yam, hawaii, raw
  wax_gourd: [13, 0.4, 0.2, 3, 0, 0, 2.9, 0, 19, 0.4], // Waxgourd, (chinese preserving melon), raw
  bitter_melon: [17, 1, 0.17, 3.7, 0, 0, 2.8, 0, 19, 0.43], // Balsam-pear (bitter gourd), pods, raw
  zucchini: [17, 1.2, 0.32, 3.1, 2.5, 0, 1, 0, 16, 0.37], // Squash, summer, zucchini, includes skin, raw
  sweet_potato: [86, 1.6, 0.05, 20.1, 4.2, 12.6, 3, 0, 30, 0.61], // Sweet potato, raw, unprepared (Includes foods for USDA's Food Distribu
  cilantro: [23, 2.1, 0.52, 3.7, 0.87, 0, 2.8, 0, 67, 1.8], // Coriander (cilantro) leaves, raw
  garlic_sprout: [61, 1.5, 0.3, 14.2, 3.9, 0, 1.8, 0, 59, 2.1], // Leeks, (bulb and lower leaf-portion), raw
  apple: [52, 0.26, 0.17, 13.8, 10.4, 0.05, 2.4, 0, 6, 0.12], // Apples, raw, with skin (Includes foods for USDA's Food Distribution Pr
  banana: [89, 1.1, 0.33, 22.8, 12.2, 5.4, 2.6, 0, 5, 0.26], // Bananas, raw
  lemon: [29, 1.1, 0.3, 9.3, 2.5, 0, 2.8, 0, 26, 0.6], // Lemons, raw, without peel
  strawberry: [32, 0.67, 0.3, 7.7, 4.9, 0.04, 2, 0, 16, 0.41], // Strawberries, raw
  blueberry: [57, 0.74, 0.33, 14.5, 10, 0.03, 2.4, 0, 6, 0.28], // Blueberries, raw
  grape: [69, 0.72, 0.16, 18.1, 15.5, 0, 0.9, 0, 10, 0.36], // Grapes, red or green (European type, such as Thompson seedless), raw
  peach: [39, 0.91, 0.25, 9.5, 8.4, 0, 1.5, 0, 6, 0.25], // Peaches, yellow, raw
  mango: [60, 0.82, 0.38, 15, 13.7, 0, 1.6, 0, 11, 0.16], // Mangos, raw
  avocado: [160, 2, 14.7, 8.5, 0.66, 0.11, 6.7, 0, 12, 0.55], // Avocados, raw, all commercial varieties
  pineapple: [50, 0.54, 0.12, 13.1, 9.8, 0, 1.4, 0, 13, 0.29], // Pineapple, raw, all varieties
  orange: [47, 0.94, 0.12, 11.8, 9.3, 0, 2.4, 0, 40, 0.1], // Oranges, raw, all commercial varieties
  pork: [177, 20.1, 10.1, 0, 0, 0, 0, 65, 16, 0.74], // Pork, fresh, composite of trimmed retail cuts (loin and shoulder blade
  pork_belly: [518, 9.3, 53, 0, 0, 0, 0, 72, 5, 0.52], // Pork, fresh, belly, raw
  minced_pork: [263, 16.9, 21.2, 0, 0, 0, 0, 72, 14, 0.88], // Pork, fresh, ground, raw
  pork_ribs: [277, 15.5, 23.4, 0, 0, 0, 0, 80, 15, 0.91], // Pork, fresh, spareribs, separable lean and fat, raw
  beef: [130, 21.6, 4.8, 0.12, 0, 0, 0, 63, 13, 2.1], // Beef, chuck for stew, separable lean and fat, choice, raw
  beef_brisket: [157, 20.7, 7.4, 0.6, 0, 0, 0, 62, 5, 1.9], // Beef, brisket, whole, separable lean only, all grades, raw
  lamb: [230, 17.9, 17.1, 0, 0, 0, 0, 69, 9, 1.7], // Lamb, leg, whole (shank and sirloin), separable lean and fat, trimmed
  chicken: [215, 18.6, 15.1, 0, 0, 0, 0, 75, 11, 0.9], // Chicken, broilers or fryers, meat and skin, raw
  chicken_breast: [120, 22.5, 2.6, 0, 0, 0, 0, 73, 5, 0.37], // Chicken, broiler or fryers, breast, skinless, boneless, meat only, raw
  chicken_thigh: [221, 16.5, 16.6, 0.25, 0, 0, 0, 98, 7, 0.68], // Chicken, broilers or fryers, thigh, meat and skin, raw
  chicken_wing: [191, 17.5, 12.8, 0, 0, 0, 0, 111, 11, 0.46], // Chicken, broilers or fryers, wing, meat and skin, raw
  ham: [164, 16.6, 8.8, 3.6, 1, 0, 1.3, 57, 24, 1], // Ham, sliced, regular (approximately 11% fat)
  pork_tenderloin: [120, 20.6, 3.5, 0, 0, 0, 0, 65, 6, 0.97], // Pork, fresh, loin, tenderloin, separable lean and fat, raw
  pork_shoulder: [236, 17.2, 18, 0, 0, 0, 0, 71, 15, 1.1], // Pork, fresh, shoulder, whole, separable lean and fat, raw
  pork_leg: [245, 17.4, 18.9, 0, 0, 0, 0, 73, 5, 0.85], // Pork, fresh, leg (ham), whole, separable lean and fat, raw
  pork_trotter: [238, 21.9, 16, 0, 0, 0, 0, 107, 0, 0.98], // Pork, fresh, variety meats and by-products, feet, cooked, simmered
  beef_shank: [128, 21.8, 3.9, 0, 0, 0, 0, 39, 20, 2.3], // Beef, shank crosscuts, separable lean only, trimmed to 1/4" fat, choic
  beef_tenderloin: [246, 19.8, 17.9, 0, 0, 0, 0, 85, 25, 1.4], // Beef, tenderloin, steak, separable lean and fat, trimmed to 1/8" fat,
  beef_steak: [227, 18.9, 16.8, 0, 0, 0, 0, 68, 14, 2.1], // Beef, chuck eye steak, boneless, separable lean and fat, trimmed to 0"
  beef_rolls: [238, 17.7, 18.4, 0.35, 0, 0, 0, 71, 6, 3.4], // Beef, plate steak, boneless, outside skirt, separable lean and fat, tr
  beef_ribs: [390, 14.4, 36.2, 0.4, 0, 0, 0, 76, 9, 1.6], // Beef, rib, shortribs, separable lean and fat, choice, raw
  lamb_rolls: [282, 16.6, 23.4, 0, 0, 0, 0, 73, 16, 1.6], // Lamb, ground, raw
  lamb_chop: [342, 15.3, 30.7, 0, 0, 0, 0, 74, 14, 1.4], // Lamb, rib, separable lean and fat, trimmed to 1/8" fat, choice, raw
  lamb_leg: [230, 17.9, 17.1, 0, 0, 0, 0, 69, 9, 1.7], // Lamb, leg, whole (shank and sirloin), separable lean and fat, trimmed
  chicken_heart: [153, 15.6, 9.3, 0.71, 0, 0, 0, 136, 12, 6], // Chicken, heart, all classes, raw
  chicken_feet: [215, 19.4, 14.6, 0.2, 0, 0, 0, 84, 88, 0.91], // Chicken, feet, boiled
  bacon: [393, 13.7, 37.1, 0, 0.35, 0, 0, 66, 6, 0.38], // Pork, cured, bacon, unprepared
  shrimp: [85, 20.1, 0.51, 0, 0, 0, 0, 161, 64, 0.52], // Crustaceans, shrimp, raw
  fish: [97, 18.4, 2, 0, 0, 0, 0, 41, 10, 0.29], // Fish, sea bass, mixed species, raw
  fish_fillet: [96, 20.1, 1.7, 0, 0, 0, 0, 50, 10, 0.56], // Fish, tilapia, raw
  salmon: [208, 20.4, 13.4, 0, 0, 0, 0, 55, 9, 0.34], // Fish, salmon, Atlantic, farmed, raw
  clam: [86, 14.7, 0.96, 3.6, 0, 1.4, 0, 30, 39, 1.6], // Mollusks, clam, mixed species, raw
  squid: [92, 15.6, 1.4, 3.1, 0, 0, 0, 233, 32, 0.68], // Mollusks, squid, mixed species, raw
  egg: [143, 12.6, 9.5, 0.72, 0.37, 0, 0, 372, 56, 1.8], // Egg, whole, raw, fresh
  milk: [61, 3.1, 3.2, 4.8, 5, 0, 0, 10, 113, 0.03], // Milk, whole, 3.25% milkfat, with added vitamin D
  butter: [717, 0.85, 81.1, 0.06, 0.06, 0, 0, 215, 24, 0.02], // Butter, salted
  minced_beef: [254, 17.2, 20, 0, 0, 0, 0, 71, 18, 1.9], // Beef, ground, 80% lean meat / 20% fat, raw
  cheese: [403, 22.9, 33.3, 3.4, 0.48, 0, 0, 99, 710, 0.14], // Cheese, cheddar (Includes foods for USDA's Food Distribution Program)
  yogurt: [61, 3.5, 3.2, 4.7, 4.7, 0, 0, 13, 121, 0.05], // Yogurt, plain, whole milk
  tofu: [76, 8.1, 4.8, 1.9, 0.62, 0, 0.3, 0, 350, 5.4], // Tofu, raw, regular, prepared with calcium sulfate
  dried_tofu: [144, 17.3, 8.7, 2.8, 0, 0, 2.3, 0, 683, 2.7], // Tofu, raw, firm, prepared with calcium sulfate
  rice: [365, 7.1, 0.66, 80, 0.12, 78.6, 1.3, 0, 28, 4.3], // Rice, white, long-grain, regular, raw, enriched
  cooked_rice: [130, 2.7, 0.28, 28.2, 0.05, 27.8, 0.4, 0, 10, 1.2], // Rice, white, long-grain, regular, enriched, cooked
  noodles: [371, 13, 1.5, 74.7, 2.7, 62.4, 3.2, 0, 21, 3.3], // Pasta, dry, enriched
  flour: [364, 10.3, 0.98, 76.3, 0.27, 73.3, 2.7, 0, 15, 4.6], // Wheat flour, white, all-purpose, enriched, bleached
  bread: [266, 8.8, 3.3, 49.4, 5.7, 37.2, 2.7, 0, 144, 3.6], // Bread, white, commercially prepared (includes soft bread crumbs)
  vermicelli: [351, 0.16, 0.06, 86.1, 0, 85.6, 0.5, 0, 25, 2.2], // Noodles, chinese, cellophane or long rice (mung beans), dehydrated
  wood_ear: [284, 9.2, 0.73, 73, 0, 0, 70.1, 0, 159, 5.9], // Fungi, Cloud ears, dried
  kelp: [43, 1.7, 0.56, 9.6, 0.6, 0, 1.3, 0, 168, 2.9], // Seaweed, kelp, raw
  peanut: [567, 25.8, 49.2, 16.1, 4.7, 2.9, 8.5, 0, 92, 4.6], // Peanuts, all types, raw
  sesame: [573, 17.7, 49.7, 23.4, 0.3, 0, 11.8, 0, 975, 14.6], // Seeds, sesame seeds, whole, dried
  red_dates: [281, 4.7, 0.5, 72.5, 66.5, 0, 6, 0, 63, 5.1], // Jujube, Chinese, fresh, dried
  dried_shiitake: [296, 9.6, 0.99, 75.4, 2.2, 0, 11.5, 0, 11, 1.7], // Mushrooms, shiitake, dried
  dried_radish: [271, 7.9, 0.72, 63.4, 37.3, 0, 23.9, 0, 629, 6.7], // Radishes, oriental, dried
  goji: [349, 14.3, 0.39, 77.1, 45.6, 0, 13, 0, 190, 6.8], // Goji berries, dried
  lotus_seed: [332, 15.4, 2, 64.5, 0, 64.5, 0, 0, 163, 3.5], // Seeds, lotus seeds, dried
  dried_longan: [286, 4.9, 0.4, 74, 74, 0, 0, 0, 45, 5.4], // Longans, dried
  red_bean: [329, 19.9, 0.53, 62.9, 0, 50.2, 12.7, 0, 66, 5], // Beans, adzuki, mature seeds, raw
  mung_bean: [347, 23.9, 1.1, 62.6, 6.6, 39.7, 16.3, 0, 132, 6.7], // Mung beans, mature seeds, raw
  soybean: [446, 36.5, 19.9, 30.2, 7.3, 13.6, 9.3, 0, 277, 15.7], // Soybeans, mature seeds, raw
  raisin: [299, 3.3, 0.25, 79.3, 65.2, 0, 4.5, 0, 62, 1.8], // Raisins, dark, seedless (Includes foods for USDA's Food Distribution P
  walnut: [654, 15.2, 65.2, 13.7, 2.6, 0.06, 6.7, 0, 98, 2.9], // Nuts, walnuts, english
  cashew: [553, 18.2, 43.8, 30.2, 5.9, 23.5, 3.3, 0, 37, 6.7], // Nuts, cashew nuts, raw
  sugar: [387, 0, 0, 100, 99.8, 0, 0, 0, 1, 0.05], // Sugars, granulated
  oil: [884, 0, 100, 0, 0, 0, 0, 0, 0, 0.05], // Oil, soybean, salad or cooking
  soy_sauce: [53, 8.1, 0.57, 4.9, 0.4, 0, 0.8, 0, 33, 1.4], // Soy sauce made from soy and wheat (shoyu)
  dark_soy: [53, 8.1, 0.57, 4.9, 0.4, 0, 0.8, 0, 33, 1.4], // Soy sauce made from soy and wheat (shoyu)
  vinegar: [18, 0, 0, 0.04, 0.04, 0, 0, 0, 6, 0.03], // Vinegar, distilled
  cooking_wine: [82, 0.07, 0, 2.6, 0.96, 0, 0, 0, 9, 0.27], // Alcoholic beverage, wine, table, white
  starch: [381, 0.26, 0.05, 91.3, 0, 90.4, 0.9, 0, 2, 0.47], // Cornstarch
  white_pepper: [296, 10.4, 2.1, 68.6, 0, 0, 26.2, 0, 265, 14.3], // Spices, pepper, white
  sesame_oil: [884, 0, 100, 0, 0, 0, 0, 0, 0, 0], // Oil, sesame, salad or cooking
  dried_chili: [324, 10.6, 5.8, 69.9, 41.1, 0, 28.7, 0, 45, 6], // Peppers, hot chile, sun-dried
  oyster_sauce: [51, 1.4, 0.25, 10.9, 0, 0, 0.3, 0, 32, 0.18], // Sauce, oyster, ready-to-serve
  ketchup: [101, 1, 0.1, 27.4, 21.3, 0, 0.3, 0, 15, 0.35], // Catsup
  rock_sugar: [387, 0, 0, 100, 99.8, 0, 0, 0, 1, 0.05], // Sugars, granulated
  sesame_paste: [586, 18.1, 50.9, 24, 0, 0, 5.5, 0, 960, 19.2], // Seeds, sesame butter, paste
  cola: [42, 0, 0.25, 10.4, 9.9, 0, 0, 0, 1, 0.02], // Beverages, carbonated, cola, regular
  beer: [43, 0.46, 0, 3.5, 0, 0, 0, 0, 4, 0.02], // Alcoholic beverage, beer, regular, all

  sausage: [584, 22, 48.3, 15.3, 15.3, 0, 0, 88, 24, 3.2], // CFCT 臘腸; its carbohydrate is mostly added sugar
  tofu_skin: [262, 24.5, 16, 5.5, 0, 0, 1, 0, 313, 6.4], // CFCT 千張
  black_rice: [341, 7.8, 3.2, 72, 0, 66.4, 5.6, 0, 15, 0.9], // MEXT 01182 黒米
  dumplings: [209, 6.9, 11.3, 22.3, 0, 19.7, 1.5, 19, 22, 0.6], // MEXT 18002 ぎょうざ
  rice_cake: [156, 3.3, 0.6, 34.7, 0, 33.9, 0.8, 0, 31, 1.6], // CFCT 年糕
  nori: [250, 26.7, 1.1, 44.1, 0, 0, 21.6, 0, 264, 54.9], // CFCT 紫菜(乾)
  dried_shrimp: [153, 30.7, 2.2, 2.5, 0, 0, 0, 428, 991, 6.7], // CFCT 蝦皮
  mei_cai: [196, 13.3, 0.8, 47.5, 0, 0, 27.4, 0, 1542, 39.3], // CFCT 芥菜乾
  daylily: [214, 19.4, 1.4, 34.9, 0, 0, 7.7, 0, 301, 8.1], // CFCT 金針菜
  white_fungus: [261, 10, 1.4, 67.3, 0, 0, 30.4, 0, 36, 4.1], // CFCT 銀耳(乾)
  yuba: [461, 44.6, 21.7, 22.3, 0, 0, 1, 0, 77, 16.5], // CFCT 腐竹
  dried_scallop: [264, 55.6, 2.4, 5.1, 0, 0, 0, 348, 77, 5.6], // CFCT 扇貝(乾)
  doubanjiang: [106, 4, 1, 24.8, 0, 0, 8.9, 0, 106, 11.8], // CFCT 郫縣辣醬
  chili_oil: [887, 0.1, 99.8, 0, 0, 0, 0, 0, 0, 0.1], // MEXT 17006 ラー油
  sweet_bean_sauce: [139, 5.5, 0.6, 28.5, 27.1, 0, 1.4, 0, 29, 3.6], // CFCT 甜麵醬; made sweet by turning its starch into sugar
  fermented_black_bean: [270, 24.1, 3, 39.7, 0, 0, 5.9, 0, 29, 3.7], // CFCT 五香豆豉
};
