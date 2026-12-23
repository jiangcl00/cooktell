import { add, expect, sheet, stock, tab, test } from './helpers';

test('stores one thing in several sizes, and takes out the fewest portions', async ({ app }) => {
  await tab(app, '库存');
  await add(app, '猪肉末 1200克');
  await stock(app, '猪肉末').locator('.item-main').click();
  const s = sheet(app);
  await s.getByRole('button', { name: '分成小份存' }).click();
  await s.getByRole('button', { name: '加一种大小' }).click();
  await s.getByRole('button', { name: '加一种大小' }).click();
  for (const [i, [size, count]] of [['50', '10'], ['100', '5'], ['200', '1']].entries()) {
    await s.getByLabel('每份多少').nth(i).fill(size);
    await s.getByLabel('几份').nth(i).fill(count);
  }
  await expect(s).toContainText('一共 1200克');
  await s.getByRole('button', { name: '保存' }).click();
  await expect(stock(app, '猪肉末')).toHaveCount(3);
  const bags = (size: string) => stock(app, '猪肉末').filter({ hasText: `每份${size}克` });
  await expect(bags('50').locator('.qty')).toHaveText('10份');
  await expect(bags('200').locator('.qty')).toHaveText('1份');
  await bags('50').getByRole('button', { name: '-', exact: true }).click();
  await expect(bags('50').locator('.qty')).toHaveText('9份');

  // 麻婆豆腐 needs less than a bag of any size: one is enough
  await tab(app, '做菜');
  await app.getByRole('tab', { name: /^全部/ }).click();
  await app.getByPlaceholder('搜菜名或食材').fill('麻婆豆腐');
  await app.locator('.card.recipe').filter({ hasText: '麻婆豆腐' }).click();
  await expect(sheet(app).locator('.take-portions')).toContainText('取 1份 ×');
});
