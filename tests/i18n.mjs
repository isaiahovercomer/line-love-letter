import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:18765/';
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 390, height: 844 } });
  await context.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
  const page = await context.newPage();
  await page.goto(base + '?demo=write&new&noguide');
  await page.waitForSelector('#w-send');
  assert.equal(await page.locator('html').getAttribute('lang'), 'en', 'English browser language selects English');
  assert.match(await page.locator('#w-send').innerText(), /save/i);
  assert.equal(await page.evaluate(() => translateBackendError('請填寫活動名稱')), 'Enter an activity name.');
  assert.equal(await page.evaluate(() => translateBackendError('unknown error')), 'unknown error');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'English mobile page must not overflow');
  await page.locator('.lang-toggle').click();
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-Hant');
  await page.reload();
  await page.waitForSelector('#w-send');
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-Hant', 'language choice persists');
  await page.locator('.lang-toggle').click();
  const untranslated = await page.locator('#app').evaluate(root => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const found = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.parentElement || !node.parentElement.getClientRects().length) continue;
      if (node.parentElement.closest('.paper, .verse-picks, .actname, .lang-toggle')) continue;
      // Demo names, activity title and description are user-supplied data.
      const demoData = ['陳怡君', '冬天的第一個問候', '寫一封悄悄話給你想感謝的弟兄姊妹，可以附一張照片。12/24 前都可以寫。', '王小明', '林志豪'];
      if (/[\u3400-\u9fff]/.test(node.textContent) && !demoData.includes(node.textContent.trim())) found.push(node.textContent.trim());
    }
    return found;
  });
  assert.equal(untranslated.length, 0, 'visible interface text should be translated (review excludes for user data)');
  await page.goto(base + '?demo&noguide');
  await page.waitForSelector('#h-new');
  const homeText = await page.locator('#app').innerText();
  assert.doesNotMatch(homeText, /還沒寫過信|開放寫信|已截止|已停止/, 'home interface statuses must be translated');
  await page.getByRole('button', { name: 'Guide', exact: true }).click();
  assert.equal(await page.locator('.guide h3').innerText(), 'Create an activity');
  for (let i = 0; i < 5; i++) {
    assert.doesNotMatch(await page.locator('.guide').innerText(), /[\u3400-\u9fff]/, 'English guide must not contain Chinese');
    if (i < 4) await page.locator('[data-g=next]').click();
  }
  await page.locator('[data-g=next]').click();
  await page.locator('#h-new').click();
  await page.waitForSelector('#a-title');
  assert.equal(await page.locator('label[for=a-title]').innerText(), 'Activity name');
  assert.equal(await page.locator('#a-title').getAttribute('placeholder'), 'For example: A winter greeting');
  await page.locator('.lang-toggle').click();
  assert.equal(await page.locator('label[for=a-title]').innerText(), '活動名稱');
  await page.locator('.lang-toggle').click();
  assert.equal(await page.locator('label[for=a-title]').innerText(), 'Activity name');
  console.log('i18n: passed');
} finally { await browser.close(); }
