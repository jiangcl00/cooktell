import { add, expect, sheet, tab, test } from './helpers';

test('explores by what is at home, looks at a dish, and makes it the family\'s own', async ({ app }) => {
  await tab(app, '库存');
  await add(app, '牛肉 500克');
  await add(app, '芹菜 400克');
  await tab(app, '做菜');
  const entry = app.getByRole('button', { name: /^探索新菜/ });
  await expect(entry).toContainText(/用家里现有的，还能做 \d+ 道/);
  await entry.click();
  const now = sheet(app).getByRole('region', { name: '现在就能做' });
  await expect(now.locator('.explore-row').first()).toContainText('用上');

  // only what uses the celery
  await sheet(app).getByRole('button', { name: '芹菜', exact: true }).click();
  await expect(sheet(app).locator('.explore-row').first()).toContainText('芹菜');
  await expect(sheet(app).locator('.explore-row', { hasText: '香煎三文鱼' })).toHaveCount(0);
  await sheet(app).locator('.explore-row', { hasText: '芹菜炒牛肉' }).locator('.item-main').click();

  // a look first: nothing to cook, plan or hide before it is ours
  const dish = sheet(app).last();
  await expect(dish).toContainText('牛肉逆纹切薄片');
  await expect(dish.getByRole('button', { name: '做好了' })).toHaveCount(0);
  await dish.getByRole('button', { name: '加到我家' }).click();
  await expect(sheet(app).last().getByRole('button', { name: '编辑' })).toBeVisible();
  await app.keyboard.press('Escape');
  await expect(sheet(app).locator('.explore-row', { hasText: '芹菜炒牛肉' })).toContainText('已加');
  await app.keyboard.press('Escape');
  await expect(app.locator('.card.recipe', { hasText: '芹菜炒牛肉' })).toContainText('我家');
});

test('adding can be undone', async ({ app }) => {
  await app.getByRole('button', { name: /^探索新菜/ }).click();
  await sheet(app).getByPlaceholder('搜菜名或食材').fill('绿豆');
  await sheet(app).getByRole('button', { name: '把绿豆汤加到我家' }).click();
  await expect(sheet(app).locator('.explore-row')).toContainText('已加');
  await app.getByRole('button', { name: '撤销' }).click();
  await expect(sheet(app).getByRole('button', { name: '把绿豆汤加到我家' })).toBeVisible();
});

test('a search that finds nothing here goes on in the pool', async ({ app }) => {
  await app.getByPlaceholder('搜菜名或食材').fill('三文鱼');
  await app.getByRole('button', { name: '去探索里找' }).click();
  await expect(sheet(app).locator('.explore-row')).toHaveCount(2);
  await sheet(app).getByPlaceholder('搜菜名或食材').fill('没有这种菜');
  await expect(sheet(app)).toContainText('没有找到这样的菜');
  await sheet(app).getByRole('button', { name: '自己写一道' }).click();
  await expect(sheet(app).last().getByLabel('菜名')).toBeVisible();
});

test('food without a recipe leads to dishes with it', async ({ app }) => {
  await tab(app, '库存');
  await add(app, '苦瓜 2个');
  await tab(app, '做菜');
  await app.getByRole('button', { name: /^还没写过菜谱的食材/ }).click();
  await sheet(app).getByRole('button', { name: '苦瓜' }).click();
  const list = sheet(app).last();
  await expect(list.locator('.explore-row')).toHaveCount(2);
  await list.getByRole('button', { name: '自己写一道' }).click();
  await expect(sheet(app).last().getByLabel(/^食材（/)).toHaveValue(/^苦瓜/);
});

test('a filter in a sheet does not make the page behind it flash', async ({ app }) => {
  await app.evaluate(() => {
    const w = window as unknown as { moves: number };
    w.moves = 0;
    const real = document.startViewTransition.bind(document);
    document.startViewTransition = ((f: () => void) => (w.moves++, real(f))) as typeof document.startViewTransition;
  });
  const moves = () => app.evaluate(() => (window as unknown as { moves: number }).moves);
  // on the page itself the cards still glide
  await app.getByRole('main').getByRole('button', { name: '主食', exact: true }).click();
  expect(await moves()).toBe(1);
  await app.getByRole('button', { name: /^探索新菜/ }).click();
  const staple = sheet(app).getByRole('button', { name: '主食', exact: true });
  await staple.click();
  await expect(staple).toHaveAttribute('aria-pressed', 'true');
  expect(await moves()).toBe(1);
});

test('explore only scrolls up and down', async ({ app }) => {
  await app.getByRole('button', { name: /^探索新菜/ }).click();
  await expect(sheet(app).locator('.explore-row').first()).toBeVisible();
  const loose = await sheet(app).evaluate((el) =>
    [...el.querySelectorAll<HTMLElement>('*')].filter((x) => x.scrollWidth > x.clientWidth && ['auto', 'scroll'].includes(getComputedStyle(x).overflowX)).map((x) => x.className),
  );
  expect(loose).toEqual([]);
  // every filter can be reached without sliding anything
  for (const b of await sheet(app).locator('.explore-chips button').all()) {
    const box = (await b.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  }
});

test('the dishes come right after Explore, the occasional helpers after them', async ({ app }) => {
  const top = async (l: ReturnType<typeof app.locator>) => (await l.boundingBox())!.y;
  const dish = app.locator('.card.recipe');
  const explore = await top(app.getByRole('button', { name: /^探索新菜/ }));
  const helper = await top(app.getByRole('button', { name: /帮我挑一道/ }));
  expect(explore).toBeLessThan(await top(dish.first()));
  expect(helper).toBeGreaterThan(await top(dish.last()));
  await expect(app.locator('.cook-more button')).toHaveCount(3);
});
