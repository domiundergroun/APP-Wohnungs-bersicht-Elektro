// Dateien mit Passwort: AES-256-GCM, Schlüssel aus dem Passwort per PBKDF2-SHA-256. Ohne Passwort kommt niemand an den Inhalt, auch wir nicht.
const FORMAT = 'raumader-geheim', ROUNDS = 600000, enc = new TextEncoder();
export const MINPW = 8;
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(s); };
const raw = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const key = async (pw, salt, n) => crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: n }, await crypto.subtle.importKey('raw', enc.encode(pw.normalize('NFC')), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
const head = (iv, n) => ({ name: 'AES-GCM', iv, additionalData: enc.encode(`${FORMAT} 1 ${n}`) });

export async function lock(text, pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  return JSON.stringify({ format: FORMAT, v: 1, n: ROUNDS, salt: b64(salt), iv: b64(iv), daten: b64(new Uint8Array(await crypto.subtle.encrypt(head(iv, ROUNDS), await key(pw, salt, ROUNDS), enc.encode(text)))) });
}
/** Gelesene Datei mit Passwort oder null, wenn es keine ist. */
export function lockedFile(text) {
  let f; try { f = JSON.parse(text); } catch { return null; } if (f?.format !== FORMAT) return null;
  if (f.v !== 1) throw new Error('Die Datei stammt aus einer neueren App-Version. Bitte die App aktualisieren.');
  if (!Number.isInteger(f.n) || f.n < 1000 || f.n > 5e6 || ![f.salt, f.iv, f.daten].every(s => typeof s === 'string')) throw new Error('Die Datei ist beschädigt.');
  return f;
}
export async function unlock(f, pw) {
  try { return new TextDecoder().decode(await crypto.subtle.decrypt(head(raw(f.iv), f.n), await key(pw, raw(f.salt), f.n), raw(f.daten))); }
  catch { throw new Error('Das Passwort stimmt nicht, oder die Datei ist beschädigt.'); }
}
