import type { Lang } from './types';

export interface ChangeItem {
  /** [what it is, where to find it or what it does] */
  zh: [string, string];
  en: [string, string];
}
export interface ChangeDay {
  day: string;
  items: ChangeItem[];
}

/**
 * What is new, for the people who use the app: shown on the family page, and in the "new version" bar before they
 * update. A change someone would notice gets its line here in the same commit, so it is published along with it.
 *
 * New lines go at the very TOP (newest day first, newest line first within a day): how many of them someone has seen
 * is kept as a number. Say it in their words, not in the code's; repairs and small touches need no line.
 */
export const CHANGELOG: ChangeDay[] = [
  {
    day: '2027-01-02',
    items: [
      { zh: ['火锅吃完了也能改放了什么', '在菜单里点吃完的火锅、麻辣烫、烧烤，就能看到放了哪些。漏记的补上，记错的去掉，库存跟着改。'], en: ['Correct a hot pot afterwards', 'Tap a hot pot, malatang or barbecue that is done on the menu to see what went in. Add what was forgotten or take off what was not used, and the pantry follows.'] },
      { zh: ['过期的食材会标出来', '过期的还算家里有，但在菜谱和扣食材时会写上「已过期」。'], en: ['Expired food is marked', 'It still counts as being at home, but recipes and the deduct page now say that it has expired.'] },
    ],
  },
  {
    day: '2027-01-01',
    items: [
      { zh: ['断网买东西更放心了', '在没信号的超市里打勾、入库，过几个小时再打开，联网后也不会丢。'], en: ['Shopping without a signal is safer', 'What you tick off and put away in a shop without reception is kept, also when you open the app again hours later.'] },
      { zh: ['更听得懂你写的数量和日期', '「两盘肥牛冷冻」「保质期到1/10」「昨天过期」「两三个」都认得了。'], en: ['Understands more of what you type', 'For example "best by 1/20", "1 lb shrimp in the freezer", "half a gallon of milk" and "2% milk".'] },
      { zh: ['火锅、麻辣烫、烧烤可以排进菜单了', '在菜单里点「加菜」就能选。食材不用提前定，吃的时候点「扣食材」，勾上放了什么，一起扣库存。'], en: ['Hot pot, malatang and barbecue on the menu', 'Tap "Add dish" on the menu to choose one. Nothing has to be decided ahead: when you eat it, tap "Deduct" and tick what went in.'] },
      { zh: ['新买的和旧的，按到期日分开记', '冰箱里还有快到期的鸡蛋，再买一盒就会单独成一行，各有各的到期日。做菜扣食材时先用先到期的。到期日差不多的还是合在一起。'], en: ['New and old food, each with its own date', 'Buy more eggs while some are about to go off, and the new ones get a row and a date of their own. Cooking uses up the older ones first. Food that goes off at about the same time still shares a row.'] },
      { zh: ['整篇菜谱可以直接粘贴', '在「添加我的菜谱」里，把备忘录里的整篇粘贴到「食材」，菜名、食材、做法会自动分好。'], en: ['Paste a whole recipe', 'In "Add my recipe", paste the full text from your notes into the ingredients: the name, ingredients and steps are sorted for you.'] },
      { zh: ['加食材时可以顺便写到期日', '比如「牛奶 1瓶 1月10日到期」，或者「酸奶 3天后到期」。和家里原来的分开记，先坏的先提醒。'], en: ['Say when it goes off while adding it', 'For example "1 gallon milk exp 1/10". It is kept apart from what you already have, so you hear about the first to go off.'] },
      { zh: ['隐私说明，和自己删除账号', '都在「家庭」页最下面：存了什么、谁能看到，写得清清楚楚；不想用了，可以自己删掉账号和数据。'], en: ['Privacy, and deleting your account', 'Both are at the bottom of the Family page: what is stored and who can see it, and a way to delete your account and data yourself.'] },
    ],
  },
  {
    day: '2026-12-31',
    items: [
      { zh: ['日用品一览，不再重复买纸巾', '在「家庭」页的家庭偏好里打开「日用品单独记」。库存里会多一页「日用品」，购物清单上也会写家里还有多少。'], en: ['Household goods, so nothing is bought twice', 'Turn on "Keep track of household goods" under the family preferences on the Family page. Stock gets a Household page, and the shopping list says how much is still at home.'] },
    ],
  },
  {
    day: '2026-12-30',
    items: [
      { zh: ['排菜单时直接写新菜', '在菜单里点「加菜」，搜不到想做的菜，就点「新建菜谱」。只写菜名也行，保存后直接排进那一天。'], en: ['Write a new dish from the menu', 'Tap "Add dish" on the menu; if yours is not there, tap "New recipe". A name is enough, and saving puts it on that day.'] },
      { zh: ['分享的菜有消息会告诉你', '通过了、没通过，或者有别的家加了你的菜，打开「做菜」页就能看到。在探索最下面的「我分享的菜」里，也能看到每道有几家加了。'], en: ['News about dishes you shared', 'The Cook page tells you when one was approved or not, and when other families added it. "Dishes I shared" at the bottom of Explore shows how many did.'] },
    ],
  },
  {
    day: '2026-12-29',
    items: [
      { zh: ['把自己的菜分享到探索', '打开自己写的菜谱，最下面点「分享到探索」。管理员通过后，大家都能看到、加到自己家。可以署名，也可以匿名。'], en: ['Share your dishes to Explore', 'Open a recipe you wrote and tap "Share to Explore" at the bottom. Once an admin approves it, everyone can see it and add it. Show a name or stay anonymous.'] },
    ],
  },
  {
    day: '2026-12-27',
    items: [
      { zh: ['从别的家拿菜谱', '加入了几个家的话，在「做菜」页最下面，可以把别的家写的菜谱抄一份到现在这个家。'], en: ['Recipes from your other families', 'In more than one family? At the bottom of the Cook page, copy recipes the others wrote into the one you have open.'] },
      { zh: ['菜单分早中晚和加餐', '加菜时选一下是哪一餐，菜单按餐排好。已经排好的菜，点开就能改。'], en: ['Breakfast, lunch, dinner, snacks', 'Choose the meal when you add a dish and the menu is sorted by it. For a dish already there, open it to change the meal.'] },
      { zh: ['每个人吃了多少', '健康模式里点开某天的营养，按人调每道菜吃了百分之几，也能加客人。'], en: ['How much each person ate', 'In health mode, open the nutrition of a day and set the percentage of each dish per person. Guests can be added too.'] },
      { zh: ['看每天的营养', '打开健康模式（家庭页），菜单里每天会写每人多少千卡，点开看糖、蛋白质等，还能往前翻。'], en: ['Nutrition by day', 'With health mode on (Family page), each day on the menu shows the calories per person. Tap it for sugar, protein and more, or to look back.'] },
      { zh: ['一次给好多样换地方', '库存页点「多选」，勾几样，一起改成冷藏、冷冻或常温。'], en: ['Move many at once', 'Tap Select on the Pantry page, tick a few things and move them to the fridge, freezer or pantry together.'] },
      { zh: ['快速入库能选放哪里', '勾好以后多一步，每样都可以选冷藏、冷冻或常温。'], en: ['Quick add asks where it goes', 'After ticking, choose fridge, freezer or pantry for each thing.'] },
      { zh: ['常吃的主食', '白米饭、紫米饭、素面、水煮饺子（一人份 10 个），在「主食」里，可以直接排进菜单。'], en: ['Plain staples', 'White rice, purple rice, plain noodles and boiled dumplings (10 a serving) are under Staple, ready for the menu.'] },
    ],
  },
  {
    day: '2026-12-26',
    items: [
      { zh: ['更新日志', '新功能都会写在这里，更新之前也能先看到加了什么。'], en: ["What's new", 'New features are listed here, and you can see them before you update.'] },
      { zh: ['给家庭起自己的名字', '加入了几个家的话，可以各起一个只有自己看到的名字，再选打开时先进哪个。在「家庭」里设。'], en: ['Your own names for families', 'In more than one family? Name each one just for yourself, and pick the one the app opens with. On the Family page.'] },
      { zh: ['快速入库', '刚买完菜，在库存页按分类点一点，一次放进库存。'], en: ['Quick add', 'Back from shopping? Tap what you bought on the Pantry page and add it all at once.'] },
      { zh: ['做出来的也能是食材', '比如自己做的丸子：在菜谱里勾上，做完会放进库存。'], en: ['Recipes that make an ingredient', 'Like home-made meatballs: tick it in the recipe, and they go into the stock when done.'] },
      { zh: ['一次说一串食材', '点键盘上的话筒，连着说「鸡蛋六个番茄三个」，会自动分开。'], en: ['Say a whole list', 'Tap the microphone on your keyboard and say "six eggs three tomatoes": they are told apart.'] },
      { zh: ['其实家里有', '菜谱说缺的食材，家里明明有？点一下就记进库存。'], en: ['We have it', 'A recipe says something is missing, but you have it? One tap puts it in the stock.'] },
      { zh: ['放到手机桌面', '像 App 一样点开就用，步骤在「家庭」页最下面。'], en: ['Add to home screen', 'Open it like any other app. The steps are at the bottom of the Family page.'] },
      { zh: ['探索新菜', '一百多道菜可以挑，家里食材够的排在前面。'], en: ['Explore', 'Over a hundred more dishes to pick from, those you have the food for first.'] },
      { zh: ['提醒解冻', '菜单会说今天、明天要用的肉和鱼，什么时候拿出来。'], en: ['Time to thaw', 'The menu says when to take out the meat and fish for today and tomorrow.'] },
      { zh: ['健康模式', '看一道菜的热量、糖、蛋白质和淀粉。在「家庭」里给自己打开。'], en: ['Health mode', 'Calories, sugar, protein and starch in a dish. Turn it on for yourself on the Family page.'] },
      { zh: ['食材别名', '同一样东西可以有几个叫法，打哪个都认得。'], en: ['Other names for food', 'One food can have several names, and the app knows them all.'] },
    ],
  },
  {
    day: '2026-12-25',
    items: [
      { zh: ['菜单里直接扣食材', '做好了点「扣食材」，用掉的从库存里减掉；菜也能拖到别的日子。'], en: ['Use up food from the menu', 'Cooked it? One tap takes its food from the stock. Dishes can also be dragged to another day.'] },
    ],
  },
  {
    day: '2026-12-22',
    items: [
      { zh: ['拍小票入库', '拍一张超市小票，就能认出买了什么。'], en: ['Add from a receipt', 'Take a photo of a store receipt and the app reads what you bought.'] },
    ],
  },
];

export const changeCount = (log: ChangeDay[]): number => log.reduce((n, d) => n + (d.items?.length ?? 0), 0);

/** The titles of the newest `n` lines. */
export const newestChanges = (log: ChangeDay[], n: number, lang: Lang): string[] =>
  n > 0 ? log.flatMap((d) => d.items).slice(0, n).map((i) => i[lang][0]) : [];
