// 信裏的影片：手機上縮小 → 分段上傳到 R2 → 收信頁先看封面、邊下載邊播；還沒傳完顯示「上傳中」
// 需要 Cloudflare 本機伺服器（有 functions 與 R2）：
//   npx wrangler pages dev . --port 18780 --r2 VIDEOS --binding VIDEO_DEV_ALLOW=1
//   NODE_PATH=<playwright> BASE_URL=http://127.0.0.1:18780/ VIDEO_FILE=/path/test.mp4 node tests/video.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:18780/';
const FILE = process.env.VIDEO_FILE;
let pass = 0, fail = 0;
const ok = (c, name, info = '') => { if (c) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (info ? '：' + info : '')); } };
const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 390, height: 844 }, locale: 'zh-TW' });
const errs = []; pg.on('pageerror', e => errs.push(e.message));
await pg.addInitScript(() => { window.VIDEO_TEST = true; });
await pg.route('**/*', r => r.request().url().startsWith(BASE) ? r.continue() : r.abort());

await pg.goto(BASE + '?demo=write&new&noguide'); await pg.waitForTimeout(1000);
ok(await pg.locator('#p-pick').isVisible() && (await pg.getAttribute('#p-file', 'accept')).includes('video'), '照片和影片同一格');
await pg.setInputFiles('#p-file', FILE);
await pg.waitForSelector('#w-video video.lvid', { timeout: 120000 });
const key = await pg.evaluate(() => VIDEO);
ok(/^[a-f0-9]{32}$/.test(key), '縮好後拿到影片代碼', key);
await pg.waitForFunction(() => VIDEO_STATE[VIDEO] && VIDEO_STATE[VIDEO].state === 'done', null, { timeout: 120000 });
ok(true, '分段上傳完成');
ok(await pg.locator('#p-pick').count() === 0, '附了影片就不再顯示選照片（擇一）');
const size = +(await pg.evaluate(async k => (await fetch('/v/' + k + '.mp4', { method: 'HEAD' })).headers.get('content-length'), key));
console.log('  原檔', readFileSync(FILE).length, '→ 上傳檔', size, '（' + (size < readFileSync(FILE).length ? '有縮小' : '這個瀏覽器不能轉檔，傳原檔') + '）');
ok(size > 0, '影片已存到雲端', String(size));
ok(await pg.evaluate(async () => !(await vMetaGet(VIDEO))), '傳完就清掉手機裡的暫存');
const head = await pg.evaluate(async k => { const r = await fetch('/v/' + k + '.mp4', { headers: { Range: 'bytes=0-99' } }); return [r.status, r.headers.get('content-range')]; }, key);
ok(head[0] === 206 && /bytes 0-99\//.test(head[1]), '播放網址支援邊下載邊播（Range）', head.join(' '));
ok((await pg.evaluate(async k => (await fetch('/v/' + k + '.jpg')).status, key)) === 200, '封面已上傳');

// 移除影片 → 又可以選照片或影片；再附回去送出
await pg.click('#vd-x'); await pg.waitForTimeout(300);
ok(await pg.locator('#p-pick').isVisible() && await pg.locator('#w-video video').count() === 0, '移除影片後回到同一格可重選');
await pg.evaluate(k => { VIDEO = k; drawVideo(() => {}); drawPhoto(() => {}); }, key);
// 送出：信裏記著影片代碼
await pg.fill('#w-to', '小明'); await pg.fill('#w-text', '看看這段影片'); await pg.click('#w-send'); await pg.waitForTimeout(1500);
const saved = await pg.evaluate(() => demo.letters[demo.letters.length - 1].video);
ok(saved === key, '信件記下影片代碼');

// 收信頁：另開一頁（沒有本機暫存）→ 用網路上的影片，preload=none 先只看封面
const pg2 = await b.newPage({ viewport: { width: 390, height: 844 }, locale: 'zh-TW' });
await pg2.addInitScript(() => { window.VIDEO_TEST = true; });
await pg2.goto(BASE + '?demo=letter&noguide'); await pg2.waitForTimeout(800);
await pg2.evaluate(k => { demo.letters.find(l => l.id === 'L1').video = k; }, key);
await pg2.click('#l-open'); await pg2.waitForTimeout(2000);
const v = await pg2.evaluate(() => { const v = document.querySelector('#l-paper video.lvid'); return v && { pre: v.preload, src: v.src, poster: v.poster }; });
ok(v && v.pre === 'none' && v.src.endsWith('/v/' + key + '.mp4') && v.poster.endsWith('.jpg'), '收信頁顯示影片，先只載封面', JSON.stringify(v));
// 還沒傳完的影片
await pg2.goto(BASE + '?demo=letter&noguide'); await pg2.waitForTimeout(800);
await pg2.evaluate(() => { demo.letters.find(l => l.id === 'L1').video = 'ffffffffffffffffffffffffffffffff'; });
await pg2.click('#l-open'); await pg2.waitForTimeout(2500);
ok(await pg2.locator('.vid-wait').isVisible(), '還沒傳完顯示「影片還在上傳中」');
// 截圖用封面
const shot = await pg2.evaluate(k => { const box = stageClone(document.getElementById('l-paper')); const html = box.innerHTML; box.remove(); return html; });
ok(!/<video/.test(shot), '存成圖片時影片換成封面（不含播放器）');

// 接續上傳：做一個只傳了一半的紀錄，重新打開平台會接著傳
await pg.goto(BASE + '?demo=write&new&noguide'); await pg.waitForTimeout(800);
const key2 = await pg.evaluate(async () => {
  const k = 'abcdef0123456789abcdef01234567' + String(Date.now() % 90 + 10);
  const blob = new Blob([new Uint8Array(6 * 1024 * 1024 + 1234)], { type: 'video/mp4' });
  await vBlobPut(k + '.mp4', blob); await vMetaPut({ key: k, size: blob.size, parts: [], uploadId: '', posterDone: true });
  return k;
});
await pg.evaluate(() => resumeVideos());
await pg.waitForFunction(k => VIDEO_STATE[k] && VIDEO_STATE[k].state === 'done', key2, { timeout: 60000 });
const sz = await pg.evaluate(async k => (await fetch('/v/' + k + '.mp4', { method: 'HEAD' })).headers.get('content-length'), key2);
ok(+sz === 6 * 1024 * 1024 + 1234, '離開後再打開會接著傳完（兩段）', sz);

ok(errs.length === 0, '頁面沒有錯誤', errs.join(' | '));
await b.close(); console.log(`${pass}/${pass + fail} 通過`); process.exit(fail ? 1 : 0);
