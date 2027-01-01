// Projekt mit Fotos als eine Datei: ZIP ohne Kompression (Fotos sind schon gepackt), lesbar auf jedem PC. Mit Passwort in Blöcken verschlüsselt, damit auch hunderte Fotos in den Speicher passen.
const enc = new TextEncoder(), dec = new TextDecoder(), BAD = 'Die Datei ist beschädigt oder unvollständig.';
const TAB = Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n >>> 0; });
const crc = u8 => { let c = ~0; for (let i = 0; i < u8.length; i++) c = TAB[(c ^ u8[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
const rec = (sig, ...f) => { const n = f.reduce((s, [b]) => s + b, 4), v = new DataView(new ArrayBuffer(n)); v.setUint32(0, sig, true); let o = 4; for (const [b, x] of f) { b === 2 ? v.setUint16(o, x, true) : v.setUint32(o, x, true); o += b; } return new Uint8Array(v.buffer); };

/** entries: (asynchrone) Folge von { name, data: Uint8Array }. Liefert die Datei stückweise. */
export async function* zip(entries) {
  const dir = [], d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), day = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(); let at = 0, n = 0;
  for await (const { name, data } of entries) {
    const nm = enc.encode(name), f = [[2, 20], [2, 0x800], [2, 0], [2, time], [2, day], [4, crc(data)], [4, data.length], [4, data.length], [2, nm.length], [2, 0]];
    dir.push(rec(0x02014b50, [2, 20], ...f, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]), nm); const h = rec(0x04034b50, ...f); yield h; yield nm; yield data; at += h.length + nm.length + data.length; n++;
    if (at > 4e9 || n > 65000) throw new Error('Das ist zu viel für eine Datei.');
  }
  const size = dir.reduce((s, b) => s + b.length, 0); yield* dir; yield rec(0x06054b50, [2, 0], [2, 0], [2, n], [2, n], [4, size], [4, at], [2, 0]);
}
const bytes = async b => new Uint8Array(await b.arrayBuffer()), view = u => new DataView(u.buffer, u.byteOffset, u.length);
/** Inhaltsverzeichnis einer ZIP-Datei: Name → Funktion, die den Inhalt liest und prüft. */
export async function unzip(blob) {
  const from = Math.max(0, blob.size - 65557), tail = await bytes(blob.slice(from)), t = view(tail); let e = tail.length - 22; while (e >= 0 && t.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error(BAD);
  const n = t.getUint16(e + 10, true), size = t.getUint32(e + 12, true), start = t.getUint32(e + 16, true); if (start + size > blob.size) throw new Error(BAD);
  const u = await bytes(blob.slice(start, start + size)), v = view(u), out = new Map(); let o = 0;
  for (let i = 0; i < n; i++) {
    if (o + 46 > u.length || v.getUint32(o, true) !== 0x02014b50) throw new Error(BAD);
    const how = v.getUint16(o + 10, true), sum = v.getUint32(o + 16, true), len = v.getUint32(o + 20, true), nl = v.getUint16(o + 28, true), at = v.getUint32(o + 42, true), name = dec.decode(u.subarray(o + 46, o + 46 + nl)); o += 46 + nl + v.getUint16(o + 30, true) + v.getUint16(o + 32, true);
    out.set(name, async () => {
      if (how) throw new Error('Diese ZIP-Datei wurde neu gepackt. Bitte die unveränderte Datei aus Raumader nehmen.');
      const h = view(await bytes(blob.slice(at, at + 30))); if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw new Error(BAD); const p = at + 30 + h.getUint16(26, true) + h.getUint16(28, true), b = await bytes(blob.slice(p, p + len)); if (b.length !== len || crc(b) !== sum) throw new Error(BAD); return b;
    });
  }
  return out;
}

// ---- Mit Passwort: Kopf (Kennung, Fassung, Runden, Salz, Vorsatz), dann Blöcke zu 1 MB mit AES-256-GCM. Jeder Block kennt seine Nummer und ob er der letzte ist, so fällt jedes Kürzen und Vertauschen auf. ----
const MAGIC = 'RMDG', ROUNDS = 600000, BLOCK = 1 << 20, HEAD = 32;
const keyOf = async (pw, salt, n) => crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: n }, await crypto.subtle.importKey('raw', enc.encode(pw.normalize('NFC')), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
const mode = (head, i, last) => { const iv = new Uint8Array(12); iv.set(head.subarray(25, 32)); new DataView(iv.buffer).setUint32(7, i); iv[11] = last ? 1 : 0; return { name: 'AES-GCM', iv, additionalData: head }; };
export async function* lockParts(parts, pw) {
  const head = crypto.getRandomValues(new Uint8Array(HEAD)); head.set(enc.encode(MAGIC)); head[4] = 1; new DataView(head.buffer).setUint32(5, ROUNDS); const key = await keyOf(pw, head.slice(9, 25), ROUNDS); yield head;
  let buf = new Uint8Array(BLOCK), n = 0, i = 0;
  for await (const p of parts) for (let o = 0; o < p.length;) { if (n === BLOCK) { yield new Uint8Array(await crypto.subtle.encrypt(mode(head, i++, false), key, buf)); n = 0; } const k = Math.min(BLOCK - n, p.length - o); buf.set(p.subarray(o, o + k), n); n += k; o += k; }
  yield new Uint8Array(await crypto.subtle.encrypt(mode(head, i, true), key, buf.subarray(0, n)));
}
export async function unlockBlob(blob, pw) {
  const head = await bytes(blob.slice(0, HEAD)), n = view(head).getUint32(5); if (head[4] !== 1) throw new Error('Die Datei stammt aus einer neueren App-Version. Bitte die App aktualisieren.'); if (n < 1000 || n > 5e6) throw new Error(BAD);
  const key = await keyOf(pw, head.slice(9, 25), n), out = []; const all = Math.max(1, Math.ceil((blob.size - HEAD) / (BLOCK + 16)));
  for (let i = 0; i < all; i++) { const at = HEAD + i * (BLOCK + 16); try { out.push(new Blob([await crypto.subtle.decrypt(mode(head, i, i === all - 1), key, await blob.slice(at, at + BLOCK + 16).arrayBuffer())])); } catch { throw new Error(i ? BAD : 'Das Passwort stimmt nicht, oder die Datei ist beschädigt.'); } }
  return new Blob(out);
}
/** zip, geheim oder text */
export async function kindOf(blob) { const h = dec.decode(await bytes(blob.slice(0, 4))); return h === MAGIC ? 'geheim' : h.startsWith('PK') ? 'zip' : 'text'; }
