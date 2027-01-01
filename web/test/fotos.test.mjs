// Fotos der Wände: Dateien mit Bildern, Prüfung beim Import und Übertragung über den echten Server.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path';
import * as M from '../src/model.js'; import * as A from '../src/abgleich.js'; import { Cloud, WRAP } from '../src/cloud.js'; import { zip, unzip, lockParts, unlockBlob, kindOf } from '../src/paket.js'; import { demoProject } from '../src/demo.js';
const jpg = (n, size = 5000) => { const u = new Uint8Array(size).fill(n); u.set([255, 216, 255]); return u; }, blob = async g => { const l = []; for await (const p of g) l.push(p.slice()); return new Blob(l); };
const photo = (p, id, edge = 1, k = 0) => { const f = p.floors[0], o = { id, room: f.rooms[k].id, edge, note: '', at: 1700000000000, w: 2048, h: 1536 }; f.photos.push(o); return o; };

test('ZIP: Inhalt kommt unverändert zurück, Schäden fallen auf', async () => {
  const files = [{ name: 'projekt.json', data: new TextEncoder().encode('{"ü":1}') }, { name: 'fotos/Küche, Wand 2/a.jpg', data: jpg(7, 300000) }, { name: 'leer', data: new Uint8Array() }], b = await blob(zip(files)), z = await unzip(b);
  assert.equal(await kindOf(b), 'zip'); assert.deepEqual([...z.keys()], files.map(f => f.name)); for (const f of files) assert.deepEqual(await z.get(f.name)(), f.data);
  fs.writeFileSync(path.join(os.tmpdir(), 'rm-fotos.zip'), Buffer.from(await b.arrayBuffer()));
  const u = new Uint8Array(await b.arrayBuffer()); u[200000] ^= 1; const q = await unzip(new Blob([u])); await assert.rejects(q.get(files[1].name)(), /beschädigt/); await assert.rejects(unzip(b.slice(0, b.size - 40)), /beschädigt/);
});
test('Mit Passwort: mehrere Blöcke, falsches Passwort, gekürzt und vertauscht', async () => {
  const B = (1 << 20) + 16; for (const size of [0, 1 << 20, 2500000]) { const d = jpg(3, Math.max(3, size)).slice(0, size), e = await blob(lockParts([d.subarray(0, 1000), d.subarray(1000)], 'sehr geheim')); assert.equal(await kindOf(e), 'geheim'); assert.deepEqual(new Uint8Array(await (await unlockBlob(e, 'sehr geheim')).arrayBuffer()), d); }
  const e = await blob(lockParts([jpg(3, 2500000)], 'sehr geheim')); await assert.rejects(unlockBlob(e, 'falsch'), /Passwort/); await assert.rejects(unlockBlob(e.slice(0, 32 + 2 * B), 'sehr geheim'), /beschädigt/);
  await assert.rejects(unlockBlob(new Blob([e.slice(0, 32), e.slice(32 + B, 32 + 2 * B), e.slice(32, 32 + B), e.slice(32 + 2 * B)]), 'sehr geheim'));
});
test('Import prüft Fotos, Raum löschen nimmt sie mit', () => {
  const p = demoProject(), f = p.floors[0]; photo(p, 'gut'); photo(p, 'gut'); photo(p, 'wand', 99); photo(p, '../x'); photo(p, 'zeit').at = 'x'; photo(p, 'raum').room = 'weg';
  const q = M.parseProject(JSON.stringify(p)).floors[0]; assert.deepEqual(q.photos.map(o => o.id), ['gut']); assert.equal(M.wallPhotos(q, f.rooms[0].id, 1).length, 1); M.removeRoom(q, q.rooms[0]); assert.equal(q.photos.length, 0);
  delete p.floors[0].photos; assert.deepEqual(M.parseProject(JSON.stringify(p)).floors[0].photos, []);
});

const PW = 'geheim-genug-1', START = 'Xk7!mPq2wZr9Lt4v', until = async f => { for (let t = 0; t < 400; t++) { if (f()) return; await new Promise(r => setTimeout(r, 10)); } assert.fail('Zeit abgelaufen: ' + f); };
test('Über den Server: Bilder gehen hinüber, auch nach Funkloch und Neustart', async () => {
  const { createApp } = await import('../../server/src/app.js'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-')), s = createApp({ data: dir + '/d', backups: dir + '/b', control: dir + '/c', version: '1', admin: { user: 'chef', password: START }, log() {} });
  await new Promise(r => s.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${s.server.address().port}`, real = u => u.replace('https://s.test', base);
  const phone = () => {
    const disk = new Map(), have = new Map(), P = { have, notes: [], down: false, metered: false }; let acc; const gate = () => { if (P.down) throw new TypeError('weg'); };
    const pics = { has: i => have.has(i), metered: () => P.metered, async send(i, u, headers) { gate(); const r = await fetch(real(u), { method: 'PUT', headers: { ...headers, 'Content-Type': 'image/jpeg' }, body: have.get(i) }); return { status: r.status, body: await r.text() }; }, async load(i, u, headers) { gate(); const r = await fetch(real(u), { headers }); if (!r.ok) return { status: r.status, body: await r.text() }; have.set(i, new Uint8Array(await r.arrayBuffer())); return { status: 200, body: '' }; } };
    const mk = () => new Cloud({ save: (i, j) => (disk.set(i, j), true), remove: i => disk.delete(i), saveAccount: a => (acc = JSON.stringify(a)), fetch: async (u, o) => { gate(); return fetch(real(u), { ...o, cache: undefined, credentials: undefined }); }, pics }, { change() {}, foreign() {}, note: t => P.notes.push(t), idle: async () => {} });
    P.c = mk(); P.restart = () => { P.c.stop(); P.c = mk(); P.c.restore(JSON.parse(acc), [...disk.values()].map(t => JSON.parse(t)).filter(w => w.format === WRAP)); }; return P;
  };
  try {
    const a = phone(), b = phone(), d = demoProject(); photo(d, 'foto1'); a.have.set('foto1', jpg(1)); await a.c.login('https://s.test', 'chef', START, 'A'); await a.c.password(START, PW); await b.c.login('https://s.test', 'chef', PW, 'B');
    const ra = await a.c.publish(d); await until(() => !ra.pending); b.metered = true; const rb = await b.c.fetchProject(d.id, true); assert.equal(M.allPhotos(rb.project).length, 1); assert.ok(!b.have.has('foto1'), 'nicht über Mobilfunk von selbst'); await b.c.loadPhoto(rb, 'foto1'); assert.deepEqual(b.have.get('foto1'), jpg(1));
    a.down = true; photo(ra.project, 'foto2', 2); a.have.set('foto2', jpg(2)); ra.up = ['foto2']; a.c.store(ra); assert.equal(ra.pending, 2, 'Angabe und Bild warten'); await assert.rejects(a.c.sync(ra)); a.restart(); const r2 = a.c.recs.get(d.id); assert.equal(r2.pending, 2); a.down = false;
    r2.keep = false; await a.c.refresh(); await until(() => !r2.pending); b.metered = false; await b.c.sync(rb); await until(() => b.have.has('foto2')); assert.deepEqual(b.have.get('foto2'), jpg(2));
    // Bild noch nicht da, und ein Bild, das dem Server fehlt, sendet ein Gerät nach
    photo(rb.project, 'foto3'); await b.c.sync(rb); await assert.rejects(b.c.fetchPhotos(rb), e => e.code === 'pending'); b.have.set('foto3', jpg(3)); b.restart(); const r3 = b.c.recs.get(d.id); await b.c.sync(r3); await until(() => s.db.get("SELECT 1 FROM photos WHERE id='foto3'")); await until(() => !r3.pending && !r3.sending);
    r3.project.floors[0].photos = r3.project.floors[0].photos.filter(o => o.id !== 'foto1'); await b.c.sync(r3); assert.equal(r3.pending, 0); const c = phone(); await c.c.login('https://s.test', 'chef', PW, 'C'); const rc = await c.c.fetchProject(d.id, true); await until(() => c.have.size === 2); assert.deepEqual(M.allPhotos(rc.project).map(o => o.id).sort(), ['foto2', 'foto3']);
    // Raum mit Fotos löschen
    const f = r3.project.floors[0]; M.removeObj(f, 'rooms', f.rooms[0]); await b.c.sync(r3); assert.equal(r3.project.floors[0].photos.length, 0); assert.ok(!r3.project.floors[0].rooms.some(r => r.id === d.floors[0].rooms[0].id));
  } finally { await s.close(); }
});
