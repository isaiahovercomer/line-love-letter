// 信裏的影片：分段上傳到 Cloudflare R2（綁定名稱 VIDEOS）
// 影片已經在寫信人的手機上壓成 480p MP4（5 分鐘約 20MB），這裏只負責收檔。
//   POST /api/video/start?key=K           → 確認 K 是後端發的影片代碼，開一個分段上傳，回 { uploadId }
//   PUT  /api/video/part?key=K&uploadId=U&n=1 （本文＝一段，至少 5MB，最後一段不限）→ { etag }
//   POST /api/video/complete?key=K&uploadId=U  本文 { parts: [{ partNumber, etag }] } → { ok }
//   PUT  /api/video/poster?key=K           （本文＝封面 JPEG，最大 600KB；已經有封面就不能換）
//   POST /api/video/delete?key=K           （後端刪信後呼叫：確認已經沒有信在用，才刪掉影片與封面）
// 播放在 /v/K.mp4、/v/K.jpg（functions/v/[[path]].js）
const GAS_URL = 'https://script.google.com/macros/s/AKfycbyRPDBwkXP07TJgbR-Q9L1h5uOJshcB138artDDfGuztX9DEtcDA4J4_UMqDqdESndH/exec';
const MAX_VIDEO = 60 * 1024 * 1024;   // 壓縮後的上限（5 分鐘 480p 約 20MB，留空間給手機轉不了、直接傳原檔的情況）
const MAX_POSTER = 600 * 1024;
const KEY_RE = /^[a-f0-9]{32}$/;

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

/** 問後端：這支影片是不是已經沒有任何信在用（刪信後才刪檔，不能讓人隨便刪別人的影片） */
async function keyGone(key) {
  try {
    const r = await fetch(GAS_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ action: 'videoGone', key }), redirect: 'follow' });
    const j = await r.json();
    return !!(j && j.ok && j.gone);
  } catch (e) { return false; }
}

/** 問後端：這個影片代碼是不是有人登入後拿到的（或已經寫進信裏）。結果快取 10 分鐘，分段上傳不用每段都問 */
async function keyAllowed(key, env, ctx) {
  if (env.VIDEO_DEV_ALLOW === '1') return true;   // 本機測試用
  const cache = caches.default, ck = new Request('https://video-check.internal/' + key);
  const hit = await cache.match(ck);
  if (hit) return (await hit.text()) === '1';
  let ok = false;
  try {
    const r = await fetch(GAS_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ action: 'videoCheck', key }), redirect: 'follow' });
    const j = await r.json();
    ok = !!(j && j.ok && j.allowed);
  } catch (e) { ok = false; }
  if (ok) ctx.waitUntil(cache.put(ck, new Response('1', { headers: { 'Cache-Control': 'max-age=600' } })));
  return ok;
}

export async function onRequest(context) {
  const { request, env, params } = context;
  const bucket = env.VIDEOS;
  if (!bucket) return json({ ok: false, error: 'NO_BUCKET' }, 500);
  const action = (params.path || [])[0] || '';
  const url = new URL(request.url);
  const key = url.searchParams.get('key') || '';
  if (!KEY_RE.test(key)) return json({ ok: false, error: 'BAD_KEY' }, 400);
  const name = key + '.mp4';

  if (action === 'start' && request.method === 'POST') {
    if (!(await keyAllowed(key, env, context))) return json({ ok: false, error: 'FORBIDDEN' }, 403);
    if (await bucket.head(name)) return json({ ok: true, done: true });   // 已經傳過了
    const up = await bucket.createMultipartUpload(name, { httpMetadata: { contentType: 'video/mp4', cacheControl: 'public, max-age=31536000, immutable' } });
    return json({ ok: true, uploadId: up.uploadId });
  }
  if (action === 'part' && request.method === 'PUT') {
    const n = parseInt(url.searchParams.get('n'), 10), uploadId = url.searchParams.get('uploadId') || '';
    if (!(n >= 1 && n <= 100) || !uploadId) return json({ ok: false, error: 'BAD_PART' }, 400);
    const len = parseInt(request.headers.get('Content-Length') || '0', 10);
    if (len > 16 * 1024 * 1024) return json({ ok: false, error: 'TOO_LARGE' }, 413);
    try {
      const part = await bucket.resumeMultipartUpload(name, uploadId).uploadPart(n, request.body);
      return json({ ok: true, partNumber: part.partNumber, etag: part.etag });
    } catch (e) { return json({ ok: false, error: 'UPLOAD_GONE' }, 410); }
  }
  if (action === 'complete' && request.method === 'POST') {
    const uploadId = url.searchParams.get('uploadId') || '';
    const body = await request.json().catch(() => ({}));
    const parts = (body.parts || []).map(p => ({ partNumber: +p.partNumber, etag: String(p.etag) })).sort((a, b) => a.partNumber - b.partNumber);
    if (!uploadId || !parts.length) return json({ ok: false, error: 'BAD_PARTS' }, 400);
    try {
      const obj = await bucket.resumeMultipartUpload(name, uploadId).complete(parts);
      if (obj.size > MAX_VIDEO) { await bucket.delete(name); return json({ ok: false, error: 'TOO_LARGE' }, 413); }
      return json({ ok: true, size: obj.size });
    } catch (e) {
      if (await bucket.head(name)) return json({ ok: true });   // 重送的完成請求
      return json({ ok: false, error: 'UPLOAD_GONE' }, 410);
    }
  }
  if (action === 'poster' && request.method === 'PUT') {
    if (!(await keyAllowed(key, env, context))) return json({ ok: false, error: 'FORBIDDEN' }, 403);
    if (await bucket.head(key + '.jpg')) return json({ ok: true, done: true });   // 已經有封面：不讓別人換掉
    const buf = await request.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > MAX_POSTER) return json({ ok: false, error: 'BAD_POSTER' }, 400);
    await bucket.put(key + '.jpg', buf, { httpMetadata: { contentType: 'image/jpeg', cacheControl: 'public, max-age=31536000, immutable' } });
    return json({ ok: true });
  }
  if (action === 'delete' && request.method === 'POST') {
    if (env.VIDEO_DEV_ALLOW !== '1' && !(await keyGone(key))) return json({ ok: false, error: 'IN_USE' }, 409);
    await bucket.delete([name, key + '.jpg']);
    return json({ ok: true });
  }
  return json({ ok: false, error: 'NOT_FOUND' }, 404);
}
