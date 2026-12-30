import { randomBytes, scrypt as _scrypt, scryptSync, timingSafeEqual, createHash, createCipheriv, createDecipheriv } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt = promisify(_scrypt), P = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export const rid = (n = 10) => randomBytes(n).toString('hex');
export const sha = s => createHash('sha256').update(s).digest('hex');
export async function hashPass(pw) { const salt = randomBytes(16); return `s1$${salt.toString('base64')}$${(await scrypt(pw, salt, 32, P)).toString('base64')}`; }
export async function checkPass(pw, stored) { const [, salt, h] = stored.split('$'); return timingSafeEqual(await scrypt(pw, Buffer.from(salt, 'base64'), 32, P), Buffer.from(h, 'base64')); }

// AES-256-GCM: iv(12) + Prüfsumme(16) + Inhalt
export function seal(key, buf) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv), out = Buffer.concat([c.update(buf), c.final()]); return Buffer.concat([iv, c.getAuthTag(), out]); }
export function unseal(key, buf) { const d = createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12)); d.setAuthTag(buf.subarray(12, 28)); return Buffer.concat([d.update(buf.subarray(28)), d.final()]); }
export const deriveKey = (pw, salt) => scryptSync(pw, salt, 32, P);
