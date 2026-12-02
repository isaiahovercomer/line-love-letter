// 存成圖片內嵌網頁原本的字型（思源宋體，只抓信紙用到的字）；抓不到網路字型時改用手機內建字型
//   NODE_PATH=<有 playwright 的 node_modules> BASE_URL=http://127.0.0.1:18765/ node tests/shot-font.mjs
//   需要能連 fonts.googleapis.com；連不到時只測「改用內建字型」那一段
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:18765/';
let pass = 0, fail = 0;
const ok = (c, name, info = '') => { if (c) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (info ? '：' + info : '')); } };
const b = await chromium.launch();
async function run(allowFonts) {
  const ctx = await b.newContext({ locale: 'zh-TW', viewport: { width: 360, height: 800 }, acceptDownloads: true });
  const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', e => errs.push(String(e)));
  await pg.route('**/*', r => { const u = r.request().url(); return (u.startsWith(BASE) || (allowFonts && /fonts\.(googleapis|gstatic)\.com/.test(u))) ? r.continue() : r.abort(); });
  await pg.goto(BASE + '?demo=write&new&noguide'); await pg.waitForTimeout(1200);
  await pg.fill('#w-to', '紹祈'); await pg.fill('#w-text', '謝謝主');
  // 記下截圖當下舞台有沒有改用內建字型
  await pg.evaluate(() => { const o = paperBlob; window.__sys = null; window.__css = 0; paperBlob = (el, css) => { window.__sys = el.parentElement.classList.contains('sysfont'); window.__css = (css || '').length; return o(el, css); }; });
  const [dl] = await Promise.all([pg.waitForEvent('download', { timeout: 30000 }), pg.click('[data-shot=w-shot]')]);
  const r = await pg.evaluate(() => ({ sys: window.__sys, css: window.__css }));
  await ctx.close();
  return { ...r, dl: !!dl, errs };
}
const off = await run(false);
ok(off.dl && off.sys === true && off.css === 0, '抓不到網路字型：照樣存圖，舞台改用內建字型', JSON.stringify(off));
ok(off.errs.length === 0, '頁面沒有錯誤（離線字型）', off.errs.join(' | '));
let online = false;
try { online = (await fetch('https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@700&text=%E4%B8%BB')).ok; } catch (e) {}
if (online) {
  const on = await run(true);
  ok(on.dl && on.sys === false && on.css > 1000, '抓得到網路字型：內嵌原本的字型，舞台不改字型', JSON.stringify(on));
  ok(on.errs.length === 0, '頁面沒有錯誤（網路字型）', on.errs.join(' | '));
} else console.log('（連不到 Google Fonts，略過內嵌字型那一段）');
await b.close(); console.log(`${pass}/${pass + fail} 通過`); process.exit(fail ? 1 : 0);
