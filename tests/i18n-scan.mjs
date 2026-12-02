import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:18765/';
const browser = await chromium.launch();
const context = await browser.newContext({ locale: 'en-US', viewport: { width: 390, height: 844 } });
await context.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
const page = await context.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
async function scan(label, exclude = '') {
  const result = await page.locator('#app').evaluate((root, extra) => {
    const excluded = ['.lang-toggle', '.who', '.paper', '.act', '.letter-row', '.pair', '.roster-list .nm', '.co-list .nm', '.co-cands', '.ma-main', '.verse-picks', '.pv-card', '.env-stage', extra].filter(Boolean).join(',');
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const found = [];
    while (walker.nextNode()) {
      const el = walker.currentNode.parentElement;
      if (!el || !el.getClientRects().length || el.closest(excluded)) continue;
      if (/[\u3400-\u9fff]/.test(walker.currentNode.textContent)) found.push(el.tagName + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ').join('.') : '') + (el.id ? '#' + el.id : ''));
    }
    const attrs = [];
    root.querySelectorAll('[aria-label], [title], [placeholder]').forEach(el => {
      if (!el.getClientRects().length || el.closest(excluded) || el.id === 'w-sign') return;
      for (const attr of ['aria-label', 'title', 'placeholder']) if (/[\u3400-\u9fff]/.test(el.getAttribute(attr) || '')) attrs.push(el.tagName + '#' + el.id + ':' + attr);
    });
    return { found, attrs, overflow: document.documentElement.scrollWidth > innerWidth };
  }, exclude);
  assert.deepEqual(result.found, [], `${label}: untranslated visible interface selectors`);
  assert.deepEqual(result.attrs, [], `${label}: untranslated interface attributes`);
  assert.equal(result.overflow, false, `${label}: horizontal overflow`);
}
try {
  for (const [path, ready, exclude] of [
    ['?demo&noguide', '#h-new', ''],
    ['?demo=bind&noguide', '#b-name', ''],
    ['?demo=write&new&noguide', '#w-send', '.sent-list, h2, p.muted.small'],
    ['?demo=letter&noguide', '#l-open', '.center.muted.small, h2'],
    ['?demo=mine&noguide', '#ml-list', ''],
    ['?demo=received&noguide', '#rv-list', ''],
    ['?demo=mydata&noguide', '#m-edit', '.card > p:first-child'],
    ['?demo=admin&overview=1&noguide', '#ov-list', '#ov-list'],
    ['?demo&install=1', '#go-platform', '']
  ]) {
    await page.goto(base + path); await page.waitForSelector(ready); await scan(path, exclude);
  }
  await page.goto(base + '?demo=write&new&noguide'); await page.waitForSelector('#w-send');
  const smallTargets = await page.locator('#app button').evaluateAll(buttons => buttons.filter(el => { const r = el.getBoundingClientRect(); return r.width && r.height && (r.width < 44 || r.height < 44); }).map(el => el.id || el.className || el.tagName));
  assert.deepEqual(smallTargets, [], 'visible writing controls have 44px touch targets');
  await page.goto(base + '?demo=letter&noguide'); await page.waitForSelector('#l-open');
  await page.locator('#l-open').click(); await page.waitForSelector('#l-pass');
  assert.match(await page.locator('#l-reply').innerText(), /^✉️ Reply to /);
  await scan('opened letter', '#l-reply');
  await page.goto(base + '?demo=write&new&noguide'); await page.waitForSelector('#w-send');
  await page.locator('.foot').getByRole('button', { name: 'Guide' }).click();
  for (let i = 0; i < 9; i++) {
    assert.doesNotMatch(await page.locator('.guide').innerText(), /[\u3400-\u9fff]/, 'writer guide is English');
    if (i < 8) await page.locator('[data-g=next]').click();
  }
  await page.locator('[data-g=next]').click();
  await page.goto(base + '?demo&noguide'); await page.waitForSelector('[data-act]');
  await page.locator('#h-sel').click(); await scan('activity selection'); await page.locator('#h-seldone').click();
  await page.locator('[data-act]').first().click(); await page.waitForSelector('#d-share');
  await scan('activity detail', 'h2');
  await page.locator('#d-tpl').click(); await scan('template form', 'h2');
  await page.locator('#t-cancel').click(); await page.locator('#d-sel').click(); await scan('letter selection', 'h2');
  assert.deepEqual(errors, [], 'no JavaScript page errors');
  console.log('i18n visible interface scan: passed');
} finally { await browser.close(); }
