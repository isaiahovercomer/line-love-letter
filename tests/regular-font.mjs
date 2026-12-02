// 信的內文一般粗細字型在背後載入：第一次進入不載入，畫面出來後才載入；存成圖片前會先等它
//   NODE_PATH=<有 playwright 的 node_modules> BASE_URL=http://127.0.0.1:18765/ node tests/regular-font.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:18765/';
let pass = 0, fail = 0;
const ok = (c, name, info = '') => { if (c) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (info ? '：' + info : '')); } };
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const head = html.slice(0, html.indexOf('</head>'));
ok(/Noto\+Serif\+TC:wght@700;900/.test(head) && !/wght@400/.test(head), '第一次進入只載入粗體，不載一般粗細');
const b = await chromium.launch();
const pg = await b.newPage({ locale: 'zh-TW', viewport: { width: 390, height: 844 } });
const fontReqs = [];
pg.on('request', r => { if (/fonts\.googleapis\.com\/css2.*wght@400/.test(r.url())) fontReqs.push(Date.now()); });
await pg.route('**/*', r => r.request().url().startsWith(BASE) ? r.continue() : r.abort());
const t0 = Date.now();
await pg.goto(BASE + '?demo=write&new&noguide', { waitUntil: 'load' });
const atLoad = fontReqs.length;
await pg.waitForTimeout(5000);
ok(atLoad === 0, '頁面載入完成前沒有去抓一般粗細字型', String(atLoad));
ok(fontReqs.length === 1 && await pg.locator('#font-serif-400').count() === 1, '畫面出來後在背後載入一次', String(fontReqs.length));
ok(/await loadRegularSerif\(\)/.test(html.slice(html.indexOf('async function shootStage'))), '存成圖片前先等一般粗細字型');
await b.close(); console.log(`${pass}/${pass + fail} 通過`); process.exit(fail ? 1 : 0);
