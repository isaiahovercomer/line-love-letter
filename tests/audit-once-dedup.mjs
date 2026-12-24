// 後端持久化請求去重：快取過期後（24 小時內）重試不重複寫入；工作表只存鍵值雜湊與編號／筆數，不存個資
//   node tests/audit-once-dedup.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createHash } from 'node:crypto';

const gs = readFileSync('Code.gs', 'utf8');
const cut = (a, b) => gs.slice(gs.indexOf(a), gs.indexOf(b));
const onceCode = cut('const ONCE_ACTIONS =', 'function json(');
const safeCode = cut('function safe(', 'function parseTime(');
const bulkAt = gs.indexOf('function deleteRowsBulk(');
const bulkCode = gs.slice(bulkAt, gs.indexOf('\n}\n', bulkAt) + 3);

function makeEnv() {
  let nowMs = 1_700_000_000_000;
  const cacheMap = new Map(), sheets = new Map();
  let sheetReads = 0;
  function makeSheet(name) {
    const data = [];
    return {
      name, hidden: false, frozen: 0, data,
      appendRow(row) { data.push([...row]); },
      setFrozenRows(n) { this.frozen = n; },
      hideSheet() { this.hidden = true; },
      getDataRange() { sheetReads++; return { getValues: () => data.map(r => [...r]) }; },
      getRange(row, col, nr, nc) {
        return {
          setValues: v => { v.forEach((r, i) => { data[row - 1 + i] = [...r]; }); },
          clearContent: () => { for (let i = 0; i < nr; i++) data[row - 1 + i] = data[0].map(() => ''); },
        };
      },
      deleteRows(at, n) { data.splice(at - 1, n); },
    };
  }
  const ss = { getSheetByName: n => sheets.get(n) || null, insertSheet: n => { const sh = makeSheet(n); sheets.set(n, sh); return sh; } };
  const DateMock = class extends Date {
    constructor(...a) { super(...(a.length ? a : [nowMs])); }
    static now() { return nowMs; }
  };
  const letters = new Map(), acts = new Map();
  const ctx = {
    Date: DateMock,
    CacheService: { getScriptCache: () => ({ get: k => (cacheMap.has(k) ? cacheMap.get(k) : null), put: (k, v) => { cacheMap.set(k, String(v)); }, remove: k => { cacheMap.delete(k); } }) },
    SpreadsheetApp: { getActive: () => ss },
    Utilities: {
      sleep: () => {},
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, s) => [...createHash('sha256').update(s, 'utf8').digest()].map(b => (b > 127 ? b - 256 : b)),   // GAS 回傳有號位元組
    },
    withLock: fn => fn(),
    sheet: n => ss.getSheetByName(n),
    SH: { TEMPLATES: '範本' }, LT: { ID: 0, ACT: 1, FROM: 2, FROM_UID: 3, TO: 4, PAPER: 7 }, TP: { ID: 0, UID: 8 },
    findLetter: id => (letters.has(id) ? { row: letters.get(id) } : null),
    getAct: id => acts.get(id) || null,
    lovedCount: () => ({ loved: 3, writers: 2 }), openedCount: () => 1,
    withStats: a => ({ ...a, opened: 1 }),
    rows: () => [], templateOf: r => ({ id: r[0] }),
  };
  runInNewContext(safeCode + '\n' + bulkCode + '\n' + onceCode, ctx);
  return { ctx, cacheMap, sheets, letters, acts, reads: () => sheetReads, resetReads: () => { sheetReads = 0; }, advance: ms => { nowMs += ms; } };
}
const norm = v => JSON.parse(JSON.stringify(v));
const user = { userId: 'U_SECRET_LINE_ID' };

// 1. 寫信：第一次執行寫入隱藏工作表與快取；快取命中不重跑也不讀表
{
  const env = makeEnv();
  let runs = 0;
  const req = { action: 'writeLetter', rid: 'rid-12345678' };
  const write = () => { runs++; const letter = { id: 'L1', actId: 'A1', actTitle: '活動', from: '陳怡君', to: '林志豪', paper: 'rose', opened: 1, loved: 3, writers: 2 };
    env.letters.set('L1', ['L1', 'A1', '陳怡君', user.userId, '林志豪', '秘密內容', '', 'rose']); env.acts.set('A1', { id: 'A1', title: '活動' }); return { ok: true, letter }; };
  const r1 = env.ctx.once(user, req, write);
  assert.equal(r1.letter.to, '林志豪');
  const sh = env.sheets.get('請求紀錄');
  assert.ok(sh && sh.hidden && sh.frozen === 1, 'hidden dedup sheet with frozen header');
  assert.equal(sh.data.length, 2, 'header + 1 record');
  const dump = JSON.stringify(sh.data);
  for (const secret of ['U_SECRET_LINE_ID', '林志豪', '陳怡君', '秘密內容', 'rid-12345678']) assert.ok(!dump.includes(secret), 'sheet does not store ' + secret);
  assert.deepEqual(JSON.parse(sh.data[1][1]), { ok: true, letter: { id: 'L1' } }, 'only the letter id is persisted');
  assert.equal(sh.data[1][0], createHash('sha256').update('rid:U_SECRET_LINE_ID:writeLetter:rid-12345678').digest('hex'), 'key stored as hex SHA-256');

  env.resetReads();
  env.ctx.once(user, req, write);
  assert.equal(runs, 1, 'cache hit skips fn');
  assert.equal(env.reads(), 0, 'cache hit avoids sheet read');

  // 2. 快取清空、20 分鐘後：從工作表命中，從現有資料組回完整回應，不重跑
  env.cacheMap.clear(); env.advance(20 * 60 * 1000);
  const r3 = env.ctx.once(user, req, write);
  assert.equal(runs, 1, 'sheet hit skips fn after cache eviction');
  assert.deepEqual(norm(r3), norm(r1), 'replayed response matches the original');
  assert.ok(env.cacheMap.has('rid:U_SECRET_LINE_ID:writeLetter:rid-12345678'), 'sheet hit backfills cache');

  // 3. 不同使用者用同一個 rid 各自執行
  let other = 0;
  env.ctx.once({ userId: 'U2' }, req, () => { other++; return { ok: true, letter: { id: 'L9' } }; });
  assert.equal(other, 1, 'different user runs independently');

  // 4. 信已被刪除後再重試：不重寫，回報已處理
  env.cacheMap.clear(); env.letters.delete('L1');
  assert.throws(() => env.ctx.once(user, req, write), /已經處理過/);
  assert.equal(runs, 1);

  // 5. 超過 24 小時：不再視為重複，並清掉過期列
  env.cacheMap.clear(); env.advance(24 * 60 * 60 * 1000);
  env.ctx.once(user, req, write);
  assert.equal(runs, 2, 'expired record allows re-execution');
  assert.equal(sh.data.filter(r => r[0]).length, 2, 'expired rows pruned');
}

// 6. 刪除類只存編號與筆數；失敗不記、重試會真的執行
{
  const env = makeEnv();
  let runs = 0;
  const req = { action: 'deleteMyData', rid: 'rid-del-0001' };
  assert.throws(() => env.ctx.once(user, req, () => { runs++; throw new Error('boom'); }), /boom/);
  assert.equal(env.cacheMap.size, 0, 'pending cleared on error');
  assert.equal(env.sheets.get('請求紀錄'), undefined, 'failed request not persisted');
  env.ctx.once(user, req, () => ({ ok: true, roster: 1, letters: 2, opens: 0, coadmins: 0, templates: 0, name: '陳怡君' }));
  const saved = JSON.parse(env.sheets.get('請求紀錄').data[1][1]);
  assert.deepEqual(saved, { ok: true, roster: 1, letters: 2, opens: 0, coadmins: 0, templates: 0 }, 'strings other than ids are dropped');
  env.cacheMap.clear();
  const again = env.ctx.once(user, req, () => { runs++; return {}; });
  assert.equal(again.letters, 2);
  assert.equal(runs, 1, 'deleteMyData not re-run after cache eviction');
}

// 7. 含個資回應且可重做的動作（bind、updateMyData、addCoAdmin）不寫工作表；沒有 rid 照舊執行
{
  const env = makeEnv();
  env.ctx.once(user, { action: 'updateMyData', rid: 'rid-upd-0001' }, () => ({ ok: true, name: '陳怡君', phone: '0912345678' }));
  env.ctx.once(user, { action: 'addCoAdmin', rid: 'rid-add-0001' }, () => ({ ok: true, coAdmins: [{ name: '林志豪' }] }));
  assert.equal(env.sheets.get('請求紀錄'), undefined, 'personal-data responses never persisted');
  let n = 0;
  env.ctx.once(user, { action: 'writeLetter' }, () => ({ n: ++n }));
  env.ctx.once(user, { action: 'writeLetter', rid: 'short' }, () => ({ n: ++n }));
  assert.equal(n, 2);
}

// 8. 等待中：前一次寫表成功但快取被清掉，等待方從工作表取回結果而不重跑
{
  const env = makeEnv();
  const key = 'rid:U1:createAct:rid-race-0001';
  env.acts.set('A7', { id: 'A7', title: '聖誕' });
  env.cacheMap.set(key, '__pending__');
  env.ctx.Utilities.sleep = () => {
    if (!env.cacheMap.has(key)) return;
    env.cacheMap.delete(key);
    env.ctx.withLock(() => env.ctx.saveOnceRecord(env.ctx.onceHash(key), JSON.stringify({ ok: true, act: { id: 'A7' } })));
  };
  let runs = 0;
  const res = env.ctx.once({ userId: 'U1' }, { action: 'createAct', rid: 'rid-race-0001' }, () => { runs++; return { ok: true, act: { id: 'DUP' } }; });
  assert.equal(res.act.id, 'A7');
  assert.equal(runs, 0, 'waiter does not duplicate execution');
}
console.log('backend once dedup: all assertions passed');
