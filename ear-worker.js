// 兩位老師住在這裡（另外一條執行緒，畫面才不會卡住）。聲音只在記憶體裡，算完就丟；這個檔只讀自己網站的檔，不送任何東西出去。
import * as ort from './vendor/ort.wasm.min.mjs';
import mkPron from './vendor/pronunciada-module.mjs';
import { fbank } from './fbank.js';
import { setTokens, table, measure } from './judge.js';
import { decide } from './vote.js';
// 只為了「量一量」：記住 wasm 要了哪幾塊記憶體
const MEM = new Set(), note = (r) => { const x = r && (r.instance || r); if (x && x.exports) for (const v of Object.values(x.exports)) if (v instanceof WebAssembly.Memory) MEM.add(v); return r; }, inst0 = WebAssembly.instantiate, inst1 = WebAssembly.instantiateStreaming;
const seen = (im) => { if (im) for (const o of Object.values(im)) if (o) for (const v of Object.values(o)) if (v instanceof WebAssembly.Memory) MEM.add(v); };
WebAssembly.instantiate = (s, im) => { seen(im); return inst0(s, im).then(note); }; if (inst1) WebAssembly.instantiateStreaming = (s, im) => { seen(im); return inst1(s, im).then(note); };
const base = new URL('./', self.location.href).href;
let zipa = null, P = null, H = 0, W = {}, LIM = null;                                        // W、LIM：現在這一課的字和寬嚴，從教材檔來
const get = async (u) => { const r = await fetch(base + u); if (!r.ok) throw new Error('少了檔案 ' + u); return new Uint8Array(await r.arrayBuffer()); };
async function joined(m) { const out = new Uint8Array(m.size); let at = 0; for (const p of m.parts) { const b = await get(p); out.set(b, at); at += b.length; } return out; }
const say = (step) => self.postMessage({ type: 'step', step });
function unit(u) { W = u.W; LIM = u.lim; return true; }
async function load(u) {
  unit(u);
  const t0 = performance.now(), M = JSON.parse(new TextDecoder().decode(await get('models/models.json')));
  setTokens(new TextDecoder().decode(await get('models/tokens.txt')));
  say(1); ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false; ort.env.wasm.wasmPaths = base + 'vendor/'; ort.env.logLevel = 'fatal';
  let b = await joined(M.zipa); zipa = await ort.InferenceSession.create(b, { executionProviders: ['wasm'], logSeverityLevel: 4 }); b = null;
  const t1 = performance.now(); say(2); P = await mkPron({ locateFile: (n) => base + 'vendor/' + n, print: () => {}, printErr: () => {} });
  const put = (x) => { const p = P._malloc(x.length); P.HEAPU8.set(x, p); return p; };
  let m = await joined(M.pron); const pm = put(m), nm = m.length; m = null; let k = await joined(M.pronEn); const pk = put(k), nk = k.length; k = null;
  H = P._PronunciadaWasmCreateFromBuffers(pm, nm, pk, nk, 1); P._free(pm); P._free(pk); if (!H) throw new Error('第二位老師進不來');
  hear(new Float32Array(16000), Object.keys(W)[0]); await listen(new Float32Array(16000));       // 先各跑一次，第一個字才不會特別慢
  return { zipaMs: Math.round(t1 - t0), pronMs: Math.round(performance.now() - t1), heap: P.HEAPU8.length };
}
async function listen(x) {                                                                 // 第一位：ZIPA。每一格每個音的機率
  const F = fbank(x), r = await zipa.run({ x: new ort.Tensor('float32', F.d, [1, F.T, 80]), x_lens: new ort.Tensor('int64', BigInt64Array.from([BigInt(F.T)]), [1]) }), l = r.log_probs, o = { d: l.data.slice(), T: l.dims[1], C: l.dims[2] };
  if (l.dispose) l.dispose(); return o;
}
function hear(x, id) {                                                                     // 第二位：Pronunciada。每個音被接受的機會
  const j = JSON.stringify(W[id].t), n = P.lengthBytesUTF8(j) + 1, pt = P._malloc(n), ps = P._malloc(x.length * 4); P.stringToUTF8(j, pt, n); P.HEAPF32.set(x, ps / 4);
  const o = P._PronunciadaWasmScore(H, ps, x.length, 16000, pt, 0.5), r = JSON.parse(P.UTF8ToString(o)); P._free(o); P._free(ps); P._free(pt); if (r.error) throw new Error(r.error);
  const w = r.words[0]; return { prob: w.prob, omitted: w.omitted, ph: w.phones.map((p) => p.prob) };
}
async function judge(x, id) {
  const t0 = performance.now(), l = await listen(x), tab = table(l.d, l.T, l.C), w = W[id], a = measure(tab, w), t1 = performance.now(), b = hear(x, id), t2 = performance.now();
  return { ...decide(w, a, b, LIM), ms: [Math.round(t1 - t0), Math.round(t2 - t1)] };
}
self.onmessage = async (e) => {
  const m = e.data; try { self.postMessage({ type: 'done', n: m.n, r: m.type === 'load' ? await load(m.u) : m.type === 'unit' ? unit(m.u) : m.type === 'memory' ? { bytes: [...MEM].reduce((a, v) => a + v.buffer.byteLength, 0), parts: MEM.size } : await judge(m.x, m.id) }); } catch (err) { self.postMessage({ type: 'fail', n: m.n, why: String((err && err.message) || err) }); }
};
