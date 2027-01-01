import { add, amountOf, expect, sheet, stock, tab, test, toBuy } from './helpers';

/** Things people who had never seen the app ran into. */

test('the back button closes what is open, one at a time, and stays in the app', async ({ app }) => {
  await tab(app, '库存');
  await stock(app, '鸡蛋').locator('.item-main').click();
  await expect(sheet(app)).toBeVisible();
  await app.goBack();
  await expect(app.locator('.sheet')).toHaveCount(0);
  await expect(amountOf(app, '鸡蛋')).toBeVisible();

  // closed with the button, the entry in the history goes too
  const before = await app.evaluate(() => history.state);
  await stock(app, '鸡蛋').locator('.item-main').click();
  expect(await app.evaluate(() => history.state?.layer)).toBe(true);
  await sheet(app).getByRole('button', { name: '关闭' }).click();
  await expect(app.locator('.sheet')).toHaveCount(0);
  await expect.poll(() => app.evaluate(() => history.state)).toEqual(before);
  await expect(app).toHaveURL(/#\/inventory$/);

  // a sheet over a sheet, and words that were not saved
  await tab(app, '做菜');
  await app.getByRole('button', { name: '添加我的菜谱' }).first().click();
  await sheet(app).getByLabel('菜名').fill('按返回键会怎样');
  await app.goBack();
  await expect(app.getByRole('alertdialog')).toContainText('还没保存');
  await app.goBack();
  await expect(app.getByRole('alertdialog')).toHaveCount(0);
  await expect(sheet(app).getByLabel('菜名')).toHaveValue('按返回键会怎样');
  await app.goBack();
  await app.getByRole('alertdialog').getByRole('button', { name: '放弃' }).click();
  await expect(app.locator('.sheet')).toHaveCount(0);
  await expect(app.getByRole('heading', { name: '现在能做什么' })).toBeVisible();
});

test('an amount that is no number is not saved as nothing', async ({ app }) => {
  await tab(app, '库存');
  const before = await amountOf(app, '鸡蛋').innerText();
  const edit = async (qty: string) => {
    if (!(await app.locator('.sheet').count())) await stock(app, '鸡蛋').locator('.item-main').click();
    await sheet(app).getByLabel('数量').first().fill(qty);
    await sheet(app).getByRole('button', { name: '保存' }).click();
  };
  for (const wrong of ['', 'abc', '-3']) {
    await edit(wrong);
    await expect(app.getByText('数量没看懂')).toBeVisible();
    await expect(sheet(app)).toBeVisible();
  }
  await edit('2个半');
  await expect(app.locator('.sheet')).toHaveCount(0);
  await expect(amountOf(app, '鸡蛋')).toHaveText('2.5个');
  expect(before).not.toBe('2.5个');
});

test('a recipe pasted whole is sorted into ingredients and steps', async ({ app }) => {
  await app.getByRole('button', { name: /添加我的菜谱|写菜谱|我的菜谱/ }).first().click();
  const box = sheet(app).getByRole('textbox', { name: /食材/ });
  await box.fill('香煎鸡胸肉（3人份）\n食材：\n鸡胸肉 400克\n西兰花 1个\n盐 适量\n做法：\n1. 鸡胸肉横切成两片\n2. 煎熟装盘');
  await expect(box).toHaveValue('鸡胸肉 400克\n西兰花 1个\n盐 适量');
  await expect(sheet(app).getByRole('textbox', { name: /做法|步骤/ })).toHaveValue('鸡胸肉横切成两片\n煎熟装盘');
  await expect(sheet(app).getByLabel('菜名')).toHaveValue('香煎鸡胸肉');
  await expect(sheet(app).getByLabel(/人份/)).toHaveValue('3');
});

test('bought without an amount: one more of what is there', async ({ app }) => {
  await tab(app, '库存');
  await add(app, '酸奶 2瓶');
  await tab(app, '购物');
  await add(app, '酸奶');
  await toBuy(app, '酸奶').getByRole('checkbox').click();
  await app.getByRole('button', { name: /入库/ }).click();
  await expect(toBuy(app, '酸奶')).toHaveCount(0);
  await tab(app, '库存');
  await expect(amountOf(app, '酸奶')).toHaveText('3瓶');
});

test('new eggs get a row and a date of their own, and the old ones are used first', async ({ app }) => {
  await tab(app, '库存');
  await add(app, '鸡蛋 6个'); // the demo family has 8, good for 18 days
  await expect(app.getByText('「鸡蛋」和原来那批到期日不同，已分开记')).toBeVisible();
  await expect(amountOf(app, '鸡蛋')).toHaveText(['8个', '6个']); // the first to go off comes first
  await add(app, '鸡蛋 2个'); // the same day: the same batch
  await expect(amountOf(app, '鸡蛋')).toHaveText(['8个', '8个']);
  await tab(app, '菜单');
  await app.locator('.meal', { hasText: '番茄炒蛋' }).first().getByRole('button', { name: '扣食材' }).click();
  await tab(app, '库存');
  await expect(amountOf(app, '鸡蛋').first()).not.toHaveText('8个');
  await expect(amountOf(app, '鸡蛋').last()).toHaveText('8个');
});

test('the second tap of a double tap does not hit what has just appeared', async ({ app }) => {
  await app.evaluate(() => {
    const at = (text: string, next?: () => void) => {
      const b = document.createElement('button');
      b.textContent = text;
      b.style.cssText = 'position:fixed;left:100px;top:300px;width:120px;height:50px;z-index:9999';
      b.onclick = () => {
        document.body.dataset.hit = `${document.body.dataset.hit ?? ''}${text}`;
        if (next) {
          b.remove();
          next();
        }
      };
      document.body.append(b);
    };
    at('A', () => at('B'));
  });
  await app.mouse.dblclick(150, 320);
  expect(await app.evaluate(() => document.body.dataset.hit)).toBe('A');
  await app.waitForTimeout(400);
  await app.mouse.dblclick(150, 320); // the same button twice is meant
  expect(await app.evaluate(() => document.body.dataset.hit)).toBe('ABB');
});
