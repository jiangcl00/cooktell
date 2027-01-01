import { add, amountOf, expect, sheet, stock, tab, test } from './helpers';

test('a dish that makes an ingredient goes into the freezer, as much as came out', async ({ app }) => {
  await tab(app, '库存');
  await add(app, '鸡腿 6个');
  await add(app, '玉米 3个');
  await tab(app, '做菜');
  await app.getByRole('button', { name: '添加我的菜谱' }).click();
  await sheet(app).getByLabel('菜名').fill('鸡腿玉米丸');
  await sheet(app).getByLabel(/^食材（/).fill('鸡腿 2个\n玉米 1个');
  await sheet(app).getByText('做出来的是食材，放进库存').click();
  const save = sheet(app).getByRole('button', { name: '保存菜谱' });
  await save.click(); // how much, only the cook knows
  await expect(app.getByText('数量没看懂')).toBeVisible();
  await sheet(app).getByLabel('一次做出多少').fill('24');
  await save.click();

  await expect(sheet(app)).toContainText('做好后放进库存：24个 · 冷冻');
  await sheet(app).getByRole('button', { name: '做完了，扣库存' }).click();
  const out = sheet(app).getByLabel('鸡腿玉米丸');
  await expect(out).toHaveValue('24');
  await out.fill('20');
  await sheet(app).getByRole('button', { name: '确认', exact: true }).click();
  await expect(app.getByText('已放进库存：鸡腿玉米丸 20个。')).toBeVisible();
  await expect(app.locator('.sheet')).toHaveCount(0);

  await tab(app, '库存');
  await expect(amountOf(app, '鸡腿玉米丸')).toContainText('20');
  await expect(amountOf(app, '玉米').first()).toContainText('2');

  // it is food like any other: another recipe can use it, and it does not ask for a recipe
  await tab(app, '做菜');
  await app.getByRole('button', { name: /^还没写过菜谱的食材/ }).click();
  await expect(sheet(app).getByRole('button', { name: '鸡腿玉米丸' })).toHaveCount(0);
  await sheet(app).getByRole('button', { name: '关闭' }).click();
  await app.getByRole('button', { name: /^火锅/ }).click();
  await expect(sheet(app).getByText('鸡腿玉米丸')).toBeVisible();
  await sheet(app).getByRole('button', { name: '关闭' }).click();
  await app.getByRole('button', { name: '添加我的菜谱' }).click();
  await sheet(app).getByLabel('菜名').fill('丸子汤');
  await sheet(app).getByLabel(/^食材（/).fill('鸡腿玉米丸 8个');
  await sheet(app).getByRole('button', { name: '保存菜谱' }).click();
  await expect(sheet(app)).toContainText('有 20个');
});

test('undo takes the new food out again', async ({ app }) => {
  await app.getByRole('button', { name: '添加我的菜谱' }).click();
  await sheet(app).getByLabel('菜名').fill('自制肉丸');
  await sheet(app).getByLabel(/^食材（/).fill('猪肉 50克');
  await sheet(app).getByText('做出来的是食材，放进库存').click();
  await sheet(app).getByLabel('一次做出多少').fill('10');
  await sheet(app).getByRole('button', { name: '保存菜谱' }).click();
  await sheet(app).getByRole('button', { name: '做完了，扣库存' }).click();
  await sheet(app).getByRole('button', { name: '确认', exact: true }).click();
  await app.getByRole('button', { name: '撤销' }).click();
  await tab(app, '库存');
  await expect(stock(app, '猪肉').first()).toBeVisible();
  await expect(stock(app, '自制肉丸')).toHaveCount(0);
});

test('what is made to be kept does not count as eaten that day', async ({ app }) => {
  await app.getByRole('button', { name: '添加我的菜谱' }).click();
  await sheet(app).getByLabel('菜名').fill('自制肉丸');
  await sheet(app).getByLabel(/^食材（/).fill('猪肉 3000克');
  await sheet(app).getByText('做出来的是食材，放进库存').click();
  await sheet(app).getByLabel('一次做出多少').fill('60');
  await sheet(app).getByRole('button', { name: '保存菜谱' }).click();
  await sheet(app).getByRole('button', { name: '今天', exact: true }).click();
  await sheet(app).getByRole('button', { name: '关闭' }).click();
  await tab(app, '菜单');
  await expect(app.locator('.agenda-day.today')).toContainText('自制肉丸');
  await expect(app.locator('.day-much')).toHaveCount(0);
  await app.locator('.agenda-day.today .agenda-people').click();
  await expect(sheet(app)).toContainText('做成食材存起来的不算');
});
