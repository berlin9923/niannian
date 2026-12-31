// 聲音變成 80 條頻帶的圖（Kaldi 的算法：25 毫秒一窗、10 毫秒一步、兩頭鏡射補齊），和 ZIPA 練習時用的一樣。
const N = 512, WIN = 400, HOP = 160, NM = 80, LOW = 20, HIGH = 7600, EPS = 1.1920928955078125e-7;
const win = new Float64Array(WIN);
for (let i = 0; i < WIN; i++) win[i] = Math.pow(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1)), 0.85);
const mel = (f) => 1127 * Math.log(1 + f / 700);
const bank = [];
{
  const a = mel(LOW), b = mel(HIGH), d = (b - a) / (NM + 1);
  for (let m = 0; m < NM; m++) {
    const l = a + m * d, c = l + d, r = c + d; let s = -1; const w = [];
    for (let k = 0; k < N / 2; k++) {
      const x = mel((16000 / N) * k);
      if (x > l && x < r) { if (s < 0) s = k; w.push(x <= c ? (x - l) / (c - l) : (r - x) / (r - c)); }
    }
    bank.push([s, Float64Array.from(w)]);
  }
}
const cos = new Float64Array(N / 2), sin = new Float64Array(N / 2), rev = new Uint16Array(N);
for (let i = 0; i < N / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / N); sin[i] = -Math.sin((2 * Math.PI * i) / N); }
for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < 9; b++) if (i & (1 << b)) r |= 1 << (8 - b); rev[i] = r; }
const re = new Float64Array(N), im = new Float64Array(N);
function fft() {
  for (let n = 2; n <= N; n *= 2) {
    const h = n / 2, st = N / n;
    for (let i = 0; i < N; i += n) for (let j = 0; j < h; j++) {
      const c = cos[j * st], s = sin[j * st], p = i + j, q = p + h, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c;
      re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y;
    }
  }
}
export function fbank(x) {                       // x：16 kHz、單聲道、-1 到 1。回傳 {T, d}，d 有 T×80 個數
  const n = x.length, T = Math.floor((n + HOP / 2) / HOP), out = new Float32Array(T * NM), f = new Float64Array(WIN);
  for (let t = 0; t < T; t++) {
    const s = t * HOP + HOP / 2 - WIN / 2; let m = 0;
    for (let i = 0; i < WIN; i++) { let j = s + i; while (j < 0 || j >= n) j = j < 0 ? -j - 1 : 2 * n - 1 - j; f[i] = x[j]; m += f[i]; }
    m /= WIN; for (let i = 0; i < WIN; i++) f[i] -= m;
    for (let i = WIN - 1; i > 0; i--) f[i] -= 0.97 * f[i - 1]; f[0] -= 0.97 * f[0];
    for (let i = 0; i < N; i++) { re[rev[i]] = i < WIN ? f[i] * win[i] : 0; im[i] = 0; }
    fft();
    for (let b = 0; b < NM; b++) { const [k0, w] = bank[b]; let e = 0; for (let k = 0; k < w.length; k++) { const q = k0 + k; e += w[k] * (re[q] * re[q] + im[q] * im[q]); } out[t * NM + b] = Math.log(Math.max(e, EPS)); }
  }
  return { T, d: out };
}
