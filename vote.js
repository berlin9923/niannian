// L = 寬嚴，寫在教材檔裡（用公開錄音裡念對的字訂的）。
// 兩位老師投票。a = 第一位量到的（judge.js 的 measure），b = 第二位量到的（每個音被接受的機會）
// 都說錯 = 紅，只有一位說錯 = 黃，都說對 = 綠；根本不像這個字 = x（不算錯，請他再念）
import { cls } from './judge.js';
export function decide(W, a, b, L) {
  // 第一位：每一種錯法有自己的門檻，超過才算
  let top = -1e9, at = 0; const m = W.H.map((h, k) => { const v = a.d[k] - (L.A[cls(W, h)] ?? L.A0); if (v > top) { top = v; at = k; } return v; }), za = top > 0;
  // 第二位：每個音被接受的機會，低於門檻就算錯
  let low = 1e9, bi = 0; const n = b.ph.map((p, i) => { const v = p - (L.B[W.p[i]] ?? L.B0); if (v < low) { low = v; bi = i; } return v; }), zb = low < 0 || b.prob < L.W;
  const o = { z: za, p: zb, a: +top.toFixed(2), b: +low.toFixed(3), h: null };
  if ((a.gate > L.gate && b.prob < L.gateB) || (za && n.filter((v) => v < 0).length >= Math.max(2, Math.ceil(n.length * L.many)))) return { ...o, light: 'x' };
  if (!za && !zb) return { ...o, light: 'g' };
  // 要說哪個音：兩位都說錯時，挑兩位都覺得可疑的那一個；只有一位說錯，就聽那一位的
  let best = -1e9, k = at; const pull = (h) => { const near = [n[h.i]]; if (h.kind === 'ins' && h.i + 1 < n.length) near.push(n[h.i + 1]); return Math.max(0, -Math.min(...near)); };
  W.H.forEach((h, j) => { const v = (za ? Math.min(m[j], 0) * L.k0 + a.d[j] * L.k1 : a.d[j] * L.k1) + (zb ? pull(h) * L.k2 : 0); if (v > best) { best = v; k = j; } });
  if (!za && W.H[k].i !== bi) { let bb = -1e9; W.H.forEach((h, j) => { if (h.i === bi && h.kind !== 'ins' && a.d[j] > bb) { bb = a.d[j]; k = j; } }); }
  const h = W.H[k]; o.h = { i: h.i, kind: h.kind, to: h.to }; const same = !(za && zb) || L.apart || n[h.i] < L.near || (h.kind === 'ins');
  return { ...o, light: za && zb && same ? 'r' : 'y' };
}
