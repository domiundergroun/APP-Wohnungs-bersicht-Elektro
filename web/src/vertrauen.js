// Woran die App ihren Server erkennt. Er hat meist nur eine IP-Adresse und ein selbst erzeugtes Zertifikat, deshalb zählt sein öffentlicher Schlüssel.
// pin: SHA-256 über diesen Schlüssel (64 Hex-Zeichen). Prüfcode: dessen erste 32 Zeichen, zum Vergleichen und Weitergeben.
const hex = u8 => [...u8].map(b => b.toString(16).padStart(2, '0')).join('');
export const PORT = 8443;

/** Adresse so annehmen, wie man sie tippt: IP oder Name, mit oder ohne https://, ohne Pfad. */
export function serverUrl(text) {
  let t = bare(text); if (!t || /[\s@?#\\]/.test(t)) return null;
  if (/^[0-9a-f:]+$/i.test(t) && t.split(':').length > 2) t = `[${t}]`; // IPv6 ohne Klammern
  try { const u = new URL('https://' + t); return u.hostname ? u.origin : null; } catch { return null; }
}
const bare = text => String(text).trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');

/** Adresse oder ganze Einladung → { servers: der Reihe nach zu versuchen, code: Prüfcode oder '' }, null bei Unsinn. Ohne Port kommt erst der übliche, dann 443. */
export function address(text) {
  let t = String(text), code = ''; const m = /([^\s#]+)#([0-9a-f-]{32,90})(?![\w-])/i.exec(t);
  if (m) { t = m[1]; code = m[2].replace(/-/g, '').toLowerCase(); if (code.length < 32 || code.length > 64) return null; }
  const s = serverUrl(t), b = bare(t); if (!s) return null;
  return { servers: /^[^:]*:\d+$|\]:\d+$/.test(b) ? [s] : [`${s}:${PORT}`, s], code };
}
export const codeOf = pin => pin.slice(0, 32).replace(/.{4}(?=.)/g, '$&-');
/** Zum Weitergeben: 192.0.2.7:8443#a1b2-…; bei einem allgemein anerkannten Zertifikat reicht die Adresse. */
export const inviteOf = (server, pin) => server.replace(/^https:\/\//, '') + (pin ? '#' + codeOf(pin) : '');
/** Benutzername aus einer eingefügten Einladung. */
export const userIn = text => /Benutzername:\s*(\S+)/.exec(text)?.[1] || '';

export const nonce = () => hex(crypto.getRandomValues(new Uint8Array(16)));
/** Damit weist der Server nach, dass er das Startpasswort kennt und der gesehene Schlüssel wirklich seiner ist. */
export async function proof(password, n, pin) {
  const e = new TextEncoder(), k = await crypto.subtle.importKey('raw', e.encode(password), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC', k, e.encode(`raumader-tls|${n}|${pin}`))));
}
/** Zufälliges Startpasswort ohne verwechselbare Zeichen, 80 Bit. */
export const startPassword = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => 'abcdefghijkmnpqrstuvwxyz23456789'[b & 31]).join('').replace(/.{4}(?=.)/g, '$&-');
