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
      if (/[\u3400-\u9fff]/.test(node.textContent)) found.push(node.textContent.trim());
    }
    return found;
  });
  assert.equal(untranslated.length, 0, 'visible interface text should be translated (review excludes for user data)');
  console.log('i18n: passed');
} finally { await browser.close(); }
