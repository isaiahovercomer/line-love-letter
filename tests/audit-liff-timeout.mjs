// LINE 元件 20 秒沒載入就回報錯誤（按鈕不會一直停在「處理中」）；已經開始初始化就不打斷
//   node tests/audit-liff-timeout.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const html = readFileSync('index.html', 'utf8');
const code = html.slice(html.indexOf('const LIFF_READY ='), html.indexOf('const liffOk ='));
function load(windowLiff) {
  let timeout;
  const ctx = { DEMO: false, window: { liff: windowLiff }, liff: { init: () => new Promise(() => {}) }, LIFF_ID: 'id', document: { getElementById: () => null },
    setInterval: () => 1, clearInterval: () => {}, setTimeout: fn => { timeout = fn; } };
  runInNewContext(code + '\nthis.ready = LIFF_READY;', ctx);
  return { ctx, fire: () => timeout && timeout() };
}
const missing = load(undefined);
missing.fire();
await assert.rejects(missing.ctx.ready, /逾時/, 'SDK never loaded: rejects with timeout');
const started = load(true);
started.fire();
const r = await Promise.race([started.ctx.ready.then(() => 'resolved', () => 'rejected'), new Promise(res => setTimeout(() => res('pending'), 30))]);
assert.equal(r, 'pending', 'init already started: timeout does not reject');
assert.ok(/'LINE 元件載入逾時，請重新整理後再試': '/.test(html), 'timeout message has English translation');
console.log('LIFF timeout: 3 assertions passed');
