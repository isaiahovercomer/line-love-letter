// 每頁最下面顯示版本號
//   NODE_PATH=<有 playwright 的 node_modules> BASE_URL=http://127.0.0.1:18765/ node tests/app-version.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:18765/';
let pass = 0, fail = 0;
const ok = (c, name, info = '') => { if (c) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (info ? '：' + info : '')); } };
const b = await chromium.launch(); const pg = await b.newPage({ locale: 'zh-TW', viewport: { width: 390, height: 844 } });
await pg.route('**/*', r => r.request().url().startsWith(BASE) ? r.continue() : r.abort());
for (const [q, label] of [['?demo&noguide', '首頁'], ['?demo=write&new&noguide', '寫信頁'], ['?mine&demo=mine&noguide', '我寫過的信'], ['?demo=received&noguide', '我收過的信']]) {
  await pg.goto(BASE + q); await pg.waitForTimeout(900);
  const t = await pg.locator('#app-ver').innerText().catch(() => '');
  ok(/^流通神聖的愛 v\d+\.\d+\.\d+（\d{4}\/\d{1,2}\/\d{1,2}）$/.test(t), label + '最下面有版本號', t);
}
await b.close(); console.log(`${pass}/${pass + fail} 通過`); process.exit(fail ? 1 : 0);
