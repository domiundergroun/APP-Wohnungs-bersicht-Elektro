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
  lines: [{ id: 'k1', type: 'nym315', note: '', pts: [{ x: 100, y: 0, dev: 's1' }, { x: 100, y: 150 }, { x: 200, y: 150, dev: 'l1' }] }] }] });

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
test('Zufälliges paralleles Arbeiten endet bei allen im selben gültigen Stand', () => {
  let s = 7; const rnd = n => ((s = (s * 48271) % 2147483647) % n);
  for (let round = 0; round < 30; round++) {
    const w = world(), cs = ['a', 'b', 'c'].map(n => w.mk(n)); cs.forEach(c => c.sync()); let n = 0;
    for (let i = 0; i < 60; i++) { const c = cs[rnd(3)];
      if (rnd(4) === 0) { rnd(5) ? c.sync() : c.send(); continue; }
      c.edit(f => { const R = f.rooms, r = R[rnd(R.length || 1)], d = f.devices[rnd(f.devices.length || 1)];
        switch (rnd(7)) {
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
    const server = toProject(w.db, w.db.get('SELECT * FROM projects')); assert.equal(norm({ p: server }), norm(cs[0]));
  }
});
