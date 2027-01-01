// Bilddaten der Fotos. Sie liegen verschlüsselt als einzelne Dateien neben der Datenbank und ändern sich nie.
// Deshalb braucht das Backup jedes Foto nur einmal und nicht in jedem Abzug.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHmac } from 'node:crypto';
import { seal, unseal } from './crypto.js';

const DAY = 864e5, FILE = /^[0-9a-f]{64}\.rmf$/, MAGIC = Buffer.from('RMB3');
export const KEEP = 60 * DAY; // so lange bleiben die Daten gelöschter Fotos
const list = dir => fs.readdirSync(dir).filter(f => FILE.test(f));
const write = (to, buf) => { fs.writeFileSync(to + '.neu', buf, { mode: 0o600 }); fs.renameSync(to + '.neu', to); };
const copy = (from, to) => { fs.copyFileSync(from, to + '.neu'); fs.renameSync(to + '.neu', to); };

export function createPhotos({ db, data, backups }) {
  const live = path.join(data, 'fotos'), store = path.join(backups, 'fotos'); for (const d of [live, store]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  // Der Dateiname hängt vom Datenschlüssel ab: Fotos zweier Server kommen sich so auch im selben Ordner nicht in die Quere
  const name = (p, id) => createHmac('sha256', db().dek()).update(`foto|${p}|${id}`).digest('hex') + '.rmf';
  const rows = () => db().all('SELECT * FROM photos'), has = f => fs.existsSync(path.join(live, f));
  return {
    store,
    ids: p => db().all("SELECT f.id FROM photos f JOIN obj o ON o.project=f.project AND o.id=f.id WHERE f.project=? AND o.k='photo' AND o.del=0", p).map(r => r.id).filter(id => has(name(p, id))),
    has: (p, id) => !!db().get('SELECT 1 FROM photos WHERE project=? AND id=?', p, id) && has(name(p, id)),
    get: (p, id) => unseal(db().dek(), fs.readFileSync(path.join(live, name(p, id)))),
    put(p, id, buf) { write(path.join(live, name(p, id)), seal(db().dek(), buf)); db().run('INSERT INTO photos(project,id,size,at) VALUES(?,?,?,?) ON CONFLICT(project,id) DO UPDATE SET gone=NULL', p, id, buf.length, Date.now()); },
    free() { try { const s = fs.statfsSync(data); return s.bavail * s.bsize; } catch { return Infinity; } },
    total: () => { let size = 0; const l = list(store); for (const f of l) size += fs.statSync(path.join(store, f)).size; return { count: l.length, size }; },
    // Räumt stündlich auf: Daten gelöschter Fotos nach 60 Tagen, Dateien ohne Eintrag nach einem Tag
    clean(now = Date.now()) {
      const del = "EXISTS(SELECT 1 FROM obj o WHERE o.project=photos.project AND o.id=photos.id AND o.del=0)";
      db().run(`UPDATE photos SET gone=NULL WHERE gone IS NOT NULL AND ${del}`); db().run(`UPDATE photos SET gone=? WHERE gone IS NULL AND NOT ${del}`, now); db().run('DELETE FROM photos WHERE gone<?', now - KEEP);
      const want = new Set(rows().map(r => name(r.project, r.id)));
      for (const f of fs.readdirSync(live)) if (!want.has(f)) { const x = path.join(live, f); if (fs.statSync(x).mtimeMs < now - DAY) fs.rmSync(x, { force: true }); }
    },

    // ---- Backup ----
    // Kopiert neue Fotos in den Backupordner und vermerkt an der Datei, welches Backup sie zuletzt brauchte
    keep(at) {
      if (!db().get("SELECT 1 FROM sqlite_master WHERE name='photos'")) return; const t = at / 1000 + 1;
      for (const r of rows()) { const f = name(r.project, r.id), to = path.join(store, f); if (!fs.existsSync(to)) { if (!has(f)) continue; copy(path.join(live, f), to); } fs.utimesSync(to, t, t); }
    },
    // Entfernt Fotos, die kein aufbewahrtes Backup mehr braucht
    sweep(oldest) { const out = list(store).filter(f => fs.statSync(path.join(store, f)).mtimeMs < oldest); for (const f of out) fs.rmSync(path.join(store, f), { force: true }); return out; },
    // Ein Backup als eine Datei mit allen Fotos: Kennung, Länge, Backup, dann je Foto Name, Länge, Inhalt (alles bereits verschlüsselt)
    bundle(file, at) {
      const main = fs.statSync(file).size, l = list(store).map(f => ({ f, s: fs.statSync(path.join(store, f)) })).filter(x => x.s.mtimeMs >= at); if (!l.length) return null;
      const num = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
      return { size: 8 + main + l.reduce((n, x) => n + 36 + x.s.size, 0), async *parts() { yield Buffer.concat([MAGIC, num(main)]); yield* fs.createReadStream(file); for (const x of l) { yield Buffer.concat([Buffer.from(x.f.slice(0, 64), 'hex'), num(x.s.size)]); yield* fs.createReadStream(path.join(store, x.f)); } } };
    },
    // Nach dem Einspielen: fehlende Fotos aus der Backupdatei oder dem Backupordner holen. Rückgabe: wie viele noch fehlen
    fill(packed) {
      let missing = 0; const good = buf => { try { unseal(db().dek(), buf); return true; } catch { return false; } };
      for (const r of rows()) { const f = name(r.project, r.id); if (has(f)) continue; const s = path.join(store, f), buf = packed?.photo(f) ?? (fs.existsSync(s) ? fs.readFileSync(s) : null); if (buf && good(buf)) write(path.join(live, f), buf); else missing++; }
      return missing;
    }
  };
}
// Öffnet eine Backupdatei mit oder ohne Fotos, ohne sie ganz in den Speicher zu laden
export function openPacked(file) {
  const fd = fs.openSync(file, 'r'), size = fs.fstatSync(fd).size, at = new Map();
  const read = (pos, len) => { if (len < 0 || pos + len > size) throw new RangeError('abgeschnitten'); const b = Buffer.alloc(len); let n = 0; while (n < len) { const k = fs.readSync(fd, b, n, len - n, pos + n); if (!k) throw new RangeError('abgeschnitten'); n += k; } return b; };
  try {
    if (size < 8 || !read(0, 4).equals(MAGIC)) return { main: read(0, Math.min(size, 1e9)), photo: () => null, close: () => fs.closeSync(fd) };
    const len = read(4, 4).readUInt32BE(), main = read(8, len);
    for (let p = 8 + len; p < size;) { const h = read(p, 36), n = h.readUInt32BE(32); if (p + 36 + n > size) throw new RangeError('abgeschnitten'); at.set(h.subarray(0, 32).toString('hex') + '.rmf', [p + 36, n]); p += 36 + n; }
    return { main, photo: f => (at.has(f) ? read(...at.get(f)) : null), close: () => fs.closeSync(fd) };
  } catch (e) { fs.closeSync(fd); throw e; }
}
