import { test } from 'node:test'; import assert from 'node:assert/strict';
import * as M from '../src/model.js'; import * as T from '../src/treppe.js'; import { stairSet, stairSheet } from '../src/treppeui.js'; import { area, union } from '../src/geom.js'; import { hasCircuit, circuitOf } from '../src/catalog.js';
import { loads } from '../src/verteiler.js'; import { csv } from '../src/export.js'; import { connected } from '../src/verbund.js'; import { drawFloor } from '../src/plan2d.js'; import * as A from '../src/abgleich.js';

const A_ = L => Math.abs(area(L)), near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, `${m ?? ''} ${a} statt ${b}`);
const room = () => { const p = M.newProject('T'), f = p.floors[0]; M.addRoom(f, { name: 'Flur', pts: M.rect(0, 0, 600, 600) }); return { p, f }; };

test('Jede Art: n − 1 Stufen ohne Lücken und Überlappung, oben genau auf der Höhe', () => {
  for (const art of Object.keys(T.ARTEN)) for (const dir of ['l', 'r']) for (const more of [{}, { n: 12 }, { n: 20, b: 120 }, { k: 0 }, { k: 30 }, { k: 3, e: 60 }, { b: 200, n: 6 }]) {
    const d = { h: 280, stair: { art, dir, ...more } }, q = T.shape(d), id = JSON.stringify(d); assert.equal(q.steps.length, q.s.n - 1, id); near(q.steps.at(-1).z + q.rise, 280, 1e-6, id);
    const sum = q.steps.reduce((s, t) => s + A_(t.pts), 0), un = union(q.steps.map(t => t.pts)).reduce((s, p) => s + A_(p.outer) - p.holes.reduce((x, h) => x + A_(h), 0), 0);
    if (!(art === 'wendel' && q.s.w > 360)) near(un, sum, sum * .01, 'Überlappung ' + id); for (const t of q.steps) { assert.ok(t.pts.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)), id); assert.ok(A_(t.pts) > 50, 'leere Stufe ' + id); }
    for (const p of q.steps.flatMap(t => t.pts)) assert.ok(Math.abs(p.x) < q.w / 2 + .1 && Math.abs(p.y) < q.d / 2 + .1, 'außerhalb ' + id);
    assert.ok(A.clean('device', { type: 'treppe', x: 0, y: 0, ...T.fields(T.spec(d)) }), id); assert.ok(!T.stairSvg(d).includes('NaN'), id); assert.ok(T.stairIcon(art, '#000').includes('<path'));
  }
});
test('Maße: gerade Treppe, Podest, Winkel, Wendeltreppe', () => {
  const g = T.shape({ h: 280, stair: { art: 'gerade', n: 16, a: 28, b: 90 } }); assert.deepEqual([g.w, g.d, g.rise, g.a], [90, 420, 17.5, 28]); assert.ok(T.rate({ h: 280, stair: { art: 'gerade', n: 16, a: 28, b: 90 } }).ok);
  assert.equal(T.shape({ h: 280, stair: { art: 'podest', n: 16, a: 28, b: 90, p: 100, k: 7 } }).d, 14 * 28 + 100); const u = T.shape({ h: 280, stair: { art: 'upodest', n: 16, a: 28, b: 90, p: 100, e: 10, k: 7 } }); assert.deepEqual([u.w, u.d], [190, 296]);
  const w = T.shape({ h: 280, stair: { art: 'wendel', dm: 200, sp: 20, w: 360 } }); assert.deepEqual([w.w, w.d], [200, 200]);
  // gewendelt: auf der Lauflinie überall gleich tief, innen nie spitz
  const v = T.shape({ h: 280, stair: { art: 'viertel', n: 16, a: 27, b: 90, k: 6 } }); near(v.a, 27, .01); assert.ok(v.inMin > 5 && v.inMin < 27, v.inMin);
});
test('Alte Treppen bleiben gerade und gleich groß', () => { const q = T.shape({ type: 'treppe', x: 0, y: 0 }); assert.deepEqual([q.s.art, q.w, q.d, q.s.h], ['gerade', 100, 300, 280]); const k = T.shape({ type: 'treppe', w: 80, d: 250, h: 260 }); assert.deepEqual([k.w, k.d], [80, 250]); });
test('Prüfung nennt zu hohe, zu kurze und innen zu schmale Stufen', () => {
  const r = s => T.rate({ h: 280, stair: s }).list.join(' '); assert.match(r({ art: 'gerade', n: 12, a: 25, b: 90 }), /zu hoch/); assert.match(r({ art: 'gerade', n: 16, a: 20, b: 70 }), /Stufentiefe.*Stufenlänge/); assert.match(r({ art: 'viertel', k: 0 }), /innen schmaler/); assert.match(r({ art: 'raumspar' }), /zusätzliche Treppe/); assert.match(r({ art: 'wendel', w: 720 }), /Kopfhöhe/);
  for (const art of Object.keys(T.ARTEN).filter(a => a !== 'raumspar')) assert.equal(r({ art }), '', 'Vorgabe ' + art);
});
test('Setzen: im Raum, an der Wand, bis zur nächsten Etage; Ändern lässt den Antritt stehen', () => {
  for (const art of Object.keys(T.ARTEN)) { const { f } = room(), d = T.place(f, { x: 90, y: 300 }, art); assert.equal(d.h, 280); const P = T.shape(d).steps.flatMap(t => T.toPlan(f, d, t.pts)); near(Math.min(...P.map(p => p.x)), 0, .6, art); assert.ok(P.every(p => p.x > -1 && p.y > -1 && p.x < 601 && p.y < 601), art); }
  const { f } = room(), d = T.place(f, { x: 300, y: 300 }, 'gerade'), foot = () => T.toPlan(f, d, T.shape(d).steps[0].front); d.y = 320; const a = foot(); T.change(f, d, { n: 14 }); near(foot()[0].y, a[0].y, .2); T.change(f, d, { b: 120 }); near(foot().at(-1).x, a.at(-1).x, .2);
  assert.equal(stairSet(f, d, 's', 20), null); assert.equal(T.spec(d).n, 14); assert.match(stairSet(f, d, 's', 18).info, /16 Steigungen/); assert.match(stairSet(f, d, 'b', 5), /Erlaubt/); assert.match(stairSet(f, d, 'n', null), /passt nicht/); stairSet(f, d, 'art', 'wendel'); stairSet(f, d, 'comfy'); assert.ok(T.rate(d).ok, T.rate(d).list.join());
  for (const art in T.ARTEN) { stairSet(f, d, 'art', art); assert.ok(stairSheet(d, { num: (k, l, v) => { assert.ok(Number.isFinite(v), k); return k; }, ic: () => '' }).includes('Treppenart')); }
});
test('Andere Art oder Richtung: Treppe bleibt im Raum und an der Wand', () => {
  for (const rot of [0, 90, 180, 270]) { const { f } = room(), d = T.place(f, { x: 90, y: 300 }, 'viertel'); d.rot = rot; for (const [k, v] of [['dir', 'l'], ['art', 'wendel'], ['art', 'halb'], ['dir', 'r'], ['art', 'gerade'], ['n', 18]]) { stairSet(f, d, k, v); const P = T.shape(d).steps.flatMap(t => T.toPlan(f, d, t.pts)); assert.ok(P.every(p => p.x > -1.5 && p.y > -1.5 && p.x < 601.5 && p.y < 601.5), rot + k + v); } }
});
test('Setzen an Innenecke und in engen Räumen: im Raum, sonst mit Hinweis', () => {
  const p = M.newProject('E'), f = p.floors[0], ui = { num: () => '', ic: () => '', f }; M.addRoom(f, { name: 'L', pts: M.lshape(0, 0, 700, 700, 400, 400) }); M.addRoom(f, { name: 'Nachbar', pts: M.rect(311.5, 311.5, 380, 380) }); M.addRoom(f, { name: 'WC', pts: M.rect(-211.5, 0, 200, 150) });
  for (const art of Object.keys(T.ARTEN)) for (const [x, y] of [[290, 290], [310, 280], [280, 320], [690, 20]]) { const d = T.place(f, { x, y }, art), id = art + x; assert.ok(T.fits(f, d), id); assert.equal(d.room, f.rooms[0].id); const L = T.shape(d).steps.flatMap(t => T.toPlan(f, d, t.pts)); assert.ok(!L.some(q => q.x > 313 && q.y > 313), id); assert.ok(!stairSheet(d, ui).includes('ragt')); }
  const t = performance.now(), w = T.place(f, { x: -100, y: 70 }, 'gerade'); assert.ok(performance.now() - t < 500); assert.ok(!T.fits(f, w)); assert.equal(w.room, f.rooms[2].id); assert.match(stairSheet(w, ui), /ragt über den Raum/);
});
test('Treppenloch nur, wo der Kopf anstößt', () => { const { f } = room(), d = T.place(f, { x: 100, y: 300 }, 'gerade'), w = T.wells(f); assert.equal(w.length, 1); near(A_(w[0]), T.shape(d).steps.filter(t => t.z > 50).length * 28 * 90, 5); near(T.without(M.rect(0, 0, 600, 600), w).reduce((s, p) => s + A_(p.outer) - p.holes.reduce((x, h) => x + A_(h), 0), 0), 360000 - A_(w[0]), 5); });
test('Export, Import und Plan behalten die Form, kaputte Angaben werden ersetzt', () => {
  const { p, f } = room(), d = T.place(f, { x: 100, y: 300 }, 'halb'); let q = M.parseProject(JSON.stringify(p)).floors[0].devices[0]; assert.deepEqual(q.stair, d.stair); assert.deepEqual(T.shape(q), T.shape(d)); const svg = drawFloor(f); assert.ok(svg.includes('Stg.') && !svg.includes('NaN'));
  d.stair = { art: '<b>', n: 1e9, a: 'x', mat: [] }; q = M.parseProject(JSON.stringify(p)).floors[0].devices[0]; assert.equal(q.stair.art, 'gerade'); assert.equal(q.stair.n, 40);
});
test('Ohne Strom kein Stromkreis, auch nicht aus alten Projekten', () => {
  for (const t of ['treppe', 'heizkoerper', 'fbh', 'lan', 'wc', 'spuele']) assert.ok(!hasCircuit(t), t); for (const t of ['steckdose', 'lampe', 'herd', 'boiler', 'therme', 'router', 'handtuch', 'sonstiges']) assert.ok(hasCircuit(t), t); assert.ok(!hasCircuit('gibtsnicht'));
  const { p, f } = room(), d = T.place(f, { x: 100, y: 300 }, 'gerade'), s = M.addDevice(f, 'steckdose', { x: 300, y: 1 }); d.circuit = s.circuit = 'F3'; assert.equal(circuitOf(d), ''); assert.deepEqual(loads(p, 'F3').map(x => x.d.id), [s.id]); assert.ok(!connected(f, { kind: 'devices', id: s.id }).has(d.id)); assert.equal((csv(p).match(/F3/g) ?? []).length, 1); assert.equal((drawFloor(f, { print: true }).match(/>F3</g) ?? []).length, 1);
});
