// 子頁面返回、「我寫過的信」單封信可以修改／刪除、英文介面圖片檔名
//   NODE_PATH=<playwright> BASE_URL=http://127.0.0.1:18765/ node tests/sub-nav.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:18765/';
let pass = 0, fail = 0;
const ok = (c, name, info = '') => { if (c) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (info ? '：' + info : '')); } };
const b = await chromium.launch();
const mk = async locale => { const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, locale })).newPage(); await p.route('**/*', r => r.request().url().startsWith(BASE) ? r.continue() : r.abort()); return p; };
const pg = await mk('zh-TW');
const errs = []; pg.on('pageerror', e => errs.push(e.message));

// 1. 我寫過的信：展開一封 → 返回鍵回到列表（不離開網頁）
await pg.goto(BASE + '?demo=mine&noguide'); await pg.waitForTimeout(1000);
await pg.locator('[data-ml]').first().click(); await pg.waitForTimeout(500);
ok(await pg.locator('#ml-paper').count() === 1, '我寫過的信：打開單封信');
ok(await pg.locator('#ml-del').isVisible(), '單封信有「刪除這封信」');
const opened = await pg.evaluate(() => { const id = document.querySelector('#ml-del') && MY_LETTERS.find(x => document.getElementById('ml-paper')); return true; });
await pg.goBack(); await pg.waitForTimeout(600);
ok(await pg.locator('#ml-list').count() === 1 && pg.url().includes('demo=mine'), '手機返回鍵回到「我寫過的信」列表', pg.url());

// 2. 修改：還沒被拆的信有「修改這封信」，按了到寫信頁編輯
const target = await pg.evaluate(() => (MY_LETTERS.find(l => l.sent && !l.openedAt) || {}).id);
if (target) {
  await pg.click(`[data-ml="${target}"]`); await pg.waitForTimeout(400);
  ok(await pg.locator('#ml-edit').isVisible(), '對方還沒拆的信有「修改這封信」');
  await pg.click('#ml-edit'); await pg.waitForTimeout(1500);
  ok(/edit=/.test(pg.url()) && await pg.locator('#w-text').count() === 1, '按「修改」到寫信頁編輯這封信', pg.url());
} else ok(false, '預覽資料裏要有一封已送出、還沒被拆的信');

// 3. 刪除：刪掉後回到列表、少一封
await pg.goto(BASE + '?demo=mine&noguide'); await pg.waitForTimeout(1000);
const n0 = await pg.locator('[data-ml], [data-mledit]').count();
await pg.locator('[data-ml]').first().click(); await pg.waitForTimeout(400);
await pg.click('#ml-del'); await pg.waitForTimeout(200); await pg.click('#ml-del'); await pg.waitForTimeout(1200);
ok(await pg.locator('#ml-list').count() === 1 && await pg.locator('[data-ml], [data-mledit]').count() === n0 - 1, '刪除後回到列表、少一封', `${n0} → ${await pg.locator('[data-ml], [data-mledit]').count()}`);

// 4. 我收過的信：展開 → 返回鍵回列表
await pg.goto(BASE + '?demo=received&noguide'); await pg.waitForTimeout(1000);
if (await pg.locator('[data-rv]').count()) {
  await pg.locator('[data-rv]').first().click(); await pg.waitForTimeout(400);
  await pg.goBack(); await pg.waitForTimeout(600);
  ok(await pg.locator('#rv-list').count() === 1, '我收過的信：返回鍵回到列表');
} else ok(false, '預覽資料裏要有收過的信');

// 5. 拆信頁按回信 → 返回鍵回到信
await pg.goto(BASE + '?demo=letter&letter=L1&noguide'); await pg.waitForTimeout(800);
if (await pg.locator('#l-open').count()) { await pg.click('#l-open'); await pg.waitForTimeout(1500); }
await pg.click('#l-reply'); await pg.waitForTimeout(1500);
ok(await pg.locator('#w-to').count() === 1, '按回信打開寫信表單');
await pg.goBack(); await pg.waitForTimeout(800);
ok(await pg.locator('#l-paper').count() === 1, '回信表單按返回鍵回到剛才那封信');

// 6. 英文介面：存成圖片的檔名是英文
const en = await mk('en-US');
await en.goto(BASE + '?demo=mine&noguide'); await en.waitForTimeout(1000);
await en.locator('[data-ml]').first().click(); await en.waitForTimeout(400);
await en.evaluate(() => { window.__names = []; shareOrDownloadPng = async (blob, name) => { window.__names.push(name); return 'downloaded'; }; });
await en.click('#ml-paper ~ .shot-row [data-shot]'); await en.waitForTimeout(4000);
const name = await en.evaluate(() => window.__names[0] || '');
ok(/^Divine-Love-to-.+-\d{4}-\d{2}-\d{2}\.png$/.test(name), '英文介面：圖片檔名是英文', name);

ok(errs.length === 0, '頁面沒有錯誤', errs.join(' | '));
await b.close(); console.log(`${pass}/${pass + fail} 通過`); process.exit(fail ? 1 : 0);
