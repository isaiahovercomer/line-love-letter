// 單一活動加到手機主畫面：轉傳圖卡、寫信後、收信後都有按鈕；安裝頁換成該活動專用的 App 設定
//   NODE_PATH=<有 playwright 的 node_modules> BASE_URL=http://127.0.0.1:18765/ node tests/act-install.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:18765/';
let pass = 0, fail = 0;
const ok = (c, name, info = '') => { if (c) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (info ? '：' + info : '')); } };
const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 390, height: 844 } });
const errs = []; pg.on('pageerror', e => errs.push(e.message));
await pg.route('**/*', r => r.request().url().startsWith(BASE) ? r.continue() : r.abort());

// 轉傳圖卡
await pg.goto(BASE + '?demo=write&new&noguide'); await pg.waitForTimeout(900);
const flex = await pg.evaluate(() => JSON.stringify(actFlex(ACT)));
const btn = JSON.parse(flex).contents.footer.contents.find(x => /主畫面|home screen/.test(x.action.label));
ok(!!btn && /install=1/.test(btn.action.uri) && /act=/.test(btn.action.uri) && /openExternalBrowser=1/.test(btn.action.uri) && !/liff\.line\.me/.test(btn.action.uri), '轉傳圖卡有「加到手機主畫面」，用手機瀏覽器打開', btn && btn.action.uri);

// 寫信送出後
await pg.fill('#w-to', '小明'); await pg.fill('#w-text', '願主祝福你'); await pg.click('#w-send'); await pg.waitForTimeout(1500);
ok(await pg.locator('#s-install').isVisible(), '寫信送出後有加到主畫面按鈕');
await pg.click('#s-install'); await pg.waitForTimeout(900);
ok(/install=1/.test(pg.url()) && /act=/.test(pg.url()), '按下去到這個活動的安裝頁', pg.url());

// 安裝頁：活動專用設定
await pg.goto(BASE + '?install=1&act=A1&t=' + encodeURIComponent('冬天的第一個問候') + '&demo'); await pg.waitForTimeout(900);
ok((await pg.innerText('.install h1')).includes('冬天的第一個問候'), '安裝頁顯示活動名稱');
const man = await pg.evaluate(async () => { const h = document.querySelector('link[rel=manifest]').href; return await (await fetch(h)).json(); });
ok(/\?act=A1&pwa=1$/.test(man.start_url) && man.name === '冬天的第一個問候' && /act=A1/.test(man.id), '主畫面圖示直接開這個活動', JSON.stringify(man).slice(0, 160));
ok(await pg.evaluate(() => document.querySelector('meta[name=apple-mobile-web-app-title]').content) === '冬天的第一個問候', 'iPhone 主畫面名稱是活動名稱');
await pg.click('#go-platform'); await pg.waitForTimeout(900);
ok(/act=A1/.test(pg.url()), '「前往寫信」到這個活動', pg.url());

// 一般安裝頁維持原樣
await pg.goto(BASE + '?install=1&demo'); await pg.waitForTimeout(700);
ok(/manifest\.webmanifest$/.test(await pg.evaluate(() => document.querySelector('link[rel=manifest]').href)), '整個平台的安裝頁不受影響');

// 收信後
await pg.goto(BASE + '?demo=letter&noguide'); await pg.waitForTimeout(700);
if (await pg.locator('#l-open').count()) { await pg.click('#l-open'); await pg.waitForTimeout(1500); }
ok(await pg.locator('#l-install').isVisible(), '收信後有加到主畫面按鈕');

const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
ok(/act\\\.webmanifest/.test(sw), 'Service Worker 會現做活動設定檔');
ok(errs.length === 0, '頁面沒有錯誤', errs.join(' | '));
await b.close(); console.log(`${pass}/${pass + fail} 通過`); process.exit(fail ? 1 : 0);
