import test from 'node:test'; import assert from 'node:assert/strict';
import * as M from '../src/model.js'; import { demoProject } from '../src/demo.js'; import { layPower, layBetween, needsPower, powered, isPower } from '../src/verlegen.js'; import { edge, project, inside, segDist } from '../src/geom.js'; import { bands } from '../src/norm.js';

const wallDist = (r, p) => Math.min(...r.pts.map((a, i) => segDist(p, a, r.pts[(i + 1) % r.pts.length])));
const roomOf = l => l.note.split(':')[0];
// Jeder Punkt einer Stromleitung liegt an einer Wand, in der Mauer oder frei im Zielraum, aber nie quer in einem anderen Raum. Nur den Flur dürfen Zuleitungen in der Decke kreuzen
function checkPaths(f) {
  for (const l of f.lines.filter(isPower)) { const q = M.linePts(f, l);
    for (let i = 1; i < q.length; i++) for (let k = 0; k <= 20; k++) { const p = { x: q[i - 1].x + (q[i].x - q[i - 1].x) * k / 20, y: q[i - 1].y + (q[i].y - q[i - 1].y) * k / 20 }, r = f.rooms.find(r => inside(p, r.pts));
      if (r && wallDist(r, p) > 40 && r.name !== 'Flur') assert.equal(r.name, roomOf(l), `${l.note} läuft quer durch ${r.name}`); if (!r) assert.ok(f.rooms.some(r => wallDist(r, p) < 50), `${l.note} läuft ins Freie`); } }
}
const house = () => { const p = M.newProject('T'), f = p.floors[0], R = (name, ...a) => M.addRoom(f, { name, pts: M.rect(...a), height: 250 }); R('Flur', 0, 0, 800, 150); R('Links', 0, 161.5, 390, 400); R('Rechts', 401.5, 161.5, 398.5, 400); return { p, f, dev: (t, x, y) => M.addDevice(f, t, { x, y }) }; };

test('Beispielwohnung: alles angeschlossen, jeder Raum mit eigener Zuleitung', () => {
  const f = demoProject().floors[0], on = powered(f); assert.deepEqual(f.devices.filter(d => needsPower(d) && !on.has(d.id)), []); checkPaths(f);
  const box = f.devices.find(d => d.type === 'verteiler').id, feeds = f.lines.filter(l => isPower(l) && l.pts[0].dev === box);
  assert.deepEqual([...new Set(feeds.map(roomOf))].sort(), ['Bad', 'Flur', 'Küche', 'Schlafzimmer', 'Wohnzimmer']); assert.equal(feeds.filter(l => l.type === 'nym525').length, 1); // der Herd hat eine eigene
  assert.ok(f.lines.every(l => l.type !== 'nym325')); // Steckdosenkreise in Wohnungen: NYM 3×1,5
  for (const l of f.lines.filter(l => isPower(l) && l.pts[0].dev !== box)) assert.ok(l.pts.filter(q => q.dev).every(q => M.byId(f.rooms, M.byId(f.devices, q.dev).room).name === roomOf(l)), l.note);
});

test('Zur Deckenlampe: senkrecht hoch an der Wand, dann gerade in der Decke', () => {
  const { f, dev } = house(); dev('verteiler', 400, 1); const s = dev('aus', 100, 163), l = dev('lampe', 200, 360); layPower(f);
  const w = f.lines.find(x => x.pts.at(-1).dev === l.id), p = M.linePath3(f, w), end = p.at(-1); assert.deepEqual([end.x, end.y, end.z], [200, 360, 249]);
  const c = p.at(-2); assert.equal(c.x, 200); assert.equal(c.z, 249); assert.ok(c.y < 166); // an der Wand geht es hoch, nicht erst an der Lampe
  for (let i = 1; i < p.length; i++) { const flat = Math.abs(p[i].z - p[i - 1].z) < 1, r = f.rooms[1], m = { x: (p[i].x + p[i - 1].x) / 2, y: (p[i].y + p[i - 1].y) / 2 }; if (flat && inside(m, r.pts) && wallDist(r, m) > 20) assert.equal(p[i].z, 249); }
  assert.ok(p.some(q => q.z === M.devZ(f, s)) && p.some(q => q.z >= 205 && q.z <= 240));
});

test('Auch von Hand quer gezeichnete Leitungen laufen in der Decke, Bodendosen im Boden', () => {
  const { f, dev } = house(), a = dev('aus', 1, 360), l = dev('pendel', 200, 360), b = dev('bodendose', 300, 500); const z = pts => M.linePath3(f, { type: 'nym315', pts }).map(q => Math.round(q.z));
  assert.deepEqual(z([{ dev: a.id }, { dev: l.id }]), [105, 249, 249]); assert.deepEqual(z([{ dev: a.id }, { dev: b.id }]), [105, 1, 1]);
  assert.deepEqual(M.linePath3(f, { type: 'kalt', pts: [{ x: 10, y: 200 }, { x: 300, y: 400 }] }).map(q => q.z), [5, 5]); // Wasser bleibt im Boden
});

test('Ergänzen lässt Vorhandenes stehen, Ersetzen verlegt neu', () => {
  const { f, dev } = house(); dev('verteiler', 400, 1); dev('wechsel', 60, 163); dev('steckdose', 1, 400); dev('lampe', 200, 360); dev('aus', 500, 163); dev('spot', 600, 300); dev('spot', 600, 400); layPower(f); checkPaths(f);
  const n = f.lines.length, ids = f.lines.map(l => l.id); layPower(f); assert.equal(f.lines.length, n);
  const d = dev('steckdose2', 389, 400); layPower(f); assert.deepEqual(f.lines.slice(0, n).map(l => l.id), ids); assert.equal(f.lines.length, n + 1); assert.ok(f.lines.at(-1).pts.some(q => q.dev === d.id)); assert.equal(roomOf(f.lines.at(-1)), 'Links');
  f.lines.push({ id: 'wasser', type: 'kalt', note: '', pts: [{ x: 1, y: 1 }, { x: 9, y: 9 }] }); const r = layPower(f, [f.rooms[1]], { fresh: true }); assert.ok(r.gone > 0 && f.lines.some(l => l.id === 'wasser')); assert.ok(ids.filter(i => f.lines.some(l => l.id === i)).every(i => roomOf(f.lines.find(l => l.id === i)) === 'Rechts'));
  const on = powered(f); assert.ok(f.devices.filter(needsPower).every(x => on.has(x.id))); checkPaths(f);
});

test('Ersetzen schließt auch Räume wieder an, deren Leitung mit wegfiel', () => {
  const { f, dev } = house(); const v = dev('verteiler', 400, 1), a = dev('steckdose', 100, 560), b = dev('steckdose', 700, 560); f.lines.push({ id: 'alt', type: 'nym325', note: '', pts: [v, a, b].map(d => ({ x: 0, y: 0, dev: d.id })) });
  layPower(f, [f.rooms[1]], { fresh: true }); assert.ok(!f.lines.some(l => l.id === 'alt')); assert.ok(powered(f).has(a.id) && powered(f).has(b.id)); checkPaths(f);
});

test('Ohne Sicherungskasten, ohne Nachbarraum und ohne Löschrecht', () => {
  const { f, dev } = house(); dev('steckdose', 100, 560); assert.equal(layPower(f), null); assert.equal(f.lines.length, 0); dev('verteiler', 400, 1);
  M.addRoom(f, { name: 'Insel', pts: M.rect(2000, 0, 300, 300) }); dev('steckdose', 2001, 100); const r = layPower(f); assert.deepEqual(r.lost.map(x => x.name), ['Insel']); const ids = f.lines.map(l => l.id);
  layPower(f, f.rooms, { fresh: true, may: () => false }); assert.deepEqual(f.lines.map(l => l.id), ids);
});

test('Netzwerk folgt den Wänden und liegt neben dem Strom', () => {
  const { f, dev } = house(), a = dev('router', 700, 1), b = dev('lan', 100, 560); assert.ok(layBetween(f, 'cat7', a, b)); const q = f.lines[0].pts; assert.equal(q[0].dev, a.id); assert.equal(q.at(-1).dev, b.id); f.lines[0].type = 'nym315'; f.lines[0].note = 'keiner:'; checkPaths(f);
});

test('Schräge und verwinkelte Räume: kein Absturz, alles angeschlossen', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 40; n++) {
    const p = M.newProject('Z'), f = p.floors[0], w = 300 + rnd() * 300, h = 300 + rnd() * 300, turn = rnd() * 1.5, rot = q => ({ x: q.x * Math.cos(turn) - q.y * Math.sin(turn), y: q.x * Math.sin(turn) + q.y * Math.cos(turn) });
    M.addRoom(f, { name: 'A', pts: M.lshape(0, 0, w, h, 120, 130).map(rot) }); M.addRoom(f, { name: 'B', pts: M.rect(0, h + 11.5, w, h).map(rot) }); M.addRoom(f, { name: 'C', pts: [{ x: w + 11.5, y: 0 }, { x: w + 300, y: 60 }, { x: w + 260, y: h }, { x: w + 11.5, y: h - 130 }].map(rot) });
    const any = (t, r) => { const e = Math.floor(rnd() * r.pts.length), E = edge(r.pts, e); return M.addDevice(f, t, rot({ x: 0, y: 0 }), { room: r.id, edge: e, off: M.fitOff(E.len, rnd() * E.len, 8), x: undefined, y: undefined }); };
    any('verteiler', f.rooms[n % 3]); for (const r of f.rooms) for (const t of ['aus', 'wechsel', 'wechsel', 'serie', 'steckdose', 'steckdose2', 'jalousie', 'wandlampe', 'herd400'].slice(0, 2 + n % 8)) any(t, r);
    for (const [x, y] of [[90, 90], [w / 2 - 70, h / 2 - 60], [60, h + 90], [w - 60, h + h - 60], [w + 90, 120], [w + 120, 180]]) { const q = rot({ x, y }); M.addDevice(f, 'spot', q); }
    const r = layPower(f); assert.deepEqual(r.lost, []); const on = powered(f); assert.deepEqual(f.devices.filter(d => needsPower(d) && M.byId(f.rooms, d.room) && !on.has(d.id)).map(d => d.type), [], `Grundriss ${n}`); for (const l of f.lines) for (const q of M.linePath3(f, l)) assert.ok(Number.isFinite(q.x + q.y + q.z));
  }
});

// Jedes Stück einer Stromleitung in 3D: waagerecht nur in einer Installationszone oder in der Decke, senkrecht nur neben Ecken, Türen und Fenstern, direkt am Bauteil oder dort, wo es in die Decke geht
function checkZones(f) {
  const holes = M.wallHoles(f), seen = { unten: 0, oben: 0, mitte: 0, decke: 0 };
  for (const l of f.lines.filter(isPower)) { const p = M.linePath3(f, l, holes);
    for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], r = f.rooms.find(r => inside(a, r.pts)) ?? f.rooms.find(r => inside(b, r.pts)), H = r?.height ?? 250, flat = Math.hypot(a.x - b.x, a.y - b.y);
      if (flat > 30) { assert.ok(Math.abs(a.z - b.z) < 1.1, `${l.note}: schräg von ${a.z} nach ${b.z}`); const z = a.z, k = z >= H - 2 ? 'decke' : z >= 15 && z <= 45 ? 'unten' : z >= H - 45.1 && z <= H - 14.9 ? 'oben' : z >= 100 && z <= 130 ? 'mitte' : null; assert.ok(k, `${l.note}: waagerecht auf ${z} cm`); seen[k]++; }
      if (flat < 1 && Math.abs(a.z - b.z) > 40 && Math.max(a.z, b.z) < H - 2) { const near = f.devices.some(d => d.edge != null && Math.hypot(M.devPos(f, d).x - a.x, M.devPos(f, d).y - a.y) < 4), ok = near || r.pts.some((_, e) => { const E = edge(r.pts, e), q = project(a, E); return Math.abs(q.dn - 2) < 1.5 && bands(E.len, holes[`${r.id}:${e}`]).some(z => q.off >= z.a - 1 && q.off <= z.b + 1); }); assert.ok(ok, `${l.note}: senkrecht außerhalb der Zonen bei ${Math.round(a.x)},${Math.round(a.y)}`); }
    } }
  return seen;
}
test('Leitungswege liegen in den Installationszonen nach DIN 18015-3', () => {
  const s = checkZones(demoProject().floors[0]); assert.ok(s.unten > 3 && s.oben > 3 && s.decke > 3 && s.mitte > 0, JSON.stringify(s));
  const { f, dev } = house(); dev('verteiler', 400, 1); M.addOpening(f, 'tuer', { x: 200, y: 163 }); M.addOpening(f, 'tuer', { x: 600, y: 163 }); M.addOpening(f, 'terrasse', { x: 200, y: 560 }); dev('aus', 260, 163); for (const [x, y] of [[40, 163], [1, 300], [30, 560], [360, 560], [389, 400], [700, 163], [420, 560]]) dev('steckdose', x, y); dev('lampe', 200, 360); layPower(f); checkZones(f); checkPaths(f);
});

test('Um eine Tür herum: unten hin, daneben hoch, oben drüber, daneben wieder runter', () => {
  const { f, dev } = house(); const o = M.addOpening(f, 'tuer2', { x: 200, y: 163 }), a = dev('steckdose', 50, 163), b = dev('steckdose', 350, 163), r = f.rooms[1], p = M.linePath3(f, { type: 'nym315', pts: [{ dev: a.id }, { dev: b.id }] });
  assert.deepEqual([...new Set(p.map(q => q.z))].sort((x, y) => x - y), [30, 220]); const up = p.filter(q => q.z === 220).map(q => q.x); assert.deepEqual(up.map(Math.round), [o.off - 75 - 15, o.off + 75 + 15].map(Math.round)); void r;
});

test('Über Fenstern: mittig zwischen Sturz und Decke, sehr hohe Fenster durch die Decke umgehen', () => {
  const run = (h, sill) => { const f = M.newFloor('E'); M.addRoom(f, { name: 'Büro', pts: M.rect(0, 0, 600, 400), height: 250 }); Object.assign(M.addOpening(f, 'fenster', { x: 300, y: 1 }), { h, sill }); const a = M.addDevice(f, 'steckdose', { x: 100, y: 1 }), b = M.addDevice(f, 'steckdose', { x: 500, y: 1 }); return Math.max(...M.linePath3(f, { type: 'nym315', pts: [{ dev: a.id }, { dev: b.id }] }).map(p => p.z)); };
  assert.equal(run(180, 10), 220); // Sturz 190: 30 cm unter der Decke
  assert.equal(run(203, 10), 231.5); // Sturz 213: 18,5 cm Luft nach oben und unten
  assert.equal(run(220, 10), 235); // Sturz 230: höchstens 15 cm unter der Decke
  assert.equal(run(230, 10), 249); // Sturz 240: durch die Decke
  assert.equal(run(150, 90), 30); // unter der Brüstung ist Platz
});
