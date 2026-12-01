import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
const gs = readFileSync('Code.gs', 'utf8');
const fn = gs.slice(gs.indexOf('function openLetter('), gs.indexOf('function openInfo('));
let locked = false, record = [], letter = ['L1', 'A1', 'sender'];
const context = { LT: { ID: 0, ACT: 1, FROM_UID: 2 }, OP: { LETTER: 1, UID: 5 }, SH: { OPENS: 'opens' },
  findLetter: () => { assert.ok(locked, 'letter must be read under lock'); return letter && { row: letter }; },
  getAct: () => ({}), letterContent: r => ({ id: r[0] }), rosterName: () => '',
  rows: () => record, sheet: () => ({ appendRow: row => record.push(row) }), safeRow: r => r,
  openInfo: () => ({ openedAt: record.length ? 'first' : '' }), withLock: f => { locked = true; try { return f(); } finally { locked = false; } } };
runInNewContext(fn, context);
assert.equal(context.openLetter({ userId: 'u1' }, 'L1').first, true);
assert.equal(context.openLetter({ userId: 'u2' }, 'L1').first, false);
context.openLetter({ userId: 'u2' }, 'L1');
assert.equal(record.length, 2, 'each recipient recorded once');
letter = null;
assert.throws(() => context.openLetter({ userId: 'u3' }, 'L1'), /找不到/);
console.log('4 assertions passed');
