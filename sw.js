// 安裝到手機桌面用的 Service Worker。
// 網頁本身：先用存好的版本立刻顯示，同時在背景抓最新版；有新版就通知畫面「重新整理即可更新」。
// 字體、圖示、截圖工具：下載過就一直存著（另放一個不隨改版清掉的快取）。
const CACHE = 'loveletter-v1.31.2';
const ASSETS = ['./', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/icon.svg',
  './icons/favicon-32.png', './icons/apple-touch-icon.png', './icons/maskable-512.png', './img/in-christ.svg', './img/themes/rose.svg', './img/themes/sky.svg', './img/themes/kraft.svg', './img/themes/mint.svg', './img/themes/winter.svg', './img/themes/midautumn.svg', './img/themes/duanwu.svg', './img/themes/chuxi.svg', './img/themes/winterbreak.svg', './img/themes/summer.svg', './img/themes/xmas.svg', './img/themes/newyear.svg', './img/themes/thanks.svg', './img/themes/grad.svg', './img/themes/birthday.svg', './img/themes/gospel.svg', './img/themes/love.svg', './img/themes/shepherd.svg', './img/themes/build.svg', './img/themes/farewell.svg', './img/themes/distance.svg', './img/themes/reunion.svg', './img/themes/missing.svg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(url => new Request(url, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

const KEEP = 'loveletter-keep';   // 字體小檔、截圖工具：不隨改版清掉，改版後不用重新下載

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== KEEP).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const putTo = (name, key, res) => { if (res && res.ok) { const copy = res.clone(); caches.open(name).then(c => c.put(key, copy)); } return res; };

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // LINE 登入、後端等外部請求不經過這裡
  // 單一活動的 App 設定（加到主畫面用）：依網址參數現做，從主畫面打開直接進這個活動
  if (/\/act\.webmanifest$/.test(url.pathname)) {
    const base = url.origin + url.pathname.replace(/act\.webmanifest$/, ''), act = url.searchParams.get('act') || '';
    const title = (url.searchParams.get('t') || '流通神聖的愛').slice(0, 40), start = base + '?act=' + encodeURIComponent(act) + '&pwa=1';
    const icon = (f, sizes, purpose = 'any') => ({ src: base + 'icons/' + f, sizes, type: 'image/png', purpose });
    const m = { id: base + '?act=' + encodeURIComponent(act), name: title, short_name: title.slice(0, 12), description: '「' + title + '」寫信入口', lang: 'zh-Hant',
      start_url: start, scope: base, display: 'standalone', background_color: '#FAF6F0', theme_color: '#2F3343',
      icons: [icon('icon-192.png', '192x192'), icon('icon-512.png', '512x512'), icon('maskable-512.png', '512x512', 'maskable')] };
    e.respondWith(new Response(JSON.stringify(m), { headers: { 'Content-Type': 'application/manifest+json' } }));
    return;
  }
  if (/^\/(v|api)\//.test(url.pathname)) return;   // 信裏的影片與上傳：直接走網路（影片支援邊下載邊播，不放快取）
  // 字體小檔與截圖工具：下載過就一直用存好的
  if (/\/(fonts|lib)\//.test(url.pathname)) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(res => putTo(KEEP, e.request, res))));
    return;
  }
  // 圖示與 logo 幾乎不會變：直接用存好的，省下網路往返
  if (/\/(icons|img)\//.test(url.pathname)) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(res => putTo(CACHE, e.request, res))));
    return;
  }
  // 網頁本身（不論帶什麼 ?參數 都是同一頁）：先給存好的，背景更新；有新版就通知畫面
  const isPage = e.request.mode === 'navigate' || /\/(index\.html)?$/.test(url.pathname);
  if (isPage) {
    const key = url.origin + url.pathname.replace(/index\.html$/, '');
    e.respondWith(caches.open(CACHE).then(async c => {
      const hit = await c.match(key);
      const net = fetch(e.request, { cache: 'no-cache' }).then(async res => {
        if (!res.ok) return res;
        const fresh = await res.clone().text();
        const old = hit ? await hit.clone().text() : null;
        await c.put(key, res.clone());
        if (old !== null && old !== fresh) {
          const list = await self.clients.matchAll({ type: 'window' });
          list.forEach(cl => cl.postMessage({ type: 'updated' }));
        }
        return res;
      });
      if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
      return net.catch(() => caches.match(e.request, { ignoreSearch: true }));
    }));
    return;
  }
  // 其他（音樂、manifest…）：先抓網路，抓不到用存的
  e.respondWith(
    fetch(e.request)
      .then(res => putTo(CACHE, url.origin + url.pathname, res))
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});

/* ---- 信裏的影片：Android Chrome 在背景上傳（離開畫面也會繼續），全部分段傳完由這裏收尾 ---- */
function vdb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('loveletter-video', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('meta', { keyPath: 'key' }); r.result.createObjectStore('blob'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
function vdbDo(stores, mode, fn) {
  return vdb().then(db => new Promise((res, rej) => {
    const tx = db.transaction(stores, mode); let out;
    const r = fn(tx); if (r) r.onsuccess = () => { out = r.result; };
    tx.oncomplete = () => { db.close(); res(out); }; tx.onerror = () => { db.close(); rej(tx.error); };
  }));
}
const tellClients = msg => self.clients.matchAll({ type: 'window' }).then(list => list.forEach(c => c.postMessage(msg)));
self.addEventListener('backgroundfetchsuccess', e => {
  const key = e.registration.id.replace(/^vid-/, '');
  e.waitUntil((async () => {
    try {
      const m = await vdbDo('meta', 'readonly', tx => tx.objectStore('meta').get(key));
      if (!m) return;
      const parts = (m.parts || []).slice();
      for (const rec of await e.registration.matchAll()) {
        const res = await rec.responseReady, j = await res.json();
        if (!j.ok) throw new Error(j.error || 'part');
        parts.push({ partNumber: +new URL(rec.request.url).searchParams.get('n'), etag: j.etag });
      }
      const r = await fetch(`${self.location.origin}${self.location.pathname.replace(/sw\.js$/, '')}api/video/complete?key=${key}&uploadId=${encodeURIComponent(m.uploadId)}`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ parts }) });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || 'complete');
      await vdbDo(['meta', 'blob'], 'readwrite', tx => { tx.objectStore('meta').delete(key); tx.objectStore('blob').delete(key + '.mp4'); tx.objectStore('blob').delete(key + '.jpg'); });
      await e.updateUI({ title: '信裏的影片已經上傳好了' });
      await tellClients({ type: 'videoDone', key });
    } catch (err) {
      await e.updateUI({ title: '影片上傳沒完成，打開平台會接著傳' }).catch(() => {});
      await tellClients({ type: 'videoFail', key });
    }
  })());
});
self.addEventListener('backgroundfetchfail', e => {
  const key = e.registration.id.replace(/^vid-/, '');
  e.waitUntil(Promise.all([e.updateUI({ title: '影片上傳中斷，打開平台會接著傳' }).catch(() => {}), tellClients({ type: 'videoFail', key })]));
});
self.addEventListener('backgroundfetchclick', e => { e.waitUntil(self.clients.openWindow('./')); });
