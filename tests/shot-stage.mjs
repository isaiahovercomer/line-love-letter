// 存成圖片：不同手機寬度截出來一樣；名字那一行不會疊到下一行；舞台只用內建字型
//   NODE_PATH=<有 playwright 的 node_modules> BASE_URL=http://127.0.0.1:18765/ node tests/shot-stage.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:18765/';
let pass = 0, fail = 0;
const ok = (c, name, info = '') => { if (c) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (info ? '：' + info : '')); } };
const b = await chromium.launch();
const sizes = [];
for (const w of [320, 412]) {
  const ctx = await b.newContext({ locale: 'zh-TW', viewport: { width: w, height: 800 }, acceptDownloads: true });
  const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', e => errs.push(String(e)));
  await pg.route('**/*', r => r.request().url().startsWith(BASE) ? r.continue() : r.abort());
  await pg.goto(BASE + '?demo=write&new&noguide'); await pg.waitForTimeout(900);
  await pg.fill('#w-to', '紹祈弟兄與全家所有的弟兄姊妹們'); await pg.fill('#w-text', '謝謝主');
  // 截圖時檢查舞台上的排版
  const layout = await pg.evaluate(() => {
    const box = writePreviewPaper(); box.classList.add('sysfont'); const p = box.firstElementChild;
    const dear = p.querySelector('.dear'), text = p.querySelector('.text');
    const r = { stageW: box.getBoundingClientRect().width, dearBottom: dear.getBoundingClientRect().bottom, textTop: text.getBoundingClientRect().top,
      font: getComputedStyle(dear).fontFamily };
    box.remove(); return r;
  });
  ok(layout.stageW === 375, `${w}px 手機：舞台固定 375px 寬`, String(layout.stageW));
  ok(layout.dearBottom <= layout.textTop + 1, `${w}px 手機：長名字換行時「親愛的…」那一行會長高，不疊到內文`, JSON.stringify(layout));
  ok(!/Noto Serif TC"?,/.test(layout.font) || !layout.font.startsWith('"Noto Serif TC"'), `${w}px 手機：抓不到網路字型時舞台改用內建字型`, layout.font);
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-shot=w-shot]')]);
  const buf = require('fs').readFileSync(await dl.path());
  sizes.push(buf.readUInt32BE(16) + 'x' + buf.readUInt32BE(20));
  ok(await pg.locator('.shot-stage').count() === 0, `${w}px 手機：截完移除舞台`);
  ok(errs.length === 0, `${w}px 手機：頁面沒有錯誤`, errs.join(' | '));
  await ctx.close();
}
ok(sizes[0] === sizes[1], '不同手機寬度截出來的圖一樣大', sizes.join(' / '));
await b.close(); console.log(`${pass}/${pass + fail} 通過`); process.exit(fail ? 1 : 0);
