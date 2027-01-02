import { add, amountOf, expect, sheet, stock, tab, test } from './helpers';

test('today’s menu says what it lacks, and what to thaw', async ({ app }) => {
  await tab(app, '库存');
  await add(app, '冷冻牛腩 1000克');
  await tab(app, '菜单');
  const today = app.locator('.agenda-day.today');
  const tip = today.locator('.balance');
  const meals = today.locator('.meal');
  // tomato and egg: vegetables and protein are there
  await expect(tip).toContainText('今天的菜单还缺主食');
  await expect(tip).not.toContainText('蛋白质');
  await tip.locator('.chip.idea').first().click();
  await expect(meals).toHaveCount(2);
  await expect(tip).toHaveCount(0);
  await app.getByRole('button', { name: '撤销' }).click();
  await expect(meals).toHaveCount(1);
  await today.getByRole('button', { name: /加菜/ }).click();
  await sheet(app).getByRole('button', { name: '荤菜' }).click();
  await expect(sheet(app).getByRole('button', { name: /蒜蓉炒青菜/ })).toHaveCount(0);
  await sheet(app).getByRole('button', { name: /土豆炖牛肉/ }).click();
  await expect(app.locator('.banner.thaw')).toContainText(/解冻.*牛腩/);
  // potatoes and beef: nothing lacking any more
  await expect(tip).toHaveCount(0);
});

test('a dish that is not there yet is written while planning, and lands on that day', async ({ app }) => {
  await tab(app, '菜单');
  const today = app.locator('.agenda-day.today');
  const meals = today.locator('.meal');
  await expect(meals).toHaveCount(1);
  await today.getByRole('button', { name: /加菜/ }).click();
  const search = sheet(app).getByPlaceholder('搜菜名或食材');
  // a dish that exists is not offered as a new one
  await search.fill('番茄炒蛋');
  await expect(sheet(app).getByRole('button', { name: /新建菜谱/ })).toHaveCount(0);
  await search.fill('外婆的炖菜');
  await sheet(app).getByRole('button', { name: '新建菜谱「外婆的炖菜」' }).click();
  await expect(sheet(app).getByLabel('菜名')).toHaveValue('外婆的炖菜');
  // closing the editor goes back to choosing
  await sheet(app).getByRole('button', { name: '关闭' }).click();
  await expect(search).toHaveValue('外婆的炖菜');
  await sheet(app).getByRole('button', { name: '新建菜谱「外婆的炖菜」' }).click();
  await sheet(app).getByRole('button', { name: '保存并加到今天的菜单' }).click();
  await expect(app.locator('.sheet')).toHaveCount(0);
  await expect(meals).toHaveCount(2);
  await expect(meals.filter({ hasText: '外婆的炖菜' })).toHaveCount(1);
  // and it is a recipe like any other
  await today.getByRole('button', { name: /加菜/ }).click();
  await sheet(app).getByPlaceholder('搜菜名或食材').fill('外婆的炖菜');
  await expect(sheet(app).locator('.item-name', { hasText: '外婆的炖菜' })).toHaveCount(1);
});

test('a dish of our own can be moved between staple, meat and vegetables', async ({ app }) => {
  await app.getByRole('button', { name: '添加我的菜谱' }).click();
  await sheet(app).getByLabel('菜名').fill('鸡腿玉米丸');
  await sheet(app).getByLabel(/^食材（/).fill('鸡腿 2个\n玉米 1个');
  const course = sheet(app).getByRole('group', { name: '主食、荤菜还是素菜' });
  await expect(course.getByRole('button', { name: '荤菜' })).toHaveAttribute('aria-pressed', 'true');
  await course.getByRole('button', { name: '主食' }).click();
  await sheet(app).getByRole('button', { name: '保存菜谱' }).click();
  await sheet(app).getByRole('button', { name: '关闭' }).click();
  await app.getByRole('tab', { name: /^全部/ }).click();
  await app.getByRole('main').getByRole('button', { name: '主食', exact: true }).click();
  await expect(app.locator('.card.recipe').filter({ hasText: '鸡腿玉米丸' })).toBeVisible();
  await expect(app.locator('.card.recipe').filter({ hasText: '番茄炒蛋' })).toHaveCount(0);
});

test('a dish says whether it is a staple, meat or vegetables, on its card and when opened', async ({ app }) => {
  await app.getByRole('tab', { name: /^全部/ }).click();
  await app.getByPlaceholder('搜菜名或食材').fill('水煮饺子');
  const card = app.locator('.card.recipe').first();
  await expect(card.locator('.tag').first()).toHaveText('主食');
  await card.click();
  await expect(sheet(app).locator('.meta')).toContainText('主食');
  await expect(sheet(app).locator('.line', { hasText: '饺子' }).first()).toContainText('10个');
});

test('hot pot goes on the menu, and what went in is ticked when it is eaten', async ({ app }) => {
  await tab(app, '菜单');
  const today = app.locator('.agenda-day.today');
  await today.getByRole('button', { name: /加菜/ }).click();
  await sheet(app).getByPlaceholder('搜菜名或食材').fill('火锅');
  await expect(sheet(app).getByRole('button', { name: /新建菜谱「/ })).toHaveCount(0);
  await sheet(app).getByRole('button', { name: '火锅', exact: true }).click();
  const meal = today.locator('.meal', { hasText: '火锅' });
  await expect(meal).toContainText('食材做时再选');
  await expect(today.locator('.balance')).toHaveCount(0);
  await meal.getByRole('button', { name: '扣食材' }).click();
  await sheet(app).getByRole('checkbox', { name: /鸡翅/ }).click();
  await sheet(app).getByRole('textbox', { name: '鸡翅' }).fill('4');
  // closed by mistake: still ticked
  await sheet(app).getByRole('button', { name: '关闭' }).click();
  await expect(app.locator('.sheet')).toHaveCount(0);
  await meal.getByRole('button', { name: '扣食材' }).click();
  await expect(sheet(app).getByRole('textbox', { name: '鸡翅' })).toHaveValue('4');
  await sheet(app).getByRole('button', { name: '吃完了，扣库存（1 样）' }).click();
  await expect(app.locator('.sheet')).toHaveCount(0);
  await expect(today.locator('.meal.done', { hasText: '火锅' })).toHaveCount(1);
  // undone, it is due again and the food is back
  await app.getByRole('button', { name: '撤销' }).click();
  await expect(today.locator('.meal.done')).toHaveCount(0);
  await expect(meal).toHaveCount(1);
  await tab(app, '库存');
  await expect(amountOf(app, '鸡翅')).toHaveText('10个');
});

test('what went into the hot pot is corrected afterwards', async ({ app }) => {
  await tab(app, '菜单');
  const today = app.locator('.agenda-day.today');
  await today.getByRole('button', { name: /加菜/ }).click();
  await sheet(app).getByRole('button', { name: '火锅', exact: true }).click();
  await today.locator('.meal', { hasText: '火锅' }).getByRole('button', { name: '扣食材' }).click();
  await sheet(app).getByRole('checkbox', { name: /鸡翅/ }).click();
  await sheet(app).getByRole('textbox', { name: '鸡翅' }).fill('4');
  await sheet(app).getByRole('button', { name: '吃完了，扣库存（1 样）' }).click();
  await expect(app.locator('.sheet')).toHaveCount(0);
  const eaten = today.locator('.meal.done', { hasText: '火锅' });
  await eaten.getByRole('button', { name: /看放了什么/ }).click();
  await expect(sheet(app).getByRole('textbox', { name: '鸡翅' })).toHaveValue('4');
  await sheet(app).getByRole('textbox', { name: '鸡翅' }).fill('3');
  await sheet(app).getByRole('checkbox', { name: /豆腐/ }).click(); // forgotten, and now it is all gone
  await sheet(app).getByRole('button', { name: '改好了' }).click();
  await expect(app.locator('.sheet')).toHaveCount(0);
  // there are both of them now, also in the history
  await app.getByRole('button', { name: /做过的菜/ }).click();
  await sheet(app).getByRole('button', { name: /火锅/ }).click();
  await expect(sheet(app).getByRole('textbox', { name: '鸡翅' })).toHaveValue('3');
  await expect(sheet(app).getByRole('textbox', { name: '豆腐' })).toHaveValue('1');
  await app.goBack();
  await expect(app.locator('.sheet')).toHaveCount(1);
  await app.goBack();
  await expect(app.locator('.sheet')).toHaveCount(0);
  await tab(app, '库存');
  await expect(amountOf(app, '鸡翅')).toHaveText('7个');
  await expect(stock(app, '豆腐')).toHaveCount(0);
});

test('expired food counts, and is said to be expired before it is used', async ({ app }) => {
  await tab(app, '库存');
  await add(app, '牛腩 1000克 昨天过期');
  await tab(app, '菜单');
  const today = app.locator('.agenda-day.today');
  await today.getByRole('button', { name: /加菜/ }).click();
  await sheet(app).getByRole('button', { name: /土豆炖牛肉/ }).click();
  const meal = today.locator('.meal', { hasText: '土豆炖牛肉' });
  await meal.locator('.meal-main').click();
  await expect(sheet(app).locator('.line', { hasText: '牛' }).first()).toContainText('已过期');
  await sheet(app).getByRole('button', { name: '关闭' }).click();
  await expect(app.locator('.sheet')).toHaveCount(0);
  // not taken in one tap: the cook is asked first
  await meal.getByRole('button', { name: '扣食材' }).click();
  await expect(sheet(app).locator('.deduct .line', { hasText: '牛腩' })).toContainText('已过期');
});
