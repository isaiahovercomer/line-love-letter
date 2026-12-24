// 重試編號跨分頁保留＋連線逾時：只存雜湊與編號，不存輸入內容或使用者識別
//   node tests/audit-request-retry.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';

const html = readFileSync('index.html', 'utf8');
const code = html.slice(html.indexOf('const RETRY_STORE_KEY ='), html.indexOf('/** 這些動作會改到資料'));

const localValues = new Map();
const localStorageMock = {
  getItem: k => (localValues.has(k) ? localValues.get(k) : null),
  setItem: (k, v) => localValues.set(k, String(v)),
  removeItem: k => localValues.delete(k),
};

let nowMs = 1_700_000_000_000;
let ridCount = 0;
function makeTab({ me = null, session = null, liffSub = null, onFetch, onSetSession } = {}) {
  let curSession = session;
  const sessionValues = new Map();
  const DateMock = class extends Date {
    constructor(...args) { super(...(args.length ? args : [nowMs])); }
    static now() { return nowMs; }
  };
  const ctx = {
    Date: DateMock,
    TextEncoder,
    Uint8Array,
    crypto: webcrypto,
    localStorage: localStorageMock,
    sessionStorage: {
      getItem: k => (sessionValues.has(k) ? sessionValues.get(k) : null),
      setItem: (k, v) => sessionValues.set(k, String(v)),
      removeItem: k => sessionValues.delete(k),
    },
    DEMO: false,
    PUBLIC: [],
    ME: me,
    getSession: () => curSession,
    setSession: s => { curSession = s; if (onSetSession) onSetSession(s); },
    liffOk: async () => {},
    liff: {
      isLoggedIn: () => !!liffSub,
      getIDToken: () => 'idtok-' + (liffSub || 'none'),
      getDecodedIDToken: () => (liffSub ? { sub: liffSub } : null),
      login: () => {},
      logout: () => {},
    },
    navigator: { onLine: true },
    AbortController,
    setTimeout,
    clearTimeout,
    GAS_URL: 'https://example.test',
    newRid: () => 'generated-' + ++ridCount,
    STALE_AFTER: [],
    dropStaleCaches: () => {},
    translateBackendError: m => m,
    fetch: async (url, opt) => onFetch(JSON.parse(opt.body), opt),
  };
  runInNewContext(code + '\nthis.callApi = api;', ctx);
  return ctx;
}

// 1. 失敗後寫入 localStorage，不存輸入原文或使用者識別，關閉分頁（新 context）重試可沿用編號，成功即清除
const calls1 = [];
const tab1 = makeTab({
  me: { userId: 'U_SECRET_1' },
  session: { token: 'TOK_SECRET_1' },
  onFetch: async body => { calls1.push(body); throw new Error('network'); },
});
await assert.rejects(
  tab1.callApi('uploadImage', { data: 'image-data', mime: 'image/jpeg', rid: 'initial1' }),
  /連線/,
);
const dump1 = JSON.stringify([...localValues]);
assert.ok(localValues.has('loveletter.retry'), 'retry record stored in localStorage');
assert.ok(!dump1.includes('image-data'), 'storage contains no input data');
assert.ok(!dump1.includes('U_SECRET_1'), 'storage contains no raw userId');
assert.ok(!dump1.includes('TOK_SECRET_1'), 'storage contains no raw session token');

// 模擬關閉分頁後重新開啟（全新的 JS context 與空的 sessionStorage，只保留 localStorage）
const tab2 = makeTab({
  me: { userId: 'U_SECRET_1' },
  session: { token: 'TOK_SECRET_1' },
  onFetch: async body => { calls1.push(body); return { json: async () => ({ ok: true, url: 'https://img/1' }) }; },
});
await tab2.callApi('uploadImage', { data: 'image-data', mime: 'image/jpeg', rid: 'different' });
assert.equal(calls1[0].rid, calls1[1].rid, 'retry after closing tab reuses request id');
assert.equal(localValues.size, 0, 'successful request clears retry record');

// 2. 依使用者區分：不同使用者在同裝置提交相同內容不會共用編號，且不保存信件個資
const calls2 = [];
const u1Tab = makeTab({
  me: { userId: 'U1' },
  session: { token: 'S1' },
  onFetch: async body => { calls2.push(['u1', body.rid]); throw new Error('timeout'); },
});
await assert.rejects(
  u1Tab.callApi('writeLetter', { actId: 'A1', letter: { to: '林志豪', text: '秘密內容' }, rid: 'btn-rid-1' }),
  /連線/,
);
const dump2 = JSON.stringify([...localValues]);
assert.ok(!dump2.includes('林志豪') && !dump2.includes('秘密內容'), 'no PII or letter text stored');

const u2Tab = makeTab({
  me: { userId: 'U2' },
  session: { token: 'S2' },
  onFetch: async body => { calls2.push(['u2', body.rid]); return { json: async () => ({ ok: true }) }; },
});
await u2Tab.callApi('writeLetter', { actId: 'A1', letter: { to: '林志豪', text: '秘密內容' }, rid: 'btn-rid-2' });
assert.notEqual(calls2[0][1], calls2[1][1], 'different user does not reuse another user request id');
assert.ok(localValues.has('loveletter.retry'), 'u1 pending retry remains untouched after u2 succeeds');

// 3. 內容不同時不沿用別筆的編號，用這次按鈕的編號
const calls3 = [];
const u1EditTab = makeTab({
  me: { userId: 'U1' },
  session: { token: 'S1' },
  onFetch: async body => { calls3.push(body.rid); return { json: async () => ({ ok: true }) }; },
});
await u1EditTab.callApi('writeLetter', { actId: 'A1', letter: { to: '林志豪', text: '修改後的內容' }, rid: 'btn-rid-9' });
assert.equal(calls3[0], 'btn-rid-9', 'different payload uses its own request id');

// 4. 超過 24 小時保留期限後不再沿用舊編號並會清理過期紀錄
nowMs += 24 * 60 * 60 * 1000 + 1000;
const calls4 = [];
const u1ExpiredTab = makeTab({
  me: { userId: 'U1' },
  session: { token: 'S1' },
  onFetch: async body => { calls4.push(body.rid); return { json: async () => ({ ok: true }) }; },
});
await u1ExpiredTab.callApi('writeLetter', { actId: 'A1', letter: { to: '林志豪', text: '秘密內容' }, rid: 'btn-rid-3' });
assert.notEqual(calls4[0], calls2[0][1], 'expired retry record is not reused');
assert.equal(localValues.size, 0, 'expired and completed retry records are cleaned up');

// 5. SESSION_EXPIRED 自動改用 idToken 重試時沿用同一個 rid，成功後兩邊紀錄都清除
const calls5 = [];
let sessionExpiredOnce = true;
const sessTab = makeTab({
  me: null,
  session: { token: 'OLD_SESS' },
  liffSub: 'U_LINE_5',
  onFetch: async body => {
    calls5.push(body);
    if (sessionExpiredOnce) {
      sessionExpiredOnce = false;
      return { json: async () => ({ ok: false, error: 'SESSION_EXPIRED' }) };
    }
    return { json: async () => ({ ok: true }) };
  },
});
await sessTab.callApi('updateMyData', { name: '陳怡君', phone: '0912345678', rid: 'btn-rid-5' });
assert.equal(calls5.length, 2, 'SESSION_EXPIRED triggers automatic retry');
assert.equal(calls5[0].rid, calls5[1].rid, 'SESSION_EXPIRED retry preserves request id');
assert.equal(localValues.size, 0, 'SESSION_EXPIRED retry clears all retry records on success');

// 6. 逾時會中止連線並回報「連線逾時」，編號保留給下次重試
const realSetTimeout = setTimeout;
const calls6 = [];
const slowTab = makeTab({
  me: { userId: 'U6' },
  session: { token: 'S6' },
  onFetch: (body, opt) => { calls6.push(body.rid); return new Promise((_, rej) => opt.signal.addEventListener('abort', () => { const e = new Error('aborted'); e.name = 'AbortError'; rej(e); })); },
});
slowTab.setTimeout = (fn, ms) => realSetTimeout(fn, ms >= 45000 ? 0 : ms);
await assert.rejects(slowTab.callApi('createAct', { act: { title: 'X' }, rid: 'btn-rid-6' }), /連線逾時/);
assert.ok(localValues.has('loveletter.retry'), 'timed-out request keeps its retry id');

console.log('request retry: all assertions passed');
