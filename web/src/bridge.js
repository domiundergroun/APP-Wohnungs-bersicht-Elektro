// Verbindung zur Android-Hülle; im Browser gibt es einfache Ersatzwege.
const N = globalThis.Native, KEY = 'raumstrom:';
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(s); };
export const native = !!N;
export function loadAll() {
  if (N) return JSON.parse(N.loadAll());
  try { return Object.keys(localStorage).filter(k => k.startsWith(KEY)).map(k => localStorage[k]); } catch { return []; }
}
export function save(id, json) {
  if (N) return N.save(id, json);
  try { localStorage[KEY + id] = json; return true; } catch { return false; }
}
export function remove(id) { if (N) N.remove(id); else try { localStorage.removeItem(KEY + id); } catch { /* egal */ } }
export async function shareFile(name, mime, data, mode = 'share') {
  const u8 = data instanceof Uint8Array ? data : new TextEncoder().encode(data);
  if (N) return mode === 'save' ? N.saveAs(name, mime, b64(u8)) : N.share(name, mime, b64(u8));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u8], { type: mime })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function printHtml(title, html) {
  if (N) return N.print(title, html);
  const w = window.open('', '_blank'); if (w) { w.document.write(html); w.document.close(); }
}
export function pickFile(cb) {
  if (N) { globalThis.RS.onImport = cb; return N.importFile(); }
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,.raumader,.raumstrom'; i.onchange = async () => i.files[0] && cb(await i.files[0].text()); i.click();
}
// Anmeldung am Server: in der App außerhalb der Android-Sicherung, im Browser im lokalen Speicher
export function loadAccount() { try { return JSON.parse((N ? N.loadAccount() : localStorage['raumader.konto']) || 'null'); } catch { return null; } }
export function saveAccount(a) { const t = a ? JSON.stringify(a) : ''; if (N) return N.saveAccount(t); try { localStorage['raumader.konto'] = t; } catch { /* egal */ } }
/** Projekte, die sich nicht entschlüsseln ließen, und ob das Gerät verschlüsselt speichert (null: im Browser ohne Bedeutung). */
export const unreadable = () => N?.unreadable?.() ?? 0;
export const encrypts = () => N?.encrypts?.() ?? null;
export const device = () => (N ? N.device() : 'Browser');
export function browse(url) { if (N) N.browse(url); else window.open(url, '_blank', 'noopener'); }
export function update(u, cb) { if (!N?.update) return false; globalThis.RS.onUpdate = cb; N.update(u.url, u.sha256); return true; }
/** Foto eines Verteilers aufnehmen (cam) oder wählen (pick) und seine Aufdrucke lesen. cb bekommt { busy }, { cancel }, { error } oder { img, w, h, tokens }. */
export function panelPhoto(source, cb) { if (!N?.panelPhoto) return false; globalThis.RS.onPanel = cb; N.panelPhoto(source); return true; }
export function scan(std, cb) { if (!N) return false; globalThis.RS.onScan = cb; N.scan(JSON.stringify(std)); return true; }

// ---- Verbindung zum eigenen Server. In der App über Http.kt, weil nur dort der Schlüssel des Servers geprüft werden kann; im Browser über fetch. ----
const wait = new Map(); let no = 0;
const fault = code => Object.assign(new Error(code), { code });
function ask(start, onStart) {
  globalThis.RS.onHttp = (id, meta, body) => { const w = wait.get(id); if (!w) return; if (meta.started) return w.onStart?.(); wait.delete(id); meta.error ? w.bad(fault(meta.error)) : w.ok({ ...meta, body }); };
  const id = 'h' + ++no; return Object.assign(new Promise((ok, bad) => { wait.set(id, { ok, bad, onStart }); start(id); }), { id });
}
/** Wie fetch, zusätzlich mit pin: SHA-256 des Serverschlüssels, der allein gilt; leer heißt normale Prüfung. */
export async function request(url, { method = 'GET', headers = {}, body, signal, pin = '', ms = 60000 } = {}) {
  if (!N?.http) return fetch(url, { method, headers, body, signal, cache: 'no-store', credentials: 'omit' });
  if (signal?.aborted) throw fault('abort');
  const p = ask(id => N.http(id, method, url, JSON.stringify(headers), body ?? null, pin, ms + 5000)), stop = () => N.httpAbort(p.id); signal?.addEventListener('abort', stop);
  try { const r = await p; return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => JSON.parse(r.body) }; } finally { signal?.removeEventListener('abort', stop); }
}
/** Erster Kontakt: Antwort der öffentlichen Auskunft, dazu der Schlüssel des Servers und ob Android ihm ohnehin vertraut. */
export async function probe(url) {
  if (N?.probe) { const r = await ask(id => N.probe(id, url)); return { status: r.status, pin: r.pin, trusted: r.trusted, body: r.body }; }
  const r = await fetch(url, { cache: 'no-store', credentials: 'omit' }); return { status: r.status, pin: '', trusted: true, body: await r.text() };
}
/** Antwort in eine Datei speichern, deren Ort man vorher wählt. → { status, body } */
export async function download(url, headers, pin, name, mime, onStart) {
  if (N?.download) return ask(id => N.download(id, url, JSON.stringify(headers), pin, name, mime), onStart);
  const r = await fetch(url, { headers }); if (!r.ok) return { status: r.status, body: await r.text() }; await shareFile(name, mime, new Uint8Array(await r.arrayBuffer())); return { status: 200, body: '' };
}
/** Eine gewählte Datei unverändert hochladen. */
export async function upload(url, headers, pin, onStart) {
  if (N?.upload) return ask(id => N.upload(id, url, JSON.stringify(headers), pin), onStart);
  const f = await new Promise((ok, bad) => { const i = document.createElement('input'); i.type = 'file'; i.onchange = () => (i.files[0] ? ok(i.files[0]) : bad(fault('cancel'))); i.oncancel = () => bad(fault('cancel')); i.click(); });
  onStart?.(); const r = await fetch(url, { method: 'POST', headers, body: f }); return { status: r.status, body: await r.text() };
}
export function shareText(text) { if (N?.shareText) N.shareText(text); else navigator.clipboard?.writeText(text); }
export function codeApp(uri) { if (N?.codeApp) N.codeApp(uri); else location.href = uri; }
