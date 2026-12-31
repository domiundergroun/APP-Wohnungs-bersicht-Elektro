// Eigenes, dauerhaftes Zertifikat des Servers. Die App prüft nicht Name oder Aussteller, sondern genau diesen öffentlichen Schlüssel (pin).
import { generateKeyPairSync, createPublicKey, randomBytes, sign, createHash, X509Certificate } from 'node:crypto';

const der = (tag, ...parts) => { const b = Buffer.concat(parts), n = b.length; return Buffer.concat([Buffer.from([tag, ...(n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255])]), b]); };
const oid = hex => der(6, Buffer.from(hex, 'hex')), seq = (...p) => der(0x30, ...p);

export function newIdentity() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' }), alg = seq(oid('2a8648ce3d040302')); // ECDSA mit SHA-256
  const name = seq(der(0x31, seq(oid('550403'), der(0x0c, Buffer.from('Raumader'))))), serial = randomBytes(16); serial[0] = (serial[0] & 0x7f) | 0x40;
  const san = seq(oid('551d11'), der(4, seq(der(0x82, Buffer.from('raumader.invalid')))));
  const tbs = seq(der(0xa0, der(2, Buffer.from([2]))), der(2, serial), alg, name, seq(der(0x17, Buffer.from('250101000000Z')), der(0x18, Buffer.from('20991231235959Z'))), name, publicKey.export({ type: 'spki', format: 'der' }), der(0xa3, seq(san)));
  const cert = seq(tbs, alg, der(3, Buffer.from([0]), sign('sha256', tbs, privateKey)));
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert: new X509Certificate(cert).toString() };
}
export const pinOf = id => createHash('sha256').update(createPublicKey(id.cert).export({ type: 'spki', format: 'der' })).digest('hex');
