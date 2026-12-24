// 分享／複製成功但 markSent 失敗：待同步紀錄留在這台裝置，重新整理後用同一個請求編號重試，成功才清掉
//   node tests/audit-pending-sent.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const html = readFileSync('index.html', 'utf8');
const code = html.slice(html.indexOf('const PENDING_SENT_KEY ='), html.indexOf('function sentView('));
const store = new Map();
const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
let calls = [], mode = 'fail';
const base = { DEMO: true, localStorage: storage, newRid: () => 'request-' + calls.length, translateBackendError: m => m, t: k => k,
  api: async (a, d) => { calls.push([a, d]); if (mode === 'fail') throw Error('連線不穩，請稍後再試一次'); if (mode === 'gone') throw Error('找不到這封信'); return { ok: true }; } };
const load = () => { const ctx = { ...base }; runInNewContext(code + '\nthis.syncSent = syncSent; this.pendingSent = pendingSent;', ctx); return ctx; };
const tab1 = load();
assert.equal(await tab1.syncSent('L1'), false);
assert.equal(tab1.pendingSent('L1'), true);
assert.equal(calls[0][0], 'markSent');
const tab2 = load();                     // 重新整理後
assert.equal(tab2.pendingSent('L1'), true, 'pending state survives reload');
mode = 'ok';
assert.equal(await tab2.syncSent('L1'), true);
assert.equal(calls[0][1].rid, calls[1][1].rid, 'retry reuses the same request id');
assert.equal(tab2.pendingSent('L1'), false);
assert.equal(store.size, 0, 'storage cleared after sync');
mode = 'fail'; await tab2.syncSent('L2'); mode = 'gone';
assert.equal(await tab2.syncSent('L2'), true, 'deleted letter: nothing left to sync');
assert.equal(tab2.pendingSent('L2'), false);
const dump = JSON.stringify([...store]);
assert.ok(!/林|text|to/.test(dump), 'only letter ids and request ids are stored');
for (const zh of ['連結已複製；送出紀錄尚未同步，請重試', '分享成功，但送出紀錄尚未同步，請重試', '部分送出紀錄尚未同步，請稍後重試', '送出紀錄已同步'])
  assert.ok(html.includes(`'${zh}': '`), 'English translation for ' + zh);
assert.ok(/I18N\.en, \{ pendingSentNote: '[^']+', retrySync: '[^']+' \}/.test(html), 'banner strings translated');
console.log('pending sync: 16 assertions passed');
