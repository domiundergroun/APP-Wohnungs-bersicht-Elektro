import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import * as V from '../src/verteiler.js'; import * as M from '../src/model.js'; import { readPanel, readToken } from '../src/verteilerfoto.js';
import { demoProject } from '../src/demo.js'; import { toFlat, fromFlat, clean } from '../src/abgleich.js';
const setup = () => { const p = M.newProject('x'), f = p.floors[0]; M.addRoom(f, { name: 'Flur', pts: M.rect(0, 0, 400, 300) }); const d = M.addDevice(f, 'verteiler', { x: 100, y: 1 }); d.rows = 2; d.te = 12; return { p, f, d }; };
const typical = () => { const s = setup(), a = (t, o) => V.addPart(s.f, s.d, t, o); a('haupt'); a('fi'); a('ls'); a('ls'); a('ls'); a('ls', { poles: '3' }); a('fils'); return s; };

test('Bauteile rücken auf, neue Reihe kommt von selbst, nichts überlappt', () => {
  const { f, d } = setup(); for (let i = 0; i < 30; i++) assert.ok(V.addPart(f, d, 'ls'));
  assert.equal(d.rows, 3); const ps = V.partsOf(f, d.id); assert.equal(new Set(ps.map(p => p.row + ':' + p.x)).size, 30); assert.equal(new Set(ps.map(p => p.name)).size, 30);
  assert.ok(!V.shift(f, d, ps[0], .5, 0) || ps[0].x >= 1); V.resize(f, d, 1, 4); assert.equal(d.rows, 3); assert.equal(d.te, 12);
  assert.equal(V.addPart(f, d, 'fi', { w: 13 }), null);
});
test('Automatische Verdrahtung: FI speist die folgenden Abgänge, Außenleiter wechseln, FI/LS hängt vor dem FI', () => {
  const { p, f, d } = typical(); assert.ok(V.autoWire(f, d) > 15); const F = V.feeds(f, d.id), ps = V.partsOf(f, d.id), fi = ps.find(q => q.type === 'fi'), ls = ps.filter(q => q.type === 'ls');
  assert.deepEqual(ls.slice(0, 3).map(q => V.feedOf(q, F).ph[0]), ['L1', 'L2', 'L3']); for (const q of ls) assert.equal(V.feedOf(q, F).fi, fi);
  assert.deepEqual(V.feedOf(ls[3], F).ph, ['L1', 'L2', 'L3']); const fl = ps.find(q => q.type === 'fils'); assert.equal(V.feedOf(fl, F).fi, null); assert.equal(V.feedOf(fl, F).rcd, fl);
  assert.ok(!V.check(p, f, d).some(c => /angeschlossen|Ohne FI/.test(c.text))); const n = f.wires.length; V.autoWire(f, d); assert.equal(f.wires.length, n);
  for (const w of f.wires) { assert.ok(clean('wire', w), JSON.stringify(w)); for (const e of [w.a, w.b]) assert.ok(e.p === '@' ? V.railsOf(f, d.id).includes(e.k) : V.pins(ps.find(q => q.id === e.p)).some(i => i.k === e.k), JSON.stringify(e)); }
});
test('Kein Außenleiter ist im Verteiler mit einem anderen oder mit N verbunden', () => {
  for (const poles of ['1', '3']) { const { f, d } = setup(), a = (t, o) => V.addPart(f, d, t, o); a('haupt', { poles }); a('uess', { poles: poles + 'N' }); a('fi', { poles: poles + 'N' }); for (let i = 0; i < 4; i++) a('ls'); a('fi', { poles: '1N' }); a('ls'); a('ls', { poles: '1N' }); if (poles === '3') a('ls', { poles: '3N' }); V.autoWire(f, d);
    const g = new Map(), root = x => { while (g.has(x)) x = g.get(x); return x; }, join = (x, y) => { x = root(x); y = root(y); if (x !== y) g.set(x, y); };
    for (const w of f.wires) join(w.a.p + w.a.k, w.b.p + w.b.k); for (const p of f.parts) if (p.type !== 'uess') for (const i of V.pins(p)) if (i.k[0] === 'o') join(p.id + i.k, p.id + 'u' + i.k.slice(1));
    assert.equal(new Set(['L1', 'L2', 'L3', 'N', 'PE'].map(k => root('@' + k))).size, 5); }
});
test('Prüfung meldet zu dünne Leitung, fehlenden FI, doppelte Namen und Lücken zum Plan', () => {
  const { p, f, d } = setup(), a = V.addPart(f, d, 'ls', { amp: 25, cable: 'NYM-J 3×1,5' }), b = V.addPart(f, d, 'ls'); b.name = a.name; V.autoWire(f, d); M.addDevice(f, 'steckdose', { x: 200, y: 1 }, { circuit: 'F9' });
  const t = V.check(p, f, d).map(c => c.text).join('\n'); for (const re of [/zu viel/, /Ohne FI/, /doppelt/, /F9/, /Überspannung/]) assert.match(t, re); assert.equal(V.loads(p, ' f9 ').length, 1);
});
test('Löschen, Duplizieren, Import und Abgleich nehmen den Inhalt mit', () => {
  const { p, f, d } = typical(); V.autoWire(f, d); const again = M.parseProject(JSON.stringify(p)); assert.deepEqual(again, JSON.parse(JSON.stringify(p)));
  const { floors, ...head } = p; assert.deepEqual(fromFlat(toFlat(p), head).floors[0].parts.length, floors[0].parts.length);
  const n = f.parts.length, w = f.wires.length; M.duplicateRoom(f, f.rooms[0]); assert.equal(f.parts.length, 2 * n); assert.equal(f.wires.length, 2 * w); assert.equal(new Set(f.wires.map(x => x.id)).size, 2 * w);
  V.removePart(f, V.partsOf(f, d.id).find(q => q.type === 'fi')); assert.equal(M.parseProject(JSON.stringify(p)).floors[0].wires.length, f.wires.length);
  M.removeObj(f, 'devices', d); assert.equal(f.parts.length, n); M.removeRoom(f, f.rooms[1]); assert.equal(f.parts.length, 0); assert.equal(f.wires.length, 0);
  const old = demoProject(); delete old.floors[0].parts; delete old.floors[0].wires; assert.deepEqual(M.parseProject(JSON.stringify(old)).floors[0].parts, []);
  const bad = structuredClone(p); bad.floors[0].parts = [{ id: 'a', panel: 'gibtsnicht', row: 0, x: 0, w: 1, type: 'ls' }, null, { id: '<x>' }]; bad.floors[0].wires = 'x'; assert.equal(M.parseProject(JSON.stringify(bad)).floors[0].parts.length, 0);
});
test('Unbekanntes Bauteil einer neueren App bleibt erhalten', () => {
  const { p, f, d } = setup(); f.parts.push({ id: 'n1', panel: d.id, row: 0, x: 0, w: 2, type: 'zukunft', name: '', text: '', cable: '', note: '' }); const q = M.parseProject(JSON.stringify(p)); assert.equal(q.floors[0].parts[0].type, 'zukunft');
  assert.ok(V.longName(q.floors[0].parts[0])); V.check(q, q.floors[0], q.floors[0].devices[0]); V.autoWire(q.floors[0], q.floors[0].devices[0]);
});
test('Artikelbezeichnung: Vorschlag und Lesen passen zusammen', () => {
  let n = 0; for (const brand of V.BRANDS) for (const [type, t] of Object.entries(V.PT)) for (const poles of t.poles ?? []) for (const char of t.char ?? [undefined]) for (const amp of t.amp ?? []) { const p = { type, poles, char, amp, ma: 30, rcd: 'A' }, a = V.artFor(brand, p); if (!a) continue; n++; const r = V.parseArt(a); assert.ok(r, a); for (const k of ['type', 'poles', 'amp']) assert.equal(r[k], p[k], a + ' ' + k); if (char) assert.equal(r.char, char, a); assert.equal(r.brand, brand); }
  assert.ok(n > 60); assert.equal(V.parseArt('MBN116').amp, 16); assert.equal(V.parseArt('5SL6 116-6').char, 'B'); assert.equal(V.parseArt('S203-C16').poles, '3'); assert.equal(V.parseArt('E82S C16').poles, '2'); assert.equal(V.parseArt('F204 A-40/0,03').ma, 30);
  for (const s of ['6000', 'IEC/EN 60898', 'Schlafzimmer', '230/400V~', 'OFF']) assert.equal(V.parseArt(s), null, s);
});
test('Aufdrucke lesen, auch mit typischen Lesefehlern', () => {
  assert.deepEqual(readToken('B16').v, { char: 'B', amp: 16 }); assert.equal(readToken('B4D').v.amp, 40); assert.equal(readToken('816').v.q, 1); assert.equal(readToken('B16 IΔn= 0,03 A').ma, 30); assert.equal(readToken('C 10').v.amp, 10);
  assert.equal(readToken(':hager').brand, 'Hager'); for (const s of ['230/400V~', '6000', 'CE', 'Bad', 'DS', 'IEC']) assert.ok(!readToken(s)?.v, s);
});
const foto = n => readPanel(JSON.parse(fs.readFileSync(new URL(`fotos/${n}.json`, import.meta.url))));
test('Echtes Foto: acht FI/LS von Hager in richtiger Folge, Hauptschalter als unsicher markiert', () => {
  const r = foto('hager-fils'), l = r.rows[0]; assert.equal(r.rows.length, 1); assert.deepEqual(l.slice(0, 8).map(p => p.type + p.char + p.amp), [6, 6, 6, 16, 16, 32, 32, 40].map(a => 'filsB' + a)); assert.deepEqual(l.map(p => p.x), [0, 1, 2, 3, 4, 5, 6, 7, 8]); assert.ok(l[8].q); assert.equal(l[3].brand, 'Hager');
});
test('Nachgestelltes Foto: zwei Reihen, vier Hersteller, Beschriftung', () => {
  const r = foto('gemischt'); assert.equal(r.te, 12); assert.deepEqual(r.rows.map(l => l.map(p => `${p.x} ${V.longName(p)} ${p.brand} ${p.text}`)), [
    ['0 FI-Schalter 4-polig 40 A / 30 mA Typ A Hager FI Wohnung', '4 LS-Schalter 1-polig B16 Hager Küche', '5 LS-Schalter 1-polig B16 Hager Wohnen', '6 LS-Schalter 1-polig B16 Hager Bad', '7 LS-Schalter 1-polig B10 Hager Licht', '8 LS-Schalter 1-polig B16 Hager Flur', '9 LS-Schalter 3-polig B16 Hager Herd'],
    ['0 FI-Schalter 4-polig 40 A / 30 mA Typ A Siemens FI Keller', '4 LS-Schalter 1-polig B16 Siemens Waschen', '5 LS-Schalter 1-polig B16 Siemens Trockner', '6 LS-Schalter 1-polig B10 Siemens Licht', '7 LS-Schalter 1-polig C16 ABB Pumpe', '9 FI/LS-Schalter 1-polig + N C16 30 mA Typ A AEG Garten']]);
  assert.deepEqual(readPanel([]).rows, []); assert.deepEqual(readPanel([{ t: 'Hallo', c: 1, q: [[0, 0], [50, 0], [50, 10], [0, 10]] }]).rows, []);
});
test('Hauptschalter rechts außen speist trotzdem alles; Kurzschluss von Hand wird gemeldet', () => {
  const { p, f, d } = setup(); for (let i = 0; i < 3; i++) V.addPart(f, d, 'fils'); const h = V.addPart(f, d, 'haupt'); V.autoWire(f, d); const F = V.feeds(f, d.id); for (const q of V.circuits(f, d.id)) assert.ok(F.get(q.id + ':u1').via.includes(h.id)); assert.deepEqual(V.shorts(f, d.id), []);
  const q = V.circuits(f, d.id)[1]; V.addWire(f, d.id, { p: '@', k: 'L1' }, { p: q.id, k: 'o1' }, { ader: 'L1' }); assert.deepEqual(V.shorts(f, d.id), [['L1', 'L2']]); assert.ok(V.check(p, f, d).some(c => /Kurzschluss/.test(c.text)));
  const s = V.addPart(f, d, 'fils', { brand: 'Siemens' }); assert.ok(V.suggest(s)); assert.equal(s.w, 1);
});
test('Zeichnung, Bericht und Materialliste enthalten den Verteiler', async () => {
  const { panelSvg } = await import('../src/verteilerbild.js'), { report, csv } = await import('../src/export.js'), { p, f, d } = typical(); f.parts[2].text = '<b>Küche</b>'; f.parts[2].brand = 'Hager'; V.suggest(f.parts[2]); V.autoWire(f, d);
  for (const o of [{}, { wires: true, tap: true, from: '@:L1' }]) assert.ok(!/NaN|undefined|<b>/.test(panelSvg(f, d, o))); const h = report(p); assert.match(h, /Stromkreise/); assert.ok(!h.includes('<b>Küche')); assert.match(csv(p), /LS-Schalter 1-polig B16, Hager, MBN116/);
});
