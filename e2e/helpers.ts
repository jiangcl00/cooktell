import { expect, test as base, type Page } from '@playwright/test';

export { expect, type Page };

/** Every test starts with the demo family and fails when the page reports an error, even if nothing looks wrong. */
export const test = base.extend<{ app: Page }>({
  app: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto('./');
    await expect(page.getByRole('heading', { name: '现在能做什么' })).toBeVisible();
    await use(page);
    expect(errors).toEqual([]);
  },
});

export async function tab(p: Page, name: string) {
  await p.waitForTimeout(260); // at a person's pace: a second tap on the same spot right after the first is ignored
  await p.getByRole('navigation').getByRole('button', { name }).click();
}
export const stock = (p: Page, name: string) => p.locator('.item').filter({ has: p.locator('.item-name', { hasText: name }) });
export const amountOf = (p: Page, name: string) => stock(p, name).locator('.qty');

/** type into the box at the top of the stock or shopping page */
export async function add(p: Page, text: string) {
  const box = p.locator('.addbar input');
  await box.fill(text);
  await box.press('Enter');
  await expect(box).toHaveValue('');
}

/** the sheet on top (sheets can open over each other) */
export const sheet = (p: Page) => p.locator('.sheet').last();
export const toBuy = (p: Page, name: string) => p.locator('.item.shop').filter({ has: p.getByRole('checkbox', { name, exact: true }) });
