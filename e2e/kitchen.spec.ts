import { add, amountOf, expect, sheet, stock, tab, test, toBuy, type Page } from './helpers';

/** open a dish from the full list on the cook page */
async function openDish(p: Page, title: string) {
  await tab(p, '做菜');
  await p.getByRole('tab', { name: /^全部/ }).click();
  await p.getByPlaceholder('搜菜名或食材').fill(title);
  await p.locator('.card.recipe').filter({ hasText: title }).click();
  await expect(sheet(p)).toContainText('食材');
}
const close = (p: Page) => sheet(p).getByRole('button', { name: '关闭' }).click();
const undo = (p: Page) => p.getByRole('button', { name: '撤销' }).click();
const day = (p: Page, i: number) => p.locator('.agenda-day').nth(i);

test('what a dish lacks goes on the shopping list, once', async ({ app }) => {
  await openDish(app, '地三鲜'); // 茄子 is the one thing not at home
  await sheet(app).getByRole('button', { name: '缺的 1 样加入购物清单' }).click();
  await expect(sheet(app).getByRole('button', { name: /加入购物清单/ })).toHaveCount(0);
  await close(app);
  await tab(app, '购物');
  await expect(toBuy(app, '茄子')).toHaveCount(1);
  await expect(toBuy(app, '茄子')).toContainText('地三鲜');
});

test('a recipe lists its seasonings in a box of their own', async ({ app }) => {
  await openDish(app, '地三鲜');
  const food = sheet(app).getByRole('region', { name: '食材' });
  const seasonings = sheet(app).getByRole('region', { name: '调味料' });
  await expect(food).toContainText('茄子');
  await expect(food).not.toContainText('生抽');
  await expect(seasonings).toContainText('生抽');
  await expect(seasonings).not.toContainText('茄子');
});

test('dishes short of seasonings and dishes short of food have a tab each', async ({ app }) => {
  const cards = app.locator('.card.recipe');
  await app.getByRole('tab', { name: /^缺食材/ }).click();
  await expect(cards.filter({ hasText: '地三鲜' })).toHaveCount(1);
  await app.getByRole('tab', { name: /^缺调味/ }).click();
  await expect(cards.filter({ hasText: '地三鲜' })).toHaveCount(0);

  // the meat is bought, the rock sugar is still missing: the dish moves over, and its card says what it needs
  await tab(app, '库存');
  await add(app, '五花肉 1000克');
  await tab(app, '做菜');
  await app.getByRole('tab', { name: /^缺调味/ }).click();
  await expect(cards.filter({ hasText: '红烧肉' }).locator('.ing.missing')).toHaveText('冰糖');
});

test('plans a dish, buys what it lacks, cooks it from the plan', async ({ app }) => {
  await tab(app, '菜单');
  await day(app, 0).getByRole('button', { name: /加菜/ }).click();
  await sheet(app).getByPlaceholder('搜菜名或食材').fill('地三鲜');
  await sheet(app).locator('.item', { hasText: '地三鲜' }).getByRole('button').click();
  const meal = day(app, 0).locator('.meal', { hasText: '地三鲜' });
  await expect(meal).toContainText('缺：茄子');

  await app.getByRole('button', { name: /把缺的 \d+ 样加进购物清单/ }).click();
  await expect(meal).toContainText('等买回来');
  await tab(app, '购物');
  await toBuy(app, '茄子').getByRole('checkbox').click();
  await app.getByRole('button', { name: /^入库/ }).click();
  await tab(app, '菜单');
  await expect(meal).toContainText('能做');

  await meal.locator('.meal-main').click();
  await sheet(app).getByRole('button', { name: '做完了，扣库存' }).click();
  await sheet(app).getByRole('button', { name: '确认扣减' }).click();
  await expect(meal).toContainText('做过了');
  await undo(app);
  await expect(meal).not.toContainText('做过了');
});

test('takes a dish off the plan, and back', async ({ app }) => {
  await tab(app, '菜单');
  const meal = day(app, 0).locator('.meal', { hasText: '番茄炒蛋' });
  await meal.getByRole('button', { name: '从菜单移除' }).click();
  await expect(meal).toHaveCount(0);
  await undo(app);
  await expect(meal).toHaveCount(1);
});

test('one tap on the plan takes the food from the stock', async ({ app }) => {
  await tab(app, '库存');
  const before = await amountOf(app, '鸡蛋').innerText();
  await tab(app, '菜单');
  const meal = day(app, 0).locator('.meal', { hasText: '番茄炒蛋' });
  await meal.getByRole('button', { name: '扣食材' }).click();
  await expect(meal).toContainText('做过了');
  await expect(app.getByText(/已扣：.*鸡蛋/)).toBeVisible();
  await tab(app, '库存');
  await expect(amountOf(app, '鸡蛋')).not.toHaveText(before);
  await undo(app);
  await expect(amountOf(app, '鸡蛋')).toHaveText(before);
  await tab(app, '菜单');
  await expect(meal).toContainText('能做');
});

test('asks first when the plan is short of something', async ({ app }) => {
  await tab(app, '菜单');
  await day(app, 0).getByRole('button', { name: /加菜/ }).click();
  await sheet(app).getByPlaceholder('搜菜名或食材').fill('地三鲜');
  await sheet(app).locator('.item', { hasText: '地三鲜' }).getByRole('button').click();
  const meal = day(app, 0).locator('.meal', { hasText: '地三鲜' });
  await meal.getByRole('button', { name: '扣食材' }).click();
  await expect(meal).not.toContainText('做过了');
  await sheet(app).getByRole('button', { name: '确认扣减' }).click();
  await expect(meal).toContainText('做过了');
});

/** a real finger, so the browser decides between scrolling and dragging like on a phone */
async function finger(p: Page) {
  const cdp = await p.context().newCDPSession(p);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  return {
    async drag(from: { x: number; y: number }, to: { x: number; y: number }, hold: number) {
      await send('touchStart', from.x, from.y);
      await p.waitForTimeout(hold);
      for (let i = 1; i <= 8; i++) await send('touchMove', from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8);
    },
    up: () => send('touchEnd'),
  };
}
const middle = async (l: ReturnType<Page['locator']>) => {
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

test('drags a dish to another day with a finger', async ({ app }) => {
  await tab(app, '菜单');
  const dish = (i: number) => day(app, i).locator('.meal', { hasText: '番茄炒蛋' });
  await expect(dish(0)).toHaveCount(1);
  const f = await finger(app);

  // hold the dish itself
  await f.drag(await middle(dish(0).locator('.meal-name')), await middle(day(app, 2)), 500);
  await expect(day(app, 2)).toHaveClass(/drop/);
  await expect(app.locator('.plan-ghost')).toHaveCount(1);
  expect(await app.evaluate(() => scrollY)).toBe(0);
  await f.up();
  await expect(dish(2)).toHaveCount(1);
  await expect(dish(0)).toHaveCount(0);
  await expect(app.locator('.plan-ghost')).toHaveCount(0);
  await expect(app.locator('.sheet')).toHaveCount(0);
  await undo(app);
  await expect(dish(0)).toHaveCount(1);

  // or pull the grip, no holding
  await f.drag(await middle(dish(0).locator('.grip')), await middle(day(app, 1)), 0);
  await f.up();
  await expect(dish(1)).toHaveCount(1);
  await app.reload();
  await tab(app, '菜单');
  await expect(dish(1)).toHaveCount(1);
});

test('a quick swipe up over a dish still scrolls the menu', async ({ app }) => {
  await tab(app, '菜单');
  const name = day(app, 0).locator('.meal', { hasText: '番茄炒蛋' }).locator('.meal-name');
  const at = await middle(name);
  const f = await finger(app);
  await f.drag(at, { x: at.x, y: at.y - 200 }, 0);
  await expect.poll(() => app.evaluate(() => scrollY)).toBeGreaterThan(50);
  await expect(app.locator('.plan-ghost')).toHaveCount(0);
  await f.up();
  await expect(day(app, 0).locator('.meal', { hasText: '番茄炒蛋' })).toHaveCount(1);
});

test('drags with a mouse, and picks a day from a list', async ({ app }) => {
  await tab(app, '菜单');
  const dish = (i: number) => day(app, i).locator('.meal', { hasText: '番茄炒蛋' });
  const from = await middle(dish(0).locator('.meal-name'));
  const to = await middle(day(app, 1));
  await app.mouse.move(from.x, from.y);
  await app.mouse.down();
  await app.mouse.move(to.x, to.y, { steps: 6 });
  await app.keyboard.press('Escape');
  await app.mouse.up();
  await expect(dish(0)).toHaveCount(1);
  await expect(app.locator('.sheet')).toHaveCount(0);

  await dish(0).getByRole('button', { name: '把「番茄炒蛋」挪到别的日期' }).click();
  await sheet(app).getByRole('button', { name: /^明天/ }).click();
  await expect(dish(1)).toHaveCount(1);
});

test('dishes cooked before are listed by day', async ({ app }) => {
  await tab(app, '菜单');
  const open = app.getByRole('button', { name: /^做过的菜/ });
  await expect(open).toHaveCount(0);
  await day(app, 0).locator('.meal', { hasText: '番茄炒蛋' }).getByRole('button', { name: '扣食材' }).click();
  await expect(open).toContainText('最近：番茄炒蛋（今天）');

  // days later the menu has moved on, the history has not
  await app.clock.setFixedTime(Date.now() + 5 * 86_400_000);
  await app.reload();
  await tab(app, '菜单');
  await expect(app.locator('.meal', { hasText: '番茄炒蛋' })).toHaveCount(0);
  await open.click();
  const row = sheet(app).locator('.item', { hasText: '番茄炒蛋' });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('2 人份 · 我做的');
  await row.getByRole('button').click();
  await expect(sheet(app)).toContainText('番茄炒蛋');
  await expect(sheet(app)).toContainText('做法');
  await close(app);
  await close(app);
});

test('health mode shows what is in a dish', async ({ app }) => {
  await openDish(app, '番茄炒蛋');
  await expect(sheet(app)).not.toContainText('营养估算');
  await close(app);
  await tab(app, '家庭');
  await app.getByText('显示每道菜的营养').click();
  await app.getByRole('button', { name: '脂肪', exact: true }).click();

  await openDish(app, '番茄炒蛋');
  const box = sheet(app).getByRole('region', { name: '营养估算' });
  const row = (name: string) => box.getByRole('row', { name: new RegExp(`^${name} `) });
  await expect(box.getByRole('row')).toHaveCount(6);
  await expect(row('热量')).toContainText(/135 千卡\s*270 千卡/);
  await expect(row('脂肪')).toBeVisible();
  await expect(box).toContainText('没算进去：糖、食用油');
  // more people: the whole dish grows, a serving stays
  await sheet(app).getByRole('button', { name: '+' }).click();
  await expect(row('热量')).toContainText(/135 千卡\s*405 千卡/);
  await close(app);
  await expect(app.locator('.card.recipe').first()).toContainText('至少 135 千卡/人');

  await tab(app, '家庭');
  await app.getByText('显示每道菜的营养').click();
  await tab(app, '做菜');
  await expect(app.locator('.card.recipe').first()).not.toContainText('千卡');
});

test('a food tapped while another one is still closing opens, with its own data', async ({ app }) => {
  await tab(app, '库存');
  await stock(app, '番茄').locator('.item-main').click();
  await expect(sheet(app).getByLabel('名称')).toHaveValue('番茄');
  await app.evaluate(() => {
    document.querySelector<HTMLElement>('.sheet [aria-label="关闭"]')!.click();
    const egg = [...document.querySelectorAll('.item')].find((i) => i.querySelector('.item-name')?.textContent?.includes('鸡蛋'))!;
    egg.querySelector<HTMLElement>('.item-main')!.click();
  });
  await expect(sheet(app).getByLabel('名称')).toHaveValue('鸡蛋');
  await app.waitForTimeout(600); // longer than it takes the first one to slide away
  await expect(sheet(app).getByLabel('名称')).toHaveValue('鸡蛋');
});

test('any food can have several other names', async ({ app }) => {
  await tab(app, '库存');
  // something the app does not know
  await add(app, '神秘酱 2瓶');
  await stock(app, '神秘酱').locator('.item-main').click();
  await sheet(app).getByRole('textbox', { name: '别名' }).fill('秘酱、外婆酱');
  await sheet(app).getByRole('textbox', { name: '别名' }).press('Enter');
  await expect(sheet(app).getByRole('button', { name: '删除 秘酱' })).toBeVisible();
  await expect(sheet(app).getByRole('button', { name: '删除 外婆酱' })).toBeVisible();
  await close(app);
  await add(app, '外婆酱 3瓶');
  await expect(amountOf(app, '神秘酱')).toContainText('5');
  await expect(stock(app, '外婆酱')).toHaveCount(0);

  // something it does: a name typed and saved with the rest, and one that is taken
  await stock(app, '鸡蛋').locator('.item-main').click();
  await sheet(app).getByRole('textbox', { name: '别名' }).fill('番茄');
  await sheet(app).getByRole('button', { name: '保存' }).click();
  await expect(app.getByText('「番茄」已经是「番茄」的名字了')).toBeVisible();
  await sheet(app).getByRole('textbox', { name: '别名' }).fill('咯咯蛋');
  await sheet(app).getByRole('button', { name: '保存' }).click();
  await expect(app.locator('.sheet')).toHaveCount(0);
  await stock(app, '鸡蛋').locator('.item-main').click();
  await sheet(app).getByRole('button', { name: '删除 咯咯蛋' }).click();
  await expect(sheet(app).getByRole('button', { name: '删除 咯咯蛋' })).toHaveCount(0);
});

test('the family can set the nutrition of an ingredient', async ({ app }) => {
  await tab(app, '家庭');
  await app.getByText('显示每道菜的营养').click();
  await tab(app, '库存');
  await stock(app, '鸡蛋').locator('.item-main').click();
  await sheet(app).getByRole('button', { name: /^营养（每 100 克）/ }).click();
  await expect(sheet(app).getByLabel('热量')).toHaveAttribute('placeholder', '143');
  await sheet(app).getByLabel('热量').fill('9999');
  await sheet(app).getByRole('button', { name: '保存' }).click();
  await expect(app.getByText('热量要填 0 到 900 之间的数字')).toBeVisible();
  await sheet(app).getByLabel('热量').fill('200');
  await sheet(app).getByRole('button', { name: '保存' }).click();
  const open = sheet(app).getByRole('button', { name: /200 千卡 · 自己填的/ });
  await expect(open).toBeVisible();
  await close(app);

  const energy = () => sheet(app).getByRole('region', { name: '营养估算' }).getByRole('row', { name: /^热量 / });
  await openDish(app, '番茄炒蛋');
  await expect(energy()).toContainText('175 千卡'); // (3 eggs of 50 g × 2 + 300 g tomato × 0.18) / 2
  await close(app);

  await tab(app, '库存');
  await stock(app, '鸡蛋').locator('.item-main').click();
  await open.click();
  await sheet(app).getByRole('button', { name: '恢复默认' }).click();
  await expect(sheet(app).getByRole('button', { name: /143 千卡$/ })).toBeVisible();
});

test('guests change the portion of that day', async ({ app }) => {
  await tab(app, '菜单');
  await day(app, 0).getByRole('button', { name: /几个人吃/ }).click();
  const each = sheet(app).locator('.need').last();
  const before = parseInt((await each.innerText()).replace(/\D/g, ''));
  await sheet(app).getByRole('button', { name: '+' }).click();
  await expect(sheet(app)).toContainText('3 人');
  expect(parseInt((await each.innerText()).replace(/\D/g, ''))).toBeLessThan(before);
  await close(app);
  await expect(day(app, 0)).toContainText('3 人吃');
  await expect(day(app, 1)).toContainText('2 人吃');
});

test('cooks along: prep, steps, a timer that rings', async ({ page }) => {
  await page.clock.install();
  await page.goto('./');
  await openDish(page, '青椒肉丝');
  await sheet(page).getByRole('button', { name: '跟着做' }).last().click();
  const guide = page.locator('.cookmode');
  await guide.locator('.cm-prep button').first().click();
  await expect(guide).toContainText('已备好 1 /');
  await guide.getByRole('button', { name: '开始做' }).click();
  await expect(guide).toContainText('第 1 步，共 4 步');
  await guide.getByRole('button', { name: '计时 10分钟' }).click();
  await page.clock.runFor(60_000);
  await expect(guide.locator('.cm-timer strong')).toHaveText(/^(9:00|8:5\d)$/);
  await guide.getByRole('button', { name: '下一步' }).click();

  // closed by mistake: the timer keeps going and the dish reopens at the same step
  await guide.getByRole('button', { name: '关闭' }).click();
  await sheet(page).getByRole('button', { name: '继续第 2 步' }).last().click();
  await page.clock.runFor(9 * 60_000 + 1000);
  await expect(guide.locator('.cm-timer')).toContainText('时间到');
  await guide.getByRole('button', { name: '关掉计时' }).click({ force: true }); // it keeps pulsing
  await guide.getByRole('button', { name: '下一步' }).click();
  await guide.getByRole('button', { name: '下一步' }).click();
  await guide.getByRole('button', { name: '做完了，扣库存' }).click();
  await expect(sheet(page)).toContainText('扣减库存');
});

test('changes amounts, and deletes with undo', async ({ app }) => {
  await tab(app, '库存');
  await stock(app, '番茄').getByRole('button', { name: '+' }).click();
  await expect(amountOf(app, '番茄')).toHaveText('4个');
  await amountOf(app, '番茄').click();
  await stock(app, '番茄').getByRole('textbox').fill('7');
  await stock(app, '番茄').getByRole('textbox').press('Enter');
  await expect(amountOf(app, '番茄')).toHaveText('7个');

  await stock(app, '番茄').locator('.item-main').click();
  await sheet(app).getByRole('button', { name: '删除' }).click();
  await expect(stock(app, '番茄')).toHaveCount(0);
  await undo(app);
  await expect(amountOf(app, '番茄')).toHaveText('7个');
});

test('edits an item: amount, unit, date, note, nickname', async ({ app }) => {
  await tab(app, '库存');
  await stock(app, '土豆').locator('.item-main').click();
  const s = sheet(app);
  await s.getByLabel('数量').fill('2');
  await s.getByLabel('单位').selectOption({ label: '斤' });
  await s.getByRole('button', { name: '3天' }).click();
  await s.getByLabel('备注').fill('阳台');
  await s.getByLabel('我家叫它').fill('洋芋');
  await s.getByRole('button', { name: '保存' }).click();
  await expect(amountOf(app, '洋芋')).toHaveText('2斤');
  await expect(stock(app, '洋芋')).toContainText('阳台');
  await expect(stock(app, '洋芋')).toContainText('3天后到期');
  await expect(stock(app, '土豆')).toHaveCount(0);
});

test('puts part of the meat in the freezer', async ({ app }) => {
  await tab(app, '库存');
  await stock(app, '猪肉').locator('.item-main').click();
  await sheet(app).getByRole('textbox', { name: '分一部分放到别处' }).fill('100');
  await sheet(app).getByRole('button', { name: '放冷冻' }).click();
  await app.getByRole('tab', { name: /^冷冻/ }).click();
  await expect(amountOf(app, '猪肉')).toHaveText('100克');
  await app.getByRole('tab', { name: /^冷藏/ }).click();
  await expect(amountOf(app, '猪肉')).toHaveText('200克');
});

test('gives something unknown a category that stays', async ({ app }) => {
  await tab(app, '库存');
  await add(app, '神秘小吃 2包');
  await app.getByRole('tab', { name: '按分类' }).click();
  const section = (name: string) => app.locator('section').filter({ has: app.getByRole('heading', { name: new RegExp(`^${name}`) }) });
  await section('未分类').locator('.item-main', { hasText: '神秘小吃' }).click();
  await sheet(app).getByLabel('分类').selectOption({ label: '干货' });
  await sheet(app).getByRole('button', { name: '保存' }).click();
  await expect(section('干货')).toContainText('神秘小吃');
  await expect(section('未分类')).toHaveCount(0);
});

test('groups the stock by nutrition', async ({ app }) => {
  await tab(app, '库存');
  await app.getByRole('tab', { name: '按营养' }).click();
  const group = (name: string) => app.locator('section').filter({ has: app.getByRole('heading', { name: new RegExp(`^${name}`) }) });
  for (const [name, foods] of Object.entries({ 碳水: ['大米', '面条', '土豆'], 蛋白质: ['鸡蛋', '猪肉', '豆腐', '鸡翅'], 蔬果纤维: ['番茄', '西兰花'] }))
    for (const f of foods) await expect(group(name).locator('.item-name', { hasText: f })).toHaveCount(1);
});

test('a family recipe: add, edit, delete', async ({ app }) => {
  await app.getByRole('button', { name: '添加我的菜谱' }).click();
  await sheet(app).getByLabel('菜名').fill('奶奶的炖蛋');
  await sheet(app).getByLabel(/^食材/).fill('鸡蛋 2个\n盐 适量');
  await sheet(app).getByLabel(/^做法/).fill('打散\n蒸10分钟');
  await sheet(app).getByRole('button', { name: '保存菜谱' }).click();
  // it opens right away, and the stock is already checked against it
  await expect(sheet(app)).toContainText('奶奶的炖蛋');
  await expect(sheet(app).locator('.pill.ok')).toHaveText('能做');
  await expect(sheet(app).locator('.steps li')).toHaveText(['打散', '蒸10分钟']);

  await sheet(app).getByRole('button', { name: '编辑' }).click();
  await sheet(app).getByLabel('菜名').fill('外婆的炖蛋');
  await sheet(app).getByRole('button', { name: '保存菜谱' }).click();
  await expect(sheet(app)).toContainText('外婆的炖蛋');
  await expect(sheet(app).locator('.steps li')).toHaveCount(2);

  await sheet(app).getByRole('button', { name: '删除菜谱' }).click();
  await app.getByRole('alertdialog').getByRole('button', { name: '删除' }).click();
  await app.getByRole('tab', { name: /^全部/ }).click();
  await expect(app.locator('.card.recipe').first()).toBeVisible();
  await expect(app.locator('.card.recipe', { hasText: '外婆的炖蛋' })).toHaveCount(0);
});

test('hot pot takes what was ticked, and can be undone', async ({ app }) => {
  await app.getByRole('button', { name: /火锅/ }).click();
  await sheet(app).getByRole('checkbox', { name: /豆腐/ }).click();
  await sheet(app).getByRole('checkbox', { name: /鸡翅/ }).click();
  await sheet(app).getByRole('textbox', { name: '鸡翅' }).fill('4');
  await sheet(app).getByRole('button', { name: '吃完了，扣库存（2 样）' }).click();
  await tab(app, '库存');
  await expect(amountOf(app, '鸡翅')).toHaveText('6个');
  await expect(stock(app, '豆腐')).toHaveCount(0); // used up
  await undo(app);
  await expect(amountOf(app, '鸡翅')).toHaveText('10个');
  await expect(amountOf(app, '豆腐')).toHaveText('1盒');
});

test('dishes with food the family does not eat stay away', async ({ app }) => {
  const dish = app.locator('.card.recipe', { hasText: '番茄炒蛋' });
  await expect(dish).toHaveCount(1);
  await tab(app, '家庭');
  await app.getByRole('textbox', { name: '我家不吃的' }).fill('番茄');
  await app.getByRole('button', { name: '添加' }).click();
  await expect(app.getByRole('button', { name: '删除 番茄' })).toBeVisible();
  await tab(app, '做菜');
  await expect(app.locator('.card.recipe').first()).toBeVisible();
  await expect(dish).toHaveCount(0);
  await tab(app, '家庭');
  await app.getByRole('button', { name: '删除 番茄' }).click();
  await tab(app, '做菜');
  await expect(dish).toHaveCount(1);
});

test('hides a dish and brings it back', async ({ app }) => {
  await openDish(app, '地三鲜');
  await sheet(app).getByRole('button', { name: '不想看到这道菜' }).click(); // closes the sheet too
  await expect(app.locator('.card.recipe', { hasText: '地三鲜' })).toHaveCount(0);
  await tab(app, '家庭');
  await app.getByRole('button', { name: '恢复 地三鲜' }).click();
  await openDish(app, '地三鲜');
});

test('picks a dish for the undecided', async ({ app }) => {
  await app.getByRole('button', { name: /帮我挑一道/ }).click();
  const take = sheet(app).getByRole('button', { name: '就它了' });
  await expect(take).toBeEnabled({ timeout: 10_000 });
  const title = await sheet(app).locator('.dish-pick-title').innerText();
  await take.click();
  await expect(sheet(app).locator('.sheet-dish')).toContainText(title);
});

test.describe('a new version', () => {
  test.use({ serviceWorkers: 'block' });
  test('is offered once it is published', async ({ page }) => {
    await page.route('**/cooktell/', async (route) => {
      if (route.request().resourceType() === 'document') return route.continue();
      const res = await route.fetch();
      await route.fulfill({ response: res, body: (await res.text()).replace(/(assets\/index-)[^.]+/g, '$1NEWER') });
    });
    await page.goto('./');
    const bar = page.getByRole('button', { name: '有新版本，点一下更新' });
    await expect(bar).toBeVisible();
    await page.unroute('**/cooktell/');
    await Promise.all([page.waitForEvent('load'), bar.click()]);
    await expect(page.getByRole('heading', { name: '现在能做什么' })).toBeVisible();
    await expect(bar).toHaveCount(0);
  });

  test('says what it adds before anyone updates', async ({ page }) => {
    await page.route('**/cooktell/', async (route) => {
      if (route.request().resourceType() === 'document') return route.continue();
      const res = await route.fetch();
      await route.fulfill({ response: res, body: (await res.text()).replace(/(assets\/index-)[^.]+/g, '$1NEWER') });
    });
    await page.route('**/changelog.json', async (route) => {
      const res = await route.fetch();
      const log = await res.json(); // the real one, as it is published
      await route.fulfill({ json: [{ day: '2027-01-01', items: ['语音做菜', '共享菜谱', '周报'].map((x) => ({ zh: [x, ''], en: [x, ''] })) }, ...log] });
    });
    await page.goto('./');
    await expect(page.getByRole('button', { name: /有新版本，点一下更新\s*新增：语音做菜、共享菜谱等 3 项/ })).toBeVisible();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/n0.png` });
  });
});

test('new features wait on the family page until they are read', async ({ app }) => {
  const dot = app.locator('.tab-dot');
  await expect(dot).toHaveCount(0); // someone new has nothing to catch up on
  const seen = await app.evaluate(() => {
    const n = Number(localStorage.getItem('cooktell.news'));
    localStorage.setItem('cooktell.news', String(n - 2));
    return n;
  });
  expect(seen).toBeGreaterThan(2);
  await app.reload();
  await expect(dot).toBeVisible();
  await tab(app, '家庭');
  if (process.env.SHOTS) await app.screenshot({ path: `${process.env.SHOTS}/n1.png` });
  await app.getByRole('button', { name: /^更新日志 ?2 项新功能/ }).click();
  await expect(sheet(app).locator('.news-new')).toHaveCount(2);
  await expect(sheet(app)).toContainText('快速入库');
  if (process.env.SHOTS) await app.waitForTimeout(500).then(() => app.screenshot({ path: `${process.env.SHOTS}/n2.png` }));
  await app.keyboard.press('Escape');
  await expect(dot).toHaveCount(0);
  await app.getByRole('button', { name: '更新日志', exact: true }).click(); // always there to look back
  await expect(sheet(app).locator('.news-new')).toHaveCount(0);
});

test('seasonings are a category in the stock, not a place', async ({ app }) => {
  await tab(app, '库存');
  await expect(app.getByRole('tab', { name: /^调味料/ })).toHaveCount(0);
  await app.getByRole('tab', { name: '按分类' }).click();
  const group = app.locator('section').filter({ has: app.getByRole('heading', { name: /^调味料/ }) });
  await expect(group).toContainText('蚝油');
  await expect(group).not.toContainText('鸡蛋');
});

test('says which food has no recipe of our own yet, and writes one', async ({ app }) => {
  await app.getByRole('button', { name: /^还没写过菜谱的食材/ }).click();
  const broccoli = sheet(app).getByRole('button', { name: '西兰花' });
  await expect(sheet(app).getByRole('button', { name: '蚝油' })).toHaveCount(0);
  await broccoli.click();
  await expect(sheet(app).getByLabel(/^食材（/)).toHaveValue(/^西兰花/);
  await sheet(app).getByLabel('菜名').fill('白灼西兰花');
  await sheet(app).getByRole('button', { name: '保存菜谱' }).click();
  await expect(sheet(app)).toContainText('还没写过菜谱的食材');
  await expect(broccoli).toHaveCount(0);
});

test('health mode says what each day comes to', async ({ app }) => {
  await tab(app, '菜单');
  const today = app.locator('.agenda-day.today');
  await expect(today.locator('.day-intake')).toHaveCount(0);
  await tab(app, '家庭');
  await app.getByText('显示每道菜的营养').click();
  await tab(app, '菜单');
  await today.locator('.day-intake').click();
  const row = sheet(app).getByRole('row', { name: /^热量 / });
  await expect(row).toContainText(/\d+ 千卡\s*\d+ 千卡/);
  await expect(sheet(app).locator('.day-nav')).toContainText('今天');
  await expect(sheet(app).getByRole('button', { name: /番茄炒蛋/ })).toBeVisible();
  // a long day scrolls to its end
  await app.setViewportSize({ width: 320, height: 480 });
  await sheet(app).getByText(/^按生食材估算/).scrollIntoViewIfNeeded();
  await expect(sheet(app).getByText(/^按生食材估算/)).toBeInViewport({ ratio: 1 });
  await app.setViewportSize({ width: 390, height: 844 });
  // the days before are a tap away, and the arrows stay where they are
  const prev = sheet(app).getByRole('button', { name: '前一天' });
  await prev.click(); // waits until the sheet has stopped moving
  await expect(sheet(app).locator('.day-nav')).toContainText('昨天');
  await sheet(app).getByRole('button', { name: '后一天' }).click();
  await expect(sheet(app).locator('.day-nav')).toContainText('今天');
  const was = await prev.boundingBox();
  await prev.click();
  await expect(sheet(app).locator('.day-nav')).toContainText('昨天');
  expect(await prev.boundingBox()).toEqual(was);
  if (process.env.SHOTS) {
    await sheet(app).getByRole('button', { name: '后一天' }).click();
    await app.waitForTimeout(600);
    await app.screenshot({ path: `${process.env.SHOTS}/intake1.png` });
    await close(app);
    await app.waitForTimeout(600);
    await app.screenshot({ path: `${process.env.SHOTS}/intake2.png` });
  }
});

test('the menu by meal, and how much of a dish each one ate', async ({ app }) => {
  await tab(app, '家庭');
  await app.getByText('显示每道菜的营养').click();
  await tab(app, '菜单');
  const today = app.locator('.agenda-day.today');
  await expect(today.locator('.meal-head')).toHaveCount(0);
  await today.getByRole('button', { name: /加菜/ }).click();
  await sheet(app).getByRole('button', { name: '晚餐' }).click();
  await sheet(app).getByRole('button', { name: /土豆炖牛肉/ }).click();
  await expect(today.locator('.meal-head')).toHaveText(['晚餐']);
  await today.locator('.meal-main', { hasText: '番茄炒蛋' }).click();
  await sheet(app).getByRole('button', { name: '早餐' }).click();
  await close(app);
  await expect(today.locator('.meal-head')).toHaveText(['早餐', '晚餐']);

  await today.locator('.day-intake').click();
  const eggs = sheet(app).getByRole('group', { name: /「番茄炒蛋」/ });
  await expect(eggs).toContainText('50%');
  await eggs.getByRole('button', { name: '多一点' }).click();
  await eggs.getByRole('button', { name: '多一点' }).click();
  await expect(eggs).toContainText('70%');
  await sheet(app).getByRole('button', { name: '家人 2' }).click();
  await expect(eggs).toContainText('30%');
  await sheet(app).getByRole('button', { name: '加客人' }).click();
  await expect(sheet(app).getByRole('button', { name: '客人 1' })).toHaveAttribute('aria-pressed', 'true');
  await expect(eggs).toContainText('15%');
  if (process.env.SHOTS) {
    await app.waitForTimeout(600);
    await app.screenshot({ path: `${process.env.SHOTS}/share1.png` });
    await app.setViewportSize({ width: 320, height: 640 });
    await app.screenshot({ path: `${process.env.SHOTS}/share320.png` });
    await app.setViewportSize({ width: 390, height: 844 });
  }
  await sheet(app).getByRole('button', { name: '这天都改回平分' }).click();
  await expect(eggs).toContainText('33%');
  await app.getByRole('button', { name: '撤销' }).click();
  await expect(eggs).toContainText('15%');
  await close(app);
  await expect(today.locator('.day-intake')).toContainText('我至少');
  await expect(today.locator('.agenda-people')).toContainText('3 人吃');
  if (process.env.SHOTS) {
    await app.waitForTimeout(600);
    await app.screenshot({ path: `${process.env.SHOTS}/share2.png` });
  }
});
