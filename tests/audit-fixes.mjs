// 全面體檢（2026-12）找到的問題：修好後不要再壞
//   NODE_PATH=<playwright> BASE_URL=http://127.0.0.1:18765/ node tests/audit-fixes.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:18765/';
let pass = 0, fail = 0;
const ok = (c, name, info = '') => { if (c) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (info ? '：' + info : '')); } };
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-TW' });
const pg = await ctx.newPage();
const errs = []; pg.on('pageerror', e => errs.push(e.message));
// 字體檔晚一點才到：看「下載中」提示會不會出錯
await pg.route('**/*', async r => {
  const u = r.request().url();
  if (!u.startsWith(BASE)) return r.abort();
  if (/\/fonts\//.test(u)) await new Promise(res => setTimeout(res, 1500));
  return r.continue();
});

// 1. 網路慢時換字體不出錯，提示會出現
await pg.goto(BASE + '?demo=write&new&noguide'); await pg.waitForTimeout(900);
await pg.click('[data-font="luoyan"]'); await pg.waitForTimeout(700);
ok(!errs.length && await pg.locator('#w-font-hint').isVisible(), '慢網路換字體：顯示下載中、不出錯', errs.join('|'));

// 2. 回信不帶入寫給別人的草稿
await pg.fill('#w-to', '李美玲'); await pg.fill('#w-text', '給美玲的悄悄話'); await pg.waitForTimeout(400);
await pg.goto(BASE + '?demo=letter&letter=L1&noguide'); await pg.waitForTimeout(800);
if (await pg.locator('#l-open').count()) { await pg.click('#l-open'); await pg.waitForTimeout(1500); }
await pg.click('#l-reply'); await pg.waitForTimeout(1500);
const [to, text] = await pg.evaluate(() => [document.getElementById('w-to').value, document.getElementById('w-text').value]);
ok(!/美玲/.test(text), '回信不會帶入寫給別人的草稿', `${to} / ${text}`);

// 3. 署名跟登記姓名一樣時不存進草稿（改名後不會留舊名）
await pg.goto(BASE + '?demo=write&new&noguide'); await pg.waitForTimeout(800);
await pg.fill('#w-text', '草稿'); await pg.waitForTimeout(300);
const sign = await pg.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => /draft/.test(k))) || '{}').sign);
ok(!sign, '署名沒改就不存進草稿', String(sign));

// 4. 音樂停掉後換信紙，「播放音樂」按鈕還在
await pg.evaluate(() => { themeWantSound = false; });
await pg.locator('[data-paper]:visible').nth(1).click(); await pg.waitForTimeout(300);
ok(await pg.locator('#w-music-toggle').isVisible(), '音樂關著時換信紙，仍看得到「播放音樂」');

// 5. 建立活動：截止時間不能是過去
await pg.goto(BASE + '?demo&noguide'); await pg.waitForTimeout(900);
await pg.evaluate(() => renderActForm()); await pg.waitForTimeout(500);
await pg.fill('#a-title', '測試活動'); await pg.fill('#a-dl', '2020-01-01T10:00');
const before = await pg.evaluate(() => ACTS.length);
await pg.click('#a-save'); await pg.waitForTimeout(800);
ok(await pg.evaluate(() => ACTS.length) === before, '截止時間是過去：不能建立');
ok(await pg.locator('.foot #app-ver').count() === 1, '建立活動頁最下面有版本號');

// 6. 後台：隱私提示、待收信不含未送出、登記總覽名稱
await pg.goto(BASE + '?demo&noguide'); await pg.waitForTimeout(900);
await pg.locator('.card.act').first().click(); await pg.waitForTimeout(1200);
ok((await pg.innerText('#d-privacy')).includes('只有寫信人和收信人'), '隱私提示：只有寫信人和收信人看得到');
const wait = await pg.evaluate(() => DETAIL.list.filter(l => l.sent && !l.openedAt).length);
ok((await pg.innerText('[data-f="pending"]')).includes(String(wait)), '待收信只算已送出、還沒拆的信', String(wait));
ok(readFileSync(new URL('../index.html', import.meta.url), 'utf8').includes('data-i18n="signupOverview">登記總覽'), '「登記總覽」不再和頁尾「網頁總覽」共用名稱');

// 7. 英文：個人資料不出現全形冒號
const en = await (await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US' })).newPage();
await en.route('**/*', r => r.request().url().startsWith(BASE) ? r.continue() : r.abort());
await en.goto(BASE + '?demo=mydata&noguide'); await en.waitForTimeout(1200);
ok(!/[A-Za-z]：/.test(await en.innerText('body')), '英文介面沒有「Name：」這種全形冒號');

// 8. 後端：批次刪除寫回時保護純文字、後台給代號不給信件代碼、每個人拆信都記錄
const gs = readFileSync(new URL('../Code.gs', import.meta.url), 'utf8');
ok(/setValues\(keep\.map\(safeRow\)\)/.test(gs), '批次刪除寫回前保護純文字（不會變公式）');
ok(/full \? String\(l\[LT\.ID\]\) : letterHandle/.test(gs), '後台信件列表給刪除代號，不給可以拆信的代碼');
ok(/opens\.some\(o => String\(o\[OP\.UID\]\)\.trim\(\) === user\.userId\)/.test(gs), '每個人第一次拆信都記錄（群組裏的信）');
ok(/ownVideoKey/.test(gs) && /videoGone/.test(gs), '影片代碼要是自己領的；刪信會一併刪影片檔');

ok(errs.length === 0, '頁面沒有錯誤', errs.join(' | '));
await b.close(); console.log(`${pass}/${pass + fail} 通過`); process.exit(fail ? 1 : 0);
