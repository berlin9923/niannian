// 和兩位老師說話的窗口（他們住在 ear-worker.js）
let w = null, n = 0, ready = null; const wait = new Map(); export const info = {};
export function start(u, step) {
  if (ready) return ready; w = new Worker('./ear-worker.js', { type: 'module' });
  w.onmessage = (e) => { const m = e.data; if (m.type === 'step') { if (step) step(m.step); return; } const p = wait.get(m.n); wait.delete(m.n); if (!p) return; if (m.type === 'done') p[0](m.r); else p[1](new Error(m.why)); };
  w.onerror = (e) => { for (const p of wait.values()) p[1](new Error(e.message || '老師停下來了')); wait.clear(); };
  ready = call({ type: 'load', u: { W: u.W, lim: u.lim } }).then((r) => Object.assign(info, r)); ready.catch(() => { ready = null; w.terminate(); }); return ready;
}
function call(m, tr) { return new Promise((ok, no) => { m.n = ++n; wait.set(n, [ok, no]); w.postMessage(m, tr || []); }); }
export const judge = (x, id) => call({ type: 'judge', x, id }, [x.buffer]);
export const unit = (u) => (ready ? ready.then(() => call({ type: 'unit', u: { W: u.W, lim: u.lim } })) : Promise.resolve());
export const memory = () => call({ type: 'memory' });
