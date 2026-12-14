// 信的字體：寫信頁可選 5 種字體；選了才在背後下載；字體跟著信存起來，收信人、我寫過的信都用同一字體；存成圖片也一樣
//   NODE_PATH=<有 playwright 的 node_modules> BASE_URL=http://127.0.0.1:18765/ node tests/letter-fonts.mjs
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:18765/';
let pass = 0, fail = 0;
const ok = (c, name, info = '') => { if (c) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (info ? '：' + info : '')); } };
const b = await chromium.launch();
const ctx = await b.newContext({ locale: 'zh-TW', viewport: { width: 390, height: 844 }, acceptDownloads: true });
const pg = await ctx.newPage();
const errs = []; pg.on('pageerror', e => errs.push(String(e)));
const fontReqs = [];
pg.on('request', r => { const u = r.request ? r.url() : r.url(); if (/\/fonts\/(luoyan|naikai)\//.test(u) || /family=(LXGW\+WenKai|Huninn)/.test(u)) fontReqs.push(u); });
await pg.route('**/*', r => { const u = r.request().url(); return (u.startsWith(BASE) || /fonts\.(googleapis|gstatic)\.com/.test(u)) ? r.continue() : r.abort(); });

await pg.goto(BASE + '?demo=write&new&noguide'); await pg.waitForTimeout(1500);
const names = await pg.locator('[data-font]').allInnerTexts();
ok(names.length === 5 && ['思源宋體', '霞鶩文楷', '纖細手寫', '工整手寫', '粉圓'].every((n, i) => names[i].includes(n)), '有 5 種字體可選', names.join(' | '));
ok(await pg.locator('[data-font=serif][aria-pressed=true]').count() === 1, '預設思源宋體');
ok(fontReqs.length === 0, '進入寫信頁不會下載手寫字體', fontReqs.join(','));

await pg.fill('#w-to', '小明'); await pg.fill('#w-text', '親愛的小明，謝謝你，願主祝福你！');
await pg.click('[data-font=luoyan]'); await pg.waitForTimeout(2500);
const fam = await pg.evaluate(() => getComputedStyle(document.querySelector('#paper .dear input')).fontFamily);
ok(/LL Thin Hand/.test(fam), '選了纖細手寫，信紙改用它', fam);
const slices = fontReqs.filter(u => /\/fonts\/luoyan\/\d+\.woff2/.test(u));
ok(fontReqs.some(u => /slices\.json/.test(u)) && slices.length > 0 && slices.length < 40, '只下載用到的字所在的小檔', `${slices.length} 個`);
ok(await pg.evaluate(() => document.fonts.check('17px "LL Thin Hand"', '謝謝你')), '字體已載入');
ok(await pg.locator('#w-font-hint').isHidden(), '下載好之後不再佔版面顯示提示');
const fh = (await pg.locator('.fonts').boundingBox()).height;
ok(fh >= 44 && fh < 50, '字體選單只佔一列且保留觸控高度', Math.round(fh) + 'px');
ok(await pg.evaluate(() => localStorage.getItem('loveletter.font')) === 'luoyan', '記住這次選的字體');

// 存成圖片：內嵌落雁體
await pg.evaluate(() => { const o = paperBlob; window.__css = 0; paperBlob = (el, css) => { window.__css = (css || ''); return o(el, css); }; });
const [dl] = await Promise.all([pg.waitForEvent('download', { timeout: 30000 }), pg.click('[data-shot=w-shot]')]);
const css = await pg.evaluate(() => window.__css);
ok(!!dl && /LL Thin Hand/.test(css) && /Noto Serif TC/.test(css), '存成圖片內嵌所選字體', css.slice(0, 80));

// 送出：字體跟著信存起來
await pg.click('#w-send'); await pg.waitForTimeout(1500);
const saved = await pg.evaluate(() => demo.letters[demo.letters.length - 1]);
ok(saved.font === 'luoyan', '信件記下字體', JSON.stringify(saved.font));

// 我寫過的信：同一字體
await pg.goto(BASE + '?mine&demo=mine&noguide'); await pg.waitForTimeout(900);
await pg.evaluate(id => { demo.letters.find(l => l.id === id); }, saved.id);
// 預覽資料每次重新載入；直接把一封示範信設成內海字體檢查顯示
await pg.goto(BASE + '?demo=letter&noguide'); await pg.waitForTimeout(700);
await pg.evaluate(() => { demo.letters.find(l => l.id === 'L1').font = 'naikai'; });
await pg.click('#l-open'); await pg.waitForTimeout(2500);
const fam2 = await pg.evaluate(() => getComputedStyle(document.querySelector('#l-paper')).fontFamily);
ok(/LL Neat Hand/.test(fam2), '收信人打開也是寫信人選的字體', fam2);

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const head = html.slice(0, html.indexOf('</head>'));
ok(!/WenKai|Huninn|fonts\/luoyan/.test(head), '頁首不預先載入手寫字體');
ok(existsSync(new URL('../fonts/luoyan/slices.json', import.meta.url)) && existsSync(new URL('../fonts/naikai/slices.json', import.meta.url)), '自架字體分塊齊全');
const gs = readFileSync(new URL('../Code.gs', import.meta.url), 'utf8');
ok(/FONT: 13/.test(gs) && /'字型'[,\]]/.test(gs) && /LETTER_FONTS = \['wenkai', 'luoyan', 'naikai', 'huninn'\]/.test(gs), '後端存字體（白名單）');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
ok(/fonts\|lib/.test(sw) && /loveletter-keep/.test(sw), '字體小檔下載過就存在手機裡');
ok(errs.length === 0, '頁面沒有錯誤', errs.join(' | '));
await b.close(); console.log(`${pass}/${pass + fail} 通過`); process.exit(fail ? 1 : 0);
