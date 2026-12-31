// 教材檔：一課一個 zip（不壓縮，第一個檔是 pack.json），和平板 app 的教材檔同一種外殼。只有資料，沒有程式。
// 每個檔都對過大小和檢查碼、每一格都看過是不是認得的東西，全部對了才收。
import { SAY } from './judge.js';
const T = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; }
const crc = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const no = (t) => { throw new Error(t); }, NAME = /^(snd\/)?[A-Za-z0-9_-]{1,60}\.(json|mp3)$/, BIG = 40e6;
const str = (v, n) => typeof v === 'string' && v.length > 0 && v.length <= n, num = (v) => typeof v === 'number' && Number.isFinite(v);
export function readPack(ab, sounds) {
  if (ab.byteLength > BIG) no('檔案太大，不像教材檔'); const d = new DataView(ab), at = {}; let o = 0, first = '';
  while (o + 30 <= ab.byteLength && d.getUint32(o, true) === 0x04034b50) {
    const n = d.getUint32(o + 18, true), full = d.getUint32(o + 22, true), a = d.getUint16(o + 26, true), x = d.getUint16(o + 28, true), s = o + 30 + a + x;
    if (d.getUint16(o + 6, true) & 8 || d.getUint16(o + 8, true) !== 0 || n !== full) no('這個檔重新壓縮過，請用原來的教材檔');
    if (s + n > ab.byteLength) no('檔案沒有下載完整'); const name = new TextDecoder().decode(new Uint8Array(ab, o + 30, a)); if (!first) first = name; at[name] = [s, n]; o = s + n;
  }
  if (first !== 'pack.json') no('這不是教材檔'); if (o + 4 > ab.byteLength || d.getUint32(o, true) !== 0x02014b50) no('檔案沒有下載完整');
  const text = (k) => { try { return JSON.parse(new TextDecoder().decode(new Uint8Array(ab, at[k][0], at[k][1]))); } catch (e) { return no('教材檔的內容讀不出來'); } };
  const p = text('pack.json'); if (p.format !== 1 || p.kind !== 'say2') no('這是平板 app 用的教材檔，不是這個網頁的'); if (!(p.app <= 2)) no('這個教材檔要比較新的網頁才能用');
  if (!/^[a-z0-9_]{1,40}$/.test(p.id) || !str(p.title, 30) || !Array.isArray(p.files)) no('教材檔的目錄不對'); const files = {};
  for (const [name, size, sum] of p.files) { const z = at[name]; if (!NAME.test(name)) no('教材檔裡有不該有的東西'); if (!z || z[1] !== size || crc(new Uint8Array(ab, z[0], z[1])) !== sum) no('檔案壞了，請重新下載'); files[name] = z; }
  if (Object.keys(at).length !== p.files.length + 1 || !files['unit.json']) no('教材檔的目錄不對');
  return { id: p.id, title: p.title, ver: p.ver | 0, order: p.order | 0, size: ab.byteLength, files, ...unit(text('unit.json'), files, sounds) };
}
function unit(u, files, sounds) {
  const bad = (w) => no('教材檔裡「' + String(w).slice(0, 12) + '」寫得不對'); if (!Array.isArray(u.words) || !u.words.length || u.words.length > 60) no('教材檔裡沒有字'); const W = {}, L = u.lim;
  for (const w of u.words) {
    if (!/^[A-Za-z]{1,16}$/.test(w.id) || W[w.id] || !str(w.kk, 40) || !str(w.zh, 20)) bad(w.id); const n = Array.isArray(w.p) ? w.p.length : 0;
    if (!n || n > 16 || !w.p.every((x) => Object.hasOwn(sounds, x)) || !Array.isArray(w.s) || w.s.length !== n || !w.s.every((x) => Object.hasOwn(SAY, x))) bad(w.id);
    if (!Array.isArray(w.l) || w.l.length !== n || !w.l.every(([a, b], i) => Number.isInteger(a) && Number.isInteger(b) && a >= (i ? w.l[i - 1][1] : 0) && b > a && b <= w.id.length)) bad(w.id);
    const y = w.t && w.t.words && w.t.words.length === 1 && w.t.words[0].syllables, ph = Array.isArray(y) ? y.flatMap((q) => q.phones) : []; if (ph.length !== n || !files['snd/' + w.id + '.mp3']) bad(w.id);
    W[w.id] = { id: w.id, kk: w.kk, zh: w.zh, p: w.p, s: w.s, l: w.l, t: w.t };
  }
  const fam = (u.fam || []).map(([t, ws]) => [String(t).slice(0, 16), ws.map((x) => (W[x] ? x : bad(x)))]), order = fam.flatMap((f) => f[1]); if (order.length !== u.words.length || new Set(order).size !== order.length) no('教材檔的字和分組對不起來');
  if (!L || !L.A || !L.B || !['A0', 'B0', 'W', 'gate', 'gateB', 'many', 'k0', 'k1', 'k2', 'near'].every((k) => num(L[k])) || ![...Object.values(L.A), ...Object.values(L.B)].every(num)) no('教材檔裡沒有寬嚴的設定');
  // acc：示範音（demo）和課本錄音（book）各是哪一種口音，量過才寫。第一版的教材檔沒有這一格，只有 uk（兩種口音念法不同的字）；寫了 uk 就表示課本是英式
  const uk = (u.uk || []).filter((x) => W[x]), ok = (v) => (v === 'us' || v === 'uk' ? v : ''), acc = u.acc ? { demo: ok(u.acc.demo), book: ok(u.acc.book) } : uk.length ? { demo: 'us', book: 'uk' } : { demo: '', book: '' };
  return { W, fam, order, uk, acc, lim: L };
}
