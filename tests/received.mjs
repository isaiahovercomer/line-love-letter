// 我收過的信：首頁與個人資料頁都有入口；列出我拆開過的信，可以打開看、存成圖片、回信
//   NODE_PATH=<有 playwright 的 node_modules> BASE_URL=http://127.0.0.1:18765/ node tests/received.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:18765/';
let pass = 0, fail = 0;
const ok = (c, name, info = '') => { if (c) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (info ? '：' + info : '')); } };
const b = await chromium.launch();
const pg = await b.newPage({ locale: 'zh-TW', viewport: { width: 390, height: 844 } });
const errs = []; pg.on('pageerror', e => errs.push(String(e)));
await pg.route('**/*', r => r.request().url().startsWith(BASE) ? r.continue() : r.abort());

await pg.goto(BASE + '?demo&noguide'); await pg.waitForTimeout(900);
ok(await pg.locator('#h-received').isVisible() && (await pg.innerText('#h-received')).includes('我收過的信'), '首頁有「我收過的信」');
const order = await pg.evaluate(() => [...document.querySelectorAll('.mine-entry')].map(e => e.id));
ok(order.indexOf('h-mine') < order.indexOf('h-received'), '排在「我寫過的信」下面', order.join(','));
await pg.click('#h-received'); await pg.waitForURL(/received/); await pg.waitForTimeout(900);
const want = await pg.evaluate(() => demo.letters.filter(l => l.openedUid === demo.me.userId).map(l => l.id));
ok(want.length > 0 && await pg.locator('[data-rv]').count() === want.length, '列出我拆開過的信', `${await pg.locator('[data-rv]').count()} vs ${want.length}`);
ok(await pg.evaluate(() => demo.letters.filter(l => l.openedUid !== demo.me.userId).every(l => !document.querySelector(`[data-rv="${l.id}"]`))), '不列別人收的信');
ok((await pg.innerText('#rv-sum')).includes('你收過'), '顯示收過幾封');

await pg.locator('[data-rv]').first().click(); await pg.waitForTimeout(700);
const l = await pg.evaluate(id => demo.letters.find(x => x.id === id), want[want.length - 1] === undefined ? want[0] : (await pg.evaluate(() => null)) || want[0]);
ok(await pg.locator('#rv-paper .text').isVisible(), '打開看得到信的內容');
ok(await pg.locator('[data-shot=rv-paper]').count() === 1 && await pg.locator('[data-lcopy]').count() === 1, '可以存成圖片、複製文字');
const href = await pg.getAttribute('#rv-reply', 'href');
ok(/act=/.test(href) && /to=/.test(href), '有回信按鈕（帶入寄信人）', href);
await pg.click('#rv-back'); await pg.waitForTimeout(300);
ok(await pg.locator('[data-rv]').count() === want.length, '返回列表');

await pg.goto(BASE + '?demo=mydata&noguide'); await pg.waitForTimeout(900);
ok(await pg.locator('#m-received').count() === 1, '個人資料頁也有「查看我收過的信」');

const gs = readFileSync(new URL('../Code.gs', import.meta.url), 'utf8');
ok(/case 'myReceived'/.test(gs) && /function myReceived/.test(gs) && /OP\.UID\]\)\.trim\(\) === user\.userId/.test(gs), '後端只回傳我用這個 LINE 拆開過的信');
ok(errs.length === 0, '頁面沒有錯誤', errs.join(' | '));
await b.close(); console.log(`${pass}/${pass + fail} 通過`); process.exit(fail ? 1 : 0);
