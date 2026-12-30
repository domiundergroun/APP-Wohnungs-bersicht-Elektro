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
export function scan(std, cb) { if (!N) return false; globalThis.RS.onScan = cb; N.scan(JSON.stringify(std)); return true; }
