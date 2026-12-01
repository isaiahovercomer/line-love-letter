import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const gs = readFileSync('Code.gs', 'utf8');
const onceCode = gs.slice(gs.indexOf('const ONCE_ACTIONS ='), gs.indexOf('function json('));
const safeCode = gs.slice(gs.indexOf('function safe('), gs.indexOf('function parseTime('));

function makeMockEnv() {
  let nowMs = 1_700_000_000_000;
  const cacheMap = new Map();
  const sheets = new Map();
  let sheetReads = 0;
  let safeRowCalls = 0;
  let sleepCalls = 0;

  function makeSheet(name) {
    const data = [];
    return {
      name,
      hidden: false,
      frozen: 0,
      data,
      appendRow(row) { data.push(row); },
      setFrozenRows(n) { this.frozen = n; },
      hideSheet() { this.hidden = true; },
      getDataRange() {
        sheetReads++;
        return { getValues: () => data.map(r => [...r]) };
      },
      deleteRow(rowNum) { data.splice(rowNum - 1, 1); },
    };
  }

  const ss = {
    getSheetByName: name => sheets.get(name) || null,
    insertSheet: name => { const sh = makeSheet(name); sheets.set(name, sh); return sh; },
  };

  const DateMock = class extends Date {
    constructor(...args) { super(...(args.length ? args : [nowMs])); }
    static now() { return nowMs; }
  };

  const ctx = {
    Date: DateMock,
    CacheService: {
      getScriptCache: () => ({
        get: k => (cacheMap.has(k) ? cacheMap.get(k) : null),
        put: (k, v) => { cacheMap.set(k, String(v)); },
        remove: k => { cacheMap.delete(k); },
      }),
    },
    SpreadsheetApp: { getActive: () => ss },
    Utilities: { sleep: () => { sleepCalls++; } },
    withLock: fn => fn(),
  };

  runInNewContext(safeCode + '\n' + onceCode, ctx);
  const origSafeRow = ctx.safeRow;
  ctx.safeRow = r => { safeRowCalls++; return origSafeRow(r); };

  return {
    ctx,
    cacheMap,
    sheets,
    getSheetReads: () => sheetReads,
    resetSheetReads: () => { sheetReads = 0; },
    getSafeRowCalls: () => safeRowCalls,
    getSleepCalls: () => sleepCalls,
    advanceMs: ms => { nowMs += ms; },
  };
}

const norm = v => JSON.parse(JSON.stringify(v));

// 1. 首次執行寫入隱藏工作表「請求紀錄」（經 safeRow）與快取；快取命中不重跑也不讀表
{
  const env = makeMockEnv();
  let runs = 0;
  const user = { userId: 'U1' };
  const req = { action: 'writeLetter', rid: 'rid-12345678' };
  const r1 = env.ctx.once(user, req, () => ({ ok: true, id: 'L' + ++runs }));
  assert.deepEqual(norm(r1), { ok: true, id: 'L1' });
  assert.equal(runs, 1);
  const sh = env.sheets.get('請求紀錄');
  assert.ok(sh, 'hidden dedup sheet created');
  assert.equal(sh.hidden, true, 'dedup sheet is hidden');
  assert.equal(sh.frozen, 1, 'header row frozen');
  assert.equal(sh.data.length, 2, 'header + 1 record');
  assert.ok(env.getSafeRowCalls() >= 1, 'safeRow used when appending');

  env.resetSheetReads();
  const r2 = env.ctx.once(user, req, () => ({ ok: true, id: 'L' + ++runs }));
  assert.deepEqual(norm(r2), { ok: true, id: 'L1' });
  assert.equal(runs, 1, 'L1 cache hit skips fn');
  assert.equal(env.getSheetReads(), 0, 'L1 cache hit avoids sheet read');

  // 2. 快取被清空／超過 10 分鐘後（仍在 24 小時內）：從試算表命中並回填快取，不重跑 fn
  env.cacheMap.clear();
  env.advanceMs(20 * 60 * 1000);
  const r3 = env.ctx.once(user, req, () => ({ ok: true, id: 'L' + ++runs }));
  assert.deepEqual(norm(r3), { ok: true, id: 'L1' });
  assert.equal(runs, 1, 'L2 sheet hit skips fn after cache eviction');
  assert.ok(env.cacheMap.has('rid:U1:writeLetter:rid-12345678'), 'L2 hit backfills cache');

  // 3. 不同使用者或不同動作使用同一個 rid 不會互相衝突
  const rOtherUser = env.ctx.once({ userId: 'U2' }, req, () => ({ ok: true, id: 'L' + ++runs }));
  assert.equal(rOtherUser.id, 'L2', 'different user runs independently');
  const rOtherAction = env.ctx.once(user, { action: 'updateLetter', rid: 'rid-12345678' }, () => ({ ok: true, id: 'L' + ++runs }));
  assert.equal(rOtherAction.id, 'L3', 'different action runs independently');

  // 4. 超過 24 小時保留期限：不再視為重複，重新執行並清理過期列
  env.cacheMap.clear();
  env.advanceMs(24 * 60 * 60 * 1000);
  const r4 = env.ctx.once(user, req, () => ({ ok: true, id: 'L' + ++runs }));
  assert.equal(r4.id, 'L4', 'expired record allows re-execution');
  assert.equal(sh.data.length, 2, 'expired rows are pruned when saving new record');
}

// 5. 執行失敗不寫入持久化紀錄，重試會真的執行
{
  const env = makeMockEnv();
  let runs = 0;
  const user = { userId: 'U1' };
  const req = { action: 'createAct', rid: 'rid-fail-0001' };
  assert.throws(() => env.ctx.once(user, req, () => { runs++; throw new Error('boom'); }), /boom/);
  assert.equal(env.cacheMap.size, 0, 'pending cache cleared on error');
  assert.equal(env.sheets.get('請求紀錄'), undefined, 'failed request not written to sheet');
  const r = env.ctx.once(user, req, () => ({ ok: true, n: ++runs }));
  assert.deepEqual(norm(r), { ok: true, n: 2 }, 'retry after error executes fn');
}

// 6. 無效或缺少 rid（舊版前端）直接執行不寫表
{
  const env = makeMockEnv();
  let runs = 0;
  const r1 = env.ctx.once({ userId: 'U1' }, { action: 'writeLetter' }, () => ({ ok: true, n: ++runs }));
  const r2 = env.ctx.once({ userId: 'U1' }, { action: 'writeLetter', rid: 'short' }, () => ({ ok: true, n: ++runs }));
  assert.equal(r1.n, 1);
  assert.equal(r2.n, 2);
  assert.equal(env.sheets.get('請求紀錄'), undefined);
}

// 7. 等待中請求：前一次寫表成功但快取被清除時，等待方能透過 claim() 取回持久化結果而不重跑
{
  const env = makeMockEnv();
  const key = 'rid:U1:writeLetter:rid-race-0001';
  const sh = env.ctx.SpreadsheetApp.getActive().insertSheet('請求紀錄');
  sh.appendRow(['鍵值', '結果', '到期', '建立']);
  env.cacheMap.set(key, '__pending__');
  env.ctx.Utilities.sleep = () => {
    env.cacheMap.delete(key);
    sh.appendRow([key, JSON.stringify({ ok: true, id: 'L_PERSISTED' }), new env.ctx.Date(env.ctx.Date.now() + 60000), new env.ctx.Date()]);
  };
  let runs = 0;
  const res = env.ctx.once({ userId: 'U1' }, { action: 'writeLetter', rid: 'rid-race-0001' }, () => { runs++; return { ok: true, id: 'DUP' }; });
  assert.deepEqual(norm(res), { ok: true, id: 'L_PERSISTED' }, 'waiter retrieves persisted sheet result when cache misses');
  assert.equal(runs, 0, 'waiter does not duplicate execution');
}

console.log('backend once dedup: 20 assertions passed');
