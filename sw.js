// 安裝到手機桌面用的 Service Worker。
// 網頁本身：先用存好的版本立刻顯示，同時在背景抓最新版；有新版就通知畫面「重新整理即可更新」。
// 字體、圖示、截圖工具：下載過就一直存著（另放一個不隨改版清掉的快取）。
const CACHE = 'loveletter-v1.22.0';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/icon.svg',
  './icons/favicon-32.png', './icons/apple-touch-icon.png', './icons/maskable-512.png', './img/in-christ.svg', './img/themes/rose.svg', './img/themes/sky.svg', './img/themes/kraft.svg', './img/themes/mint.svg', './img/themes/winter.svg', './img/themes/midautumn.svg', './img/themes/duanwu.svg', './img/themes/chuxi.svg', './img/themes/winterbreak.svg', './img/themes/summer.svg', './img/themes/xmas.svg', './img/themes/newyear.svg', './img/themes/thanks.svg', './img/themes/grad.svg', './img/themes/birthday.svg', './img/themes/gospel.svg', './img/themes/love.svg', './img/themes/shepherd.svg', './img/themes/build.svg', './img/themes/farewell.svg', './img/themes/distance.svg', './img/themes/reunion.svg', './img/themes/missing.svg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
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
