import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { runSync, toProject, cleanPerms } from '../src/sync.js';
import * as A from '../../web/src/abgleich.js';

const ALL = A.fullPerms();
const room = (id, x = 0, y = 0, w = 400, h = 300) => ({ id, name: id, pts: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], height: 250, floor: 'parkett', color: '#F6F3EC' });
const start = () => ({ format: 'raumstrom', v: 1, id: 'p1', name: 'Haus', created: 1, updated: 1, std: { dose: 30, schalter: 105, arbeit: 115, tuer: 15, ecke: 15 }, floors: [{ id: 'eg', name: 'EG',
  rooms: [room('bad'), room('flur', 420)],
  openings: [{ id: 'o1', type: 'tuer', room: 'bad', edge: 1, off: 150, w: 88.5, h: 201, sill: 0, hinge: 0, side: 0 }],
  devices: [{ id: 's1', type: 'steckdose', room: 'bad', edge: 0, off: 100, z: 30, hz: 'dose', circuit: '', note: '' }, { id: 'l1', type: 'lampe', room: 'bad', x: 200, y: 150, rot: 0, z: 0, circuit: '', note: '' }, { id: 'w1', type: 'kalt', room: 'bad', edge: 2, off: 100, z: 55, circuit: '', note: '' }],
  parts: [], wires: [], tests: [], photos: [], lines: [{ id: 'k1', type: 'nym315', note: '', pts: [{ x: 100, y: 0, dev: 's1' }, { x: 100, y: 150 }, { x: 200, y: 150, dev: 'l1' }] }] }] });

function world() {
  const db = openDb(':memory:'); db.migrate(); db.unlock(Buffer.alloc(32, 7));
  let t = 1000; const clock = () => t;
  db.run("INSERT INTO projects VALUES('p1','Haus','e1',0,1,1,NULL)");
  const mk = (name, perms = ALL) => {
    db.run("INSERT INTO users(id,user,name,pass,created) VALUES(?,?,?,'',1)", name, name, name);
    const c = { state: A.newState(), p: { ...start(), floors: [] }, perms: cleanPerms(perms), last: null };
    c.send = (mod = b => b) => { const { sent, body } = A.prepare(c.state, c.p, t); if (!c.state.epoch) body.ops = []; const pr = db.get('SELECT * FROM projects'); const res = JSON.parse(JSON.stringify(db.tx(() => runSync(db, { user: { id: name, name }, session: 's_' + name, project: pr, perms: c.perms, lead: false }, mod(JSON.parse(JSON.stringify(body))), t)))); c.last = res; return { sent, res }; };
    c.sync = () => { const { sent, res } = c.send(); c.p = A.finish(c.state, sent, c.p, res); return res; };
    c.edit = fn => { t += 10; fn(c.p.floors[0], c.p); A.stamp(c.state, c.p, t); };
    c.dev = id => c.p.floors[0].devices.find(d => d.id === id); c.room = id => c.p.floors[0].rooms.find(d => d.id === id); c.line = id => c.p.floors[0].lines.find(d => d.id === id);
    return c;
  };
  const seed = mk('seed'); { const ops = A.diff(new Map(), A.toFlat(start())); db.tx(() => runSync(db, { user: { id: 'seed', name: 'seed' }, session: 'x', project: db.get('SELECT * FROM projects'), perms: ALL }, { ops, now: t }, t)); }
  return { db, mk, seed, tick: n => (t += n), clock };
}
const rm = (f, k, id) => { f[k] = f[k].filter(o => o.id !== id); };

test('Laden ergibt genau das hochgeladene Projekt', () => {
  const w = world(), a = w.mk('anna'); a.sync();
  assert.deepEqual(a.p.floors, start().floors); assert.deepEqual(a.p.std, start().std); assert.equal(A.stamp(a.state, a.p), 0);
});
test('Verschiedene Angaben am selben Bauteil bleiben beide erhalten', () => {
  const w = world(), a = w.mk('anna'), b = w.mk('ben'); a.sync(); b.sync();
  a.edit(() => (a.dev('s1').note = 'von Anna')); b.edit(() => (b.dev('s1').off = 200));
  a.sync(); b.sync(); a.sync();
  for (const c of [a, b]) { assert.equal(c.dev('s1').note, 'von Anna'); assert.equal(c.dev('s1').off, 200); }
  assert.equal(b.last.results.length, 0);
});
test('Dieselbe Angabe: später gemacht gewinnt, auch wenn die ältere Änderung zuletzt ankommt', () => {
  const w = world(), a = w.mk('anna'), b = w.mk('ben'); a.sync(); b.sync();
  a.edit(() => (a.dev('s1').note = 'alt, offline')); b.edit(() => (b.dev('s1').note = 'neu')); b.sync(); w.tick(9999); a.sync();
  assert.equal(a.dev('s1').note, 'neu'); assert.equal(a.last.results[0].r, 'older');
  const k = w.db.get('SELECT * FROM conflicts'); assert.equal(JSON.parse(w.db.dec(k.lost)).note, 'alt, offline'); assert.equal(k.winner, 'ben');
});
test('Doppelt gesendet ändert nichts, verlorene Antwort wird aufgeholt', () => {
  const w = world(), a = w.mk('anna'); a.sync();
  a.edit(f => { f.devices.push({ id: 'n1', type: 'lan', room: 'bad', edge: 0, off: 50, z: 30, circuit: '', note: '' }); rm(f, 'devices', 'w1'); });
  a.send(); a.send(); const r = a.sync(); assert.equal(r.results.length, 0);
  assert.equal(a.p.floors[0].devices.length, 3); assert.equal(w.db.get('SELECT rev FROM projects').rev, 2);
});
test('Eingaben während der Übertragung gehen nicht verloren', () => {
  const w = world(), a = w.mk('anna'), b = w.mk('ben'); a.sync(); b.sync();
  b.edit(() => (b.room('bad').name = 'Bad OG')); b.sync();
  a.edit(() => (a.dev('s1').note = '1')); const { sent, res } = a.send(); a.edit(f => { a.dev('s1').note = '2'; rm(f, 'devices', 'w1'); });
  a.p = A.finish(a.state, sent, a.p, res); assert.equal(a.dev('s1').note, '2'); assert.equal(a.dev('w1'), undefined); assert.equal(a.room('bad').name, 'Bad OG');
  a.sync(); b.sync(); assert.equal(b.dev('s1').note, '2'); assert.equal(b.dev('w1'), undefined);
});
test('Bearbeiten gewinnt gegen Löschen, in beiden Reihenfolgen', () => {
  let w = world(), a = w.mk('anna'), b = w.mk('ben'); a.sync(); b.sync();
  a.edit(f => rm(f, 'devices', 'w1')); b.edit(() => (b.dev('w1').note = 'wichtig')); a.sync(); b.sync(); a.sync();
  assert.equal(b.last.results[0].r, 'restored'); assert.equal(a.dev('w1').note, 'wichtig');
  w = world(); a = w.mk('anna'); b = w.mk('ben'); a.sync(); b.sync();
  a.edit(f => rm(f, 'devices', 'w1')); b.edit(() => (b.dev('w1').note = 'wichtig')); b.sync(); a.sync();
  assert.equal(a.last.results[0].r, 'kept'); assert.equal(a.dev('w1').note, 'wichtig');
});
const dropRoom = (f, id) => { rm(f, 'rooms', id); f.devices = f.devices.filter(d => d.room !== id); f.openings = f.openings.filter(d => d.room !== id); f.lines.forEach(l => l.pts.forEach(q => delete q.dev)); };
test('Raum gelöscht, während ein anderer darin etwas einbaut: Raum kommt zurück', () => {
  const w = world(), a = w.mk('anna'), b = w.mk('ben'); a.sync(); b.sync();
  a.edit(f => dropRoom(f, 'bad')); b.edit(f => f.devices.push({ id: 'n1', type: 'lan', room: 'bad', edge: 0, off: 50, z: 30, circuit: '', note: '' }));
  a.sync(); assert.equal(a.last.results.length, 0); b.sync(); a.sync(); assert.ok(a.room('bad')); assert.ok(a.dev('n1')); assert.equal(a.dev('s1'), undefined);
});
test('Raum mit unbekanntem neuen Bauteil wird nicht gelöscht, auch sein übriger Inhalt bleibt', () => {
  const w = world(), a = w.mk('anna'), b = w.mk('ben'); a.sync(); b.sync();
  b.edit(f => f.devices.push({ id: 'n1', type: 'lan', room: 'bad', edge: 0, off: 50, z: 30, circuit: '', note: '' })); b.sync(); a.edit(f => dropRoom(f, 'bad')); a.sync();
  assert.equal(a.last.results[0].r, 'kept'); assert.equal(a.p.floors[0].devices.length, 4); assert.equal(a.p.floors[0].openings.length, 1);
});
test('Rechte: ansehen, ausgeblendet und fremde Bereiche werden vom Server durchgesetzt', () => {
  const w = world(), c = w.mk('carl', { ...A.fullPerms(0), raeume: 1, oeffnungen: 1, strom: 2, wasser: 1 }), a = w.mk('anna'); c.sync(); a.sync();
  assert.equal(c.dev('l1'), undefined); assert.ok(c.dev('w1')); assert.equal(c.line('k1').pts[2].dev, undefined); assert.equal(c.line('k1').pts[2].x, 200);
  c.edit((f, p) => { c.dev('w1').off = 5; c.room('bad').name = 'x'; c.dev('s1').note = 'darf'; p.name = 'gekapert'; f.devices.push({ id: 'h1', type: 'lampe', room: 'bad', x: 1, y: 1, rot: 0, z: 0 }, { id: 'q1', type: 'gibtsnicht', room: 'bad', x: 1, y: 1 }); });
  c.sync(); a.sync(); assert.equal(c.last.results.filter(r => r.r === 'denied').length, 5);
  assert.equal(c.dev('w1').off, 100); assert.equal(c.p.name, 'Haus'); assert.equal(c.dev('h1'), undefined); assert.equal(a.dev('s1').note, 'darf'); assert.equal(a.dev('h1'), undefined);
  // gefälschte Anfrage: Lampe (ausgeblendet) ändern, löschen und eine Steckdose zur Lampe machen
  const { res } = c.send(b => ({ ...b, ops: [{ id: 'l1', k: 'device', f: 'eg', g: ['note'], set: { note: 'x' }, at: 9e15 }, { id: 'l1', k: 'device', f: 'eg', del: 1 }, { id: 's1', k: 'device', f: 'eg', g: ['type'], set: { type: 'lampe' } }] }));
  assert.equal(res.results.filter(r => r.r === 'denied').length, 3); assert.ok(!JSON.stringify(res).includes('Deckenlampe in')); assert.ok(res.changes.every(x => x.id !== 'l1' || x.x)); a.sync(); assert.ok(a.dev('l1')); assert.equal(a.dev('s1').type, 'steckdose');
});
test('Leitung bearbeiten trennt sie nicht vom ausgeblendeten Bauteil', () => {
  const w = world(), c = w.mk('carl', { ...A.fullPerms(0), raeume: 1, strom: 2 }), a = w.mk('anna'); c.sync();
  c.edit(() => (c.line('k1').pts[1].y = 80)); c.sync(); a.sync(); assert.equal(a.line('k1').pts[2].dev, 'l1'); assert.equal(a.line('k1').pts[1].y, 80);
});
const shift = (c, f, dx) => { c.room('bad').pts.forEach(p => (p.x += dx)); f.devices.forEach(d => d.room === 'bad' && d.edge == null && (d.x += dx)); };
test('Raum verschieben nimmt ausgeblendete, gesperrte und inzwischen neue Bauteile mit', () => {
  const w = world(), r = w.mk('rita', { ...A.fullPerms(0), raeume: 2, oeffnungen: 2 }), a = w.mk('anna'); r.sync(); a.sync();
  a.edit(f => f.devices.push({ id: 'n1', type: 'spot', room: 'bad', x: 50, y: 50, rot: 0, z: 0, circuit: '', note: '' })); a.sync();
  r.edit(f => shift(r, f, -500)); r.sync(); a.sync(); assert.equal(a.dev('l1').x, -300); assert.equal(a.dev('n1').x, -450); assert.equal(a.line('k1').pts[1].x, -400);
  assert.ok(!r.last.changes.some(c => c.k === 'device'));
  // offline mit altem Stand eine Lampe gesetzt, während der Raum wandert
  const b = w.mk('ben'); b.sync(); b.edit(f => f.devices.push({ id: 'n2', type: 'spot', room: 'bad', x: -400, y: 60, rot: 0, z: 0, circuit: '', note: '' })); a.edit(f => shift(a, f, 100)); a.sync(); b.sync(); assert.equal(b.dev('n2').x, -300); assert.equal(b.dev('l1').x, -200);
});
test('Ohne Recht auf den Inhalt lässt sich ein Raum nicht löschen', () => {
  const w = world(), r = w.mk('rita', { ...A.fullPerms(0), raeume: 2, oeffnungen: 2 }); r.sync(); r.edit(f => dropRoom(f, 'bad')); r.sync();
  assert.equal(r.last.results[0].r, 'kept'); assert.ok(r.room('bad')); assert.equal(r.p.floors[0].openings.length, 1);
  r.edit(f => dropRoom(f, 'flur')); r.sync(); assert.equal(r.room('flur'), undefined);
});
test('Gelöschtes Bauteil: fremde Leitung behält ihren Endpunkt', () => {
  const w = world(), l = w.mk('lea', { ...A.fullPerms(1), licht: 2 }), a = w.mk('anna'); l.sync(); l.edit(f => rm(f, 'devices', 'l1')); l.sync(); a.sync();
  assert.deepEqual(a.line('k1').pts[2], { x: 200, y: 150 }); assert.equal(a.line('k1').pts[0].dev, 's1');
});
test('Geänderte Rechte und wiederhergestelltes Backup: eigene Änderungen bleiben', () => {
  const w = world(), a = w.mk('anna'); a.sync(); a.edit(() => (a.dev('s1').note = 'offline'));
  a.perms = cleanPerms({ ...ALL, licht: 0 }); a.sync(); assert.equal(a.last.full, true); assert.equal(a.dev('l1'), undefined); assert.equal(a.dev('s1').note, 'offline');
  w.db.run("UPDATE projects SET epoch='e2'"); a.edit(() => (a.dev('s1').note = 'offline 2')); a.sync(); assert.equal(a.last.full, true); assert.equal(a.dev('s1').note, 'offline 2'); a.sync(); assert.equal(a.dev('s1').note, 'offline 2'); assert.equal(A.stamp(a.state, a.p), 0);
});
test('Ungültige Werte und Unsinn werden verworfen', () => {
  const w = world(), a = w.mk('anna'); a.sync();
  const { res } = a.send(b => ({ ...b, ops: [null, 5, { id: '../x', k: 'room' }, { id: 'z1', k: 'device', f: 'eg', neu: 1, g: ['type', 'pos'], set: { type: 'steckdose', room: 'bad', edge: 0, off: 'NaN' } }, { id: 'bad', k: 'room', g: ['pts', '__proto__'], set: { pts: [] } }, { id: 'z2', k: 'device', f: 'nix', neu: 1, g: ['type', 'pos'], set: { type: 'steckdose', room: 'nix', edge: 0, off: 1 } }, { id: 's1', k: 'room', g: ['name'], set: { name: 'x' } }] }));
  assert.deepEqual(res.results.map(r => r.r).sort(), ['gone', 'invalid', 'invalid', 'invalid']); assert.equal(res.changed, false);
});
// ---- Verteiler ----
const part = (id, x, o = {}) => ({ id, panel: 'v1', row: 0, x, type: 'ls', w: 1, name: '', text: '', cable: '', note: '', ...o });
const wire = (id, a, b) => ({ id, panel: 'v1', a: { p: a, k: a === '@' ? 'L1' : '1' }, b: { p: b, k: '1' }, ader: 'L1', mm: 10 });
const panel = f => { f.devices.push({ id: 'v1', type: 'verteiler', room: 'bad', edge: 0, off: 200, z: 120, circuit: '', note: '', rows: 3, te: 12 }); f.parts.push(part('p1', 0, { poles: '1', char: 'B', amp: 16, brand: 'Hager', name: 'F1' }), part('p2', 1.5, { type: 'kommt-spaeter' })); f.wires.push(wire('d1', '@', 'p1'), wire('d2', 'p1', 'p2')); };
const dropPanel = f => { rm(f, 'devices', 'v1'); f.parts = []; f.wires = []; };
const ids = (c, k) => c.p.floors[0][k].map(o => o.id).sort().join();
const withPanel = (...perms) => { const w = world(), cs = ['anna', 'ben'].map((n, i) => w.mk(n, perms[i])); cs[0].sync(); cs[0].edit(panel); cs[0].sync(); cs[1]?.sync(); return [w, ...cs]; };
test('Verteiler: Inhalt kommt unverändert an, auch unbekannte Bauteile und Lage 0', () => {
  const [w, a, b] = withPanel(); assert.equal(a.last.results.length, 0); const want = { parts: [], wires: [], devices: [] }; panel(want);
  assert.deepEqual(b.p.floors[0].parts, want.parts); assert.deepEqual(b.p.floors[0].wires, want.wires); assert.deepEqual(b.dev('v1'), want.devices[0]); assert.equal(A.stamp(b.state, b.p), 0);
  assert.equal(toProject(w.db, w.db.get('SELECT * FROM projects')).floors[0].parts.length, 2);
});
test('Verteiler: gleichzeitig Werte und Lage eines Bauteils ändern', () => {
  const [, a, b] = withPanel(); a.edit(f => (f.parts[0].amp = 10)); b.edit(f => (f.parts[0].x = 4)); a.sync(); b.sync(); a.sync();
  assert.equal(a.p.floors[0].parts[0].amp, 10); assert.equal(a.p.floors[0].parts[0].x, 4);
});
test('Verteiler löschen nimmt den Inhalt mit, ein Bauteil seine Verdrahtung', () => {
  const [, a, b] = withPanel(); a.edit(f => rm(f, 'parts', 'p2')); a.sync(); b.sync(); assert.equal(ids(b, 'parts'), 'p1'); assert.equal(ids(b, 'wires'), 'd1'); assert.equal(ids(a, 'wires'), 'd1');
  a.edit(f => rm(f, 'devices', 'v1')); a.sync(); b.sync(); for (const c of [a, b]) { assert.equal(ids(c, 'parts') + ids(c, 'wires'), ''); assert.equal(c.last.results.length, 0); }
});
test('Verteiler: Bearbeiten gewinnt gegen Löschen, der ganze Inhalt kommt zurück', () => {
  let [, a, b] = withPanel(); a.edit(dropPanel); b.edit(f => (f.parts[0].note = 'wichtig')); a.sync(); b.sync(); a.sync();
  for (const c of [a, b]) { assert.equal(ids(c, 'parts'), 'p1,p2'); assert.equal(ids(c, 'wires'), 'd1,d2'); assert.ok(c.dev('v1')); }
  [, a, b] = withPanel(); a.edit(dropPanel); b.edit(f => (f.parts[0].note = 'wichtig')); b.sync(); a.sync();
  assert.equal(a.last.results[0].r, 'kept'); assert.equal(ids(a, 'parts'), 'p1,p2'); assert.equal(ids(a, 'wires'), 'd1,d2'); assert.equal(a.p.floors[0].parts[0].note, 'wichtig');
});
test('Verteiler: Raum löschen und Rechte', () => {
  let [, a, b] = withPanel(); a.edit(f => { dropRoom(f, 'bad'); }); a.sync(); b.sync(); assert.equal(a.last.results.length, 0); assert.equal(ids(b, 'parts') + ids(b, 'wires'), ''); assert.equal(b.room('bad'), undefined);
  [, a, b] = withPanel(undefined, { ...ALL, strom: 1 }); assert.equal(ids(b, 'parts'), 'p1,p2'); b.edit(f => { f.parts[0].amp = 99; f.parts.push(part('p3', 5)); rm(f, 'wires', 'd1'); }); b.sync(); assert.equal(b.last.results.filter(r => r.r === 'denied').length, 3); assert.equal(ids(b, 'parts'), 'p1,p2'); assert.equal(ids(b, 'wires'), 'd1,d2');
  [, a, b] = withPanel(undefined, { ...ALL, strom: 0 }); assert.equal(ids(b, 'parts') + ids(b, 'wires'), ''); assert.ok(!JSON.stringify(b.last).includes('Hager'));
});
test('Ältere App ohne Verteiler löscht nichts und bekommt nach dem Update alles', () => {
  const [, a] = withPanel(), w2 = withPanel()[0]; void a; const c = w2.mk('carl'), old = b => { const { kinds, ...x } = b; void kinds; return x; };
  let s = c.send(old); assert.ok(s.res.changes.every(x => x.k !== 'part' && x.k !== 'wire')); assert.ok(!s.res.pv.includes('+')); const n = w2.db.get('SELECT count(*) n FROM obj WHERE del=0').n;
  c.send(b => ({ ...old(b), epoch: s.res.epoch, since: s.res.rev, pv: s.res.pv, ops: [{ id: 'p1', k: 'part', f: 'eg', del: 1 }] })); assert.equal(w2.db.get('SELECT count(*) n FROM obj WHERE del=0').n, n);
  const { sent, res } = c.send(b => ({ ...b, epoch: s.res.epoch, since: s.res.rev, pv: s.res.pv })); assert.equal(res.full, true); c.p = A.finish(c.state, sent, c.p, res); assert.equal(ids(c, 'parts'), 'p1,p2');
});
test('Älterer Server ohne Verteiler: die App behält ihren Inhalt', () => {
  const w = world(), a = w.mk('anna'); a.sync(); a.edit(panel); const { sent, res } = a.send(({ kinds, ...b }) => ({ ...b, ops: b.ops.map(o => { const { rows, te, ...set } = o.set; return { ...o, set }; }) })); delete res.kinds;
  a.p = A.finish(a.state, sent, a.p, res); assert.equal(ids(a, 'parts'), 'p1,p2'); assert.equal(a.dev('v1').rows, 3); a.sync(); const b = w.mk('ben'); b.sync(); assert.equal(ids(b, 'wires'), 'd1,d2'); assert.equal(b.dev('v1').te, 12);
});
test('Verteiler: ungültige Bauteile und Verdrahtung werden verworfen', () => {
  const [, a] = withPanel(), op = (k, o) => ({ id: o.id, k, f: 'eg', neu: 1, g: Object.keys(A.groupsOf(k)), set: o });
  const { res } = a.send(b => ({ ...b, ops: [op('part', part('x1', 0.3)), op('part', part('x2', 1, { row: 20 })), op('part', part('x3', 1, { panel: 'nix' })), op('part', part('x6', 1, { panel: 'bad' })), op('wire', wire('x4', 'p1', 'nix')), op('wire', { ...wire('x5', 'p1', 'p2'), b: null })] }));
  assert.deepEqual(res.results.map(r => r.r).sort(), ['gone', 'gone', 'gone', 'invalid', 'invalid', 'invalid']); assert.equal(res.changed, false);
});
// ---- Fotos ----
const photo = (id, o = {}) => ({ id, room: 'bad', edge: 0, note: '', at: 1798635317517, w: 1600, h: 1200, ...o });
const old = ks => ({ kinds, ...b }) => ({ ...b, kinds: kinds.filter(k => !ks.includes(k)) });
test('Fotos: alle sehen sie, bearbeiten darf, wer irgendeinen Bereich bearbeiten darf', () => {
  const w = world(), a = w.mk('anna'), b = w.mk('ben', { ...A.fullPerms(0), wasser: 2 }), c = w.mk('carl', A.fullPerms(1)); a.sync(); a.edit(f => f.photos.push(photo('f1'))); a.sync(); b.sync(); c.sync();
  assert.deepEqual(c.p.floors[0].photos, [photo('f1')]); b.edit(f => { f.photos[0].note = 'Steigleitung'; f.photos.push(photo('f2', { edge: 3 })); }); b.sync(); assert.equal(b.last.results.length, 0);
  c.edit(f => { f.photos[0].note = 'x'; }); c.sync(); assert.equal(c.last.results[0].r, 'denied'); assert.equal(ids(c, 'photos'), 'f1,f2'); assert.equal(c.p.floors[0].photos[0].note, 'Steigleitung');
  const { res } = a.send(x => ({ ...x, ops: [{ id: 'f3', k: 'photo', f: 'eg', neu: 1, g: ['pos', 'bild'], set: { room: 'nix', edge: 0, at: 1, w: 1, h: 1 } }, { id: 'f4', k: 'photo', f: 'eg', neu: 1, g: ['pos'], set: { room: 'bad', edge: 0 } }] })); assert.deepEqual(res.results.map(r => r.r), ['gone', 'invalid']);
});
test('Fotos: Raum löschen nimmt sie mit, eine ältere App löscht keine ungesehenen', () => {
  const w = world(), a = w.mk('anna'), o = w.mk('otto'); a.sync(); a.edit(f => f.photos.push(photo('f1'), photo('f2', { edge: 3 }))); a.sync();
  const go = () => { const { sent, res } = o.send(old(['photo'])); o.p = A.finish(o.state, sent, o.p, res); return res; };
  assert.ok(go().changes.every(x => x.k !== 'photo')); o.edit(f => dropRoom(f, 'bad')); const r = go(); assert.match(r.results.find(x => x.k === 'room').message, /App aktualisieren/); assert.ok(o.room('bad'));
  o.edit(() => o.room('bad').pts.pop()); go(); a.sync(); assert.equal(a.p.floors[0].photos[1].edge, 0);
  a.edit(f => { dropRoom(f, 'bad'); f.photos = []; }); a.sync(); assert.equal(a.last.results.length, 0); assert.equal(a.room('bad'), undefined); o.sync(); assert.equal(ids(o, 'photos'), '');
});
test('Server mit Verteiler, aber ohne Fotos: die App behält die Fotos', () => {
  const w = world(), a = w.mk('anna'); a.sync(); a.edit(f => { panel(f); f.photos.push(photo('f1')); }); const { sent, res } = a.send(old(['photo'])); assert.deepEqual(res.kinds, A.KINDS.filter(k => k !== 'photo'));
  a.p = A.finish(a.state, sent, a.p, res); assert.equal(ids(a, 'photos'), 'f1'); a.edit(f => rm(f, 'parts', 'p2')); a.sync(); assert.equal(ids(a, 'photos'), 'f1'); assert.equal(ids(a, 'parts'), 'p1'); const b = w.mk('ben'); b.sync(); assert.equal(ids(b, 'photos'), 'f1');
});
test('Zufälliges paralleles Arbeiten endet bei allen im selben gültigen Stand', () => {
  let s = 7; const rnd = n => ((s = (s * 48271) % 2147483647) % n);
  for (let round = 0; round < 60; round++) {
    const w = world(), cs = ['a', 'b', 'c'].map(n => w.mk(n)); cs.forEach(c => c.sync()); let n = 0;
    for (let i = 0; i < 60; i++) { const c = cs[rnd(3)];
      if (rnd(4) === 0) { rnd(5) ? c.sync() : c.send(); continue; }
      c.edit(f => { const R = f.rooms, r = R[rnd(R.length || 1)], d = f.devices[rnd(f.devices.length || 1)];
        const v = f.devices.find(q => q.type === 'verteiler'), P = v ? f.parts.filter(q => q.panel === v.id) : [], t = P[rnd(P.length || 1)], id = 'e' + round + '_' + n++;
        switch (rnd(13)) {
          case 12: if (t) { const m = f.tests.find(q => q.part === t.id); if (m) m.zs = rnd(50) / 10; else f.tests.push({ id: 't-' + t.id, panel: v.id, part: t.id, rpe: 0.3 }); } break;
          case 7: if (r) f.devices.push({ id, type: 'verteiler', room: r.id, edge: 0, off: 50, z: 120, circuit: '', note: '', rows: 2, te: 12 }); break;
          case 8: if (v) f.parts.push(part(id, rnd(20) / 2, { panel: v.id })); break;
          case 9: if (P.length > 1) f.wires.push({ ...wire(id, P[0].id, P[1].id), panel: v.id }); break;
          case 10: if (t) t.amp = rnd(60) + 1; break;
          case 11: if (t) { rm(f, 'parts', t.id); if (rnd(2)) f.wires = f.wires.filter(q => q.a.p !== t.id && q.b.p !== t.id); } break;
          case 0: if (r) f.devices.push({ id: 'n' + round + '_' + n++, type: 'spot', room: r.id, x: r.pts[0].x + 20, y: r.pts[0].y + 20, rot: 0, z: 0, circuit: '', note: '' }); break;
          case 1: if (d) rm(f, 'devices', d.id); break;
          case 2: if (d) d.note = 'n' + i; break;
          case 3: if (r) { const dx = rnd(9) * 10; r.pts.forEach(p => (p.x += dx)); f.devices.forEach(q => q.room === r.id && q.edge == null && (q.x += dx)); } break;
          case 4: if (r) dropRoom(f, r.id); break;
          case 5: f.rooms.push(room('r' + round + '_' + n++, rnd(50) * 10)); break;
          case 6: if (d && d.edge != null) d.off = 10 + rnd(300); break;
        } }); }
    cs.forEach(c => c.sync()); cs.forEach(c => c.sync());
    const norm = c => JSON.stringify([...A.toFlat(c.p).values()].sort((x, y) => (x.id < y.id ? -1 : 1)));
    assert.equal(norm(cs[0]), norm(cs[1])); assert.equal(norm(cs[1]), norm(cs[2]));
    const f = cs[0].p.floors[0]; for (const o of [...f.devices, ...f.openings]) assert.ok(f.rooms.some(r => r.id === o.room));
    for (const o of f.tests) assert.ok(f.parts.some(q => q.id === o.part)); for (const o of [...f.parts, ...f.wires, ...f.tests]) assert.ok(f.devices.some(d => d.id === o.panel)); for (const o of f.wires) for (const e of [o.a.p, o.b.p]) assert.ok(e === '@' || f.parts.some(q => q.id === e));
    const server = toProject(w.db, w.db.get('SELECT * FROM projects')); assert.equal(norm({ p: server }), norm(cs[0]));
  }
});

// ---- Messwerte des Prüfprotokolls ----
const mess = (part, o = {}) => ({ id: 't-' + part, panel: 'v1', part, ...o });
const withTests = () => { const r = withPanel(); r[1].edit(f => (f.tests = [mess('p1', { iso: 999, isoUp: 1, note: 'ok' }), mess('p2', { zs: 0.5 }), { ...mess('@'), id: 't-v1', kind: 'erst' }])); r[1].sync(); r[2].sync(); return r; };
test('Messwerte: kommen an, verschiedene Werte am selben Stromkreis bleiben beide', () => {
  const [, a, b] = withTests(); assert.equal(a.last.results.length, 0); assert.equal(ids(b, 'tests'), 't-p1,t-p2,t-v1'); assert.equal(A.stamp(b.state, b.p), 0);
  a.edit(f => (f.tests[0].rpe = 0.3)); b.edit(f => (f.tests[0].zs = 0.9)); a.sync(); b.sync(); a.sync(); const t = a.p.floors[0].tests.find(t => t.id === 't-p1'); assert.equal(t.rpe, 0.3); assert.equal(t.zs, 0.9); assert.equal(t.isoUp, 1);
});
test('Messwerte: zwei Geräte messen offline zum ersten Mal denselben Stromkreis', () => {
  const [, a, b] = withPanel(); a.edit(f => (f.tests = [mess('p1', { rpe: 0.2 })])); b.edit(f => (f.tests = [mess('p1', { iso: 500 })])); a.sync(); b.sync(); a.sync();
  for (const c of [a, b]) { assert.equal(ids(c, 'tests'), 't-p1'); assert.equal(c.p.floors[0].tests[0].rpe, 0.2); assert.equal(c.p.floors[0].tests[0].iso, 500); }
});
test('Messwerte: gehen mit dem Bauteil und dem Verteiler weg und kommen mit ihm zurück', () => {
  let [, a, b] = withTests(); a.edit(f => { rm(f, 'parts', 'p2'); }); a.sync(); b.sync(); assert.equal(ids(b, 'tests'), 't-p1,t-v1');
  a.edit(f => { rm(f, 'devices', 'v1'); }); a.sync(); b.sync(); for (const c of [a, b]) { assert.equal(ids(c, 'tests'), ''); assert.equal(c.last.results.length, 0); }
  [, a, b] = withTests(); a.edit(f => { dropPanel(f); f.tests = []; }); b.edit(f => (f.tests[0].rpe = 0.4)); a.sync(); b.sync(); a.sync();
  for (const c of [a, b]) { assert.equal(ids(c, 'tests'), 't-p1,t-p2,t-v1'); assert.equal(ids(c, 'parts'), 'p1,p2'); }
});
test('Messwerte: Server ohne diese Art nimmt sie der App nicht weg, ausgenommen gelöschte Stromkreise', () => {
  const [, a, b] = withPanel(), old = c => { const { sent, res } = c.send(x => ({ ...x, kinds: x.kinds.filter(k => k !== 'test') })); c.p = A.finish(c.state, sent, c.p, res); };
  a.edit(f => (f.tests = [mess('p1', { rpe: 0.2 }), mess('p2', { rpe: 0.3 })])); old(a); assert.equal(ids(a, 'tests'), 't-p1,t-p2');
  b.edit(f => rm(f, 'parts', 'p2')); b.sync(); old(a); assert.equal(ids(a, 'tests'), 't-p1'); a.sync(); b.sync(); assert.equal(ids(b, 'tests'), 't-p1');
});

// ---- Bestand und Umbau ----
// RS_ALT=<Ordner mit Stand 2.7.2> nimmt für die ältere Seite den echten alten Code, sonst einen Nachbau mit denselben Regeln.
const ALT = process.env.RS_ALT, oldSync = ALT ? (await import(ALT + '/server/src/sync.js')).runSync : (db, who, body, t) => {
  const LATE = ['bau', 'blind', 'umbau', 'teile', 'farbe', 'platte', 'griff', 'form', 'stair', 'ord', 'steig', 'kabel', 'lage', 'rohr', 'schlitz'], bad = o => o.k === 'opening' && o.set?.type === 'wand', { can, ...res } = runSync(db, who, { ...body, ops: body.ops.filter(o => !bad(o)).map(o => (o.g ? { ...o, g: o.g.filter(g => !LATE.includes(g)) } : o)) }, t); void can;
  return { ...res, results: [...res.results, ...body.ops.filter(bad).map(o => ({ id: o.id, k: o.k, r: 'invalid', message: 'Eine Änderung war ungültig und wurde verworfen.' }))] };
};
const wand = (id, more = {}) => ({ id, type: 'wand', room: 'bad', edge: 1, off: 150, w: 300, h: 250, sill: 0, hinge: 0, side: 0, ...more });
/** Ein Gerät, dessen Server wechseln kann. */
function phone(w, name, A2 = A) {
  w.db.run("INSERT INTO users(id,user,name,pass,created) VALUES(?,?,?,'',1)", name, name, name);
  const c = { state: A2.newState(), p: { ...start(), floors: [] }, server: runSync, sync() { const t = w.tick(1), { sent, body } = A2.prepare(c.state, c.p, t); if (!c.state.epoch) body.ops = []; c.body = body; c.last = JSON.parse(JSON.stringify(w.db.tx(() => c.server(w.db, { user: { id: name, name }, session: name, project: w.db.get('SELECT * FROM projects'), perms: ALL }, body, t)))); c.p = A2.finish(c.state, sent, c.p, c.last); return c; },
    edit(fn) { fn(c.p.floors[0], c.p); A2.stamp(c.state, c.p, w.tick(10)); return c; }, get f() { return c.p.floors[0]; } };
  return c;
}
const mark = (f, p) => { p.umbau = 1; Object.assign(f.devices[0], { bau: 'alt', blind: 1 }); f.openings[0].bau = 'weg'; f.lines[0].bau = 'alt'; f.openings.push(wand('wa', { bau: 'weg' })); };
const marks = c => [c.p.umbau, c.f.devices[0].bau, c.f.devices[0].blind, c.f.openings.find(o => o.id === 'o1').bau, c.f.lines[0].bau, c.f.openings.find(o => o.id === 'wa')?.bau], FULL = [1, 'alt', 1, 'weg', 'alt', 'weg'];

test('Umbau: Angaben und Wandstücke kommen beim anderen an, auch das Zurücknehmen', () => {
  const w = world(), a = phone(w, 'anna').sync(), b = phone(w, 'ben').sync(); a.edit(mark).sync(); assert.equal(a.last.results.length, 0); b.sync(); assert.deepEqual(marks(b), FULL); assert.equal(A.stamp(a.state, a.p), 0);
  b.edit(f => { delete f.devices[0].bau; delete f.devices[0].blind; rm(f, 'openings', 'wa'); }).sync(); a.sync(); assert.ok(!('bau' in a.f.devices[0]) && !('blind' in a.f.devices[0])); assert.ok(!a.f.openings.some(o => o.type === 'wand'));
  a.edit(f => (f.devices[0].bau = 'quatsch')).sync(); assert.equal(a.last.results[0].r, 'invalid');
});
test('Umbau: älterer Server verwirft nichts auf dem Handy, nach seinem Update geht alles hinüber', () => {
  const w = world(), a = phone(w, 'anna'), b = phone(w, 'ben'); a.server = b.server = oldSync; a.sync(); b.sync(); a.edit(mark).sync(); assert.equal(a.last.results.length, 0); assert.deepEqual(marks(a), FULL); assert.ok(!JSON.stringify(a.body.ops).includes('bau'));
  b.edit(f => (f.devices[0].note = 'von Ben')).sync(); a.edit(f => { f.devices[0].off = 222; f.openings.find(o => o.id === 'wa').w = 200; rm(f, 'openings', 'o1'); f.openings.push(wand('wb')); }).sync(); assert.equal(a.f.devices[0].note, 'von Ben'); a.edit(f => rm(f, 'openings', 'wb')).sync(); assert.equal(a.last.results.length, 0); assert.deepEqual(a.f.openings.map(o => [o.id, o.w]), [['wa', 200]]); assert.equal(a.f.devices[0].bau, 'alt');
  a.server = b.server = runSync; a.sync(); assert.equal(a.f.openings[0].w, 200); assert.ok(A.stamp(a.state, a.p) > 0); a.sync(); assert.equal(A.stamp(a.state, a.p), 0); b.sync(); assert.equal(b.f.openings[0].w, 200); assert.equal(b.f.devices[0].bau, 'alt'); assert.equal(b.f.devices[0].off, 222); assert.equal(b.p.umbau, 1);
});
test('Umbau: Wandstück während der Übertragung geändert, bei altem und neuem Server', () => {
  for (const server of [oldSync, runSync]) { const w = world(), a = phone(w, 'a').sync(); a.server = server; a.sync(); a.edit(mark); const { sent, body } = A.prepare(a.state, a.p, w.tick(1)), res = w.db.tx(() => server(w.db, { user: { id: 'a', name: 'a' }, session: 'a', project: w.db.get('SELECT * FROM projects'), perms: ALL }, body, w.tick(1))); a.edit(f => (f.openings.find(o => o.id === 'wa').w = 120)); a.p = A.finish(a.state, sent, a.p, res); assert.equal(a.f.openings.find(o => o.id === 'wa').w, 120); assert.deepEqual(marks(a), FULL); }
});
test('Umbau: ältere App ändert und löscht, ohne die neuen Angaben zu verlieren', { skip: !ALT && 'braucht RS_ALT' }, async () => {
  const O = await import(ALT + '/web/src/abgleich.js'), w = world(), a = phone(w, 'anna').sync(), o = phone(w, 'otto', O).sync(); a.edit(mark).sync(); o.sync(); assert.ok(!o.f.openings.some(q => q.type === 'wand')); o.edit((f, p) => { f.devices[0].off = 123; f.openings[0].w = 90; f.lines[0].note = 'x'; p.std.dose = 33; }).sync(); assert.equal(o.last.results.length, 0); a.sync(); assert.deepEqual(marks(a), FULL); assert.equal(a.f.devices[0].off, 123); assert.equal(a.p.std.dose, 33);
  o.edit(f => { rm(f, 'rooms', 'bad'); rm(f, 'openings', 'o1'); f.devices = f.devices.filter(d => d.room !== 'bad'); }).sync(); assert.equal(o.last.results[0].r, 'kept'); a.sync(); assert.ok(a.f.rooms.some(r => r.id === 'bad')); assert.ok(a.f.openings.some(q => q.id === 'wa')); assert.ok(o.f.rooms.some(r => r.id === 'bad'));
  o.edit(f => rm(f, 'openings', 'o1')).sync(); a.sync(); assert.deepEqual(a.f.openings.map(q => q.id), ['wa']);
});
test('App-Update: bisher unbekannte Bauarten erscheinen, statt als gelöscht zu gelten', () => {
  const w = world(), a = phone(w, 'anna').sync(), o = phone(w, 'otto').sync(); a.edit(mark).edit(f => f.devices.push({ id: 'c1', type: 'cee16', room: 'bad', edge: 0, off: 50, z: 100, circuit: '', note: '' })).sync(); o.sync();
  // Stand einer älteren App: kennt Wandstück und CEE-Dose nicht, hat w1 offline gelöscht
  rm(o.f, 'devices', 'w1'); A.stamp(o.state, o.p, w.tick(1)); for (const k of ['sig', 'hid', 'can']) delete o.state[k]; rm(o.f, 'openings', 'wa'); rm(o.f, 'devices', 'c1');
  o.edit(f => (f.devices[0].off = 77)); o.sync().sync(); a.sync(); for (const c of [a, o]) { assert.ok(c.f.openings.some(q => q.id === 'wa')); assert.ok(c.f.devices.some(q => q.id === 'c1')); assert.ok(!c.f.devices.some(q => q.id === 'w1')); assert.equal(c.f.devices[0].off, 77); }
  o.edit(f => rm(f, 'openings', 'wa')).sync(); a.sync(); assert.ok(!a.f.openings.some(q => q.id === 'wa'));
});

// ---- Möbel und Küchenzeilen ----
// Server 2.4.0: kennt den Umbau, aber noch keine Möbelfelder
const sync24 = (db, who, body, t) => { const M = ['teile', 'farbe', 'platte', 'griff'], r = runSync(db, who, { ...body, ops: body.ops.map(o => (o.g ? { ...o, g: o.g.filter(g => !M.includes(g)) } : o)) }, t); return { ...r, can: ['umbau'] }; };
const kitchen = { teile: [{ k: 'spuele', w: 60 }, { k: 'u3', w: 80 }], farbe: '#AABBCC', platte: 'eiche', griff: 'neu-und-unbekannt' }, look = c => (({ teile, farbe, platte, griff }) => ({ teile, farbe, platte, griff }))(c.f.devices.find(d => d.id === 's1'));
test('Möbel: Felder kommen an, getrennte Änderungen bleiben, Unsinn wird verworfen', () => {
  const w = world(), a = phone(w, 'anna').sync(), b = phone(w, 'ben').sync(); a.edit(f => Object.assign(f.devices[0], structuredClone(kitchen))).sync(); b.sync(); assert.deepEqual(look(b), kitchen);
  a.edit(f => (f.devices[0].farbe = '#000000')); b.edit(f => f.devices[0].teile.push({ k: 'herd', w: 60 })); a.sync(); b.sync(); a.sync(); for (const c of [a, b]) { assert.equal(look(c).farbe, '#000000'); assert.equal(look(c).teile.length, 3); }
  for (const t of [[], [{ k: 'X y', w: 60 }], [{ k: 'a', w: 4 }], Array(25).fill({ k: 'a', w: 60 })]) assert.equal(A.clean('device', { type: 'sofa', x: 1, y: 1, teile: t }), null); assert.deepEqual(A.clean('device', { type: 'sofa', x: 1, y: 1, teile: [{ k: 'a', w: 60, z: 1 }] }).teile, [{ k: 'a', w: 60 }]);
});
test('Möbel: Server 2.4.0 nimmt Umbau an, Möbelfelder warten auf dem Handy bis zu seinem Update', () => {
  const w = world(), a = phone(w, 'anna'), b = phone(w, 'ben'); a.server = b.server = sync24; a.sync(); b.sync(); a.edit((f, p) => { mark(f, p); Object.assign(f.devices[0], structuredClone(kitchen)); }).sync(); assert.equal(a.last.results.length, 0); b.sync(); assert.deepEqual(marks(b), FULL); assert.equal(look(b).teile, undefined); assert.deepEqual(look(a), kitchen);
  b.edit(f => { delete f.devices[0].bau; rm(f, 'openings', 'wa'); }).sync(); a.sync(); assert.equal(a.f.devices[0].bau, undefined); assert.ok(!a.f.openings.some(o => o.id === 'wa')); assert.deepEqual(look(a), kitchen);
  a.server = b.server = runSync; a.sync().sync(); b.sync(); assert.deepEqual(look(b), kitchen); assert.equal(A.stamp(a.state, a.p), 0);
});

test('Treppe: Form kommt als Ganzes an, wartet bei älterem Server, Unsinn wird verworfen', () => {
  const w = world(), a = phone(w, 'anna'), b = phone(w, 'ben'), st = { art: 'viertel', n: 16, a: 27, dir: 'r', offen: 0 }, get = c => c.f.devices.find(d => d.id === 't1')?.stair; a.server = b.server = oldSync; a.sync(); b.sync();
  a.edit(f => f.devices.push({ id: 't1', type: 'treppe', room: 'bad', x: 200, y: 150, rot: 0, z: 0, w: 90, d: 300, h: 250, circuit: '', note: '', stair: { ...st } })).sync(); b.sync(); assert.equal(a.last.results.length, 0); assert.deepEqual(get(a), st); assert.equal(get(b), undefined); assert.equal(b.f.devices.at(-1).w, 90);
  a.server = b.server = runSync; a.sync().sync(); b.sync(); assert.deepEqual(get(b), st); b.edit(f => (f.devices.at(-1).stair = { art: 'gerade', n: 15 })).sync(); a.sync(); assert.deepEqual(get(a), { art: 'gerade', n: 15 });
  for (const x of [[], {}, { A: 1 }, { a: -1 }, { a: 5001 }, { a: { b: 1 } }, { a: 'x'.repeat(21) }, JSON.parse('{"__proto__":1}')]) assert.equal(A.clean('device', { type: 'treppe', x: 1, y: 1, stair: x }), null);
});

test('Stockwerke: Reihenfolge, Durchbruch und Kabel kommen an und warten bei älterem Server', () => {
  const w = world(), a = phone(w, 'anna'), b = phone(w, 'ben'), order = c => c.p.floors.map(f => f.id).join(), line = (id, x) => ({ id, type: 'nym315', note: '', pts: [{ x, y: 0 }, { x, y: 50 }], kabel: 'kab1' }); a.server = b.server = oldSync; a.sync(); b.sync();
  a.edit((f, p) => { f.devices[0].steig = 'st1'; f.lines.push(line('k2', 5)); p.floors.unshift({ id: 'ug', name: 'Keller', ord: 0, rooms: [], openings: [], devices: [], lines: [line('k3', 9)], parts: [], wires: [], tests: [], photos: [] }); f.ord = 1; }).sync(); assert.equal(a.last.results.length, 0); assert.equal(order(a), 'ug,eg'); b.sync(); assert.equal(order(b), 'eg,ug');
  a.server = b.server = runSync; a.sync().sync(); b.sync(); assert.equal(order(b), 'ug,eg'); assert.equal(b.p.floors[1].devices[0].steig, 'st1'); assert.deepEqual(b.p.floors.map(f => f.lines.find(l => l.kabel)?.id), ['k3', 'k2']); assert.equal(A.stamp(b.state, b.p), 0);
  b.edit((f, p) => { p.floors[0].ord = 5; p.floors.reverse(); }).sync(); a.sync(); assert.equal(order(a), 'eg,ug');
  a.edit((f, p) => p.floors.push({ id: 'x1', name: 'ohne', rooms: [], openings: [], devices: [], lines: [] }, { id: 'x2', name: 'ohne', rooms: [], openings: [], devices: [], lines: [] })).sync(); b.sync(); assert.equal(order(b), 'eg,ug,x1,x2'); assert.equal(order(a), 'eg,ug,x1,x2');
  assert.equal(A.clean('floor', { ord: NaN }), null); assert.equal(A.clean('floor', { ord: 0 }).ord, 0); assert.equal(A.clean('line', { type: 'nym315', pts: [{ x: 1, y: 1 }, { x: 2, y: 1 }], kabel: '../x' }), null);
});

test('Garten: Form kommt an, wartet bei älterem Server, Rechte wie Geräte und Möbel', () => {
  const w = world(), a = phone(w, 'anna'), b = phone(w, 'ben'), form = [{ x: -200, y: -100 }, { x: 200, y: -100 }, { x: 0, y: 150 }], get = c => c.f.devices.find(d => d.id === 'g1'); a.server = b.server = oldSync; a.sync(); b.sync();
  a.edit(f => { f.devices.push({ id: 'g1', type: 'rasen', room: null, x: -900, y: 50, rot: 0, z: 0, w: 400, d: 250, circuit: '', note: '', form }); f.lines.push({ id: 'e1', type: 'nyy325', note: '', pts: [{ x: 0, y: 0 }, { x: -500, y: 0 }] }); }).sync(); b.sync(); assert.equal(a.last.results.length, 0); assert.deepEqual(get(a).form, form); assert.equal(get(b).form, undefined);
  a.server = b.server = runSync; a.sync().sync(); b.sync(); assert.deepEqual(get(b), get(a)); assert.equal(get(b).room, null); assert.equal(A.stamp(a.state, a.p), 0);
  const g = w.mk('gina', { ...A.fullPerms(0), geraet: 2 }), s = w.mk('sven', { ...A.fullPerms(0), strom: 2 }); g.sync(); s.sync(); assert.ok(g.dev('g1')); assert.equal(g.line('e1'), undefined); assert.equal(s.dev('g1'), undefined); assert.ok(s.line('e1')); g.edit(() => (g.dev('g1').form[0].x = -250)); g.sync(); assert.equal(g.last.results.length, 0); b.sync(); assert.equal(get(b).form[0].x, -250);
  assert.deepEqual(A.clean('device', { type: 'rasen', x: 1, y: 1, form: form.map(q => ({ ...q, z: 1 })) }).form, form); for (const x of [[], form.slice(1), [1, 2, 3], [{ x: 1 }, ...form]]) assert.equal(A.clean('device', { type: 'rasen', x: 1, y: 1, form: x }), null);
});

test('Verlegeart: kommt an, lässt sich zurücknehmen, wartet bei älterem Server, Unsinn wird verworfen', () => {
  const w = world(), a = phone(w, 'anna'), b = phone(w, 'ben'), get = c => (({ lage, rohr, schlitz }) => [lage, rohr, schlitz])(c.f.lines[0]); a.server = b.server = oldSync; a.sync(); b.sync();
  a.edit(f => Object.assign(f.lines[0], { lage: 'ap', rohr: 1 })).sync(); b.sync(); assert.equal(a.last.results.length, 0); assert.deepEqual(get(a), ['ap', 1, undefined]); assert.deepEqual(get(b), [undefined, undefined, undefined]);
  a.server = b.server = runSync; a.sync().sync(); b.sync(); assert.deepEqual(get(b), ['ap', 1, undefined]); b.edit(f => delete f.lines[0].lage); a.edit(f => (f.lines[0].schlitz = 1)); b.sync(); a.sync(); b.sync(); for (const c of [a, b]) assert.deepEqual(get(c), [undefined, 1, 1]); assert.equal(A.stamp(a.state, a.p), 0);
  const l = { type: 'nym315', pts: [{ x: 1, y: 1 }, { x: 2, y: 1 }] }; for (const x of [{ lage: 'up' }, { lage: 1 }, { rohr: 2 }, { schlitz: true }]) assert.equal(A.clean('line', { ...l, ...x }), null); assert.equal(A.clean('line', { ...l, lage: 'kanal' }).lage, 'kanal');
});
