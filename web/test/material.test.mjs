import test from 'node:test'; import assert from 'node:assert/strict';
import * as M from '../src/model.js'; import * as V from '../src/verteiler.js'; import { materialList, frames, clips, panelWiring } from '../src/material.js';
import { DEV } from '../src/catalog.js'; import { demoProject } from '../src/demo.js'; import { csv, report } from '../src/export.js';
const setup = () => { const p = M.newProject('x'), f = p.floors[0]; M.addRoom(f, { name: 'Raum', pts: M.rect(0, 0, 500, 300) }); return { p, f, at: (t, x, o) => M.addDevice(f, t, { x, y: 1 }, { off: x, ...o }) }; };
const qty = (p, re) => materialList(p).groups.flatMap(g => g.items).filter(i => re.test(i.name)).reduce((s, i) => s + i.qty, 0);

test('Schalter und Steckdosen werden zu Dosen, Einsätzen, Wippen und Rahmen', () => {
  const { p, at } = setup(); at('steckdose3', 100); at('aus', 300); at('serie', 400); at('lan2', 200);
  assert.equal(qty(p, /^Schalterdose.*flach/), 3); assert.equal(qty(p, /^Schalterdose.*tief/), 3); assert.equal(qty(p, /^Steckdoseneinsatz/), 3); assert.equal(qty(p, /^Wippe 1-fach/), 1); assert.equal(qty(p, /^Wippe 2-fach/), 1);
  assert.equal(qty(p, /^Abdeckrahmen 3-fach/), 1); assert.equal(qty(p, /^Abdeckrahmen 1-fach/), 3); assert.equal(qty(p, /^Netzwerkdose 2-fach/), 1);
});
test('Gemeinsamer Rahmen nur im Dosenraster, auf gleicher Höhe und bis 5-fach', () => {
  const { f, at } = setup(), got = () => Object.fromEntries(frames(f)); at('aus', 100, { z: 105 }); at('steckdose', 107.1, { z: 105 }); assert.deepEqual(got(), { 2: 1 });
  at('steckdose', 107.1, { z: 30 }); assert.deepEqual(got(), { 1: 1, 2: 1 }); at('steckdose', 130, { z: 105 }); assert.deepEqual(got(), { 1: 2, 2: 1 });
  f.devices = []; at('steckdose3', 100); at('steckdose3', 121.3); assert.deepEqual(got(), { 3: 2 });
  f.devices = []; at('steckdose_fr', 100); at('rauch', 100); assert.deepEqual(got(), {});
});
test('Nagelschellen nach Weg: waagerecht 30 cm, senkrecht 40 cm; Leerrohr und Wasser ohne', () => {
  const { p, f } = setup(), l = { id: 'a', type: 'cat7', note: '', pts: [{ x: 50, y: 150 }, { x: 350, y: 150 }] }; f.lines.push(l); assert.equal(clips(f, l), 10); assert.equal(qty(p, /Nagelschelle/), 20);
  f.lines = [{ ...l, type: 'rohr' }, { ...l, id: 'b', type: 'kalt' }]; assert.equal(qty(p, /Nagelschelle/), 0);
});
test('Verteiler: Hülsen decken jedes Aderende, Phasenschiene ist kein Draht', () => {
  const { p, f, at } = setup(), d = at('verteiler', 250); d.rows = 2; d.te = 12; V.addPart(f, d, 'haupt'); V.addPart(f, d, 'fi'); for (let i = 0; i < 4; i++) V.addPart(f, d, 'ls');
  const auto = panelWiring(f, d); assert.equal(auto.own, false); assert.equal(f.wires.length, 0); assert.match(materialList(p).notes.join(), /noch nicht verdrahtet/);
  V.autoWire(f, d); const w = panelWiring(f, d); assert.equal(w.own, true); assert.deepEqual(w.wire, auto.wire); assert.equal(w.rails.length, 1); assert.deepEqual([w.rails[0].ph, w.rails[0].te], [3, 8]);
  const sum = m => [...m.values()].reduce((a, b) => a + b, 0), real = f.wires.filter(x => x.kind !== 'sch').length; assert.equal(sum(w.ferrules) + 2 * sum(w.twin), 2 * real);
  for (const re of [/H07V-K .*blau/, /^Aderendhülse/, /^Endkappe/, /^N-Klemmschiene/]) assert.ok(qty(p, re) > 0, re);
  const two = V.addPart(f, d, 'fi'), h = V.partsOf(f, d.id)[0]; V.addWire(f, d.id, { p: h.id, k: 'u1' }, { p: two.id, k: 'o1' }, { ader: 'L1', mm: f.wires.find(x => x.a.p === h.id && x.a.k === 'u1').mm }); assert.equal(sum(panelWiring(f, d).twin), 1);
});
test('Berechnete Zuleitung und Klemmblock stehen in der Liste', () => {
  const { p, f, at } = setup(), d = at('verteiler', 250), z = V.addPart(f, d, 'zuleit'); assert.equal(qty(p, /^Zuleitung/), 0);
  z.amp = 63; z.cable = V.writeSupply({ m: 12, kva: 14.5, geraet: 'SLS', drop: 1 }, 'NYM-J 5×16'); assert.equal(qty(p, /^Zuleitung NYM-J 5×16$/), 14); assert.equal(qty(p, /^Klemmblock Zuleitung/), 1);
});
test('Nur Installationsmaterial: keine Geräte, Möbel, Sanitärobjekte, Türen und Fenster', () => {
  const { p, f, at } = setup(); for (const t of Object.keys(DEV)) at(t, 250); M.addOpening(f, 'tuer', { x: 100, y: 1 }); const names = materialList(p).groups.flatMap(g => g.items.map(i => i.name));
  for (const t of ['tv', 'herd', 'spuelm', 'waschm', 'trockner', 'kuehl', 'treppe', 'waschbecken', 'wc', 'dusche', 'wanne', 'spuele', 'boiler', 'heizkoerper', 'handtuch', 'therme', 'waermepumpe', 'klima', 'router', 'wallbox', 'lampe', 'pendel', 'spot', 'wandlampe', 'roehre']) assert.ok(!names.includes(DEV[t].name), t);
  for (const n of ['Kaltwasseranschluss', 'Heizkreisverteiler', 'Rauchmelder', DEV.lampenauslass.name, 'Wandauslassdose mit Deckel', 'Herdanschlussdose unterputz, 5-polig']) assert.ok(names.includes(n), n); assert.ok(!names.includes('Tür'));
});
test('CEE-Steckdosen stehen bei den Steckdosen', () => {
  const had = DEV.cee16; DEV.cee16 ??= { ...DEV.steckdose_fr, id: 'cee16', name: 'CEE-Steckdose 16 A' };
  try { const { p, at } = setup(); at('cee16', 100); at('cee16', 200); const g = materialList(p).groups.find(g => g.name === 'Steckdosen und Auslässe'); assert.deepEqual(g.items.map(i => [i.name, i.qty]), [[DEV.cee16.name, 2]]); } finally { if (!had) delete DEV.cee16; }
});
test('Beispielwohnung: Liste ist vollständig und sauber, auch in CSV und PDF', () => {
  const p = demoProject(), before = JSON.stringify(p), { groups } = materialList(p); assert.equal(JSON.stringify(p), before);
  for (const g of groups) for (const i of g.items) assert.ok(Number.isInteger(i.qty) && i.qty > 0 && i.unit && !/undefined|NaN/.test(i.name + i.hint), JSON.stringify(i));
  const c = csv(p), h = report(p); for (const re of [/Schalterdose unterputz/, /Abdeckrahmen/, /Nagelschelle für NYM-J/, /Verbindungsklemme/, /NYM-J/]) { assert.match(c, re); assert.match(h, re); } assert.ok(!/undefined|NaN/.test(c + h));
  assert.deepEqual(materialList(M.newProject('leer')), { groups: [], notes: [] });
});
