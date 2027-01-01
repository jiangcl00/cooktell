import { amountOf, expect, tab, test, type Page } from './helpers';

test('opens every page', async ({ app }) => {
  for (const [name, heading] of [['菜单', '菜单'], ['库存', '库存'], ['购物', '购物清单'], ['家庭', '家庭'], ['做菜', '现在能做什么']]) {
    await tab(app, name);
    await expect(app.getByRole('heading', { name: heading }).first()).toBeVisible();
  }
});

test('adds things to the stock and keeps them', async ({ app }) => {
  await tab(app, '库存');
  const box = app.locator('.add-bar input, form input').first();
  await box.fill('苹果 3个、牛腩 2磅');
  await box.press('Enter');
  await expect(amountOf(app, '苹果')).toHaveText('3个');
  await expect(amountOf(app, '牛腩')).toHaveText('2磅');
  await app.reload();
  await expect(amountOf(app, '苹果')).toHaveText('3个');
});

test('cooking takes from the stock, and can be undone', async ({ app }) => {
  await tab(app, '库存');
  await expect(amountOf(app, '鸡蛋')).toHaveText('8个');
  await tab(app, '做菜');
  await app.getByRole('heading', { name: '番茄炒蛋' }).click();
  await app.getByRole('button', { name: '做完了，扣库存' }).click();
  await app.locator('.sheet').last().getByRole('button', { name: /扣/ }).last().click();
  const undo = app.getByRole('button', { name: '撤销' });
  await expect(undo).toBeVisible();
  await tab(app, '库存');
  await expect(amountOf(app, '鸡蛋')).not.toHaveText('8个');
  await undo.click();
  await expect(amountOf(app, '鸡蛋')).toHaveText('8个');
});

test('what is bought goes into the stock', async ({ app }) => {
  await tab(app, '购物');
  const box = app.locator('.add-bar input, form input').first();
  await box.fill('苹果 4个');
  await box.press('Enter');
  await app.getByRole('checkbox', { name: '苹果' }).click();
  await app.getByRole('button', { name: /^入库/ }).click();
  await expect(app.getByRole('checkbox', { name: '苹果' })).toHaveCount(0);
  await tab(app, '库存');
  await expect(amountOf(app, '苹果')).toHaveText('4个');
});

test('another open tab sees the change at once', async ({ app, context }) => {
  const other = await context.newPage();
  await other.goto('./#/inventory');
  await tab(app, '库存');
  const box = app.locator('.add-bar input, form input').first();
  await box.fill('苹果 3个');
  await box.press('Enter');
  await expect(amountOf(other, '苹果')).toHaveText('3个');
});

test('speaks English', async ({ app }) => {
  await tab(app, '家庭');
  await app.getByText('English', { exact: true }).click();
  await expect(app.getByRole('navigation').getByRole('button', { name: 'Pantry' })).toBeVisible();
  await tab(app, 'Cook');
  await expect(app.getByRole('heading', { name: 'What can I cook?' })).toBeVisible();
});

const RECEIPT = `COSTCO WHOLESALE
MEMBER 100000000000
E 1068083 KS ORG EGGS 24CT 7.99 E
0000378216 / 1068083 2.00-
2 @ 8.99
E 10509 STRAWBERRIES 17.98 E
512515 PAPER TOWEL 19.99 A
SUBTOTAL 43.96`;

/** the rows to check before they go into the stock, as "name amount unit" */
const rows = (p: Page) =>
  p.locator('.many-rows li').evaluateAll((all) =>
    all.map((li) => {
      const unit = li.querySelectorAll('select')[1] as HTMLSelectElement;
      return `${li.querySelector('input')!.value} ${li.querySelector<HTMLInputElement>('.many-qty')!.value} ${unit.selectedOptions[0].textContent}`;
    }),
  );

test('reads the text of a receipt', async ({ app }) => {
  await tab(app, '库存');
  await app.getByRole('button', { name: /一次加很多/ }).click();
  await app.locator('.sheet textarea').fill(RECEIPT);
  await app.getByRole('button', { name: /核对/ }).click();
  expect(await rows(app)).toEqual(['鸡蛋 24 个', '草莓 2 盒']);
  await app.getByRole('button', { name: /放进库存/ }).click();
  await expect(amountOf(app, '草莓')).toHaveText('2盒');
  await expect(amountOf(app, '鸡蛋')).toHaveText(['8个', '24个']); // the new ones keep longer: a batch of their own
});

test('reads a photo of a receipt, without sending it anywhere', async ({ app }) => {
  test.setTimeout(120_000);
  const elsewhere: string[] = [];
  app.context().on('request', (r) => {
    if (r.method() !== 'GET' || !/^(blob:|data:|http:\/\/localhost:4199\/)/.test(r.url())) elsewhere.push(`${r.method()} ${r.url()}`);
  });
  await tab(app, '库存');
  await app.getByRole('button', { name: /一次加很多/ }).click();
  await app.locator('.sheet input[type=file]').setInputFiles('e2e/costco.jpg');
  await expect(app.locator('.many-rows li').first()).toBeVisible({ timeout: 100_000 });
  // letters may be misread now and then; the things and amounts that matter have to be right
  const found = await rows(app);
  for (const r of ['鸡蛋 24 个', '草莓 2 盒', '鸡胸肉 1 包', '三文鱼 1 包', '洋葱 10 磅', '牛奶 1 瓶']) expect(found).toContain(r);
  expect(found).toHaveLength(8);
  expect(elsewhere).toEqual([]);
});

test('opens without a connection', async ({ app, context }) => {
  await app.evaluate(() => navigator.serviceWorker.ready);
  // after the very first visit, without opening it a second time
  await expect.poll(() => app.evaluate(async () => (await (await caches.open('cooktell-shell-v1')).keys()).filter((r) => /index-.*\.(js|css)$/.test(r.url)).length)).toBeGreaterThanOrEqual(2);
  await context.setOffline(true);
  await app.reload();
  await tab(app, '库存');
  await expect(amountOf(app, '鸡蛋')).toHaveText('8个');
  await context.setOffline(false);
});

test('the welcome can be seen again, and skipped', async ({ app }) => {
  await tab(app, '家庭');
  await app.getByRole('button', { name: '重看新手引导' }).click();
  const egg = app.locator('.food-pick').filter({ hasText: '鸡蛋' });
  await expect(egg).toContainText('已有');
  await app.getByRole('button', { name: '下一步' }).click();
  await app.waitForTimeout(300); // at a person's pace: a second tap right after the first is taken for a double tap
  await app.getByRole('button', { name: '都吃，下一步' }).click();
  await app.waitForTimeout(300);
  await app.getByRole('button', { name: '先不选，开始用' }).click(); // nobody to invite in the demo
  await expect(app.getByRole('heading', { name: '现在能做什么' })).toBeVisible();

  // then each page shows what matters on it, the first time it is opened
  const tips = async (...titles: string[]) => {
    for (const title of titles) {
      const tip = app.getByRole('dialog', { name: title });
      await expect(tip).toBeVisible();
      // what it is about is on the screen, and the explanation does not cover it
      await expect
        .poll(() =>
          app.evaluate(() => {
            const [ring, card] = ['.tour-ring', '.tour-card'].map((q) => document.querySelector(q)!.getBoundingClientRect());
            return ring.top >= -8 && ring.bottom <= innerHeight + 8 && card.top >= 0 && card.bottom <= innerHeight && (card.top >= ring.bottom || card.bottom <= ring.top);
          }),
        )
        .toBe(true);
      await tip.getByRole('button', { name: /^(下一个|知道了)$/ }).click();
    }
    await expect(app.locator('.tour')).toHaveCount(0);
  };
  await tips('能做的菜，都在这里', '点开一道菜看看', '五个页面，在这里切换');
  await tab(app, '菜单');
  await tips('做好了，点「扣食材」', '哪天吃什么，先排上');
  await tab(app, '库存');
  await tips('买了东西，写在这里', '用掉一点，点一下 −');
  await tab(app, '做菜'); // seen already
  await app.waitForTimeout(900);
  await expect(app.locator('.tour')).toHaveCount(0);
  await tab(app, '购物');
  await app.getByRole('button', { name: '不用提示了' }).click();
  await tab(app, '家庭');
  await app.waitForTimeout(900);
  await expect(app.locator('.tour')).toHaveCount(0);

  await app.getByRole('button', { name: '重看新手引导' }).click();
  await app.getByRole('button', { name: '跳过引导' }).click();
  await expect(app.locator('.tabbar')).toBeVisible();
  await app.waitForTimeout(900);
  await expect(app.locator('.tour')).toHaveCount(0);
});

test('the video is fetched only when someone wants to see it', async ({ app }) => {
  const asked: string[] = [];
  app.on('request', (r) => r.url().includes('.mp4') && asked.push(r.url()));
  await tab(app, '家庭');
  await app.getByRole('button', { name: '看演示视频' }).scrollIntoViewIfNeeded();
  await app.waitForTimeout(500);
  expect(asked).toEqual([]);
  await app.getByRole('button', { name: '看演示视频' }).click();
  const video = app.locator('video');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0.3); // it plays
  expect(await video.evaluate((v: HTMLVideoElement) => Math.round(v.duration))).toBeGreaterThan(60);
  // jumping ahead works as well
  await video.evaluate((v: HTMLVideoElement) => void (v.currentTime = 50));
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(50.2);
  expect(await app.evaluate(async () => (await (await caches.open('cooktell-shell-v1')).keys()).filter((r) => r.url.includes('.mp4')).length)).toBe(0);
});
