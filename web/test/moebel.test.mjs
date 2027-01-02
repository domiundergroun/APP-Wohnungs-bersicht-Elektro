import { test } from 'node:test'; import assert from 'node:assert/strict';
import * as M from '../src/model.js'; import * as Mb from '../src/moebel.js'; import { DEV } from '../src/catalog.js'; import { DOCK } from '../src/leiste.js';
import { drawFloor, symbolSvg } from '../src/plan2d.js'; import { wallData, wallSvg } from '../src/wand.js'; import { materialList } from '../src/material.js'; import { layPower, needsPower } from '../src/verlegen.js';
const raum = (w = 400, h = 400) => { const p = M.newProject('x'), f = p.floors[0], r = M.addRoom(f, { name: 'Küche', pts: M.rect(0, 0, w, h) }); return { p, f, r }; }, breite = d => d.teile.reduce((s, t) => s + t.w, 0);

test('Jedes Möbel lässt sich setzen, zeichnen und überlebt Speichern und Laden', () => {
  const { p, f } = raum(900, 900); let x = 100;
  for (const t of Object.values(DEV).filter(t => t.moebel || t.poe || t.id === 'ap_stecker')) { const d = M.addDevice(f, t.id, { x: (x += 13) % 700 + 100, y: t.mount === 'wall' ? 1 : 400 }); assert.ok(d, t.id); assert.ok(!/NaN|undefined/.test(symbolSvg(t.id, '#000')), t.id); if (t.satz) { const q = Mb.fronten(d); assert.ok(q.teile.every(s => s.w > 0 && s.h > 0 && s.x >= -.1 && s.x + s.w <= t.w + .1 && s.y + s.h <= t.h + .1), t.id); } }
  assert.ok(!/NaN|undefined/.test(drawFloor(f, {}))); assert.ok(!/NaN|undefined/.test(wallSvg(wallData(f, f.rooms[0], 0)).svg)); const n = f.devices.length; assert.equal(M.parseProject(JSON.stringify(p)).floors[0].devices.length, n);
});
test('Elemente einer Küchenzeile: einfügen, tauschen, entfernen, Gesamtbreite', () => {
  const { f } = raum(), d = M.addDevice(f, 'kzeile', { x: 200, y: 1 }); assert.deepEqual(Mb.elemente(d).map(t => t.k), ['spuelm', 'spuele', 'schub', 'herd', 'tuer']);
  Object.assign(d, Mb.addTeil(d, 1, { k: 'auszug', w: 80 })); assert.equal(d.w, 360); assert.equal(d.teile[1].k, 'auszug'); const alt = d.teile; Object.assign(d, Mb.moveTeil(d, 1, 0)); assert.equal(d.teile[0].k, 'auszug'); assert.equal(alt[1].k, 'auszug', 'alte Liste bleibt unverändert');
  Object.assign(d, Mb.delTeil(d, 0)); assert.equal(d.w, 280); Object.assign(d, Mb.setBreite(d, 320)); assert.ok(Math.abs(breite(d) - 320) < .5); assert.equal(d.teile[0].w, 60, 'Geschirrspüler behält 60 cm'); assert.equal(d.teile[3].w, 60, 'Herd behält 60 cm');
  Object.assign(d, Mb.setBreite(d, 100)); assert.ok(Math.abs(breite(d) - 100) < .5); assert.ok(d.teile.every(t => t.w > 0));
});
test('Felder aus Dateien: Gültiges bleibt, Unsinn fällt weg', () => {
  const { p, f } = raum(), d = M.addDevice(f, 'kunter', { x: 200, y: 1 }), lies = o => { Object.assign(d, o); return M.parseProject(JSON.stringify(p)).floors[0].devices[0]; };
  const a = lies({ farbe: '#3A6A74', platte: 'granit', griff: 'ohne', teile: [{ k: 'schub', w: 50, x: 1 }, { k: 'zukunft', w: 40 }, { k: '<b>', w: 40 }, { k: 'tuer', w: -4 }], w: 90 });
  assert.deepEqual(a.teile, [{ k: 'schub', w: 50 }, { k: 'zukunft', w: 40 }]); assert.equal(a.farbe, '#3A6A74'); assert.equal(a.platte, 'granit'); assert.equal(a.griff, 'ohne'); assert.ok(!/NaN|undefined/.test(Mb.planSym(a)));
  const b = lies({ farbe: 'rot"', platte: '<x>', griff: 5, teile: [] }); assert.equal(b.farbe, undefined); assert.equal(b.platte, undefined); assert.equal(b.griff, undefined); assert.equal(b.teile, undefined);
});
test('Einrasten: bündig in die Ecke, neben Nachbarn und nicht in sie hinein, Hängeschrank darf darüber', () => {
  const { f, r } = raum(), ras = (type, off) => Mb.rasten(f, r, 0, off, { type }, 25); assert.equal(ras('kzeile', 150), 140); M.addDevice(f, 'kzeile', { x: 140, y: 1 });
  assert.equal(ras('kunter', 320), 310); assert.equal(ras('kunter', 100), 310, 'rückt neben die Zeile'); assert.equal(ras('khaenge', 150), 140); assert.equal(ras('kunter', 340), 340);
});
test('Möbel stellen sich nicht vor Türen, niedrige dürfen unter Fenster', () => {
  const { f, r } = raum(); M.addOpening(f, 'tuer', { x: 100, y: 1 }); M.addOpening(f, 'fenster', { x: 280, y: 1 }); const hs = M.wallHoles(f)[`${r.id}:0`], ras = (type, off) => Mb.rasten(f, r, 0, off, { type }, 25, null, hs); const o = ras('kunter', 120); assert.ok(o - 30 >= 144.2 && !Mb.davor({ type: 'kunter' }, o, hs), 'weg von der Tür'); assert.equal(ras('kunter', 290), 290); assert.equal(Mb.davor({ type: 'kleiderschrank' }, 200, hs).o.type, 'tuer'); assert.ok(Mb.davor({ type: 'khaenge' }, 280, hs));
});
test('Frei stehende Möbel lehnen sich an die Wand und rutschen in die Ecke', () => {
  const { f, r } = raum(), d = M.addDevice(f, 'sofa', { x: 200, y: 60 }); Mb.anlehnen(r, d); assert.deepEqual([d.x, d.y, d.rot], [200, 45, 0]);
  const e = M.addDevice(f, 'bett140', { x: 330, y: 200 }); Mb.anlehnen(r, e); assert.equal(e.rot, 90); assert.equal(e.x, 295); assert.deepEqual(M.devPos(f, e).n.x.toFixed(3), '-1.000', 'Fußende zeigt in den Raum');
  Object.assign(d, { x: 100, y: 52 }); Mb.anWand(r, d, 20); assert.deepEqual([d.x, d.y], [82.5, 45]); const m = M.addDevice(f, 'esstisch', { x: 200, y: 200 }); Mb.anWand(r, m, 15); assert.deepEqual([m.x, m.y], [200, 200]);
});
test('Accesspoints: PoE ohne Stromkreis, der andere sitzt in der Steckdose, Möbel bleiben aus der Materialliste', () => {
  const { p, f, r } = raum(), s = M.addDevice(f, 'steckdose', { x: 200, y: 1 }, { circuit: 'F3' }); assert.equal(Mb.steckplatz(f, r, 0, 230), s); assert.equal(Mb.steckplatz(f, r, 0, 290), undefined); assert.ok(['wlan', 'ap_wand', 'ap_up'].every(t => DEV[t].ohneStrom && DEV[t].poe) && !DEV.ap_stecker.ohneStrom);
  M.addDevice(f, 'verteiler', { x: 1, y: 300 }); const before = f.devices.length; for (const t of ['kzeile', 'sofa', 'kleiderschrank', 'waschtisch', 'bidet', 'haube', 'ap_stecker', 'ap_up', 'ap_wand', 'wlan']) assert.ok(!needsPower(M.addDevice(f, t, { x: 200, y: DEV[t].mount === 'wall' ? 1 : 200 }))); assert.ok(before);
  layPower(f); assert.equal(f.lines.length, 1); const names = materialList(p).groups.flatMap(g => g.items.map(i => i.name)).join('|'); assert.match(names, /Accesspoint unterputz/); assert.match(names, /Accesspoint Decke/); assert.match(names, /Accesspoint Wand/); assert.doesNotMatch(names, /Küche|Sofa|Kleider|Waschtisch|Bidet|Dunst|in Steckdose/);
  const ap = f.devices.find(d => d.type === 'wlan'); assert.ok(!Mb.hatNetz(f, ap)); f.lines.push({ id: 'c', type: 'cat7', note: '', pts: [{ x: 0, y: 0 }, { x: 1, y: 1, dev: ap.id }] }); assert.ok(Mb.hatNetz(f, ap));
});
test('Einrichtung ist nach Räumen sortiert', () => assert.deepEqual(DOCK.find(d => d.id === 'ein').tabs.map(t => t.name).slice(0, 6), ['Küche', 'Wohnen', 'Schlafen', 'Essen', 'Bad', 'Büro']));
