// openLetter：找信、比對寄件人、寫收信紀錄都在鎖裏；沿用 main 的語意：每個人第一次拆都記一筆，「first」只給最早的一位
//   node tests/audit-open-letter-lock.mjs
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
const gs = readFileSync('Code.gs', 'utf8');
const fn = gs.slice(gs.indexOf('function openLetter('), gs.indexOf('function openInfo('));
let locked = false, record = [], letter = ['L1', 'A1', 'sender'];
const context = { LT: { ID: 0, ACT: 1, FROM_UID: 2 }, OP: { LETTER: 1, UID: 5 }, SH: { OPENS: 'opens' },
  findLetter: () => { assert.ok(locked, 'letter must be read under lock'); return letter && { row: letter }; },
  getAct: () => { assert.ok(locked, 'activity read under lock'); return {}; }, letterContent: r => ({ id: r[0] }), rosterName: () => '',
  rows: () => { assert.ok(locked, 'opens read under lock'); return record; },
  sheet: () => ({ appendRow: row => { assert.ok(locked, 'open record written under lock'); record.push(row); } }), safeRow: r => r,
  openInfo: () => ({ openedAt: record.length ? 'first' : '' }), withLock: f => { locked = true; try { return f(); } finally { locked = false; } } };
runInNewContext(fn, context);
assert.equal(context.openLetter({ userId: 'sender' }, 'L1').status, 'mine', 'sender sees own letter');
assert.equal(record.length, 0, 'sender opening is not recorded');
assert.equal(context.openLetter({ userId: 'u1' }, 'L1').first, true);
assert.equal(context.openLetter({ userId: 'u1' }, 'L1').first, false);
assert.equal(record.length, 1, 'same reader opening again is not recorded twice');
assert.equal(context.openLetter({ userId: 'u2' }, 'L1').first, false);
assert.equal(record.length, 2, 'each reader is recorded once (letters shared to groups)');
letter = null;
assert.throws(() => context.openLetter({ userId: 'u3' }, 'L1'), /找不到/);
console.log('openLetter lock: 8 assertions passed');
