// 這台裝置上的紀錄。全部放在瀏覽器自己的儲存區（IndexedDB），沒有任何一行會送出去。
// 聲音另外處理：iPad 的 iCloud 備份會把網頁存的東西一起帶走（WebKit 只在前 24 小時排除），所以聲音不准用原樣寫進儲存區。
//   有設大人密碼：用密碼鎖好才存，備份裡只會是一團亂碼。沒設：只放在記憶體，關掉網頁就沒了。
const NAME = 'say', enc = new TextEncoder();
let db = null;
const ask = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export async function open() {
  if (db) return db; const r = indexedDB.open(NAME, 1);
  r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('people', { keyPath: 'slot' }); d.createObjectStore('log', { keyPath: 'id', autoIncrement: true }).createIndex('who', 'who'); d.createObjectStore('tray', { keyPath: 'id', autoIncrement: true }); d.createObjectStore('kv'); };
  db = await ask(r); return db;
}
const box = async (s, m) => (await open()).transaction(s, m).objectStore(s);
export const people = async () => ask((await box('people', 'readonly')).getAll());
export const savePerson = async (p) => ask((await box('people', 'readwrite')).put(p));
export const addLog = async (l) => ask((await box('log', 'readwrite')).add(l));
export const logs = async (who) => ask((await box('log', 'readonly')).index('who').getAll(who));
export const kv = async (k) => ask((await box('kv', 'readonly')).get(k));
export const setKv = async (k, v) => ask((await box('kv', 'readwrite')).put(v, k));
// 清掉一個人的紀錄（名字留著）；gone = true 連名字一起拿掉
export async function clearPerson(who, gone) {
  const d = await open(), t = d.transaction(['people', 'log', 'tray'], 'readwrite'), done = new Promise((ok, no) => { t.oncomplete = ok; t.onerror = () => no(t.error); });
  for (const s of ['log', 'tray']) { const c = t.objectStore(s).openCursor(); c.onsuccess = () => { const k = c.result; if (!k) return; if (k.value.who === who) k.delete(); k.continue(); }; }
  if (gone) t.objectStore('people').delete(who); await done; for (const [k, v] of ram) if (v.who === who) ram.delete(k);
}
export async function clearAll() { ram.clear(); key = null; const d = await open(), t = d.transaction(['people', 'log', 'tray', 'kv'], 'readwrite'); for (const s of ['people', 'log', 'tray', 'kv']) t.objectStore(s).clear(); await new Promise((ok, no) => { t.oncomplete = ok; t.onerror = () => no(t.error); }); }

// ── 大人待判匣 ──
const ram = new Map(); let ramId = -1, key = null;                       // key = 解開後的私鑰，只在記憶體
const MAX = 60;
const aes = (raw, use) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, use);
async function fromPass(pass, salt) { const k = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']); return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); }
const RSA = { name: 'RSA-OAEP', hash: 'SHA-256' };
export const hasPass = async () => !!(await kv('lock'));
export const unlocked = () => !!key;
export function lock() { key = null; }
export async function setPass(pass) {
  const p = await crypto.subtle.generateKey({ ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['encrypt', 'decrypt']), salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const pub = await crypto.subtle.exportKey('spki', p.publicKey), pri = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await fromPass(pass, salt), await crypto.subtle.exportKey('pkcs8', p.privateKey));
  await setKv('lock', { salt, iv, pub, pri }); key = p.privateKey; for (const [k, v] of [...ram]) { ram.delete(k); await putLocked(v); }
}
export async function unlock(pass) {
  const l = await kv('lock'); if (!l) return true;
  try { const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: l.iv }, await fromPass(pass, l.salt), l.pri); key = await crypto.subtle.importKey('pkcs8', raw, RSA, false, ['decrypt']); return true; } catch (e) { return false; }
}
export async function dropPass() { key = null; const d = await open(), t = d.transaction(['tray', 'kv'], 'readwrite'); t.objectStore('tray').clear(); t.objectStore('kv').delete('lock'); await new Promise((ok) => { t.oncomplete = ok; }); }
async function putLocked(e) {
  const l = await kv('lock'), raw = crypto.getRandomValues(new Uint8Array(32)), iv = crypto.getRandomValues(new Uint8Array(12)), pub = await crypto.subtle.importKey('spki', l.pub, RSA, false, ['encrypt']);
  const x = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(raw, ['encrypt']), e.x), k = await crypto.subtle.encrypt(RSA, pub, raw); const { id, ...rest } = e;
  await ask((await box('tray', 'readwrite')).add({ ...rest, x, k, iv }));
}
// x = 16 kHz 的聲音（Float32Array），存成 16 位元
export async function addTray(e, x) {
  const s = new Int16Array(x.length); for (let i = 0; i < x.length; i++) s[i] = Math.max(-1, Math.min(1, x[i])) * 32767; const one = { ...e, v: null, x: s.buffer };
  if (await hasPass()) { await putLocked(one); const st = await box('tray', 'readwrite'), ids = await ask(st.getAllKeys()); for (const k of ids.slice(0, Math.max(0, ids.length - MAX))) st.delete(k); } else { const id = ramId--; ram.set(id, { ...one, id }); if (ram.size > MAX) ram.delete(ram.keys().next().value); }
}
export async function tray() { const a = await ask((await box('tray', 'readonly')).getAll()); return [...a.map(({ x, k, iv, ...r }) => ({ ...r, locked: true })), ...[...ram.values()].map(({ x, ...r }) => ({ ...r, locked: false }))].sort((p, q) => q.t - p.t); }
export async function trayCount() { return (await ask((await box('tray', 'readonly')).count())) + ram.size; }
export async function traySound(id) {
  let b; if (id < 0) b = ram.get(id).x; else { const r = await ask((await box('tray', 'readonly')).get(id)), raw = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, key, r.k); b = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: r.iv }, await aes(raw, ['decrypt']), r.x); }
  const s = new Int16Array(b), y = new Float32Array(s.length); for (let i = 0; i < y.length; i++) y[i] = s[i] / 32768; return y;
}
export async function markTray(id, v) { if (id < 0) { ram.get(id).v = v; return; } const s = await box('tray', 'readwrite'), r = await ask(s.get(id)); r.v = v; await ask(s.put(r)); }
export async function delTray(id) { if (id < 0) ram.delete(id); else await ask((await box('tray', 'readwrite')).delete(id)); }
export async function clearTray() { ram.clear(); await ask((await box('tray', 'readwrite')).clear()); }
