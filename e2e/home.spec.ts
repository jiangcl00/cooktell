import { add, expect, sheet, tab, test, toBuy, type Page } from './helpers';

const card = (p: Page, name: string) => p.locator('.home-card').filter({ has: p.locator('.home-name', { hasText: name }) });
const turnOn = async (p: Page) => {
  await tab(p, '家庭');
  await p.getByText('日用品单独记').click();
  await expect(p.getByRole('checkbox', { name: /^日用品单独记/ })).toBeChecked();
};
const open = async (p: Page) => {
  await tab(p, '库存');
  await p.getByRole('tab', { name: /^日用品/ }).click();
};

test('household goods have no page until the family asks for one', async ({ app }) => {
  await tab(app, '库存');
  await add(app, '纸巾 2包');
  await expect(app.getByRole('tab', { name: /^日用品/ })).toHaveCount(0);
  await tab(app, '购物');
  await expect(app.getByRole('button', { name: /^日用品还有多少/ })).toHaveCount(0);
  await turnOn(app);
  await open(app);
  await expect(card(app, '纸巾')).toContainText('2包'); // what was there already
  await app.getByRole('tab', { name: /^常温/ }).click();
  await expect(app.locator('.item-name', { hasText: '纸巾' })).toHaveCount(0);
});

test('a glance at what is left, and a word before buying it again', async ({ app }) => {
  await turnOn(app);
  await open(app);
  await app.getByRole('button', { name: '洗洁精', exact: true }).click(); // one of the usual ones
  await expect(card(app, '洗洁精')).toContainText('最后一瓶');
  await add(app, '维达纸巾 3包、小夜灯 2个');
  await expect(card(app, '小夜灯')).toContainText('2个'); // not known, but written on this page
  await expect(card(app, '维达纸巾')).toContainText('3包');

  await card(app, '洗洁精').getByRole('button', { name: '-', exact: true }).click();
  await expect(card(app, '洗洁精')).toContainText('没了');
  await card(app, '洗洁精').getByRole('button', { name: '加进清单 洗洁精' }).click();
  await expect(card(app, '洗洁精')).toContainText('已在清单上');

  await tab(app, '购物');
  await expect(toBuy(app, '洗洁精')).not.toContainText('家里还有');
  await add(app, '纸巾');
  await expect(app.getByText('家里还有：维达纸巾 3包')).toBeVisible();
  await expect(toBuy(app, '纸巾')).toContainText('家里还有 维达纸巾 3包');

  await app.getByRole('button', { name: /^日用品还有多少/ }).click();
  await expect(sheet(app).locator('.home-card')).toHaveCount(3);
  await expect(sheet(app).locator('.home-card').first()).toContainText('洗洁精'); // what needs buying comes first
  await sheet(app).locator('.home-main').first().click();
  await expect(sheet(app)).toContainText('分类');
  await expect(sheet(app)).not.toContainText('存放');
  await expect(sheet(app).getByText('冷冻', { exact: true })).toHaveCount(0);
});

test('food written on the household page is still food', async ({ app }) => {
  await turnOn(app);
  await open(app);
  await add(app, '芒果 2个');
  await expect(app.getByRole('tab', { name: /^全部/ })).toHaveAttribute('aria-selected', 'true');
  await expect(app.locator('.item', { hasText: '芒果' })).toBeVisible();
});

test('after shopping: paper has a shelf and is not asked where it goes', async ({ app }) => {
  await turnOn(app);
  await open(app);
  await app.getByRole('button', { name: /^快速入库/ }).click();
  await sheet(app).getByRole('button', { name: '卫生纸', exact: true }).click();
  await sheet(app).getByRole('button', { name: '放进库存（1 样）' }).click();
  await expect(card(app, '卫生纸')).toContainText('12卷');
  await app.getByRole('button', { name: /^快速入库/ }).click();
  await sheet(app).getByRole('button', { name: '牙膏', exact: true }).click();
  await sheet(app).getByRole('button', { name: /^蔬菜/ }).click();
  await sheet(app).getByRole('button', { name: '菠菜', exact: true }).click();
  await sheet(app).getByRole('button', { name: /^下一步：放哪里/ }).click();
  await expect(sheet(app).locator('.place-row')).toHaveCount(1);
  await sheet(app).getByRole('button', { name: '放进库存（2 样）' }).click();
  await app.getByRole('tab', { name: /^日用品/ }).click();
  await expect(card(app, '牙膏')).toBeVisible();
});
