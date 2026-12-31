// 離線管家。裝好以後只從這台裝置拿檔案：拿不到就回「沒有」，不會去網路找。
// 只有兩種情況會連到自己的網站：第一次安裝，和大人按「檢查新版」。永遠不連別的網站。
const CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; worker-src 'self'; manifest-src 'self'; form-action 'none'; base-uri 'none'";
const PRE = 'say-', META = 'saymeta';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
const live = async () => { const c = await caches.open(META), r = await c.match('/live'); return r ? r.text() : ''; };
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (u.origin !== location.origin || e.request.method !== 'GET') { e.respondWith(Response.error()); return; }
  e.respondWith((async () => {
    const v = await live(), upd = u.searchParams.has('install'); if (!v || upd) return fetch(e.request);
    if (u.pathname.endsWith('/')) u.pathname += 'index.html'; u.search = '';
    const r = await (await caches.open(PRE + v)).match(u.href); if (!r) return new Response('', { status: 504, statusText: 'offline' });
    const h = new Headers(r.headers); h.set('Content-Security-Policy', CSP); h.set('X-Content-Type-Options', 'nosniff'); h.set('Referrer-Policy', 'no-referrer');
    const rg = e.request.headers.get('range'); if (rg) { const b = await r.arrayBuffer(), m = /bytes=(\d+)-(\d*)/.exec(rg), a = +m[1], z = m[2] ? Math.min(+m[2], b.byteLength - 1) : b.byteLength - 1; h.set('Content-Range', `bytes ${a}-${z}/${b.byteLength}`); h.set('Content-Length', String(z - a + 1)); return new Response(b.slice(a, z + 1), { status: 206, headers: h }); }
    return new Response(r.body, { status: 200, headers: h });
  })());
});
