// 畫面。流程：選人 → 選字 → 念 → 三種燈 → 教哪個音、像什麼、怎麼改 → 再念
import { readPack } from './pack.js';
import { teach, SOUND, sound } from './tips.js';
import * as store from './store.js';
import * as ears from './ears.js';
import * as mic from './rec.js';
import * as inst from './install.js';
export const VER = 'say-3', EARS = 'zipa-small-int8+pronunciada-2.1.0', RULES = 1;
const root = document.getElementById('app'), TEST = new URLSearchParams(location.search).has('test');
const h = (tag, at, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(at || {})) { if (v === null || v === undefined || v === false) continue; if (k === 'on') e.addEventListener('click', v); else if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : v); } for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k); return e; };
const show = (...k) => { root.replaceChildren(...k.flat().filter(Boolean)); window.scrollTo(0, 0); };
let U = null, W = {}, ORDER = [], LIST = [];                                  // U：現在這一課（從教材檔收進來的），LIST：這台裝置有哪幾課
function use(u) { U = u; W = u ? u.W : {}; ORDER = u ? u.order : []; cache.clear(); }
async function openUnit(id) { const ab = await store.kv('pack:' + id); if (!ab) return false; const u = readPack(ab, SOUND); u.ab = ab; use(u); await store.setKv('unit', id); await ears.unit(u); return true; }
async function takeIn(f) {
  const ab = await f.arrayBuffer(), u = readPack(ab, SOUND), had = LIST.find((x) => x.id === u.id); if (had && had.ver > u.ver) throw new Error('這台裝置裡的比較新，沒有換');
  await store.setKv('pack:' + u.id, ab); LIST = [...LIST.filter((x) => x.id !== u.id), { id: u.id, title: u.title, ver: u.ver, order: u.order, size: u.size }].sort((a, b) => a.order - b.order); await store.setKv('packs', LIST); await openUnit(u.id); return u;
}
async function dropPack(id) { LIST = LIST.filter((x) => x.id !== id); await store.setKv('packs', LIST); await store.setKv('pack:' + id, null); if (U && U.id === id) { use(null); if (LIST.length) await openUnit(LIST[0].id); } }
const LIGHT = { g: '對了', y: '再念一次', r: '有一個音要改', p: '先讓你過', x: '沒聽出來' };
const HUE = ['blue', 'plum', 'rust', 'teal'];
let me = null, last = {};                                                   // last：這個人每個字最近的燈

// ── 播聲音 ──
let actx = null, now = null; const cache = new Map();
const ctx = () => { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); if (actx.state !== 'running') actx.resume(); return actx; };
function hush() { if (now) { try { now.stop(); } catch (e) { /* 已經停了 */ } now = null; } }
async function play(buf) { hush(); try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* 舊版沒有 */ } const c = ctx(), s = c.createBufferSource(); s.buffer = buf; s.connect(c.destination); now = s; const end = new Promise((r) => { s.onended = r; }); s.start(); await end; if (now === s) now = null; }
const raw = (x, rate) => { const b = ctx().createBuffer(1, x.length, rate); b.copyToChannel(x, 0); return b; };
const decode = (ab) => new Promise((ok, no) => { const p = ctx().decodeAudioData(ab, ok, no); if (p && p.catch) p.catch(no); });
async function packSound(n) { if (!cache.has(n)) { const [a, s] = U.files['snd/' + n + '.mp3']; cache.set(n, await decode(U.ab.slice(a, a + s))); } return cache.get(n); }
const demo = (id) => packSound(id);
async function bookSound(id) { return U.files['snd/b-' + id + '.mp3'] ? packSound('b-' + id) : null; }

// ── 開頭 ──
async function home() {
  me = null; mic.closeMic(); const P = await store.people(), slot = [0, 1, 2, 3].map((i) => P.find((p) => p.slot === i)), v = await inst.liveVersion();
  show(h('header', { class: 'top' }, U ? h('div', { class: 'unit' }, U.title) : null, h('h1', {}, U ? '今天誰要念？' : '念念看')),
    U && LIST.length > 1 ? h('div', { class: 'acts units' }, LIST.map((x) => h('button', { class: 'pick' + (x.id === U.id ? ' sel' : ''), 'aria-pressed': x.id === U.id ? 'true' : 'false', on: async () => { await openUnit(x.id); home(); } }, x.title))) : null,
    U && h('section', { class: 'who' }, slot.map((p, i) => p ? h('button', { class: 'person ' + HUE[i], on: () => enter(p) }, h('span', { class: 'face' }, [...p.name][0]), h('span', { class: 'name' }, p.name)) : h('button', { class: 'person empty', on: () => naming(i) }, h('span', { class: 'face' }, '+'), h('span', { class: 'name' }, '新的人')))),
    await setup(v), !U && !(ios() && !homeScreen()) && (v || TEST) ? h('section', { class: 'card setup' }, h('h2', {}, '放進教材檔'), h('p', {}, '單字、音標和示範音都在教材檔裡。選一次就收進這台裝置，之後不用網路。'), ...picker(home)) : null, h('footer', { class: 'foot' }, h('span', { class: v ? 'ok' : '' }, v ? '已經裝在這台裝置，不用網路' : '還沒裝到這台裝置'), h('button', { class: 'link', on: adult }, '大人區')));
}
function picker(then) {
  const f = h('input', { type: 'file', accept: '.zip,application/zip', hidden: true, 'aria-label': '選教材檔' }), m = h('p', { class: 'dim' }, '在 iPad 上按下面的按鈕，選「選擇檔案」，再從左邊點 Google 雲端硬碟。左邊沒有的話，先用雲端硬碟 App 把教材檔存到「檔案」，再回來選。');
  f.addEventListener('change', async () => { const x = f.files[0]; if (!x) return; m.textContent = '收進來…'; try { const u = await takeIn(x); m.textContent = `「${u.title}」收好了，${u.order.length} 個字。`; then(); } catch (e) { m.textContent = '沒有收進來：' + e.message + '。'; } f.value = ''; });
  return [m, h('button', { class: 'main', on: () => f.click() }, '選教材檔'), f];
}
const ios = () => /iPad|iPhone/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const homeScreen = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
async function setup(v) {
  if (v) return null; if (!inst.canOffline) return h('section', { class: 'card setup' }, h('h2', {}, '這個瀏覽器不能離線使用'), h('p', {}, '請用 Safari、Chrome 或 Edge 的一般視窗打開（不要用無痕視窗）。'));
  const bar = h('div', { class: 'bar' }, h('i')), say = h('p', {}, '把兩位老師搬進這台裝置，大約 145 MB。只搬一次，搬完就不用網路了。'), go = h('button', { class: 'main', on: () => run() }, '開始搬');
  const run = async () => { go.disabled = true; go.textContent = '搬運中…'; try { await inst.install((p, all) => { bar.firstChild.style.width = (p * 100).toFixed(1) + '%'; say.textContent = `已經搬了 ${Math.round((p * all) / 1e6)} MB，一共 ${Math.round(all / 1e6)} MB。先不要關掉這一頁。`; }); home(); } catch (e) { say.textContent = '沒有搬完（' + e.message + '）。確認有網路和足夠空間，再按一次，會從沒搬完的地方繼續。'; go.disabled = false; go.textContent = '繼續搬'; } };
  if (ios() && !homeScreen()) return h('section', { class: 'card setup' }, h('h2', {}, '先放到主畫面'), h('ol', {}, h('li', {}, '按 Safari 的「分享」按鈕。'), h('li', {}, '選「加入主畫面」。'), h('li', {}, '從主畫面的圖示打開，再按「開始搬」。')), h('p', { class: 'dim' }, '主畫面版和 Safari 裡的分開存。在這裡搬的，主畫面版用不到。'));
  return h('section', { class: 'card setup' }, h('h2', {}, '第一次使用'), say, bar, go);
}
function naming(i) {
  const f = h('input', { type: 'text', maxlength: 6, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': '名字', placeholder: '名字' }), ok = async () => { const n = f.value.trim(); if (!n) { f.focus(); return; } const p = { slot: i, name: n, made: Date.now() }; await store.savePerson(p); enter(p); };
  f.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) ok(); });
  show(back(home), h('section', { class: 'card narrow' }, h('h2', {}, '你叫什麼名字？'), f, h('p', { class: 'dim' }, '名字和紀錄只存在這台裝置。'), h('button', { class: 'main', on: ok }, '好了'))); f.focus();
}
const back = (to, t) => h('button', { class: 'back', on: to, 'aria-label': '回上一頁' }, '‹ ' + (t || '回去'));
const logs = async (who) => (await store.logs(who)).filter((l) => l.u === U.id && W[l.w]);
async function enter(p) {
  me = p; last = {}; for (const l of await logs(p.slot)) if (l.light !== 'x') last[l.w] = l.light;
  map(); wake();
}
let waking = null, step = 0; const steps = ['', '第一位老師正在就位…', '第二位老師正在就位…'];
function wake() { if (waking) return waking; waking = ears.start(U, (n) => { step = n; const e = document.getElementById('wake'); if (e) e.textContent = steps[n]; }).then(() => { step = 3; const e = document.getElementById('wake'); if (e) { e.textContent = '兩位老師都到了'; e.classList.add('ok'); } }); waking.catch((err) => { waking = null; const e = document.getElementById('wake'); if (e) e.textContent = '老師進不來：' + err.message + '。把網頁關掉再開一次。'; }); return waking; }
const isDone = (l) => l === 'g' || l === 'p';
function map() {
  mic.closeMic(); hush(); const n = ORDER.filter((w) => isDone(last[w])).length, next = ORDER.find((w) => !isDone(last[w]));
  show(h('div', { class: 'row' }, back(home, '換人'), h('span', { class: 'badge ' + HUE[me.slot] }, me.name), h('span', { class: 'grow' }), h('button', { class: 'link', on: () => record() }, '我的紀錄')),
    h('header', { class: 'top' }, h('h1', {}, n === ORDER.length ? `${n} 個字都念完了` : n ? `還有 ${ORDER.length - n} 個字` : `一共 ${ORDER.length} 個字`), h('p', { id: 'wake', class: 'dim' + (step === 3 ? ' ok' : '') }, step === 3 ? '兩位老師都到了' : steps[step] || '兩位老師正在就位…')),
    next ? h('button', { class: 'main wide', on: () => word(next) }, n ? '接著念 ' + next : '從 ' + next + ' 開始') : h('button', { class: 'main wide', on: () => { for (const k of ORDER) delete last[k]; map(); } }, '再念一輪'),
    h('section', { class: 'fams' }, U.fam.map(([f, ws]) => h('div', { class: 'fam' }, h('h2', { class: 'en' }, f), h('div', { class: 'words' }, ws.map((w) => h('button', { class: 'chip en ' + (last[w] ? 'l-' + last[w] : ''), on: () => word(w), 'aria-label': w + (last[w] ? '，' + LIGHT[last[w]] : '') }, h('i', { class: 'dot' }), w)))))));
}

// ── 念一個字 ──
const ACC = { us: '美式', uk: '英式' }, demoName = () => (U.acc.demo ? `聽${ACC[U.acc.demo]}（示範）` : '聽示範');
let turn = 0;
function word(id) {
  hush(); const w = W[id], my = ++turn, i = ORDER.indexOf(id); let yellow = 0, reds = 0, mine = null, listening = null, busy = false; const alive = () => my === turn;
  const leave = (f) => () => { turn++; hush(); if (listening) listening.cancel(); mic.closeMic(); mine = null; f(); };
  // 字母和音對齊：一個音一格，不發音的字母（字尾的 e）淡淡的
  const cells = []; { let k = 0; w.l.forEach(([a, b], n) => { if (a > k) cells.push(h('span', { class: 'mute' }, h('b', {}, id.slice(k, a)))); cells.push(h('span', { class: 'cell', 'data-n': n }, h('b', {}, id.slice(a, b)), h('small', {}, sound(w, n)[0]))); k = b; }); if (k < id.length) cells.push(h('span', { class: 'mute' }, h('b', {}, id.slice(k)))); }
  const tiles = h('div', { class: 'tiles en' }, cells), panel = h('section', { class: 'panel' }), ring = h('i', { class: 'ring' }), btn = h('button', { class: 'mic', on: () => press() }, ring, h('span', {}, '按一下，念'));
  const lamps = h('div', { class: 'lamps', role: 'img', 'aria-label': '還沒念' }, h('i', { class: 'lr' }), h('i', { class: 'ly' }), h('i', { class: 'lg' }));
  const setLamp = (c) => { lamps.className = 'lamps on-' + c; lamps.setAttribute('aria-label', LIGHT[c] || ''); };
  const book = !!U.files['snd/b-' + id + '.mp3'], both = book && U.acc.demo && U.acc.book && U.acc.demo !== U.acc.book ? (U.uk.includes(id) ? '這個字美式和英式的念法不一樣，念哪一種都對。' : '這個字美式和英式的念法一樣。') : '';
  const listenBtns = () => [h('button', { class: 'soft', on: async () => { if (!listening) play(await demo(id)); } }, demoName()), book && h('button', { class: 'soft', on: async () => { if (!listening) play(await bookSound(id)); } }, U.acc.book ? `聽${ACC[U.acc.book]}（課本錄音）` : '聽課本'), mine && h('button', { class: 'soft', on: () => { if (!listening) play(raw(mine, 16000)); } }, '聽我剛才念的')];
  const nextId = () => ORDER[i + 1], nextBtn = (big) => h('button', { class: big ? 'main' : 'soft', on: leave(() => (nextId() ? word(nextId()) : map())) }, nextId() ? '下一個：' + nextId() : '看全部的字');
  const paint = (...k) => panel.replaceChildren(...k.flat().filter(Boolean)), mark = (n, c) => { for (const e of tiles.children) e.classList.remove('bad', 'warn', 'good'); if (n !== null) { const e = tiles.querySelector(`[data-n="${n}"]`); if (e) e.classList.add(c); } };
  const idle = () => paint(h('h2', {}, '先聽，再念'), h('p', {}, '按下面的按鈕，看到「請念」再開口。'), h('div', { class: 'acts' }, listenBtns()), both && h('p', { class: 'dim', id: 'acc' }, both));
  const label = (t, c) => { btn.lastChild.textContent = t; btn.className = 'mic ' + (c || ''); };
  async function press() {
    if (listening) { listening.cancel(); return; } if (busy) return; busy = true; hush(); mark(null); ctx();
    let r; try {
      label('準備…', 'wait'); if (step !== 3) { paint(h('p', {}, '兩位老師還在就位，好了就開始。')); await wake(); if (!alive()) return; }
      await mic.openMic(); if (!alive()) return mic.closeMic(); paint(h('h2', { class: 'big' }, '請念'), h('p', { class: 'en huge' }, id)); label('請念', 'live');
      listening = mic.listenOnce((v) => { ring.style.transform = `scale(${1 + Math.max(0, Math.min(1, (v + 60) / 50)) * 0.35})`; }); r = await listening.done;
    } catch (e) { listening = null; busy = false; mic.closeMic(); if (!alive()) return; label('按一下，念'); const no = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError'); paint(h('h2', {}, no ? '要先准許使用麥克風' : '麥克風打不開'), h('p', {}, no ? '重新打開這個網頁，跳出麥克風的問題時按「允許」。聲音只在這台裝置裡聽，不會傳出去。' : '關掉其他正在用麥克風的 app，再試一次。（' + (e && e.message ? e.message : e) + '）')); return; }
    listening = null; mic.closeMic(); ring.style.transform = ''; if (!alive()) return; label('按一下，念'); const end = () => { busy = false; };
    if (r.why === 'cancel') { idle(); return end(); }
    if (r.q.bad) { paint(h('h2', {}, r.q.bad), h('div', { class: 'acts' }, listenBtns())); return end(); }
    label('老師在聽…', 'wait'); paint(h('p', { class: 'think' }, '兩位老師在聽…'));
    try {
      const x = mic.level(mic.to16k(r.x.subarray(r.a, r.b), r.rate)); mine = x; const o = await ears.judge(x.slice(), id); if (!alive()) return; await result(o, x, r.q);
    } catch (e) { if (alive()) paint(h('h2', {}, '這次沒有聽成功'), h('p', {}, '再按一次。如果一直這樣，把網頁關掉再開。（' + e.message + '）')); }
    label(done ? '再念一次' : '按一下，念'); end();
  }
  let done = false;
  async function result(o, x, q) {
    let c = o.light; if (c === 'y' && ++yellow >= 2) c = 'p'; if (c !== 'y' && c !== 'x') yellow = 0; reds = c === 'r' || c === 'x' ? reds + 1 : 0; done = isDone(c); const t = o.h ? teach(w, o.h) : null;
    const rec = { who: me.slot, u: U.id, w: id, t: Date.now(), light: c, n: o.h ? o.h.i : null, kind: o.h ? o.h.kind : null, like: o.h ? o.h.to : null, a: o.a, b: o.b, z: o.z, p: o.p, ms: o.ms, q, ver: VER, ears: EARS, rules: RULES };
    try { await store.addLog(rec); if (c === 'p') await store.addTray({ who: me.slot, u: U.id, w: id, t: rec.t, n: rec.n, kind: rec.kind, like: rec.like, a: o.a, b: o.b }, x); } catch (e) { /* 存不進去也照樣教 */ } if (c !== 'x') last[id] = c;
    setLamp(c === 'p' ? 'y' : c); mark(null); if (!alive()) return;
    if (c === 'g') { for (const e of tiles.children) e.classList.add('good'); paint(h('h2', {}, '對了，每個音都清楚'), h('div', { class: 'acts' }, nextBtn(true), listenBtns())); }
    if (c === 'r') { mark(o.h.i, 'bad'); paint(h('h2', {}, '有一個音要改'), h('dl', { class: 'fix' }, h('dt', {}, '哪個音'), h('dd', {}, `第 ${t.n} 個音，字母 `, h('b', { class: 'en' }, t.spell), '，要念 ', h('b', { class: 'en' }, t.want), '，像 ', h('span', { class: 'en' }, t.wantEx)), h('dt', {}, '像什麼音'), h('dd', {}, t.kind === 'del' ? '這個音沒有聽到' : [t.kind === 'ins' ? '旁邊多了一個 ' : '聽起來像 ', h('b', { class: 'en' }, t.like), '，像 ', h('span', { class: 'en' }, t.likeEx)]), h('dt', {}, '怎麼改'), h('dd', {}, t.how)), h('div', { class: 'acts' }, listenBtns(), reds >= 3 && nextBtn(false)), reds >= 3 && h('p', { class: 'dim' }, '這個字先聽三次示範再念，或先念下一個，等一下再回來。')); }
    if (c === 'y') { if (o.h) mark(o.h.i, 'warn'); paint(h('h2', {}, '再念一次'), h('p', {}, '兩位老師聽得不一樣，還不能確定。'), t && h('p', {}, `念第 ${t.n} 個音 `, h('b', { class: 'en' }, `${t.spell} ${t.want}`), ' 的時候慢一點、清楚一點。'), h('div', { class: 'acts' }, listenBtns())); }
    if (c === 'p') paint(h('h2', {}, '先讓你過'), h('p', {}, '兩位老師又聽得不一樣，這次留給大人聽。'), h('div', { class: 'acts' }, nextBtn(true), listenBtns()));
    if (c === 'x') paint(h('h2', {}, '沒聽出是 ' + id), h('p', {}, '先聽一次示範，再念這個字就好。'), h('div', { class: 'acts' }, listenBtns(), reds >= 3 && nextBtn(false)));
  }
  idle(); show(h('div', { class: 'row' }, back(leave(map), '全部的字'), h('span', { class: 'badge ' + HUE[me.slot] }, me.name), h('span', { class: 'grow' }), h('span', { class: 'dim' }, `${i + 1} / ${ORDER.length}`)),
    h('div', { class: 'stage' }, h('section', { class: 'board' }, h('div', { class: 'head' }, h('p', { class: 'zh' }, w.zh), lamps), tiles, h('p', { class: 'kk en' }, '[' + w.kk + ']')), panel), h('div', { class: 'dock' }, btn));
  setLamp('0');
}

// ── 紀錄 ──
const sure = (text, yes, act) => { const b = h('button', { class: 'danger', on: () => { b.replaceWith(h('span', { class: 'sure' }, h('button', { class: 'danger solid', on: act }, yes), h('button', { class: 'soft', on: (e) => e.target.parentNode.replaceWith(b) }, '不要'))); } }, text); return b; };
async function record() {
  const L = await logs(me.slot), by = {}; for (const l of L) (by[l.w] = by[l.w] || []).push(l); const miss = {}; for (const l of L) if (l.light === 'r' && l.n !== null) { const k = sound(W[l.w], l.n)[0]; (miss[k] = miss[k] || []).push(l); }
  const top = Object.entries(miss).sort((a, b) => b[1].length - a[1].length).slice(0, 5);
  show(h('div', { class: 'row' }, back(map), h('span', { class: 'badge ' + HUE[me.slot] }, me.name)), h('header', { class: 'top' }, h('h1', {}, '我的紀錄')),
    top.length ? h('section', { class: 'card' }, h('h2', {}, '最常要改的音'), h('ul', { class: 'plain' }, top.map(([k, v]) => h('li', {}, h('b', { class: 'en' }, `[${k}]`), ` ${v.length} 次，在 `, h('span', { class: 'en' }, [...new Set(v.map((l) => l.w))].join('、')))))) : null,
    h('section', { class: 'card' }, h('h2', {}, '每個字'), L.length ? h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, '字'), h('th', {}, '念了幾次'), h('th', {}, '最近一次'))), h('tbody', {}, ORDER.filter((w) => by[w]).map((w) => { const z = by[w][by[w].length - 1]; return h('tr', {}, h('td', { class: 'en' }, w), h('td', {}, by[w].length), h('td', {}, h('i', { class: 'dot s-' + z.light }), LIGHT[z.light])); }))) : h('p', { class: 'dim' }, '還沒有紀錄。念完第一個字就會出現。')),
    h('section', { class: 'card' }, h('div', { class: 'acts' }, sure('清掉我的紀錄', '確定清掉', async () => { await store.clearPerson(me.slot, false); last = {}; record(); }), sure('連名字一起拿掉', '確定拿掉', async () => { await store.clearPerson(me.slot, true); home(); }))));
}

// ── 大人區 ──
async function adult() {
  const v = await inst.liveVersion(), n = await store.trayCount(), est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate().catch(() => null) : null, keep = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted().catch(() => null) : null, msg = h('p', { class: 'dim' });
  show(h('div', { class: 'row' }, back(home)), h('header', { class: 'top' }, h('h1', {}, '大人區')),
    h('section', { class: 'card' }, h('h2', {}, `待判匣（${n}）`), h('p', {}, '兩次都拿不準的念法留在這裡，等大人聽了再決定。只給大人參考，不會拿去訓練任何東西。'), h('div', { class: 'acts' }, h('button', { class: 'main', on: trayPage }, '打開待判匣'))),
    h('section', { class: 'card' }, h('h2', {}, '教材'), LIST.length ? h('ul', { class: 'plain' }, LIST.map((x) => h('li', { class: 'line' }, h('span', {}, `${x.title}（第 ${x.ver} 版，${(x.size / 1e6).toFixed(1)} MB）`), sure('拿掉', '確定拿掉', async () => { await dropPack(x.id); adult(); })))) : h('p', { class: 'dim' }, '還沒有教材。'), h('p', { class: 'dim' }, '拿掉教材，成績還會留著。'), ...picker(adult)),
    h('section', { class: 'card' }, h('h2', {}, '量一量這台裝置'), h('p', {}, '用內建的示範音讓兩位老師各聽一遍，量每個字要多久、用多少記憶體。不會用到麥克風。'), h('div', { class: 'acts' }, h('button', { class: 'soft', on: bench }, '開始量'))),
    h('section', { class: 'card' }, h('h2', {}, '這台裝置'), h('ul', { class: 'plain' }, h('li', {}, v ? `已裝好，版本 ${v}` : '還沒裝到這台裝置'), est && h('li', {}, `用了 ${Math.round(est.usage / 1e6)} MB`), keep !== null && h('li', {}, keep ? '瀏覽器答應不會自動清掉這些檔案' : '瀏覽器還沒答應長期保留。空間不夠時可能要重新搬一次')), msg,
      h('div', { class: 'acts' }, v && h('button', { class: 'soft', on: async () => { msg.textContent = '檢查中…'; const r = await inst.verify(); msg.textContent = r.bad ? `有 ${r.bad} 個檔案壞了。連上網路後按「檢查新版」就會補好。` : `${r.ok} 個檔案都完整。`; } }, '檢查檔案'), v && h('button', { class: 'soft', on: async () => { msg.textContent = '連到自己的網站看看有沒有新版…'; try { const L = await inst.remoteList(), bad = (await inst.verify()).bad; if (L.version === v && !bad) { msg.textContent = '已經是最新版。'; return; } await inst.install((p) => { msg.textContent = `更新中 ${Math.round(p * 100)}%`; }); location.reload(); } catch (e) { msg.textContent = '現在連不到。離線照樣可以用。'; } } }, '檢查新版'))),
    h('section', { class: 'card' }, h('h2', {}, '聲音和紀錄去哪裡'), h('ul', { class: 'plain' }, h('li', {}, '念的聲音只在記憶體裡聽，聽完就丟，不會傳出去，也不會拿去訓練。'), h('li', {}, '拿不準的聲音，設了大人密碼才會上鎖存下來；沒設就只留到關掉網頁為止。'), h('li', {}, '名字、燈號和分數存在這台裝置。iPad 如果有開 iCloud 備份，這些文字紀錄可能會一起備份到自己的 iCloud；不想要就在 iPad 的「設定」把 iCloud 備份關掉。')), h('div', { class: 'acts' }, h('button', { class: 'link', on: credits }, '兩位老師的來源和授權'), sure('清空這台裝置的全部資料', '確定全部清空', async () => { await store.clearAll(); await inst.uninstall(); location.reload(); }))));
}
async function trayPage() {
  if (!(await store.hasPass())) return trayList(); if (store.unlocked()) return trayList();
  const f = h('input', { type: 'password', autocomplete: 'off', 'aria-label': '大人密碼', placeholder: '大人密碼' }), m = h('p', { class: 'dim' }), go = async () => { m.textContent = '開鎖中…'; if (await store.unlock(f.value)) trayList(); else m.textContent = '密碼不對。'; }; f.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  show(back(adult), h('section', { class: 'card narrow' }, h('h2', {}, '大人密碼'), f, m, h('div', { class: 'acts' }, h('button', { class: 'main', on: go }, '打開'), sure('忘記密碼', '清掉待判錄音，重新設', async () => { await store.dropPass(); trayList(); })))); f.focus();
}
const REASON = (e) => { if (!U || e.u !== U.id || !W[e.w] || e.n === null || e.n === undefined) return '兩位老師意見不同'; const t = teach(W[e.w], { i: e.n, kind: e.kind, to: e.like }); return t.kind === 'del' ? `第 ${t.n} 個音 ${t.want} 可能沒念到` : t.kind === 'ins' ? `可能多了一個 ${t.like}` : `第 ${t.n} 個音 ${t.want} 可能像 ${t.like}`; };
async function trayList() {
  const T = await store.tray(), P = await store.people(), pass = await store.hasPass(), name = (s) => (P.find((p) => p.slot === s) || { name: '？' }).name, leave = () => { store.lock(); hush(); adult(); };
  const p1 = h('input', { type: 'password', autocomplete: 'new-password', 'aria-label': '設大人密碼', placeholder: '至少 6 個字' }), pm = h('p', { class: 'dim' });
  show(back(leave), h('header', { class: 'top' }, h('h1', {}, '待判匣')),
    !pass && h('section', { class: 'card' }, h('h2', {}, '要不要留到下次？'), h('p', {}, '現在這些聲音只在記憶體，關掉網頁就沒了。設一個大人密碼，聲音會先上鎖再存在這台裝置，就算 iPad 做 iCloud 備份，帶走的也只是打不開的亂碼。'), h('div', { class: 'line' }, p1, h('button', { class: 'soft', on: async () => { if (p1.value.length < 6) { pm.textContent = '至少 6 個字。'; return; } pm.textContent = '設定中…'; await store.setPass(p1.value); trayList(); } }, '設密碼')), pm),
    T.length ? T.map((e) => { const v = h('span', { class: 'verdict' }), set = (x) => async () => { await store.markTray(e.id, x); e.v = x; draw(); }, draw = () => v.replaceChildren(...['對', '偏', '不確定'].map((x) => h('button', { class: 'pick' + (e.v === x ? ' sel' : ''), 'aria-pressed': e.v === x ? 'true' : 'false', on: set(x) }, x))); draw();
      const card = h('section', { class: 'card item' }, h('div', { class: 'line' }, h('b', { class: 'en big' }, e.w), h('span', { class: 'badge ' + HUE[e.who] }, name(e.who)), h('span', { class: 'dim' }, new Date(e.t).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }))), h('p', {}, REASON(e)), h('div', { class: 'acts' }, h('button', { class: 'soft', on: async () => play(raw(await store.traySound(e.id), 16000)) }, '聽'), U && e.u === U.id && W[e.w] && h('button', { class: 'soft', on: async () => play(await demo(e.w)) }, demoName()), v, sure('刪掉', '確定刪掉', async () => { await store.delTray(e.id); trayList(); }))); return card; }) : h('section', { class: 'card' }, h('p', { class: 'dim' }, '現在沒有要判的聲音。')),
    T.length ? h('section', { class: 'card' }, h('div', { class: 'acts' }, sure('全部刪掉', '確定全部刪掉', async () => { await store.clearTray(); trayList(); }))) : null);
}
async function bench() {
  const m = h('p', { class: 'dim' }, '先請兩位老師就位…'), box = h('section', { class: 'card' }, h('h2', {}, '量一量'), m); show(back(adult), box);
  if (!U) { m.textContent = '先放進教材檔，才有聲音可以量。'; return; }
  try {
    const t0 = performance.now(); await wake(); const A = [], B = [], T = []; const list = [...ORDER, ...ORDER];
    for (const [i, id] of list.entries()) { m.textContent = `第 ${i + 1} 個，一共 ${list.length} 個`; const b = await demo(id), x = mic.level(mic.to16k(b.getChannelData(0), b.sampleRate)), t = performance.now(), o = await ears.judge(x, id); T.push(performance.now() - t); A.push(o.ms[0]); B.push(o.ms[1]); }
    const mid = (a) => [...a].sort((p, q) => p - q)[a.length >> 1], s = (v) => (v / 1000).toFixed(2) + ' 秒', M = await ears.memory(), top = Math.max(...T);
    m.remove(); box.append(h('table', { id: 'bench' }, h('tbody', {}, [['每個字（一半的字比這快）', s(mid(T))], ['最慢的一個字', s(top)], ['第一位老師', s(mid(A))], ['第二位老師', s(mid(B))], ['兩位老師就位', ears.info.zipaMs ? s(ears.info.zipaMs + ears.info.pronMs) : s(performance.now() - t0)], ['老師們用的記憶體', Math.round(M.bytes / 1e6) + ' MB'], ['網頁版本', VER], ['瀏覽器', navigator.userAgent]].map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', {}, v))))), h('p', { class: 'dim' }, 'Safari 不讓網頁看到整個分頁用了多少記憶體，這裡量到的是兩位老師佔的部分。把這一頁拍下來就可以對照。'));
  } catch (e) { m.textContent = '量不出來：' + e.message; }
}
async function credits() { const t = await (await fetch('./licenses.txt')).text(); show(back(adult), h('section', { class: 'card' }, h('h2', {}, '來源和授權'), h('pre', { class: 'lic' }, t))); }

// ── 開始 ──
(async () => {
  try { await store.open(); LIST = (await store.kv('packs')) || []; const id = await store.kv('unit'); if (LIST.length) try { await openUnit(LIST.some((x) => x.id === id) ? id : LIST[0].id); } catch (e) { use(null); } } catch (e) { show(h('section', { class: 'card' }, h('h2', {}, '這台瀏覽器不讓網頁存東西'), h('p', {}, '請不要用無痕視窗，再打開一次。'))); return; }
  if (!TEST) try { await inst.register(); } catch (e) { /* 沒有離線管家也能先用 */ }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { hush(); mic.closeMic(); store.lock(); } });
  home();
})();
