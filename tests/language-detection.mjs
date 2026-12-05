import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:18765/';
const browser = await chromium.launch();
try {
  for (const [locale, expected] of [['zh-TW','zh-Hant'], ['en-US','en'], ['ja-JP','en']]) {
    const context = await browser.newContext({ locale, viewport: { width: 390, height: 844 } });
    await context.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
    const page = await context.newPage();
    await page.goto(base + '?demo&noguide');
    await page.waitForSelector('#h-new');
    assert.equal(await page.locator('html').getAttribute('lang'), expected, locale);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${locale}: overflow`);
    const toggle = page.locator('.lang-toggle');
    const box = await toggle.boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44);
    assert.equal(await toggle.evaluate(el => { const r=el.getBoundingClientRect(); return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2) === el; }), true);
    await page.screenshot({path:`/workspace/ui-polish-2026-12/shots/loveletter/lang-${locale}.png`, fullPage:true});
    await toggle.click();
    const switched = expected === 'en' ? 'zh-Hant' : 'en';
    assert.equal(await page.locator('html').getAttribute('lang'), switched);
    await page.reload();
    await page.waitForSelector('.lang-toggle');
    assert.equal(await page.locator('html').getAttribute('lang'), switched, 'stored choice persists');
    await context.close();
  }
  const context = await browser.newContext({ locale: 'ja-JP' });
  await context.addInitScript(() => Object.defineProperty(navigator, 'languages', {get: () => ['ja-JP','zh-Hant']}));
  const page = await context.newPage();
  await page.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
  await page.goto(base + '?demo&noguide');
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-Hant', 'Chinese in language list');
  await context.close();
  console.log('language detection and persistence passed');
} finally { await browser.close(); }
