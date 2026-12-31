// 收音：三種自動處理全部關掉；開口前先留一小段；念完自己停。錄到的聲音只留在記憶體。
export const mic = { stream: null, ctx: null, node: null, src: null, on: null, set: null };
const AS = () => { try { return navigator.audioSession || null; } catch (e) { return null; } };
export async function openMic() {
  if (mic.stream && mic.stream.getAudioTracks().some((t) => t.readyState === 'live')) { if (mic.ctx.state !== 'running') await mic.ctx.resume(); return; }
  closeMic(); const s = AS(); if (s) try { s.type = 'play-and-record'; } catch (e) { /* 舊版沒有 */ }
  const ctx = new (window.AudioContext || window.webkitAudioContext)(); ctx.resume();
  mic.stream = await navigator.mediaDevices.getUserMedia({ audio: { autoGainControl: false, noiseSuppression: false, echoCancellation: false, channelCount: 1 } });
  mic.ctx = ctx; await ctx.audioWorklet.addModule('./mic-worklet.js'); mic.src = ctx.createMediaStreamSource(mic.stream); mic.node = new AudioWorkletNode(ctx, 'mic', { numberOfOutputs: 0 }); mic.src.connect(mic.node); mic.node.port.onmessage = (e) => { if (mic.on) mic.on(e.data); };
  const g = mic.stream.getAudioTracks()[0].getSettings(); mic.set = { rate: ctx.sampleRate, agc: g.autoGainControl, ns: g.noiseSuppression, ec: g.echoCancellation }; if (ctx.state !== 'running') await ctx.resume();
}
export function closeMic() {
  mic.on = null; if (mic.node) { mic.node.port.onmessage = null; try { mic.src.disconnect(); } catch (e) { /* 已經斷了 */ } } if (mic.stream) mic.stream.getTracks().forEach((t) => t.stop()); if (mic.ctx) mic.ctx.close().catch(() => {});
  mic.stream = mic.ctx = mic.node = mic.src = null; const s = AS(); if (s) try { s.type = 'playback'; } catch (e) { /* 舊版沒有 */ }
}
const db = (v) => 20 * Math.log10(v + 1e-7);
// 聽一次：回 {x 原始取樣率的聲音, rate, a, b 念字的起訖, q 體檢}。level 會一直收到現在多大聲
export function listenOnce(level, limit = 6) {
  const R = mic.ctx.sampleRate, HOP = Math.round(R * 0.02), buf = []; let n = 0, rest = new Float32Array(0), noise = [], loud = 0, from = -1, last = -1, over = null, dead = false; const lev = [];
  const p = new Promise((res) => { over = res; });
  const stop = (why) => { if (dead) return; dead = true; mic.on = null; clearTimeout(tm); const x = new Float32Array(n); let o = 0; for (const b of buf) { x.set(b, o); o += b.length; } over({ why, x, rate: R, ...check(x, R, HOP, lev, from, last, noise) }); };
  const tm = setTimeout(() => stop('time'), (limit + 2) * 1000);
  mic.on = (c) => {
    buf.push(c); n += c.length; const j = new Float32Array(rest.length + c.length); j.set(rest); j.set(c, rest.length); let i = 0;
    for (; i + HOP <= j.length; i += HOP) {
      let s = 0; for (let k = i; k < i + HOP; k++) s += j[k] * j[k]; const v = db(Math.sqrt(s / HOP)); lev.push(v); level(v); const t = lev.length;
      if (t <= 10) { noise.push(v); continue; }
      const base = [...noise].sort((a, b) => a - b)[noise.length >> 1], up = Math.max(base + 9, -58);
      if (v > up) { loud++; if (loud >= 3 && from < 0) from = t - 3; if (from >= 0) last = t; } else { loud = 0; if (from < 0) { noise.push(v); if (noise.length > 40) noise.shift(); } }
      if (from >= 0 && t - last > 40) return stop('end'); if (from >= 0 && t - from > 200) return stop('long'); if (from < 0 && t > limit * 50) return stop('none');
    }
    rest = j.slice(i);
  };
  return { done: p, cancel: () => stop('cancel') };
}
function check(x, R, HOP, lev, from, last, noise) {
  const nb = [...noise].sort((a, b) => a - b)[noise.length >> 1] ?? -90; if (from < 0) return { a: 0, b: 0, q: { bad: '沒有聽到聲音', noise: Math.round(nb) } };
  const a = Math.max(0, from * HOP - Math.round(R * 0.3)), b = Math.min(x.length, last * HOP + Math.round(R * 0.35)); let top = 0, clip = 0; for (let i = a; i < b; i++) { const v = Math.abs(x[i]); if (v > top) top = v; if (v >= 0.985) clip++; }
  const sp = lev.slice(from, last).sort((p, q) => q - p), lv = sp[Math.floor(sp.length * 0.2)] ?? -90, snr = lv - nb, len = ((last - from) * HOP) / R;
  const bad = clip > R * 0.004 ? '太大聲，聲音破掉了。離遠一點再念' : lv < -52 ? '太小聲了。靠近一點再念' : snr < 10 ? '旁邊有點吵。靠近一點，或等安靜一點再念' : from < 12 ? '太早開口了。看到「請念」再念' : len < 0.12 ? '太短了，再念一次' : len > 2.6 ? '只要念這一個字就好' : '';
  return { a, b, q: { bad, level: Math.round(lv), noise: Math.round(nb), snr: Math.round(snr), len: +len.toFixed(2), clip } };
}
// 換成耳朵要的 16 kHz（帶窗的 sinc，先濾掉 7.6 kHz 以上）
export function to16k(x, R) {
  const r = R / 16000, n = Math.floor(x.length / r), y = new Float32Array(n), fc = Math.min(1, 1 / r) * 0.95, W = Math.ceil(16 * Math.max(1, r));
  for (let i = 0; i < n; i++) { const c = i * r, k0 = Math.ceil(c - W), k1 = Math.floor(c + W); let s = 0, g = 0; for (let k = k0; k <= k1; k++) { const d = c - k, z = Math.PI * d * fc, h = (d === 0 ? 1 : Math.sin(z) / z) * (0.5 + 0.5 * Math.cos((Math.PI * d) / (W + 1))); g += h; if (k >= 0 && k < x.length) s += h * x[k]; } y[i] = s / g; }
  return y;
}
// 音量拉到一樣大（考卷也是這樣做），前後各補 0.05 秒
export function level(x) { let m = 0; for (const v of x) if (Math.abs(v) > m) m = Math.abs(v); const y = new Float32Array(x.length); const g = m > 0 ? 0.6 / m : 1; for (let i = 0; i < x.length; i++) y[i] = x[i] * g; return y; }
