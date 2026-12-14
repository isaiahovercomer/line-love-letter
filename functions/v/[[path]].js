// 播放信裏的影片與封面：/v/<代碼>.mp4、/v/<代碼>.jpg
// 支援 Range（邊下載邊播、拖曳進度條），檔案不會變，瀏覽器與 CDN 都可以長期快取。
export async function onRequest({ request, env, params }) {
  const name = (params.path || []).join('/');
  if (!/^[a-f0-9]{32}\.(mp4|jpg)$/.test(name) || !env.VIDEOS) return new Response('Not found', { status: 404 });
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
  const headers = new Headers({ 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*' });
  if (request.method === 'HEAD') {
    const h = await env.VIDEOS.head(name);
    if (!h) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    h.writeHttpMetadata(headers); headers.set('ETag', h.httpEtag); headers.set('Content-Length', String(h.size));
    return new Response(null, { headers });
  }
  const obj = await env.VIDEOS.get(name, { range: request.headers, onlyIf: request.headers });
  if (!obj) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  obj.writeHttpMetadata(headers);
  headers.set('ETag', obj.httpEtag);
  if (!('body' in obj)) return new Response(null, { status: 304, headers });
  if (obj.range && request.headers.has('Range')) {
    const r = obj.range, start = r.offset ?? (obj.size - r.suffix), len = r.length ?? (obj.size - start);
    headers.set('Content-Range', `bytes ${start}-${start + len - 1}/${obj.size}`);
    headers.set('Content-Length', String(len));
    return new Response(obj.body, { status: 206, headers });
  }
  headers.set('Content-Length', String(obj.size));
  return new Response(obj.body, { headers });
}
