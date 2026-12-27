import { add, amountOf, expect, sheet, stock, tab, test } from './helpers';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const SHOTS = process.env.SHOTS;

test('a list said in one go becomes separate foods', async ({ app }) => {
  await tab(app, '库存');
  await add(app, '冬瓜一个三文鱼五百克酸奶两盒');
  await expect(amountOf(app, '冬瓜')).toContainText('1');
  await expect(amountOf(app, '三文鱼')).toContainText('500');
  await expect(amountOf(app, '酸奶')).toContainText('2');
  await app.getByRole('button', { name: /^一次加很多/ }).click();
  await expect(sheet(app)).toContainText('点键盘上的话筒');
  if (SHOTS) await app.waitForTimeout(500).then(() => app.screenshot({ path: `${SHOTS}/many.png` }));
  await sheet(app).getByRole('textbox').fill('六个皮蛋三根茄子');
  await sheet(app).getByRole('button', { name: '下一步：核对' }).click();
  await expect(sheet(app).locator('.many-rows li')).toHaveCount(2);
});

test('the welcome points at the microphone and says what it understood', async ({ app }) => {
  await tab(app, '家庭');
  await app.getByRole('button', { name: '重看新手引导' }).click();
  if (SHOTS) await app.waitForTimeout(500).then(() => app.screenshot({ path: `${SHOTS}/welcome.png` }));
  await app.getByRole('button', { name: '不想一个个点？说出来更快' }).click();
  const box = app.locator('.addbar input');
  await expect(box).toBeFocused();
  await box.fill('冬瓜一个三文鱼五百克');
  await box.press('Enter');
  await expect(app.getByText('记下了：冬瓜、三文鱼')).toBeVisible();
  await expect(app.locator('.welcome-typed li')).toHaveCount(2);
  if (SHOTS) await app.waitForTimeout(500).then(() => app.screenshot({ path: `${SHOTS}/said.png` }));
});

test('"we do have it" on a missing food puts it in stock, and can be undone', async ({ app }) => {
  await app.getByRole('tab', { name: /^全部/ }).click();
  await app.getByPlaceholder('搜菜名或食材').fill('土豆炖牛肉');
  await app.locator('.card.recipe').first().click();
  const line = sheet(app).locator('.line', { hasText: '牛腩' });
  const have = line.getByRole('button', { name: '其实家里有牛腩，记进库存' });
  await expect(have).toBeVisible();
  if (SHOTS) await app.waitForTimeout(500).then(() => app.screenshot({ path: `${SHOTS}/recipe.png` }));
  await have.click();
  await expect(line).toHaveClass(/ok/);
  await expect(app.getByText(/牛腩 .* 已进库存/)).toBeVisible();
  if (SHOTS) await app.waitForTimeout(500).then(() => app.screenshot({ path: `${SHOTS}/recipe2.png` }));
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
    if (SHOTS) await app.screenshot({ path: `${SHOTS}/banner.png` });
    await banner.getByRole('button', { name: '看怎么放' }).click();
    await expect(sheet(app).getByRole('listitem')).toHaveCount(3);
    await expect(sheet(app)).toContainText('添加到主屏幕');
    if (SHOTS) await app.waitForTimeout(500).then(() => app.screenshot({ path: `${SHOTS}/install.png` }));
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
