// 計分庫：網頁和考卷用的是同一份。輸入 = ZIPA 每一格每個音的機率，輸出 = 每一個音有多可疑、最像念成什麼。
// 一個音可以有好幾種寫法（美式、英式、送氣不送氣都算同一個音），寫成 SAY；分數是 CTC 的似然，寫法之間加總。
export const SAY = {
  P: ['p', 'pʰ'], B: ['b'], T: ['t', 'tʰ'], D: ['d'], K: ['k', 'kʰ'], G: ['g'], F: ['f'], V: ['v'], TH: ['θ'], DH: ['ð'], S: ['s'], Z: ['z'], SH: ['ʃ'], ZH: ['ʒ'],
  CH: ['tʃ', 'tʃʰ'], JH: ['dʒ'], HH: ['h', 'ɦ'], W: ['w'], Y: ['j'], R: ['ɹ', 'ɻ', 'r'], L: ['l', 'l̴'], M: ['m'], N: ['n'], NG: ['ŋ'],
  IY: ['i', 'iː'], IH: ['ɪ'], EY: ['eɪ', 'e', 'eː', 'ɛɪ', 'ei'], EH: ['ɛ', 'ɛː'], AE: ['æ', 'a', 'æː'], AA: ['ɑ', 'ɑː', 'ɒ'], AO: ['ɔ', 'ɔː'], AH: ['ʌ', 'ɐ'], AX: ['ə'],
  ER: ['ɜ˞', 'ə˞', 'ɜː'], OW: ['oʊ', 'əʊ', 'o', 'oː'], UW: ['u', 'uː', 'ʉ'], UH: ['ʊ'], AY: ['aɪ', 'ɑɪ', 'ai'], AW: ['aʊ', 'æʊ'], OY: ['ɔɪ'],
  // 只給目標字用的寬鬆寫法
  _Y: ['i', 'ɪ', 'iː', 'iɪ', 'ɨ'], _T: ['t', 'tʰ', 't̚', 'ʔ'], _D: ['d', 'd̚', 'd̥'], _AX: ['ə', 'ɪ', 'ʌ', 'ɨ', 'ɐ', 'ɛ'], _NS: ['n', 'nt'], _AXA: ['ə', 'æ', 'ɐ', 'ʌ', 'a'], _TR: ['t', 'tʃ', 'tʰ'], _TA: ['t', 'tʰ', 'd'], _KA: ['k', 'kʰ', 'g'],
  _AEBR: ['æ', 'a', 'æː', 'ɑː', 'ɑ'], _EHI: ['ɛ', 'e', 'ɪ'], _AXN: ['ə', 'ɪ', 'ʌ', 'ɨ', 'ɐ', 'ɛ', '']
};
export const VOWEL = { IY: 1, IH: 1, EY: 1, EH: 1, AE: 1, AA: 1, AO: 1, AH: 1, AX: 1, ER: 1, OW: 1, UW: 1, UH: 1, AY: 1, AW: 1, OY: 1 };
const VS = ['IY', 'IH', 'EY', 'EH', 'AE', 'AA', 'AO', 'AH', 'ER', 'OW', 'UW', 'UH', 'AY', 'AW'];
const CS = ['P', 'B', 'T', 'D', 'K', 'G', 'F', 'V', 'TH', 'DH', 'S', 'Z', 'SH', 'CH', 'JH', 'HH', 'W', 'Y', 'R', 'L', 'M', 'N', 'NG'];
let TOK = null;
export function setTokens(text) { TOK = {}; for (const l of text.split('\n')) { const p = l.split(' '); if (p.length === 2) TOK[p[0]] = +p[1]; } }
const enc = (s) => [...s].map((c) => { const i = TOK[c]; if (i === undefined) throw new Error('沒有這個音：' + c); return i; });
// 機率表：▁（字的開頭）和空白合起來算
export function table(logp, T, C) {
  const p = new Float64Array(T * C); for (let i = 0; i < p.length; i++) p[i] = Math.exp(logp[i]);
  const u = TOK['▁']; for (let t = 0; t < T; t++) { p[t * C] += p[t * C + u]; p[t * C + u] = 1e-12; }
  let free = 0; for (let t = 0; t < T; t++) { let m = 0; for (let c = 0; c < C; c++) if (p[t * C + c] > m) m = p[t * C + c]; free += Math.log(m); }
  let empty = 0; for (let t = 0; t < T; t++) empty += Math.log(p[t * C] + 1e-12);
  return { p, T, C, free, empty };
}
// 一串音（每個位置有幾種寫法）→ 小圖；寫法 '' = 可以不念
function graph(units) {
  const tok = [], pre = [], end = []; let from = [-1];                 // from：前一個位置可能停在哪些節點，-1 = 開頭
  for (const alts of units) {
    const next = [];
    for (const a of alts) { if (a === '') { next.push(...from); continue; } let f = from; for (const c of enc(a)) { tok.push(c); pre.push(f); f = [tok.length - 1]; } next.push(f[0]); }
    from = [...new Set(next)];
  }
  return { tok, pre, end: from };
}
const cache = new Map();
function gr(units) { const k = units.map((a) => a.join('/')).join(' '); let g = cache.get(k); if (!g) { g = graph(units); cache.set(k, g); } return g; }
export function ctc(tab, units) {
  const { tok, pre, end } = gr(units), n = tok.length, { p, T, C } = tab; let a = new Float64Array(n), b = new Float64Array(n), x = new Float64Array(n), y = new Float64Array(n), s = 1, L = 0;      // a 停在音上、b 停在音後面的空白、s 還沒開始
  for (let t = 0; t < T; t++) {
    const o = t * C, pb = p[o]; let m = 0;
    for (let i = 0; i < n; i++) {
      let v = a[i]; const q = pre[i];
      for (let k = 0; k < q.length; k++) { const j = q[k]; if (j < 0) v += s; else { v += b[j]; if (tok[j] !== tok[i]) v += a[j]; } }
      x[i] = v * p[o + tok[i]]; y[i] = (a[i] + b[i]) * pb; m += x[i] + y[i];
    }
    s *= pb; m += s; if (!(m > 0)) return -1e4; L += Math.log(m); m = 1 / m; s *= m;
    for (let i = 0; i < n; i++) { x[i] *= m; y[i] *= m; } [a, x] = [x, a]; [b, y] = [y, b];
  }
  let v = 0; for (const i of end) v += i < 0 ? s : a[i] + b[i]; return v > 0 ? L + Math.log(v) : -1e4;
}
// 一個字的所有「只錯一個音」。W.p = 音（ARPAbet），W.s = 每個音可接受的寫法（SAY 的鍵）
export function faults(W) {
  const u = W.s.map((k) => SAY[k]), H = [], n = u.length, add = (i, kind, to, seq) => H.push({ i, kind, to, seq });
  for (let i = 0; i < n; i++) {
    const own = new Set(u[i]);
    for (const c of VOWEL[W.p[i]] ? VS : CS) if (c !== W.p[i]) { const a = SAY[c].filter((z) => !own.has(z)); if (a.length) add(i, 'sub', c, [...u.slice(0, i), a, ...u.slice(i + 1)]); }
    if (n > 2 || VOWEL[W.p[i]] === undefined) add(i, 'del', '', [...u.slice(0, i), ...u.slice(i + 1)]);
  }
  const last = W.p[n - 1];
  for (const c of ['AX', 'S', 'T', 'D', 'N', 'L']) if (!(c === 'AX' && VOWEL[last]) && c !== last && !(last === 'S' && c === 'N')) add(n - 1, 'ins', c, [...u, c === 'S' ? ['s', 'z'] : c === 'AX' ? ['ə', 'ʌ', 'ɐ', 'ɤ'] : SAY[c]]);
  for (let i = 0; i + 1 < n; i++) if (!VOWEL[W.p[i]] && !VOWEL[W.p[i + 1]]) add(i, 'ins', 'AX', [...u.slice(0, i + 1), ['ə', 'ʌ', 'ʊ', 'ɯ', 'u', 'ɤ'], ...u.slice(i + 1)]);
  for (let i = 0; i < n; i++) if (VOWEL[W.p[i]] && i + 1 < n && !VOWEL[W.p[i + 1]] && !['L', 'N', 'R'].includes(W.p[i + 1])) for (const c of ['L', 'N']) add(i, 'ins', c, [...u.slice(0, i + 1), SAY[c], ...u.slice(i + 1)]);
  if (W.p[0] === 'S' && !VOWEL[W.p[1]]) add(0, 'pre', 'EH', [['ɛ', 'ɪ', 'ə'], ...u]);
  return H;
}
// 每一類錯法的名字（訂寬嚴用）：換音看「目標、像什麼、是不是最後一個音」
export const cls = (W, h) => `${h.kind}|${h.kind !== 'ins' || h.to === 'AX' ? W.p[h.i] : 'any'}|${h.to}|${h.i === W.p.length - 1 ? 1 : 0}`;
// 量一段聲音：每一種錯法比念對多像多少（正的 = 比較像念錯）
export function measure(tab, W) {
  if (!W.H) W.H = faults(W); const c = ctc(tab, W.s.map((k) => SAY[k])), n = W.p.length;
  return { c, d: W.H.map((h) => ctc(tab, h.seq) - c), gate: (tab.free - c) / n, quiet: tab.empty - c };
}
