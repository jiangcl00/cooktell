import { add, amountOf, expect, sheet, stock, tab, test } from './helpers';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

test('a list said in one go becomes separate foods', async ({ app }) => {
  await tab(app, '库存');
  await add(app, '冬瓜一个三文鱼五百克酸奶两盒');
  await expect(amountOf(app, '冬瓜')).toContainText('1');
  await expect(amountOf(app, '三文鱼')).toContainText('500');
  await expect(amountOf(app, '酸奶')).toContainText('2');
  await app.getByRole('button', { name: /^一次加很多/ }).click();
  await expect(sheet(app)).toContainText('点键盘上的话筒');
  await sheet(app).getByRole('textbox').fill('六个皮蛋三根茄子');
  await sheet(app).getByRole('button', { name: '下一步：核对' }).click();
  await expect(sheet(app).locator('.many-rows li')).toHaveCount(2);
});

test('the welcome points at the microphone and says what it understood', async ({ app }) => {
  await tab(app, '家庭');
  await app.getByRole('button', { name: '重看新手引导' }).click();
  await app.getByRole('button', { name: '不想一个个点？说出来更快' }).click();
  const box = app.locator('.addbar input');
  await expect(box).toBeFocused();
  await box.fill('冬瓜一个三文鱼五百克');
  await box.press('Enter');
  await expect(app.getByText('记下了：冬瓜、三文鱼')).toBeVisible();
  await expect(app.locator('.welcome-typed li')).toHaveCount(2);
});

test('"we do have it" on a missing food puts it in stock, and can be undone', async ({ app }) => {
  await app.getByRole('tab', { name: /^全部/ }).click();
  await app.getByPlaceholder('搜菜名或食材').fill('土豆炖牛肉');
  await app.locator('.card.recipe').first().click();
  const line = sheet(app).locator('.line', { hasText: '牛腩' });
  const have = line.getByRole('button', { name: '其实家里有牛腩，记进库存' });
  await expect(have).toBeVisible();
  await have.click();
  await expect(line).toHaveClass(/ok/);
  await expect(app.getByText(/牛腩 .* 已进库存/)).toBeVisible();
  await app.getByRole('button', { name: '撤销' }).click();
  await expect(have).toBeVisible();
  await have.click();
  await expect(line).toHaveClass(/ok/);
  await app.keyboard.press('Escape');
  await tab(app, '库存');
  await expect(stock(app, '牛腩')).toBeVisible();
});

test.describe('on an iPhone', () => {
  test.use({ userAgent: IPHONE });
  test('says how to put it on the home screen, until it is closed', async ({ app }) => {
    const banner = app.getByRole('region', { name: '放到手机桌面' });
    await banner.getByRole('button', { name: '看怎么放' }).click();
    await expect(sheet(app).getByRole('listitem')).toHaveCount(3);
    await expect(sheet(app)).toContainText('添加到主屏幕');
    await app.keyboard.press('Escape');
    await banner.getByRole('button', { name: '不用了' }).click();
    await expect(banner).toHaveCount(0);
    await app.reload();
    await expect(app.getByRole('heading', { name: '现在能做什么' })).toBeVisible();
    await expect(banner).toHaveCount(0);
    // still there for whoever changes their mind
    await tab(app, '家庭');
    await app.getByRole('button', { name: '放到手机桌面' }).click();
    await expect(sheet(app)).toContainText('共享');
  });
  test('waits until the tips are done', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('cooktell.tips', '["nav"]'));
    await page.goto('./');
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('region', { name: '放到手机桌面' })).toHaveCount(0);
  });
});

test.describe('in WeChat', () => {
  test.use({ userAgent: `${IPHONE} MicroMessenger/8.0.60` });
  test('sends people to their browser first', async ({ app }) => {
    await app.getByRole('button', { name: '看怎么放' }).click();
    await expect(sheet(app)).toContainText('在浏览器打开');
  });
});

test.describe('on Android', () => {
  test.use({ userAgent: ANDROID });
  test('one tap when the browser can do it, the steps after a no', async ({ app }) => {
    await app.evaluate(() => {
      const e = Object.assign(new Event('beforeinstallprompt'), {
        prompt: async () => void ((window as unknown as { asked: number }).asked = 1),
        userChoice: Promise.resolve({ outcome: 'dismissed' }),
      });
      window.dispatchEvent(e);
    });
    await app.getByRole('button', { name: '放到桌面', exact: true }).click();
    expect(await app.evaluate(() => (window as unknown as { asked: number }).asked)).toBe(1);
    await app.getByRole('button', { name: '看怎么放' }).click();
    await expect(sheet(app)).toContainText('安装应用');
    await app.keyboard.press('Escape');
    await app.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
    await expect(app.getByRole('region', { name: '放到手机桌面' })).toHaveCount(0);
  });
});

test('on a computer there is nothing about a home screen', async ({ app }) => {
  await expect(app.getByRole('region', { name: '放到手机桌面' })).toHaveCount(0);
});

test('after shopping: tick by category, change an amount, put it all in stock', async ({ app }) => {
  await tab(app, '购物');
  await add(app, '芒果 2个');
  await tab(app, '库存');
  const open = () => app.getByRole('button', { name: /^快速入库/ }).click();
  await open();
  const s = sheet(app);
  const food = (n: string) => s.getByRole('button', { name: n, exact: true });
  await food('芒果').click(); // the shopping list opens first, with its own amount
  await expect(food('芒果')).toContainText('2个');
  await s.getByRole('button', { name: /^蔬菜/ }).click();
  await food('菠菜').click();
  await expect(food('菠菜')).toContainText('300克');
  await s.getByRole('button', { name: '+', exact: true }).click();
  await expect(food('菠菜')).toContainText('350克');
  await food('莲藕').click();
  await food('莲藕').click(); // changed their mind
  await s.getByRole('button', { name: /^下一类：水果/ }).click();
  await food('草莓').click();
  await s.getByRole('button', { name: /^肉类/ }).click();
  await food('牛腱').click();
  await s.getByLabel('单位').selectOption('lb');
  await expect(food('牛腱')).toContainText('1磅');
  await s.locator('.addbar input').fill('火龙果 2个');
  await s.locator('.addbar input').press('Enter');
  // closed by mistake: nothing is lost
  await app.keyboard.press('Escape');
  await expect(app.locator('.sheet')).toHaveCount(0);
  await open();
  await sheet(app).getByRole('button', { name: '下一步：放哪里（5 样）' }).click();
  // each has its usual place, and can go elsewhere
  const place = (n: string, where: string) => sheet(app).getByRole('group', { name: `${n}放哪里` }).getByRole('tab', { name: where });
  await expect(place('菠菜', '冷藏')).toHaveAttribute('aria-selected', 'true');
  await place('牛腱', '冷冻').click();
  await expect(place('牛腱', '冷冻')).toHaveAttribute('aria-selected', 'true');
  await sheet(app).getByRole('button', { name: '上一步' }).click();
  await sheet(app).getByRole('button', { name: '下一步：放哪里（5 样）' }).click();
  await expect(place('牛腱', '冷冻')).toHaveAttribute('aria-selected', 'true'); // remembered
  await sheet(app).getByRole('button', { name: '放进库存（5 样）' }).click();
  await expect(app.getByText('已添加 5 样')).toBeVisible();
  await expect(amountOf(app, '菠菜')).toContainText('350');
  await expect(stock(app, '莲藕')).toHaveCount(0);
  await expect(stock(app, '火龙果')).toBeVisible();
  await expect(stock(app, '牛腱')).toContainText('冷冻');
  await tab(app, '购物');
  await expect(app.locator('.item.shop', { hasText: '芒果' })).toHaveCount(0); // off the list
  await tab(app, '库存');
  await open();
  await expect(sheet(app).getByRole('button', { name: '买了什么，点一下' })).toBeDisabled();
});

test('quick add stays where it is, whichever category is open', async ({ app }) => {
  await tab(app, '库存');
  await app.getByRole('button', { name: /^快速入库/ }).click();
  const s = sheet(app);
  await app.waitForTimeout(500); // slid in
  const shelves = s.getByRole('group', { name: '分类' }).getByRole('button');
  const place = async () => JSON.stringify([await s.boundingBox(), await shelves.first().boundingBox(), await s.locator('.sheet-foot').boundingBox()]);
  const at = await place();
  for (const b of await shelves.all()) {
    expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await b.click();
    await expect(b).toHaveAttribute('aria-pressed', 'true');
    expect(await place()).toBe(at);
    await s.locator('.food-pick').first().click();
    await expect(s.locator('.how-much .qty')).toBeVisible();
    expect(await place()).toBe(at);
  }
});

test('several things change their place at once, and back', async ({ app }) => {
  await tab(app, '库存');
  await add(app, '牛腱 1斤');
  await add(app, '三文鱼 300克');
  await expect(stock(app, '牛腱')).toContainText('冷藏');
  await app.getByRole('button', { name: '多选' }).click();
  const bar = app.getByRole('region', { name: '多选' });
  await expect(bar.getByRole('button', { name: '冷冻' })).toBeDisabled();
  await app.getByRole('checkbox', { name: '牛腱', exact: true }).click();
  await app.getByRole('checkbox', { name: '三文鱼', exact: true }).click();
  await expect(bar).toContainText('已选 2 样');
  await bar.getByRole('button', { name: '冷冻' }).click();
  await expect(bar).toHaveCount(0);
  await expect(stock(app, '牛腱')).toContainText('冷冻');
  await expect(stock(app, '三文鱼')).toContainText('冷冻');
  await app.getByRole('button', { name: '撤销' }).click();
  await expect(stock(app, '牛腱')).toContainText('冷藏');
  await expect(stock(app, '三文鱼')).toContainText('冷藏');
});
