import { randomBytes, randomInt, createHmac, scrypt as _scrypt, scryptSync, timingSafeEqual, createHash, createCipheriv, createDecipheriv } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt = promisify(_scrypt), P = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export const rid = (n = 10) => randomBytes(n).toString('hex');
export const sha = s => createHash('sha256').update(s).digest('hex');
export async function hashPass(pw) { const salt = randomBytes(16); return `s1$${salt.toString('base64')}$${(await scrypt(pw, salt, 32, P)).toString('base64')}`; }
export function hashPassSync(pw) { const salt = randomBytes(16); return `s1$${salt.toString('base64')}$${scryptSync(pw, salt, 32, P).toString('base64')}`; }
export const proof = (pw, nonce, pin) => createHmac('sha256', pw).update(`raumader-tls|${nonce}|${pin}`).digest('hex');
export async function checkPass(pw, stored) { const [, salt, h] = stored.split('$'); return timingSafeEqual(await scrypt(pw, Buffer.from(salt, 'base64'), 32, P), Buffer.from(h, 'base64')); }

// AES-256-GCM: iv(12) + Prüfsumme(16) + Inhalt
export function seal(key, buf) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv), out = Buffer.concat([c.update(buf), c.final()]); return Buffer.concat([iv, c.getAuthTag(), out]); }
export function unseal(key, buf) { const d = createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12)); d.setAuthTag(buf.subarray(12, 28)); return Buffer.concat([d.update(buf.subarray(28)), d.final()]); }
export const deriveKey = (pw, salt) => scryptSync(pw, salt, 32, { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });

const EASY = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ohne I, O, 0 und 1, damit man sich nicht verliest
export const niceKey = groups => Array.from({ length: groups }, () => Array.from({ length: 4 }, () => EASY[randomInt(32)]).join('')).join('-');

// Einmalcodes nach RFC 6238 (30 Sekunden, 6 Stellen), wie sie Authenticator-Apps erzeugen
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const newOtp = () => Array.from(randomBytes(32), b => B32[b & 31]).join('');
export function otpCode(secret, step) {
  const bits = [...secret].map(c => B32.indexOf(c).toString(2).padStart(5, '0')).join(''), key = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2))), t = Buffer.alloc(8); t.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', key).update(t).digest(), o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
// Liefert den benutzten Zeitschritt oder 0. Jeder Code gilt nur einmal.
export function checkOtp(secret, code, last = 0, now = Date.now()) { const s = Math.floor(now / 30e3), c = String(code ?? '').replace(/\s/g, ''); for (const i of [s, s - 1, s + 1]) if (i > last && c === otpCode(secret, i)) return i; return 0; }
