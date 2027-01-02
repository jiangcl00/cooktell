import { randomUUID } from 'node:crypto';
import type { Browser } from '@playwright/test';
import { add, amountOf, expect, sheet, stock, tab, test as base, toBuy, type Page } from './helpers';

/** Signing in, families and sync, against the stand-in server (e2e/cloud-server.mjs). Every test makes new people. */
const SERVER = 'http://localhost:4198';
const newEmail = () => `${randomUUID().slice(0, 8)}@example.test`;

/** opens the app on another phone: its own storage, its own sign-in */
const test = base.extend<{ phone: (hash?: string) => Promise<Page> }>({
  phone: async ({ browser }, use, info) => {
    const { baseURL, viewport, hasTouch, locale } = info.project.use;
    const errors: string[] = [];
    const open: Awaited<ReturnType<Browser['newContext']>>[] = [];
    await use(async (hash = '') => {
      const context = await browser.newContext({ baseURL, viewport, hasTouch, locale });
      open.push(context);
      const page = await context.newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`./${hash}`);
      return page;
    });
    for (const c of open) await c.close();
    expect(errors).toEqual([]);
  },
});

const mailedCode = async (email: string) => (await (await fetch(`${SERVER}/test/code?email=${email}`)).json()) as string;

async function signIn(p: Page, email = newEmail()) {
  await p.getByLabel('邮箱').fill(email);
  await p.getByRole('button', { name: '发送验证码' }).click();
  await p.getByLabel('邮件里的验证码').fill(await mailedCodeOnceSent(p, email));
  await p.getByRole('button', { name: '登录', exact: true }).click();
  return email;
}
async function mailedCodeOnceSent(p: Page, email: string) {
  await expect(p.getByText(`验证码已发到 ${email}`)).toBeVisible();
  return mailedCode(email);
}

async function createFamily(p: Page, family: string, me: string, skipWelcome = true) {
  await p.getByLabel(/^家庭名称/).fill(family);
  await p.getByLabel(/^你的称呼/).fill(me);
  await p.getByRole('button', { name: '创建', exact: true }).click();
  await expect(p.getByRole('heading', { name: '厨房里现在有什么？' })).toBeVisible();
  if (!skipWelcome) return;
  await p.getByRole('button', { name: '跳过引导' }).click();
  await expect(p.locator('.family-name')).toContainText(family);
  await expect(p.locator('.conn')).toHaveText('实时同步');
}

/** two phones in one family */
async function together(phone: (hash?: string) => Promise<Page>) {
  const mum = await phone();
  await signIn(mum);
  await createFamily(mum, '测试之家', '妈妈');
  await tab(mum, '家庭');
  const code = (await mum.locator('.invite-code').innerText()).trim();
  const dad = await phone(`#join=${code}`);
  await signIn(dad);
  await dad.getByRole('button', { name: /加入这个家庭/ }).click();
  await expect(dad.getByLabel('邀请码')).toHaveValue(code); // the link filled it in
  await dad.getByLabel(/^你的称呼/).fill('爸爸');
  await dad.getByRole('button', { name: '加入', exact: true }).click();
  await dad.getByRole('button', { name: '开始用' }).click();
  await dad.getByRole('button', { name: '不用提示了' }).click();
  await expect(dad.locator('.family-name')).toContainText('测试之家');
  await expect(dad.locator('.conn')).toHaveText('实时同步');
  return { mum, dad, code };
}

test('signs in with the e-mailed code and stays signed in', async ({ phone }) => {
  const p = await phone();
  const email = newEmail();
  await p.getByLabel('邮箱').fill(email);
  await p.getByRole('button', { name: '发送验证码' }).click();
  const code = await mailedCodeOnceSent(p, email);
  await p.getByLabel('邮件里的验证码').fill(code === '12345678' ? '87654321' : '12345678');
  await p.getByRole('button', { name: '登录', exact: true }).click();
  await expect(p.locator('.banner.bad')).toContainText('验证码不对');
  await p.getByLabel('邮件里的验证码').fill(`${code.slice(0, 4)} ${code.slice(4)}`); // pasted with a gap
  await p.getByRole('button', { name: '登录', exact: true }).click();
  await createFamily(p, '新家', '我');
  await tab(p, '库存');
  await add(p, '苹果 3个');
  await p.reload();
  await expect(amountOf(p, '苹果')).toHaveText('3个');

  await tab(p, '家庭');
  await p.getByRole('button', { name: '退出登录' }).click();
  await expect(p.getByRole('heading', { name: '看看家里能做什么菜' })).toBeVisible();
  expect(await p.evaluate(() => Object.keys(localStorage).filter((k) => /snapshot|families|auth/.test(k)))).toEqual([]);
  await signIn(p, email);
  await tab(p, '库存');
  await expect(amountOf(p, '苹果')).toHaveText('3个');
});

test('an invitation brings two phones together', async ({ phone }) => {
  const { mum, dad } = await together(phone);
  await expect(mum.locator('.members li')).toHaveText([/妈妈/, /爸爸/]); // without reloading

  // stock and shopping list appear on the other phone at once
  await tab(mum, '库存');
  await tab(dad, '库存');
  await add(mum, '苹果 3个');
  await expect(amountOf(dad, '苹果')).toHaveText('3个');
  await stock(dad, '苹果').locator('.item-main').click();
  await expect(sheet(dad)).toContainText('妈妈 ·'); // who touched it last
  await sheet(dad).getByRole('button', { name: '关闭' }).click();
  // both tap at the same moment: both count
  await Promise.all([mum, dad].map((p) => stock(p, '苹果').getByRole('button', { name: '+' }).click()));
  for (const p of [mum, dad]) await expect(amountOf(p, '苹果')).toHaveText('5个');

  await tab(mum, '购物');
  await tab(dad, '购物');
  await add(mum, '牛奶 2瓶');
  await toBuy(dad, '牛奶').getByRole('checkbox').click();
  await expect(toBuy(mum, '牛奶')).toContainText('爸爸 买到');
  await mum.getByRole('button', { name: /^入库/ }).click();
  await expect(toBuy(dad, '牛奶')).toHaveCount(0);
  await tab(dad, '库存');
  await expect(amountOf(dad, '牛奶')).toHaveText('2瓶');
});

const food = (p: Page, name: string) => p.locator('.food-pick').filter({ hasText: name });

test('the first minutes: foods, dislikes, a dish for today, the family', async ({ phone }) => {
  const mum = await phone();
  await signIn(mum);
  await createFamily(mum, '新家', '妈妈', false);
  await expect(mum.getByText('点几样，马上告诉你能做什么')).toBeVisible();
  for (const f of ['番茄', '鸡蛋', '土豆', '蒜', '猪肉']) await food(mum, f).first().click();
  await expect(mum.locator('.can-cook')).toContainText(/现在能做 \d+ 道菜/);
  await food(mum, '猪肉').first().click(); // changed her mind
  await expect(food(mum, '猪肉').first()).toHaveAttribute('aria-pressed', 'false');
  // how much: back to the eggs, two more; the tomatoes typed; one potato less, then none
  await food(mum, '鸡蛋').click();
  await expect(mum.locator('.how-much')).toContainText('鸡蛋有多少？');
  for (let i = 0; i < 2; i++) await mum.locator('.how-much').getByRole('button', { name: '+' }).click();
  await expect(food(mum, '鸡蛋')).toContainText('6个');
  await food(mum, '番茄').click();
  await mum.getByLabel('直接输入番茄的数量').fill('5');
  await expect(food(mum, '番茄')).toContainText('5个');
  await food(mum, '土豆').click();
  for (let i = 0; i < 2; i++) await mum.locator('.how-much').getByRole('button', { name: '-', exact: true }).click();
  await expect(food(mum, '土豆')).toHaveAttribute('aria-pressed', 'false');
  await food(mum, '土豆').click();
  await mum.locator('.addbar input').fill('冬瓜 1个');
  await mum.locator('.addbar input').press('Enter');
  await expect(mum.getByRole('button', { name: '删除 冬瓜' })).toBeVisible();

  // closed halfway: it is still there, and nothing was lost of what was answered
  await mum.getByRole('button', { name: '下一步' }).click();
  await expect(mum.getByRole('heading', { name: '家里有什么不吃的？' })).toBeVisible();
  await expect.poll(() => mum.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('cooktell.queue')).length)).toBe(0);
  await mum.reload();
  await expect(food(mum, '番茄').first()).toContainText('已有');
  await mum.getByRole('button', { name: '下一步' }).click();

  await mum.getByRole('button', { name: '海鲜' }).click();
  await mum.getByRole('textbox', { name: /^别的/ }).fill('香菇'); // typed but not added: counts too
  await mum.getByRole('button', { name: '下一步' }).click();
  await mum.getByRole('radio', { name: /番茄炒蛋/ }).click();
  await mum.getByRole('button', { name: '放进今天的菜单' }).click();

  await expect(mum.getByRole('heading', { name: '叫上家里人一起用' })).toBeVisible();
  const code = (await mum.locator('.invite-code').innerText()).trim();
  await mum.waitForTimeout(260);
  await mum.getByRole('button', { name: '以后再叫' }).click();
  await expect(mum.locator('.agenda-day').first().locator('.meal', { hasText: '番茄炒蛋' })).toBeVisible();
  await expect(mum.getByRole('dialog', { name: '做好了，点「扣食材」' })).toBeVisible(); // the pages explain themselves next
  await mum.getByRole('button', { name: '不用提示了' }).click();
  await tab(mum, '库存');
  await expect(amountOf(mum, '鸡蛋')).toHaveText('6个');
  await expect(amountOf(mum, '番茄')).toHaveText('5个');
  await expect(amountOf(mum, '冬瓜')).toHaveText('1个');
  await expect(stock(mum, '猪肉')).toHaveCount(0);
  await tab(mum, '家庭');
  for (const n of ['海鲜', '香菇']) await expect(mum.getByRole('button', { name: `删除 ${n}` })).toBeVisible();

  // whoever is invited is told what joining means, chooses, and sees what is there
  const dad = await phone(`#join=${code}`);
  await expect(dad.getByRole('heading', { name: '家人请你一起用' })).toBeVisible();
  await signIn(dad);
  await expect(dad.getByRole('button', { name: '加入', exact: true })).toHaveCount(0); // nothing is chosen for them
  await dad.getByRole('button', { name: /加入这个家庭/ }).click();
  await dad.getByLabel(/^你的称呼/).fill('爸爸');
  await dad.getByRole('button', { name: '加入', exact: true }).click();
  await expect(dad.getByRole('heading', { name: '欢迎加入' })).toBeVisible();
  await expect(dad.getByText('妈妈也在「新家」')).toBeVisible();
  await expect(dad.locator('.joined-n').first()).toHaveText('5');
  await dad.getByRole('button', { name: '开始用' }).click();
  await expect(dad.getByRole('heading', { name: '现在能做什么' })).toBeVisible();

  await dad.getByRole('button', { name: '不用提示了' }).click();

  // once only
  for (const p of [mum, dad]) {
    await p.reload();
    await expect(p.locator('.tabbar')).toBeVisible();
    await expect(p.locator('.welcome')).toHaveCount(0);
  }
});

test('portions arrive on the other phone', async ({ phone }) => {
  const { mum, dad } = await together(phone);
  await tab(mum, '库存');
  await tab(dad, '库存');
  await add(mum, '猪肉末 700克');
  await stock(mum, '猪肉末').locator('.item-main').click();
  await sheet(mum).getByRole('button', { name: '分成小份存' }).click();
  await sheet(mum).getByRole('button', { name: '加一种大小' }).click();
  for (const [i, [size, count]] of [['50', '10'], ['200', '1']].entries()) {
    await sheet(mum).getByLabel('每份多少').nth(i).fill(size);
    await sheet(mum).getByLabel('几份').nth(i).fill(count);
  }
  await sheet(mum).getByRole('button', { name: '保存' }).click();
  const small = (p: Page) => stock(p, '猪肉末').filter({ hasText: '每份50克' }).locator('.qty');
  await expect(small(dad)).toHaveText('10份');
  await expect(stock(dad, '猪肉末').filter({ hasText: '每份200克' }).locator('.qty')).toHaveText('1份');
  await stock(dad, '猪肉末').filter({ hasText: '每份50克' }).getByRole('button', { name: '-', exact: true }).click();
  await expect(small(mum)).toHaveText('9份');
});

test('saving one thing keeps what the other phone changed meanwhile', async ({ phone }) => {
  const { mum, dad } = await together(phone);
  await tab(mum, '库存');
  await tab(dad, '库存');
  await add(mum, '苹果 3个');
  await expect(amountOf(dad, '苹果')).toHaveText('3个');
  await stock(mum, '苹果').locator('.item-main').click();
  await sheet(mum).getByLabel('备注').fill('红的');
  // while mum is writing, dad takes one more and moves them
  await stock(dad, '苹果').getByRole('button', { name: '+' }).click();
  await expect(sheet(mum).getByLabel('数量')).toHaveValue('4'); // the open page follows
  await stock(dad, '苹果').locator('.item-main').click();
  await sheet(dad).getByRole('tab', { name: '冷冻' }).click();
  await sheet(dad).getByRole('button', { name: '保存' }).click();
  await expect(sheet(dad)).toHaveCount(0);
  await sheet(mum).getByRole('button', { name: '保存' }).click();
  await expect(sheet(mum)).toHaveCount(0);
  await stock(dad, '苹果').locator('.item-main').click();
  await expect(sheet(dad).getByLabel('备注')).toHaveValue('红的');
  await expect(sheet(dad).getByLabel('数量')).toHaveValue('4');
  await expect(sheet(dad).getByRole('tab', { name: '冷冻', selected: true })).toBeVisible();
  await sheet(dad).getByRole('button', { name: '关闭' }).click();

  // portions: mum adds a size while dad takes one of the others
  await add(mum, '猪肉末 500克');
  await stock(mum, '猪肉末').locator('.item-main').click();
  await sheet(mum).getByRole('button', { name: '分成小份存' }).click();
  await sheet(mum).getByLabel('每份多少').fill('50');
  await sheet(mum).getByLabel('几份').fill('10');
  await sheet(mum).getByRole('button', { name: '保存' }).click();
  const small = (p: Page) => stock(p, '猪肉末').filter({ hasText: '每份50克' });
  await expect(small(dad).locator('.qty')).toHaveText('10份');
  await small(mum).locator('.item-main').click();
  await sheet(mum).getByRole('button', { name: '加一种大小' }).click();
  await sheet(mum).getByLabel('每份多少').nth(1).fill('200');
  await sheet(mum).getByLabel('几份').nth(1).fill('1');
  await small(dad).getByRole('button', { name: '-', exact: true }).click();
  await expect(small(mum).locator('.qty')).toHaveText('9份');
  await sheet(mum).getByRole('button', { name: '保存' }).click();
  await expect(stock(dad, '猪肉末').filter({ hasText: '每份200克' }).locator('.qty')).toHaveText('1份');
  await expect(small(dad).locator('.qty')).toHaveText('9份');
});

test('plans, recipes and preferences are shared too', async ({ phone }) => {
  const { mum, dad } = await together(phone);
  await tab(mum, '做菜');
  await tab(dad, '做菜');
  await mum.getByRole('button', { name: '添加我的菜谱' }).click();
  await sheet(mum).getByLabel('菜名').fill('奶奶的炖蛋');
  await sheet(mum).getByLabel(/^食材/).fill('鸡蛋 2个');
  await sheet(mum).getByRole('button', { name: '保存菜谱' }).click();
  await expect(sheet(mum)).toContainText('奶奶的炖蛋');
  await sheet(mum).getByRole('button', { name: '今天' }).click();

  await tab(dad, '菜单');
  const meal = dad.locator('.agenda-day').first().locator('.meal', { hasText: '奶奶的炖蛋' });
  await expect(meal).toContainText('缺：鸡蛋');
  await tab(dad, '家庭');
  await dad.getByRole('textbox', { name: '我家不吃的' }).fill('香菜');
  await dad.getByRole('button', { name: '添加' }).click();
  await sheet(mum).getByRole('button', { name: '关闭' }).click();
  await tab(mum, '家庭');
  await expect(mum.getByRole('button', { name: '删除 香菜' })).toBeVisible();

  // health mode is for each their own; the nutrition values are the family's
  const health = (p: Page) => p.getByRole('checkbox', { name: /显示每道菜的营养/ });
  await mum.getByText('显示每道菜的营养').click();
  await expect(health(mum)).toBeChecked();
  await tab(mum, '库存');
  await add(mum, '神秘酱 2瓶');
  await stock(mum, '神秘酱').locator('.item-main').click();
  await sheet(mum).getByRole('button', { name: /还没有数据，点这里填/ }).click();
  await sheet(mum).getByLabel('热量').fill('321');
  await sheet(mum).getByRole('button', { name: '保存' }).click();
  await expect(health(dad)).not.toBeChecked();
  await dad.getByText('显示每道菜的营养').click();
  await expect(health(dad)).toBeChecked();
  await tab(dad, '库存');
  await stock(dad, '神秘酱').locator('.item-main').click();
  await expect(sheet(dad).getByRole('button', { name: /321 千卡 · 自己填的/ })).toBeVisible();
  await sheet(mum).getByRole('textbox', { name: '别名' }).fill('秘酱');
  await sheet(mum).getByRole('textbox', { name: '别名' }).press('Enter');
  await expect(sheet(dad).getByRole('button', { name: '删除 秘酱' })).toBeVisible();
});

test('changes made without a connection arrive later', async ({ phone }) => {
  const { mum, dad } = await together(phone);
  await tab(mum, '库存');
  await tab(dad, '库存');
  await add(mum, '苹果 3个');
  await expect(amountOf(dad, '苹果')).toHaveText('3个');
  await mum.evaluate(() => navigator.serviceWorker.ready);
  await mum.reload(); // so the app itself can open offline
  await expect(amountOf(mum, '苹果')).toHaveText('3个');
  await expect.poll(() => mum.evaluate(async () => (await (await caches.open('cooktell-shell-v1')).keys()).filter((r) => /index-.*\.(js|css)$/.test(r.url)).length)).toBeGreaterThanOrEqual(2);

  await mum.context().setOffline(true);
  await stock(mum, '苹果').getByRole('button', { name: '+' }).click();
  await add(mum, '香蕉 6个');
  await expect(mum.locator('.conn')).toHaveText('离线 · 2 项待同步');
  // meanwhile, at home
  await stock(dad, '苹果').getByRole('button', { name: '+' }).click();
  await expect(amountOf(dad, '苹果')).toHaveText('4个');
  await expect(stock(dad, '香蕉')).toHaveCount(0);
  // the app is closed and opened again, still without a connection
  await mum.reload();
  await expect(amountOf(mum, '苹果')).toHaveText('4个');
  await expect(amountOf(mum, '香蕉')).toHaveText('6个');
  await expect(mum.locator('.conn')).toHaveText('离线 · 2 项待同步');

  await mum.context().setOffline(false);
  for (const p of [mum, dad]) {
    await expect(amountOf(p, '苹果')).toHaveText('5个', { timeout: 15_000 }); // 3, and one more from each
    await expect(amountOf(p, '香蕉')).toHaveText('6个');
  }
  await expect(mum.locator('.conn')).toHaveText('实时同步');
});

test('shopping without a connection for longer than a sign-in lasts loses nothing', async ({ phone }) => {
  const { mum, dad } = await together(phone);
  await tab(mum, '购物');
  await tab(dad, '购物');
  await add(mum, '牛奶 1瓶');
  await expect(toBuy(dad, '牛奶')).toBeVisible();
  await mum.evaluate(() => navigator.serviceWorker.ready);
  await mum.reload();
  await expect(toBuy(mum, '牛奶')).toBeVisible();
  await expect.poll(() => mum.evaluate(async () => (await (await caches.open('cooktell-shell-v1')).keys()).filter((r) => /index-.*\.(js|css)$/.test(r.url)).length)).toBeGreaterThanOrEqual(2);
  await mum.context().setOffline(true);
  await add(mum, '香蕉 6根');
  await toBuy(mum, '牛奶').getByRole('checkbox').click();
  await expect(toBuy(mum, '牛奶').getByRole('checkbox')).toBeChecked();
  await mum.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('cooktell.auth')!);
    localStorage.setItem('cooktell.auth', JSON.stringify({ ...s, expires_at: Math.floor(Date.now() / 1000) - 60 }));
  });
  await mum.reload();
  await expect(toBuy(mum, '香蕉')).toBeVisible({ timeout: 5_000 }); // at once, not after half a minute of trying
  await expect(toBuy(mum, '牛奶').getByRole('checkbox')).toBeChecked();
  await mum.context().setOffline(false);
  await expect(toBuy(dad, '香蕉')).toBeVisible({ timeout: 25_000 });
  await expect(toBuy(dad, '牛奶').getByRole('checkbox')).toBeChecked();
  await expect(toBuy(mum, '香蕉')).toBeVisible();
});

test('two say what went into the same hot pot: the second is told', async ({ phone }) => {
  const { mum, dad } = await together(phone);
  await tab(mum, '库存');
  await add(mum, '土豆 5个、番茄 5个');
  await tab(mum, '菜单');
  await mum.locator('.agenda-day').first().getByRole('button', { name: /加菜/ }).click();
  await sheet(mum).getByRole('button', { name: '火锅', exact: true }).click();
  await tab(dad, '菜单');
  const eat = async (p: Page, what: RegExp) => {
    await p.locator('.meal', { hasText: '火锅' }).getByRole('button', { name: '扣食材' }).click();
    await sheet(p).getByRole('checkbox', { name: what }).click();
  };
  await dad.context().setOffline(true);
  await eat(dad, /土豆/);
  await sheet(dad).getByRole('button', { name: /吃完了/ }).click();
  await eat(mum, /番茄/);
  await sheet(mum).getByRole('button', { name: /吃完了/ }).click();
  await expect(mum.locator('.meal')).toContainText('做过了');
  await dad.context().setOffline(false);
  await expect(dad.getByText('家里人已经扣过「火锅」了')).toBeVisible({ timeout: 20_000 });
  // he sees what she wrote down, and adds his
  await expect(dad.locator('.conn')).toHaveText('实时同步', { timeout: 15_000 });
  await dad.reload();
  await dad.getByRole('button', { name: /看放了什么/ }).click();
  await expect(sheet(dad).getByRole('checkbox', { name: /番茄/ })).toBeChecked();
  await expect(sheet(dad).getByRole('checkbox', { name: /土豆/ })).not.toBeChecked();
  await sheet(dad).getByRole('checkbox', { name: /土豆/ }).click();
  await sheet(dad).getByRole('button', { name: '改好了' }).click();
  await tab(mum, '库存');
  await expect(amountOf(mum, '土豆')).toHaveText('3个');
  await expect(amountOf(mum, '番茄')).toHaveText('3个');
});

test('the copy on the phone is saved when the app is left', async ({ phone }) => {
  const { mum } = await together(phone);
  const saved = () => mum.evaluate(() => Object.entries(localStorage).some(([k, v]) => k.startsWith('cooktell.snapshot') && v.includes('苹果')));
  await tab(mum, '库存');
  await mum.waitForTimeout(1200); // a save already under way, on the real clock, would take the apples along
  await mum.clock.install();
  await mum.clock.pauseAt(Date.now() + 60_000); // the timer that saves a little later never gets there
  await add(mum, '苹果 3个');
  await expect(amountOf(mum, '苹果')).toHaveText('3个');
  expect(await saved()).toBe(false);
  await mum.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  expect(await saved()).toBe(true);
});

test('a dish found while exploring is the family\'s, on both phones, and theirs to change', async ({ phone }) => {
  const { mum, dad } = await together(phone);
  await tab(mum, '库存');
  await add(mum, '牛肉 500克');
  await add(mum, '芹菜 400克');
  await tab(mum, '做菜');
  await mum.getByRole('button', { name: /^探索新菜/ }).click();
  await mum.getByRole('button', { name: '把芹菜炒牛肉加到我家' }).click();
  await expect(mum.getByText('「芹菜炒牛肉」加到你家菜谱了')).toBeVisible();

  await tab(dad, '做菜');
  const card = dad.locator('.card.recipe', { hasText: '芹菜炒牛肉' });
  await card.click();
  await sheet(dad).getByRole('button', { name: '编辑' }).click();
  await sheet(dad).last().getByLabel('菜名').fill('爸爸的芹菜牛肉');
  await sheet(dad).last().getByRole('button', { name: '保存菜谱' }).click();
  // renamed, but still known as the one that was taken from there
  await dad.keyboard.press('Escape');
  await expect(dad.locator('.card.recipe', { hasText: '爸爸的芹菜牛肉' })).toBeVisible();
  await expect(sheet(mum).locator('.explore-row', { hasText: '芹菜炒牛肉' })).toContainText('已加');
  await sheet(mum).locator('.explore-row', { hasText: '芹菜炒牛肉' }).locator('.item-main').click();
  await expect(sheet(mum).last()).toContainText('爸爸的芹菜牛肉');
});

test('someone new can plan a dish from the pool right away', async ({ phone }) => {
  const mum = await phone();
  await signIn(mum);
  await createFamily(mum, '新家', '妈妈', false);
  await mum.locator('.addbar input').fill('三文鱼 400克');
  await mum.locator('.addbar input').press('Enter');
  await expect(mum.locator('.can-cook')).toContainText(/现在能做 \d+ 道菜/);
  for (let i = 0; i < 2; i++) {
    await mum.waitForTimeout(300); // at a person's pace: a second tap right after the first is taken for a double tap
    await mum.locator('.welcome').getByRole('button', { name: /下一步$/ }).click();
  }
  await mum.getByRole('radio', { name: /香煎三文鱼/ }).click();
  await mum.getByRole('button', { name: '放进今天的菜单' }).click();
  await mum.waitForTimeout(260);
  await mum.getByRole('button', { name: '以后再叫' }).click();
  await mum.getByRole('button', { name: '不用提示了' }).click();
  await mum.locator('.meal', { hasText: '香煎三文鱼' }).locator('.meal-main').click();
  await expect(sheet(mum).getByRole('button', { name: '编辑' })).toBeVisible(); // it is their own by now
});

test('signed up in one browser, opened in another: the welcome is still there, until it was seen', async ({ phone }) => {
  const first = await phone();
  const email = await signIn(first);
  await first.getByLabel(/^家庭名称/).fill('新家');
  await first.getByRole('button', { name: '创建', exact: true }).click();
  const question = (p: Page) => p.getByRole('heading', { name: '厨房里现在有什么？' });
  await expect(question(first)).toBeVisible(); // and closed right there

  const second = await phone();
  await signIn(second, email);
  await expect(question(second)).toBeVisible();
  await second.getByRole('button', { name: '跳过引导' }).click();
  await expect(second.locator('.conn')).toHaveText('实时同步');
  await expect(second.getByRole('region', { name: /^第一次用/ })).toHaveCount(0);

  const third = await phone();
  await signIn(third, email);
  await expect(third.locator('.conn')).toHaveText('实时同步');
  await expect(question(third)).toHaveCount(0);
  await expect(third.getByRole('region', { name: /^第一次用/ })).toHaveCount(0);
});

test('someone who never had the welcome is offered it, without being stopped', async ({ phone }) => {
  const first = await phone();
  const email = await signIn(first);
  await createFamily(first, '老家', '妈妈', false);
  await first.locator('.addbar input').fill('鸡蛋 6个');
  await first.locator('.addbar input').press('Enter');
  await first.locator('.welcome').getByRole('button', { name: /下一步$/ }).click(); // in stock now; then the app is closed
  await expect(first.getByRole('heading', { name: '家里有什么不吃的？' })).toBeVisible();

  const second = await phone();
  await signIn(second, email);
  const offer = second.getByRole('region', { name: /^第一次用/ });
  await expect(offer).toBeVisible();
  await offer.getByRole('button', { name: '开始' }).click();
  await expect(second.getByRole('heading', { name: '厨房里现在有什么？' })).toBeVisible();
  await second.getByRole('button', { name: '跳过引导' }).click();
  await expect(second.locator('.conn')).toBeVisible();
  await expect(offer).toHaveCount(0);
});

test('the welcome was closed in one family: the others do not offer it again', async ({ phone }) => {
  const first = await phone();
  const email = await signIn(first);
  await createFamily(first, '甲家', '我', false);
  await first.locator('.addbar input').fill('鸡蛋 6个');
  await first.locator('.addbar input').press('Enter');
  await first.locator('.welcome').getByRole('button', { name: /下一步$/ }).click();
  await expect(first.getByRole('heading', { name: '家里有什么不吃的？' })).toBeVisible(); // closed halfway

  const second = await phone();
  await signIn(second, email);
  const offer = second.getByRole('region', { name: /^第一次用/ });
  await expect(offer).toBeVisible();
  await tab(second, '家庭');
  await second.getByRole('button', { name: '切换家庭' }).click();
  await createFamily(second, '乙家', '我'); // skipped here
  await expect(offer).toHaveCount(0);
  await tab(second, '家庭');
  await second.getByRole('button', { name: '切换家庭' }).click();
  await second.locator('.item-main', { hasText: '甲家' }).click();
  await expect(second.locator('.family-name')).toContainText('甲家');
  await expect(second.locator('.conn')).toHaveText('实时同步');
  await tab(second, '做菜');
  await expect(offer).toHaveCount(0);
});

test('a friend who got the invitation can start a family of their own', async ({ phone }) => {
  const mum = await phone();
  await signIn(mum);
  await createFamily(mum, '测试之家', '妈妈');
  await tab(mum, '家庭');
  const code = (await mum.locator('.invite-code').innerText()).trim();
  // the address for friends does not carry the code
  await mum.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (x: string) => void ((window as unknown as { copied: string }).copied = x) } }));
  await mum.getByRole('button', { name: '复制网址' }).click();
  expect(await mum.evaluate(() => (window as unknown as { copied: string }).copied)).toBe(await mum.evaluate(() => location.origin + location.pathname));

  const friend = await phone(`#join=${code}`);
  await signIn(friend);
  await friend.getByRole('button', { name: /建我自己的家庭/ }).click();
  await createFamily(friend, '朋友家', '朋友');
  await expect(mum.locator('.members li')).toHaveCount(1);
  await friend.reload(); // and the invitation does not come back
  await expect(friend.locator('.family-name')).toContainText('朋友家');
});

test('nobody else gets in', async ({ phone }) => {
  const { mum, dad, code } = await together(phone);
  await tab(mum, '库存');
  await add(mum, '苹果 3个');
  await tab(mum, '家庭');
  await mum.getByRole('button', { name: '邀请同住的家人' }).click(); // folded once there are two of you
  await mum.getByRole('button', { name: '换一个邀请码' }).click();
  await expect(mum.locator('.invite-code')).not.toHaveText(code);

  const stranger = await phone(`#join=${code}`);
  await signIn(stranger);
  await stranger.getByRole('button', { name: /加入这个家庭/ }).click();
  await stranger.getByRole('button', { name: '加入', exact: true }).click();
  await expect(stranger.locator('.banner.bad')).toContainText('没有这个邀请码');
  await stranger.getByRole('button', { name: /建我自己的家庭/ }).click();
  await createFamily(stranger, '别人家', '路人');
  await tab(stranger, '库存');
  await expect(stranger.getByText('库存是空的')).toBeVisible();

  // someone who leaves no longer sees anything, and the others notice
  await tab(dad, '家庭');
  await dad.getByRole('button', { name: '退出这个家庭' }).click();
  await dad.getByRole('alertdialog').getByRole('button', { name: '退出这个家庭' }).click();
  await expect(dad.getByRole('heading', { name: '加入或创建家庭' })).toBeVisible();
  await expect(dad.getByText('测试之家')).toHaveCount(0);
  await expect(mum.locator('.members li')).toHaveCount(1);
});

test('whoever created the family can remove someone', async ({ phone }) => {
  const { mum, dad, code } = await together(phone);
  await tab(dad, '家庭');
  await expect(dad.locator('.members li')).toHaveCount(2);
  await expect(dad.getByRole('button', { name: /^移除/ })).toHaveCount(0); // not dad's to do
  await tab(dad, '库存');

  await tab(mum, '家庭');
  await expect(mum.getByRole('button', { name: /^移除/ })).toHaveCount(1); // and not herself
  await mum.getByRole('button', { name: '移除 爸爸' }).click();
  await mum.getByRole('alertdialog').getByRole('button', { name: '移除' }).click();
  await expect(mum.locator('.members li')).toHaveCount(1);

  // the other phone notices by itself, says so, and the old link is no way back
  await expect(dad.getByText('你已经不在「测试之家」里了')).toBeVisible();
  await expect(dad.getByRole('heading', { name: '加入或创建家庭' })).toBeVisible();
  await dad.goto(`./#join=${code}`);
  await dad.reload();
  await dad.getByRole('button', { name: /加入这个家庭/ }).click();
  await dad.getByRole('button', { name: '加入', exact: true }).click();
  await expect(dad.locator('.banner.bad')).toContainText('没有这个邀请码');
  await dad.getByRole('button', { name: /建我自己的家庭/ }).click();
  await createFamily(dad, '爸爸家', '爸爸');
});

test('sends feedback with a picture', async ({ phone }) => {
  const p = await phone();
  await signIn(p);
  await createFamily(p, '新家', '我');
  await p.getByRole('button', { name: '意见反馈' }).click();
  await sheet(p).getByRole('tab', { name: '想要功能' }).click();
  await sheet(p).getByLabel('说说看').fill('自动测试的反馈');
  await sheet(p).locator('input[type=file]').setInputFiles('e2e/costco.jpg');
  await expect(sheet(p).locator('.fb-picture')).toHaveCount(1);
  await sheet(p).getByRole('button', { name: '发送' }).click();
  await expect(p.getByText('收到，谢谢！')).toBeVisible();
  await p.getByRole('button', { name: '意见反馈' }).click();
  await expect(sheet(p).locator('.fb-list li')).toHaveText([/自动测试的反馈.*已收到/s]);
});

test('own names for families, and the one the app opens with', async ({ phone }) => {
  const { mum, dad } = await together(phone);
  const nick = (p: Page) => p.getByLabel(/^我给这个家起的名字/);
  const first = (p: Page) => p.locator('.primary-family');
  const saved = (p: Page) => expect(p.locator('.conn')).toHaveText('实时同步');
  /** closed and opened again, not just reloaded */
  const reopen = async (p: Page) => {
    await p.evaluate(() => sessionStorage.clear());
    await p.reload();
  };
  await tab(mum, '家庭');
  await expect(first(mum)).toHaveCount(0); // nothing to choose from yet
  await nick(mum).fill('小家');
  await nick(mum).blur();
  await expect(mum.locator('.family-name')).toContainText('小家');
  await saved(mum);
  await expect(dad.locator('.family-name')).toContainText('测试之家');

  await mum.getByRole('button', { name: '切换家庭' }).click();
  await createFamily(mum, '外婆家', '女儿');
  await tab(mum, '家庭');
  await mum.getByRole('button', { name: '切换家庭' }).click();
  await mum.locator('.item-main', { hasText: '小家' }).click();
  await expect(mum.locator('.family-name')).toContainText('小家');
  await tab(mum, '家庭');
  await expect(first(mum)).toHaveText('小家'); // of the two she created the first one, without choosing

  // looking into the other family: a reload stays there, the next start does not
  await mum.getByRole('button', { name: '切换家庭' }).click();
  await expect(mum.locator('.item', { hasText: '小家' })).toContainText('默认');
  await mum.locator('.item-main', { hasText: '外婆家' }).click();
  await expect(mum.locator('.family-name')).toContainText('外婆家');
  await mum.reload();
  await expect(mum.locator('.family-name')).toContainText('外婆家');
  await reopen(mum);
  await expect(mum.locator('.family-name')).toContainText('小家');

  // the other one instead: the first is no longer it
  await tab(mum, '家庭');
  await mum.getByRole('button', { name: '切换家庭' }).click();
  await mum.locator('.item-main', { hasText: '外婆家' }).click();
  await tab(mum, '家庭');
  await expect(first(mum)).toContainText('小家');
  if (process.env.SHOTS) await first(mum).scrollIntoViewIfNeeded().then(() => mum.screenshot({ path: `${process.env.SHOTS}/p1.png` }));
  await mum.getByRole('button', { name: '改成「外婆家」' }).click();
  await expect(first(mum)).toHaveText('外婆家'); // and there is no way to have none
  await saved(mum);
  await mum.getByRole('button', { name: '切换家庭' }).click();
  await expect(mum.locator('.item', { hasText: '小家' })).not.toContainText('默认');
  await mum.locator('.item-main', { hasText: '小家' }).click();
  await expect(mum.locator('.family-name')).toContainText('小家');
  await reopen(mum);
  await expect(mum.locator('.family-name')).toContainText('外婆家');
});

test('the family to start with follows the account to another phone', async ({ phone }) => {
  const p = await phone();
  const email = await signIn(p);
  await createFamily(p, '甲家', '我');
  await tab(p, '家庭');
  await p.getByRole('button', { name: '切换家庭' }).click();
  await createFamily(p, '乙家', '我');
  await tab(p, '家庭');
  await p.getByLabel(/^我给这个家起的名字/).fill('公寓');
  await p.getByLabel(/^我给这个家起的名字/).blur();
  await p.getByRole('button', { name: '改成「公寓」' }).click();
  await expect(p.locator('.primary-family')).toHaveText('公寓');
  await expect(p.locator('.conn')).toHaveText('实时同步');
  const other = await phone();
  await signIn(other, email);
  await expect(other.locator('.family-name')).toContainText('公寓');
});

test('someone in another family still starts with the one they created', async ({ phone }) => {
  const mum = await phone();
  await signIn(mum);
  await createFamily(mum, '妈妈家', '妈妈');
  await tab(mum, '家庭');
  const code = (await mum.locator('.invite-code').innerText()).trim();
  const kid = await phone();
  const email = await signIn(kid);
  await createFamily(kid, '自己家', '孩子');
  await kid.goto(`./#join=${code}`);
  await kid.reload();
  await kid.getByRole('button', { name: /加入这个家庭/ }).click();
  await kid.getByRole('button', { name: '加入', exact: true }).click();
  await kid.getByRole('button', { name: '开始用' }).click();
  await expect(kid.locator('.family-name')).toContainText('妈妈家');
  // on a new phone nothing asks which one
  const other = await phone();
  await signIn(other, email);
  await expect(other.locator('.family-name')).toContainText('自己家');
});

test('both say how much of a dish they ate, and see the same', async ({ phone }) => {
  const { mum, dad } = await together(phone);
  const open = async (p: Page) => {
    await tab(p, '家庭');
    await p.getByText('显示每道菜的营养').click();
    await tab(p, '菜单');
  };
  await open(mum);
  await open(dad);
  await mum.locator('.agenda-day').first().getByRole('button', { name: /加菜/ }).click();
  await sheet(mum).getByRole('button', { name: '午餐' }).click();
  await sheet(mum).getByRole('button', { name: /番茄炒蛋/ }).click();
  for (const p of [mum, dad]) {
    await expect(p.locator('.meal-head')).toHaveText(['午餐']);
    await p.locator('.day-intake').first().click();
  }
  const part = (p: Page) => sheet(p).getByRole('group', { name: /「番茄炒蛋」/ });
  await part(mum).getByRole('button', { name: '多一点' }).click();
  await expect(part(mum)).toContainText('60%');
  await expect(part(dad)).toContainText('40%');
  await part(dad).getByRole('button', { name: '少一点' }).click();
  await expect(part(dad)).toContainText('30%');
  await expect(part(mum)).toContainText('60%');
  await expect(sheet(mum)).toContainText('剩 10%');
  // in quick succession
  for (let i = 0; i < 3; i++) await part(dad).getByRole('button', { name: '少一点' }).click();
  await expect(part(dad)).toContainText('0%');
  await expect(part(mum)).toContainText('60%');
  await expect(mum.getByText('出错了')).toHaveCount(0);
  await expect(dad.getByText('出错了')).toHaveCount(0);
});

test('a recipe of another family can be copied into ours', async ({ phone }) => {
  const { mum, dad } = await together(phone);
  const borrow = (p: Page) => p.getByRole('button', { name: '从别的家拿菜谱' });
  await tab(dad, '做菜');
  await expect(borrow(dad)).toHaveCount(0); // in one family only
  await dad.getByRole('button', { name: '添加我的菜谱' }).click();
  await sheet(dad).getByLabel('菜名').fill('奶奶的炖蛋');
  await sheet(dad).getByLabel(/^食材/).fill('鸡蛋 2个');
  await sheet(dad).getByRole('button', { name: '保存菜谱' }).click();
  await expect(sheet(dad)).toContainText('奶奶的炖蛋');
  await expect(dad.locator('.conn')).toHaveText('实时同步');

  await tab(mum, '家庭');
  await mum.getByRole('button', { name: '切换家庭' }).click();
  await createFamily(mum, '小家', '女儿');
  await tab(mum, '做菜');
  await borrow(mum).click();
  await expect(sheet(mum)).toContainText('抄一份到「小家」');
  await expect(sheet(mum).getByRole('region', { name: '测试之家' })).toContainText('奶奶的炖蛋');
  await sheet(mum).getByRole('button', { name: '把奶奶的炖蛋加到我家' }).click();
  await expect(sheet(mum).locator('.explore-mine')).toHaveText('已加');
  await expect(mum.locator('.conn')).toHaveText('实时同步');

  // ours to change; theirs stays as it was
  await sheet(mum).locator('.item-main', { hasText: '奶奶的炖蛋' }).click();
  await sheet(mum).getByRole('button', { name: '编辑', exact: true }).click();
  await sheet(mum).getByLabel('菜名').fill('小家炖蛋');
  await sheet(mum).getByRole('button', { name: '保存菜谱' }).click();
  await expect(sheet(mum)).toContainText('小家炖蛋');
  await mum.reload();
  await mum.getByRole('tab', { name: /^全部/ }).click();
  await expect(mum.locator('.card.recipe', { hasText: '小家炖蛋' })).toBeVisible();
  await borrow(mum).click();
  await expect(sheet(mum).locator('.explore-mine')).toHaveText('已加'); // still known under the new name
  await expect(sheet(dad)).toContainText('奶奶的炖蛋');
});

const makeAdmin = (email: string) => fetch(`${SERVER}/test/admin?email=${email}`);
const shot = async (p: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await p.waitForTimeout(400); // the sheet has slid in
  await p.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};

async function writeRecipe(p: Page, title: string, steps = '打散鸡蛋。\n小火蒸十分钟。') {
  await tab(p, '做菜');
  await p.getByRole('button', { name: '添加我的菜谱' }).click();
  await sheet(p).getByLabel('菜名').fill(title);
  await sheet(p).getByLabel(/^食材/).fill('鸡蛋 2个');
  await sheet(p).getByLabel(/^做法|^步骤/).fill(steps);
  await sheet(p).getByRole('button', { name: '保存菜谱' }).click();
  await expect(sheet(p)).toContainText(title);
  await expect(p.locator('.conn')).toHaveText('实时同步');
}
const shareEntry = (p: Page) => sheet(p).getByRole('button', { name: /^分享到探索/ });
const adminEntry = (p: Page) => p.getByRole('button', { name: /^管理员/ });

// the admins' list is everybody's, other tests running at the same time included: go by the dish, not by how many
test('a shared recipe is seen by others only after an admin approved it, and can be taken down', async ({ phone }) => {
  test.setTimeout(90_000); // three phones, and the whole way of a dish
  const { mum, dad } = await together(phone);
  const boss = await phone();
  await makeAdmin(await signIn(boss));
  await createFamily(boss, '管理员家', '管');
  await boss.reload();
  await tab(boss, '家庭');
  await expect(adminEntry(boss)).toBeVisible();
  await expect(adminEntry(mum)).toHaveCount(0); // mum is on the same page

  // the preview is what gets sent
  await writeRecipe(mum, '云朵蒸蛋');
  await shareEntry(mum).click();
  await expect(sheet(mum).getByRole('region', { name: '别人会看到的内容' })).toContainText('小火蒸十分钟');
  await sheet(mum).getByLabel(/^署名/).fill('小厨');
  await shot(mum, 'share-form');
  await sheet(mum).getByRole('button', { name: '提交审核' }).click();
  await expect(shareEntry(mum)).toContainText('等管理员审核');

  // the rest of the family cannot offer it a second time
  await tab(dad, '做菜');
  await dad.getByRole('tab', { name: /^全部/ }).click();
  await dad.locator('.card.recipe', { hasText: '云朵蒸蛋' }).click();
  await shareEntry(dad).click();
  await sheet(dad).getByRole('button', { name: '提交审核' }).click();
  await expect(dad.getByText('家里已经有人分享了这道菜')).toBeVisible();

  // not in Explore yet; the admin corrects it and lets it in
  const explore = async (p: Page) => {
    await p.reload();
    await tab(p, '做菜');
    await p.getByRole('button', { name: /^探索新菜/ }).click();
    await sheet(p).getByRole('searchbox').fill('云朵');
  };
  await explore(boss);
  await expect(sheet(boss)).toContainText('没有找到这样的菜');
  await sheet(boss).getByRole('button', { name: '关闭' }).click();
  await expect(boss.getByRole('navigation').getByRole('button', { name: '家庭' }).locator('.tab-badge')).toHaveText(/^[1-9]/);
  await tab(boss, '家庭');
  await expect(adminEntry(boss)).toContainText(/[1-9]\d* 道分享的菜等你处理/);
  await shot(boss, 'admin-entry');
  await adminEntry(boss).click();
  await shot(boss, 'admin-list');
  await sheet(boss).locator('.item-main', { hasText: '云朵蒸蛋' }).click();
  await expect(sheet(boss)).toContainText('署名：小厨');
  await expect(sheet(boss).getByRole('button', { name: '退回' })).toBeDisabled(); // not without a reason
  await shot(boss, 'admin-review');
  await sheet(boss).getByRole('button', { name: '改一改内容' }).click();
  await sheet(boss).getByLabel('菜名').fill('云朵水蒸蛋');
  await sheet(boss).getByRole('button', { name: '保存菜谱' }).click();
  await sheet(boss).getByRole('button', { name: '按修改后的通过' }).click();
  await expect(sheet(boss).getByRole('tab', { name: /^待审核/ })).toBeVisible();
  await expect(sheet(boss).locator('.item', { hasText: /云朵/ })).toHaveCount(0);

  // mum hears of it once, on any device
  const news = mum.getByRole('region', { name: '你分享的菜有消息' });
  const cook = async () => {
    await mum.reload();
    await tab(mum, '做菜');
    await expect(mum.locator('.conn')).toHaveText('实时同步');
  };
  await cook();
  await expect(news).toContainText('「云朵水蒸蛋」通过了');
  await shot(mum, 'news-published');
  await news.getByRole('button', { name: '知道了' }).click();
  await expect(news).toHaveCount(0);

  // others see it, with the name, and make it theirs
  await explore(boss);
  await expect(sheet(boss)).toContainText('用户分享');
  await shot(boss, 'explore-shared');
  await sheet(boss).locator('.item-main', { hasText: '云朵水蒸蛋' }).click();
  await expect(sheet(boss)).toContainText('来自用户：小厨');
  await sheet(boss).getByRole('button', { name: '举报' }).click();
  await sheet(boss).getByRole('button', { name: '做法有错或不安全' }).click();
  await shot(boss, 'report');
  await sheet(boss).getByRole('button', { name: '提交举报' }).click();
  await expect(boss.getByText('收到，管理员会看')).toBeVisible();
  await boss.waitForTimeout(300);
  await sheet(boss).getByRole('button', { name: '加到我家' }).click();
  await expect(sheet(boss).getByRole('button', { name: '编辑', exact: true })).toBeVisible();
  await expect(shareEntry(boss)).toHaveCount(0); // not theirs to share
  await expect(boss.locator('.conn')).toHaveText('实时同步');
  // in the family it came from it is no news
  await explore(dad);
  await expect(sheet(dad).locator('.explore-mine')).toHaveText('已加');

  // one more family cooks it
  await cook();
  await expect(news).toContainText('有 1 家把你的「云朵水蒸蛋」加到了自己家');
  await news.getByRole('button', { name: '去看看' }).click();
  await expect(sheet(mum).locator('.item', { hasText: '云朵水蒸蛋' })).toContainText('已在探索里 · 1 家加了');
  await shot(mum, 'news-families');
  await sheet(mum).getByRole('button', { name: '关闭' }).click();
  await expect(news).toHaveCount(0);

  // reported: taken down with a reason, which the author gets to see
  await boss.reload();
  await tab(boss, '家庭');
  await adminEntry(boss).click();
  await sheet(boss).getByRole('tab', { name: /^被举报/ }).click();
  await sheet(boss).locator('.item-main', { hasText: '云朵水蒸蛋' }).click();
  await expect(sheet(boss)).toContainText('做法有错或不安全');
  await sheet(boss).getByLabel('写给分享的人').fill('没写加多少水');
  await sheet(boss).getByRole('button', { name: '下架' }).click();
  await expect(sheet(boss)).toContainText('没有被举报的菜'); // no other test reports anything
  await cook();
  await expect(news).toContainText('「云朵水蒸蛋」没有通过：没写加多少水');
  await explore(mum);
  await expect(sheet(mum)).toContainText('没有找到这样的菜');
  await sheet(mum).getByRole('button', { name: '我分享的菜（1 道没有通过）' }).click();
  await sheet(mum).locator('.item-main', { hasText: '云朵水蒸蛋' }).click();
  await expect(sheet(mum).getByRole('status')).toContainText('没写加多少水');
  await shot(mum, 'share-returned');
  await sheet(mum).getByRole('button', { name: '重新提交' }).click();
  await expect(sheet(mum).locator('.item', { hasText: '云朵蒸蛋' })).toContainText('等管理员审核');

  // the copy the other family added is still there
  await boss.reload();
  await tab(boss, '做菜');
  await boss.getByRole('tab', { name: /^全部/ }).click();
  await expect(boss.locator('.card.recipe', { hasText: '云朵水蒸蛋' })).toBeVisible();
});

test('a shared recipe can be taken back, also after it was deleted at home', async ({ phone }) => {
  const mum = await phone();
  await signIn(mum);
  await createFamily(mum, '撤下之家', '妈妈');
  await writeRecipe(mum, '还没写完', '');
  await shareEntry(mum).click();
  await expect(sheet(mum)).toContainText('先把食材和步骤写上');
  await expect(sheet(mum).getByRole('button', { name: '提交审核' })).toBeDisabled();
  await sheet(mum).getByRole('button', { name: '关闭' }).click();
  await sheet(mum).getByRole('button', { name: '关闭' }).click();

  await writeRecipe(mum, '月亮蒸蛋');
  await shareEntry(mum).click();
  await sheet(mum).getByRole('button', { name: '提交审核' }).click();
  await expect(shareEntry(mum)).toContainText('等管理员审核');
  await sheet(mum).getByRole('button', { name: '删除菜谱' }).click();
  await mum.locator('.dialog').getByRole('button', { name: '删除' }).click();
  await expect(mum.locator('.sheet')).toHaveCount(0);
  await mum.getByRole('button', { name: /^探索新菜/ }).click();
  await sheet(mum).getByRole('button', { name: '我分享的菜（1）' }).click();
  await sheet(mum).locator('.item-main', { hasText: '月亮蒸蛋' }).click();
  await sheet(mum).getByRole('button', { name: '撤下' }).click();
  await mum.locator('.dialog').getByRole('button', { name: '撤下' }).click();
  await expect(sheet(mum)).toContainText('你还没有分享过菜');
});

test('sharing is suggested for own dishes, and not again after a no', async ({ phone }) => {
  test.setTimeout(60_000);
  const mum = await phone();
  await signIn(mum);
  await createFamily(mum, '提示之家', '妈妈');
  const hint = sheet(mum).getByRole('note');
  await writeRecipe(mum, '星星蒸蛋');
  await expect(hint).toHaveCount(0); // not cooked yet

  // in Explore, as long as nothing was offered; the way to it stays at the bottom
  const explore = async () => {
    await mum.reload();
    await tab(mum, '做菜');
    await mum.getByRole('button', { name: /^探索新菜/ }).click();
    await expect(sheet(mum).getByRole('button', { name: /^分享我家的菜|^我分享的菜/ })).toBeVisible();
  };
  await explore();
  await expect(hint).toContainText('你家有 1 道自己写的菜');
  await shot(mum, 'hint-explore');
  await hint.getByRole('button', { name: '不用了' }).click();
  await explore();
  await expect(hint).toHaveCount(0);

  // on the dish, once it was cooked twice
  const open = async () => {
    await mum.reload();
    await tab(mum, '做菜');
    await mum.getByRole('tab', { name: /^全部/ }).click();
    await mum.locator('.card.recipe', { hasText: '星星蒸蛋' }).click();
  };
  for (let i = 0; i < 2; i++) {
    await open();
    await expect(hint).toHaveCount(0);
    await sheet(mum).getByRole('button', { name: '做完了，扣库存' }).click();
    await sheet(mum).getByRole('button', { name: '确认扣减' }).click();
    await expect(mum.getByText(/已更新库存/)).toBeVisible();
    await expect(mum.locator('.conn')).toHaveText('实时同步');
  }
  await open();
  await expect(hint).toContainText('做过 2 次了');
  await shot(mum, 'hint-dish');

  // picked from the list, and offered
  await explore();
  await sheet(mum).getByRole('button', { name: '分享我家的菜' }).click();
  await expect(sheet(mum).getByRole('region', { name: '可以分享的' })).toContainText('做过 2 次');
  await shot(mum, 'share-pick');
  await sheet(mum).locator('.item-main', { hasText: '星星蒸蛋' }).click();
  await sheet(mum).getByRole('button', { name: '提交审核' }).click();
  await expect(sheet(mum).locator('.item', { hasText: '星星蒸蛋' })).toContainText('等管理员审核');
  await expect(sheet(mum).getByRole('region', { name: '可以分享的' })).toHaveCount(0);
  await open();
  await expect(shareEntry(mum)).toContainText('等管理员审核');
  await expect(hint).toHaveCount(0);
});

const problemsEntry = (p: Page) => p.getByRole('button', { name: /^报错记录/ });
const problem = (p: Page, text: string) => sheet(p).locator('.problem').filter({ hasText: text });

test('what goes wrong on a phone reaches the admin, who can tick it off', async ({ phone }) => {
  const boss = await phone();
  await makeAdmin(await signIn(boss));
  await createFamily(boss, '管家', '管');

  // not even signed in yet: the code is wrong
  const guest = await phone();
  await guest.getByLabel('邮箱').fill(newEmail());
  await guest.getByRole('button', { name: '发送验证码' }).click();
  await guest.getByLabel('邮件里的验证码').fill('00000000');
  const told = guest.waitForResponse((r) => r.url().endsWith('/rpc/report_errors'));
  await guest.getByRole('button', { name: '登录', exact: true }).click();
  await expect(guest.locator('.banner.bad')).toBeVisible();
  expect((await told).ok()).toBe(true);

  // a page that cannot be drawn says so, and the rest of the app stays
  const p = await phone();
  const email = await signIn(p);
  await createFamily(p, '出错之家', '试');
  await tab(p, '库存');
  await add(p, '鸡蛋 3个');
  await tab(p, '购物');
  const mark = `boom${randomUUID().slice(0, 4).replace(/[0-9]/g, 'z')}`;
  await p.evaluate((m) => {
    const realMap = Array.prototype.map;
    Object.assign(window, { heal: () => (Array.prototype.map = realMap) });
    // drawing the stock page is the only thing that will meet this
    Array.prototype.map = function (this: unknown[], ...a: Parameters<typeof realMap>) {
      const out = realMap.apply(this, a);
      const rows = !!(out[0] as { $$typeof?: unknown } | null | undefined)?.$$typeof;
      if (rows && location.hash === '#/inventory' && this.some((x) => (x as { name?: string } | null)?.name === '鸡蛋')) throw new Error(`${m} 鸡蛋 ${'me@example.test'}`);
      return out as never;
    } as typeof realMap;
  }, mark);
  const reported = p.waitForResponse((r) => r.url().endsWith('/rpc/report_errors'));
  await tab(p, '库存');
  await expect(p.getByRole('alert')).toContainText('这一页没能显示出来');
  await reported;
  await shot(p, 'crash-page');
  await p.evaluate(() => (window as unknown as { heal(): void }).heal());
  await p.getByRole('button', { name: '重试' }).click();
  await expect(stock(p, '鸡蛋')).toBeVisible();

  await boss.reload();
  await tab(boss, '家庭');
  await problemsEntry(boss).click();
  await expect(problem(boss, 'login.verify').or(problem(boss, 'server.auth.verify')).first()).toBeVisible();
  const row = problem(boss, mark);
  await expect(row).toContainText('崩溃');
  await expect(row).toContainText('page.inventory');
  await row.locator('.item-main').click();
  await expect(row.locator('pre')).toContainText('signed-in');
  await expect(row.locator('pre')).not.toContainText('鸡蛋');
  await expect(row.locator('pre')).not.toContainText('example.test');
  await expect(row.locator('pre')).not.toContainText(email);
  await shot(boss, 'problems');
  await row.getByRole('button', { name: '处理好了' }).click();
  await expect(row).toHaveCount(0);
  await sheet(boss).getByRole('tab', { name: /^已处理/ }).click();
  await expect(row).toBeVisible();
  await closeSheet(boss);
  await tab(p, '家庭');
  await expect(problemsEntry(p)).toHaveCount(0); // for admins only
});
const closeSheet = async (p: Page) => {
  await sheet(p).getByRole('button', { name: '关闭' }).click();
  await expect(p.locator('.sheet')).toHaveCount(0);
};

test('an app that does not start says so, and tells once it runs', async ({ phone }) => {
  const p = await phone();
  await expect(p.getByLabel('邮箱')).toBeVisible();
  await p.evaluate(async () => {
    // the offline copy would start it all the same
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    for (const k of await caches.keys()) await caches.delete(k);
  });
  await p.route(/assets\/index-.*\.js/, (r) => r.abort());
  await p.reload();
  await expect(p.getByText('Cooktell 没能打开')).toBeVisible();
  await shot(p, 'boot');
  await p.unroute(/assets\/index-.*\.js/);
  const told = p.waitForRequest((r) => r.url().endsWith('/rpc/report_errors') && !!r.postData()?.includes('"boot"'));
  await p.getByRole('button', { name: '再试一次' }).click();
  await expect(p.getByLabel('邮箱')).toBeVisible();
  await told;
});

test('the privacy text can be read before signing in, and by its own address', async ({ phone }) => {
  const p = await phone();
  await p.getByRole('button', { name: '隐私说明' }).click();
  await expect(sheet(p)).toContainText('会存什么');
  await shot(p, 'privacy');
  const q = await phone('#/privacy');
  await expect(q.getByRole('heading', { name: '隐私说明' })).toBeVisible();
  await q.getByRole('tab', { name: 'EN' }).click();
  await expect(q.getByRole('heading', { name: 'How to delete it' })).toBeVisible();
  await q.getByRole('button', { name: 'Open Cooktell' }).click();
  await expect(q.getByLabel('Email')).toBeVisible();
});

test('somebody can delete their account, and the family they shared goes on', async ({ phone }) => {
  const { mum, dad } = await together(phone);
  await tab(mum, '库存');
  await add(mum, '鸡蛋 3个');
  await tab(dad, '库存');
  await expect(amountOf(dad, '鸡蛋')).toContainText('3');

  await tab(mum, '家庭');
  await mum.getByRole('button', { name: '删除账号' }).click();
  const go = sheet(mum).getByRole('button', { name: '永久删除' });
  await expect(go).toBeDisabled();
  await shot(mum, 'delete-account');
  await sheet(mum).getByLabel(/^输入/).fill('删除');
  await go.click();
  await expect(mum.getByLabel('邮箱')).toBeVisible(); // signed out
  const left = await mum.evaluate(() => Object.keys(localStorage).filter((k) => /snapshot|queue|families|auth/.test(k)));
  expect(left).toEqual([]);

  await expect(amountOf(dad, '鸡蛋')).toContainText('3');
  await tab(dad, '家庭');
  await expect(dad.locator('.members li')).toHaveCount(1);
  await expect(dad.locator('.members li')).toContainText('创建者');
});

test('both take the food for the same dish: it goes once', async ({ phone }) => {
  const { mum, dad } = await together(phone);
  await tab(mum, '库存');
  await add(mum, '鸡蛋 10个、番茄 10个');
  await tab(mum, '菜单');
  await mum.locator('.agenda-day').first().getByRole('button', { name: /加菜/ }).click();
  await sheet(mum).getByRole('button', { name: /番茄炒蛋/ }).click();
  await tab(dad, '菜单');
  const cook = (p: Page) => p.locator('.meal', { hasText: '番茄炒蛋' }).getByRole('button', { name: '扣食材' });
  await expect(cook(dad)).toBeVisible();
  // taken back and cooked again, it counts again
  const eggs = async () => {
    await tab(mum, '库存');
    return amountOf(mum, '鸡蛋').innerText();
  };
  await cook(mum).click();
  await expect(mum.locator('.meal')).toContainText('做过了');
  await mum.getByRole('button', { name: '撤销' }).click();
  await expect(cook(mum)).toBeVisible();
  await expect(cook(dad)).toBeVisible();
  expect(await eggs()).toBe('10个');
  await tab(mum, '菜单');
  await dad.context().setOffline(true); // so that his is sure to come second
  await cook(mum).click();
  await cook(dad).click();
  await expect(mum.locator('.meal')).toContainText('做过了');
  await tab(mum, '库存');
  await expect(amountOf(mum, '鸡蛋')).not.toHaveText('10个');
  const left = await eggs();
  await dad.context().setOffline(false);
  await tab(dad, '库存');
  await expect(dad.locator('.conn')).toHaveText('实时同步', { timeout: 15_000 });
  for (const p of [mum, dad]) await expect(amountOf(p, '鸡蛋')).toHaveText(left);

  await mum.reload();
  await expect(amountOf(mum, '鸡蛋')).toHaveText(left);
});

test('a deletion that waited for the network leaves what was added since', async ({ phone }) => {
  const { mum, dad } = await together(phone);
  for (const p of [mum, dad]) await tab(p, '购物');
  await add(mum, '牛奶 1瓶');
  await expect(toBuy(dad, '牛奶')).toBeVisible();
  await dad.context().setOffline(true);
  await toBuy(dad, '牛奶').getByRole('button', { name: /删除/ }).click();
  await expect(toBuy(dad, '牛奶')).toHaveCount(0);
  await add(mum, '牛奶 2瓶');
  await expect(toBuy(mum, '牛奶')).toContainText('3瓶');
  await dad.waitForTimeout(5_500); // it has to be a late one
  await dad.context().setOffline(false);
  for (const p of [dad, mum]) await expect(toBuy(p, '牛奶')).toContainText('2瓶', { timeout: 15_000 });
});

test('removed while offline: says so, and what is lost', async ({ phone }) => {
  const { mum, dad } = await together(phone);
  await tab(dad, '库存');
  await dad.context().setOffline(true);
  await add(dad, '香蕉 6个');
  await tab(mum, '家庭');
  await mum.getByRole('button', { name: '移除 爸爸' }).click();
  await mum.getByRole('alertdialog').getByRole('button', { name: '移除' }).click();
  await expect(mum.locator('.members li')).toHaveCount(1);
  await dad.context().setOffline(false);
  await expect(dad.getByText('你已经不在「测试之家」里了，有 1 项还没同步的改动没能保存')).toBeVisible({ timeout: 15_000 });
});

test('something deleted on the other phone while it is being edited', async ({ phone }) => {
  const { mum, dad } = await together(phone);
  for (const p of [mum, dad]) await tab(p, '库存');
  await add(mum, '苹果 3个');
  await stock(dad, '苹果').locator('.item-main').click();
  await expect(sheet(dad)).toBeVisible();
  await stock(mum, '苹果').locator('.item-main').click();
  await sheet(mum).getByRole('button', { name: '删除', exact: true }).click();
  await expect(dad.getByText('家里有人刚把「苹果」删掉了')).toBeVisible();
  await expect(mum.getByText('家里有人刚把')).toHaveCount(0); // not about one's own
});
