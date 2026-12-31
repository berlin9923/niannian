// 離線管家。裝好以後只從這台裝置拿檔案：拿不到就回「沒有」，不會去網路找。
// 只有兩種情況會連到自己的網站：第一次安裝，和大人按「檢查新版」。永遠不連別的網站。
const CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; worker-src 'self'; manifest-src 'self'; form-action 'none'; base-uri 'none'";
const PRE = 'say-', META = 'saymeta';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
// 換新版時，和舊版一模一樣的檔案直接從這台裝置拿，不用再下載。每個檔只給一次：萬一裝置裡那一份壞了，安裝程式對指紋不合，第二次就會去網站拿
let NEW = null; const given = new Set();
async function reuse(u, v) {
  try {
    const home = self.registration.scope, want = u.searchParams.get('install'), path = (u.origin + u.pathname).slice(home.length); if (path === 'files.json' || given.has(want + path)) return null; given.add(want + path);
    if (!NEW || NEW.version !== want) NEW = await (await fetch(home + 'files.json?install=' + Date.now(), { cache: 'no-store' })).json(); if (NEW.version !== want) return null;
    const c = await caches.open(PRE + v), old = await (await c.match(home + 'files.json')).json(), at = (L) => (L.files.find((f) => f.path === path) || {}).sha256; return at(NEW) && at(NEW) === at(old) ? c.match(home + path) : null;
  } catch (e) { return null; }
}
const live = async () => { const c = await caches.open(META), r = await c.match('/live'); return r ? r.text() : ''; };
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (u.origin !== location.origin || e.request.method !== 'GET') { e.respondWith(Response.error()); return; }
  e.respondWith((async () => {
    const v = await live(), upd = u.searchParams.has('install'); if (!v) return fetch(e.request); if (upd) return (await reuse(u, v)) || fetch(e.request);
    if (u.pathname.endsWith('/')) u.pathname += 'index.html'; u.search = '';
    const r = await (await caches.open(PRE + v)).match(u.href); if (!r) return new Response('', { status: 504, statusText: 'offline' });
    const h = new Headers(r.headers); h.set('Content-Security-Policy', CSP); h.set('X-Content-Type-Options', 'nosniff'); h.set('Referrer-Policy', 'no-referrer');
    const rg = e.request.headers.get('range'); if (rg) { const b = await r.arrayBuffer(), m = /bytes=(\d+)-(\d*)/.exec(rg), a = +m[1], z = m[2] ? Math.min(+m[2], b.byteLength - 1) : b.byteLength - 1; h.set('Content-Range', `bytes ${a}-${z}/${b.byteLength}`); h.set('Content-Length', String(z - a + 1)); return new Response(b.slice(a, z + 1), { status: 206, headers: h }); }
    return new Response(r.body, { status: 200, headers: h });
  })());
});
