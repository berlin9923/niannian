// 把整個網頁（連兩位老師）搬進這台裝置，一個一個對指紋（sha256），對了才算數
const META = 'saymeta', PRE = 'say-', here = new URL('./', location.href).href;
export const canOffline = 'serviceWorker' in navigator && 'caches' in window && window.isSecureContext;
export async function liveVersion() { if (!canOffline) return ''; const r = await (await caches.open(META)).match('/live'); return r ? r.text() : ''; }
export async function register() { if (!canOffline) return; await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }); await navigator.serviceWorker.ready; if (!navigator.serviceWorker.controller) await new Promise((r) => { navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }); setTimeout(r, 3000); }); }
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export async function remoteList() { const r = await fetch(here + 'files.json?install=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error('連不到'); return r.json(); }
export async function install(step) {
  const L = await remoteList(), v = L.version, c = await caches.open(PRE + v), all = L.files.reduce((s, f) => s + f.size, 0); let got = 0; const q = [...L.files], bad = [];
  if (navigator.storage && navigator.storage.persist) try { await navigator.storage.persist(); } catch (e) { /* 不給也能用 */ }
  const one = async () => {
    for (let f = q.shift(); f; f = q.shift()) {
      const u = here + f.path; let ok = false; const old = await c.match(u);
      if (old && hex(await crypto.subtle.digest('SHA-256', await old.arrayBuffer())) === f.sha256) ok = true;
      for (let t = 0; t < 3 && !ok; t++) try { const r = await fetch(u + '?install=' + v, { cache: 'no-store' }); if (!r.ok) continue; const b = await r.arrayBuffer(); if (hex(await crypto.subtle.digest('SHA-256', b)) !== f.sha256) continue; await c.put(u, new Response(b, { headers: { 'Content-Type': f.type, 'Content-Length': String(b.byteLength) } })); ok = true; } catch (e) { if (e && e.name === 'QuotaExceededError') throw e; }
      if (!ok) bad.push(f.path); got += f.size; step(got / all, all);
    }
  };
  await Promise.all([one(), one(), one()]); if (bad.length) throw new Error('有 ' + bad.length + ' 個檔案沒有拿完整');
  await c.put(here + 'files.json', new Response(JSON.stringify(L), { headers: { 'Content-Type': 'application/json' } }));
  await (await caches.open(META)).put('/live', new Response(v)); for (const k of await caches.keys()) if (k.startsWith(PRE) && k !== PRE + v) await caches.delete(k); return v;
}
// 重新把裝置裡的每個檔案對一次指紋
export async function verify() { const v = await liveVersion(); if (!v) return null; const c = await caches.open(PRE + v), l = await c.match(here + 'files.json'), L = l ? await l.json() : null; if (!L) return { v, ok: 0, bad: 1 }; let ok = 0, bad = 0; for (const f of L.files) { const r = await c.match(here + f.path); if (r && hex(await crypto.subtle.digest('SHA-256', await r.arrayBuffer())) === f.sha256) ok++; else bad++; } return { v, ok, bad }; }
export async function uninstall() { for (const k of await caches.keys()) if (k.startsWith('say')) await caches.delete(k); const r = await navigator.serviceWorker.getRegistration('./'); if (r) await r.unregister(); }
