// Mehrere Stockwerke: Reihenfolge, Grundriss übernehmen und Leitungen von einem Stockwerk ins andere. Ohne Oberfläche.
// Reihenfolge: p.floors läuft von unten nach oben, ord hält sie für den Abgleich fest.
// Deckendurchbruch: zwei Bauteile „steig“ (Elektro) oder „steigw“ (Wasser, Heizung) an derselben Stelle auf benachbarten Stockwerken, verbunden über dasselbe Feld steig.
// z ist die Höhe, bis zu der die Leitung auf diesem Stockwerk läuft: am unteren Ende bis zum Fußboden darüber, am oberen Ende 0. So rechnet jedes Stockwerk seine Länge für sich.
// Kabel: jede Leitung gehört zu einem Stockwerk. Stücke desselben Kabels tragen dasselbe Feld kabel.
import { DEV, LINES } from './catalog.js';
import { edge, onEdge, project, inside, dist, r1, clamp } from './geom.js';
import { byId, uid, floorHeight, newFloor, addRoom, nearestWall, roomAt, wallHoles, lineLength, neighbor, OUTER, SLAB } from './model.js';
import { outline } from './geom.js';
import { layPower, layBetween, sourceOf, isPower } from './verlegen.js';
import { idsOf, tagNew, isWand } from './umbau.js';

export const isRiser = d => d?.type === 'steig' || d?.type === 'steigw';
/** Passender Durchbruch zu einer Leitungsart. */
export const riserFor = line => (['wasser', 'heizung'].includes(LINES[line].cat) ? 'steigw' : 'steig');

// ---------- Reihenfolge ----------
export const number = p => p.floors.forEach((f, i) => { f.ord = i; });
/** Nummer des ebenerdigen Stockwerks: das unterste, das nicht nach Keller klingt. Gibt es nur Keller, das oberste. */
export function groundFloor(p) { const i = p.floors.findIndex(f => !/keller|untergescho|souterrain|tiefgarage|\bug\b|\bkg\b/i.test(f.name)); return i < 0 ? p.floors.length - 1 : i; }
/** Stockwerk um eine Stelle verschieben. dir: 1 = weiter nach oben. */
export function moveFloor(p, i, dir) { const j = i + dir; if (!p.floors[j]) return false; [p.floors[i], p.floors[j]] = [p.floors[j], p.floors[i]]; number(p); return true; }
export function addFloor(p, name, below = false) { const f = newFloor(name); below ? p.floors.unshift(f) : p.floors.push(f); number(p); return f; }
/** Namensvorschlag für ein neues Stockwerk. */
export function floorName(p, below) {
  const has = n => p.floors.some(f => f.name.trim().toLowerCase() === n.toLowerCase()), list = below ? ['Keller', 'Untergeschoss', '2. Untergeschoss'] : ['Erdgeschoss', '1. Obergeschoss', '2. Obergeschoss', '3. Obergeschoss', '4. Obergeschoss', 'Dachgeschoss'];
  const top = Math.max(-1, ...p.floors.map(f => list.findIndex(n => n.toLowerCase() === f.name.trim().toLowerCase()))); return list.slice(below ? 0 : top + 1).find(n => !has(n)) ?? `Etage ${p.floors.length + 1}`;
}

// ---------- Grundriss übernehmen ----------
/** Räume (walls: 'alle') oder nur die Außenwände als ein großer Raum (walls: 'aussen') an dieselbe Stelle auf ein anderes Stockwerk. Die Haustür bleibt, wo sie ist. Ergebnis: Anzahl der Räume. */
export function copyPlan(from, to, { walls = 'alle', openings = true } = {}) {
  if (walls === 'aussen') {
    const made = outline(from.rooms, OUTER).map(({ outer }, n, all) => addRoom(to, { name: all.length > 1 ? `Fläche ${n + 1}` : 'Ganze Fläche', height: floorHeight(from), pts: shrink(outer, OUTER) }));
    if (openings) for (const o of from.openings) {
      if (isWand(o) || o.bau === 'weg' || o.type === 'haustuer' || neighbor(from, o)) continue; const r = byId(from.rooms, o.room), E = edge(r.pts, o.edge % r.pts.length), c = onEdge(E, o.off); let best = null;
      for (const q of made) q.pts.forEach((_, i) => { const e = edge(q.pts, i), u = project(c, e); if (e.n.x * E.n.x + e.n.y * E.n.y > .99 && Math.abs(u.dn) < 65 && u.off >= o.w / 2 && u.off <= e.len - o.w / 2 && (!best || Math.abs(u.dn) < best.dn)) best = { q, i, off: u.off, dn: Math.abs(u.dn) }; });
      if (best) to.openings.push({ ...o, id: uid(), room: best.q.id, edge: best.i, off: r1(best.off) });
    }
    return made.length;
  }
  const ids = new Map(); for (const r of from.rooms) { const q = { ...structuredClone(r), id: uid() }; ids.set(r.id, q.id); to.rooms.push(q); }
  for (const o of from.openings) if (ids.has(o.room) && (isWand(o) || (openings && o.bau !== 'weg' && o.type !== 'haustuer'))) to.openings.push({ ...o, id: uid(), room: ids.get(o.room) });
  return ids.size;
}
function shrink(pts, t) { const n = pts.length; return pts.map((_, i) => { const a = edge(pts, (i + n - 1) % n), b = edge(pts, i), A = onEdge(a, 0, t), B = onEdge(b, 0, t), c = a.d.x * b.d.y - a.d.y * b.d.x; if (Math.abs(c) < .05) return B; const k = ((B.x - A.x) * b.d.y - (B.y - A.y) * b.d.x) / c; return { x: A.x + a.d.x * k, y: A.y + a.d.y * k }; }); }

// ---------- Deckendurchbrüche ----------
const risers = p => p.floors.flatMap((f, i) => f.devices.filter(isRiser).map(d => ({ f, i, d })));
/** Das andere Ende: { f, i, d } oder null. */
export function partner(p, d) { return d.steig ? risers(p).find(q => q.d !== d && q.d.steig === d.steig) ?? null : null; }
/** Wohin jeder Durchbruch führt: Kennung → Name des Stockwerks, für die Beschriftung. */
export function riserNames(p) { const all = risers(p), out = new Map(); for (const q of all) { const o = q.d.steig && all.find(x => x !== q && x.d.steig === q.d.steig); out.set(q.d.id, o ? o.f.name : '?'); } return out; }
/** Höhen nachführen, zum Beispiel nach geänderter Raumhöhe oder Reihenfolge. */
export function levelRisers(p) {
  const base = []; let z = 0; for (const f of p.floors) { base.push(z); z += floorHeight(f) + SLAB; } const all = risers(p);
  for (const q of all) { const o = all.find(x => x !== q && x.d.steig && x.d.steig === q.d.steig); if (!o) continue; const v = o.i > q.i ? r1(base[o.i] - base[q.i]) : 0; if (q.d.z !== v) q.d.z = v; }
}
/** Durchbruch zwischen zwei Stockwerken anlegen, über alle dazwischen. Ergebnis: [{ f, d }] je Ende von i nach j. */
export function addRisers(p, i, j, at, type = 'steig') {
  const s = Math.sign(j - i), out = []; for (let k = i; k !== j; k += s) { const steig = uid(); for (const n of [k, k + s]) { const f = p.floors[n], d = { id: uid(), type, z: 0, circuit: '', note: '', room: (roomAt(f, at) ?? nearestWall(f, at, 3)?.room)?.id ?? null, x: r1(at.x), y: r1(at.y), rot: 0, steig }; f.devices.push(d); out.push({ f, i: n, d }); } }
  levelRisers(p); return out;
}
/** Vorhandener Weg vom Durchbruch d (Stockwerk i) bis Stockwerk j, gleiche Form wie addRisers. Null, wenn es ihn nicht gibt. */
export function riserWay(p, i, d, j) {
  const s = Math.sign(j - i), out = []; for (let k = i, c = d; k !== j;) { const o = partner(p, c); if (!o || Math.sign(o.i - k) !== s || (j - o.i) * s < 0) return null; out.push({ f: p.floors[k], i: k, d: c }, o); k = o.i; if (k !== j) { c = o.f.devices.find(x => x !== o.d && x.type === d.type && dist(x, o.d) < 2 && x.z > 0 === s > 0); if (!c) return null; } } return out;
}
/** Kabel auf den Stockwerken dazwischen senkrecht durchreichen. way: Ergebnis von addRisers oder riserWay. */
function pass(way, line) { const out = []; for (let n = 1; n + 1 < way.length; n += 2) { const a = way[n], b = way[n + 1], l = { ...line, id: uid(), pts: [a, b].map(q => ({ x: q.d.x, y: q.d.y, dev: q.d.id })) }; a.f.lines.push(l); out.push(l); } return out; }

/** Gehören zwei Leitungsstücke an den Enden eines Durchbruchs zusammen? */
const joined = (a, b) => (a.kabel || b.kabel ? a.kabel === b.kabel : a.type === b.type);
/** Neue Leitung: endet sie an einem Durchbruch, an dessen anderem Ende ein gleiches Kabel noch keine Fortsetzung hat, gehört sie dazu. */
export function joinCable(p, f, l, own) {
  if (own) { l.kabel = own; return; } const ends = l.pts.map(q => q.dev && byId(f.devices, q.dev)).filter(isRiser); if (!ends.length) return;
  for (const d of ends) { const o = partner(p, d); if (!o) continue; const free = o.f.lines.filter(m => m.type === l.type && m.pts.some(q => q.dev === o.d.id) && !f.lines.some(x => x !== l && m.kabel && x.kabel === m.kabel && x.pts.some(q => q.dev === d.id))); if (free.length) { const m = free[0]; m.kabel ??= uid(); l.kabel = m.kabel; return; } }
  l.kabel = uid();
}
/** Alle Stücke eines Kabels: [{ f, l }]. */
export const cableParts = (p, l) => (l.kabel ? p.floors.flatMap(f => f.lines.filter(x => x.kabel === l.kabel).map(x => ({ f, l: x }))) : p.floors.filter(f => f.lines.some(x => x.id === l.id)).map(f => ({ f, l })));
export const cableLength = (p, l) => cableParts(p, l).reduce((s, q) => s + lineLength(q.f, q.l), 0);
/** Was an einem Durchbruch auf der anderen Seite weitergeht: (Leitung, Durchbruch) → [{ f, d, l }]. floors: auch Ansichten aus umbau.js. */
export function crossing(floors) {
  const by = new Map(), at = new Map(); for (const f of floors) { for (const d of f.devices) if (isRiser(d) && d.steig) (by.get(d.steig) ?? by.set(d.steig, []).get(d.steig)).push({ f, d }); for (const l of f.lines) for (const q of l.pts) if (q.dev) (at.get(q.dev) ?? at.set(q.dev, new Set()).get(q.dev)).add(l); }
  return (l, d) => (by.get(d.steig) ?? []).filter(o => o.d !== d).flatMap(o => [...at.get(o.d.id) ?? []].filter(m => joined(l, m)).map(m => ({ ...o, l: m })));
}

/** Weg von einem Bauteil entlang der Leitungen, auch über Stockwerke. links(f, l): Länge eines Stücks und was sonst mitzählt. Ergebnis für Dijkstra: Knoten → [{ to, l, f, a, b }]. Ein Durchbruch hat je Kabel einen eigenen Knoten, sonst hingen alle Stromkreise darin zusammen. */
export function graph(floors, ok) {
  const adj = new Map(), cross = crossing(floors), put = (a, e) => (adj.get(a) ?? adj.set(a, []).get(a)).push(e), dev = new Map(floors.flatMap(f => f.devices.map(d => [d.id, d])));
  const node = (id, l) => (isRiser(dev.get(id)) ? `${id}|${l.kabel ?? l.type}` : id);
  for (const f of floors) for (const l of f.lines) { if (!ok(l)) continue; let a = -1;
    l.pts.forEach((q, i) => { if (!q.dev) return; if (a >= 0 && l.pts[a].dev !== q.dev) { const e = { f, l, a, b: i }, u = node(l.pts[a].dev, l), v = node(q.dev, l); put(u, { ...e, to: v }); put(v, { ...e, to: u }); } a = i; const d = dev.get(q.dev); if (isRiser(d)) for (const o of cross(l, d)) if (ok(o.l)) put(node(d.id, l), { to: node(o.d.id, o.l) }); }); }
  return adj;
}

// ---------- Nach jeder Bearbeitung ----------
/** Stand der Durchbrüche und Kabel vor einer Bearbeitung. */
export const before = p => ({ floors: p.floors.length, at: new Map(risers(p).map(q => [q.d.id, { ...q.d }])), line: new Map(p.floors.flatMap(f => f.lines.filter(l => l.kabel).map(l => [l.id, { kabel: l.kabel, type: l.type, bau: l.bau, f: f.id }]))) });
/** Gegenstücke nachführen: verschoben, gelöscht, Art oder Stand geändert. f: das bearbeitete Stockwerk. Ergebnis: Anzahl mitgelöschter Teile auf anderen Stockwerken. */
export function follow(p, was, f) {
  let n = 0; const now = new Map(risers(p).map(q => [q.d.id, q])), old = [...was.at.values()], mates = o => old.filter(x => x.id !== o.id && (x.steig === o.steig || (dist(x, o) < 2 && x.type === o.type && chain(o, x))));
  const floorOf = id => now.get(id)?.f; // benachbart über dieselbe Stelle zählt nur auf demselben Stockwerk
  function chain(o, x) { return !!floorOf(o.id) && floorOf(o.id) === floorOf(x.id); }
  for (const o of old) { const q = now.get(o.id); if (!q || q.f !== f || (dist(q.d, o) < .05 && q.d.bau === o.bau)) continue;
    const todo = [o], seen = new Set([o.id]); while (todo.length) for (const m of mates(todo.pop())) { if (seen.has(m.id)) continue; seen.add(m.id); todo.push(m); const t = now.get(m.id); if (!t || dist(t.d, m) > .05) continue; t.d.x = q.d.x; t.d.y = q.d.y; t.d.room = roomAt(t.f, t.d)?.id ?? t.d.room; if (m.steig === o.steig) { if (q.d.bau) t.d.bau = q.d.bau; else delete t.d.bau; } } }
  // gelöscht: das andere Ende geht mit, Leitungen behalten ihren Endpunkt
  for (const o of old) if (!now.has(o.id)) for (const m of old) if (m.id !== o.id && m.steig === o.steig && now.has(m.id)) { const { f: g, d } = now.get(m.id); for (const l of g.lines) for (const q of l.pts) if (q.dev === d.id) { q.x = d.x; q.y = d.y; delete q.dev; } g.devices = g.devices.filter(x => x !== d); now.delete(m.id); n++; }
  const lines = new Map(p.floors.flatMap(g => g.lines.map(l => [l.id, { g, l }])));
  for (const [id, o] of was.line) { const q = lines.get(id), rest = [...was.line].filter(([x, m]) => x !== id && m.kabel === o.kabel);
    if (q) { if (q.l.type !== o.type || q.l.bau !== o.bau) for (const [x, m] of rest) { const t = lines.get(x); if (!t || t.l.type !== m.type || t.l.bau !== m.bau) continue; t.l.type = q.l.type; if (q.l.bau) t.l.bau = q.l.bau; else delete t.l.bau; } }
    else if (o.f === f?.id || !p.floors.some(g => g.id === o.f)) for (const [x] of rest) { const t = lines.get(x); if (t) { t.g.lines = t.g.lines.filter(l => l !== t.l); lines.delete(x); n++; } } }
  levelRisers(p); return n;
}
/** Neu angelegte Teile auf allen Stockwerken als Bestand oder neu kennzeichnen. had: Kennungen vorher je Stockwerk, neue Stockwerke bleiben, wie sie sind. */
export const idsAll = p => new Map(p.floors.map(f => [f.id, idsOf(f)]));
export const tagAll = (p, had, view) => { for (const f of p.floors) if (had.has(f.id)) tagNew(f, had.get(f.id), view); };

// ---------- Leitung zeichnen und verlegen ----------
/** Die gezeichnete Leitung durch die Decke führen: beendet das Stück auf Stockwerk i und liefert den Anfang auf Stockwerk j. pts: bisherige Punkte. */
export function crossLine(p, i, j, type, pts, kabel = uid()) {
  const f = p.floors[i], t = riserFor(type), last = pts.at(-1), d = last.dev && byId(f.devices, last.dev); let way = null, at = last, line = pts;
  if (isRiser(d)) { way = riserWay(p, i, d, j) ?? f.devices.filter(x => isRiser(x) && x.type === d.type && dist(x, d) < 2).map(x => riserWay(p, i, x, j)).find(Boolean); if (way && way[0].d !== d) line = [...pts.slice(0, -1), { ...last, dev: way[0].d.id }]; }
  if (!way) { if (d && d.edge != null) at = beside(f, d); else if (d) at = { x: d.x, y: d.y }; way = addRisers(p, i, j, at, t); const q = { x: way[0].d.x, y: way[0].d.y, dev: way[0].d.id }; line = d ? [...pts, q] : [...pts.slice(0, -1), q]; }
  const head = { type, note: '', kabel }; if (line.length > 1) f.lines.push({ ...head, id: uid(), pts: line }); pass(way, head); const e = way.at(-1).d; return { kabel, start: { x: e.x, y: e.y, dev: e.id } };
}
/** Platz neben einem Bauteil an seiner Wand, direkt vor dem Putz. */
function beside(f, d) { const r = byId(f.rooms, d.room), e = edge(r.pts, d.edge % r.pts.length), w = (d.w ?? DEV[d.type].w) / 2 + 12, off = d.off + w <= e.len - 3 ? d.off + w : Math.max(3, d.off - w); return onEdge(e, off, 2); }

/** Von welchem Stockwerk der Strom kommt: das eigene, sonst das nächste mit Verteiler. Ergebnis: Nummer oder -1. */
export function powerFloor(p, i) { return p.floors.map((f, k) => k).filter(k => sourceOf(p.floors[k])).sort((a, b) => Math.abs(a - i) - Math.abs(b - i) || a - b)[0] ?? -1; }
/** Stelle für den Durchbruch: nah am Verteiler, auf allen Stockwerken dazwischen an einer Wand ohne Tür und Fenster. */
function spotFor(p, g, i, box) {
  const G = p.floors[g], s = Math.sign(i - g), fs = []; for (let k = g; k !== i + s; k += s) fs.push(p.floors[k]); const holes = new Map(fs.map(f => [f, wallHoles(f)])), c = onEdge(edge(byId(G.rooms, box.room).pts, box.edge), box.off); let best = null;
  const fits = (f, q) => { const r = roomAt(f, q); if (!r) return false; return r.pts.some((_, e) => { const E = edge(r.pts, e), u = project(q, E); return u.dn >= 0 && u.dn < 12 && u.off > 2 && u.off < E.len - 2 && !(holes.get(f)[`${r.id}:${e}`] ?? []).some(h => u.off > h.x0 - 8 && u.off < h.x1 + 8); }); };
  for (const r of G.rooms) r.pts.forEach((_, e) => { const E = edge(r.pts, e); for (let o = 8; o < E.len - 6; o += 8) { const q = onEdge(E, o, 2); if (r.id === box.room && e === box.edge % r.pts.length && Math.abs(o - box.off) < (box.w ?? DEV[box.type].w) / 2 + 8) continue; const v = dist(q, c) + (r.id === box.room ? 0 : /flur|diele|gang|treppe|keller|technik|haus/i.test(r.name) ? 150 : 400); if ((!best || v < best.v) && fs.every(f => fits(f, q))) best = { ...q, v }; } });
  return best && { x: r1(best.x), y: r1(best.y) };
}
/** Strom auf einem Stockwerk ohne eigenen Verteiler verlegen: je Zuleitung ein Kabel vom Verteiler auf Stockwerk g durch die Decke. Ergebnis wie layPower, oder { error }. */
export function layAcross(p, i, g, rooms, { fresh = false, may = () => true, mayOther = may } = {}) {
  const f = p.floors[i], G = p.floors[g], box = sourceOf(G), here = new Map(f.lines.map(l => [l.id, l]));
  let way = null; for (const d of G.devices) if (d.type === 'steig' && d.bau !== 'weg' && (way = riserWay(p, g, d, i))) break;
  if (!way) { const at = spotFor(p, g, i, box); if (!at) return { error: `Die Grundrisse liegen nicht übereinander. Setze den Durchbruch selbst, unter „Leitungen“.` }; way = addRisers(p, g, i, at); }
  const end = way.at(-1).d, r = layPower(f, rooms, { fresh, may, from: end }); if (!r) return { error: 'Der Durchbruch liegt in keinem Raum. Verschiebe ihn an eine Wand.' };
  const gone = new Set([...here.values()].filter(l => l.kabel && !f.lines.includes(l)).map(l => l.kabel)); if (gone.size) for (const h of p.floors) if (h !== f) h.lines = h.lines.filter(l => !(gone.has(l.kabel) && isPower(l) && mayOther(l)));
  for (const l of f.lines) if (!here.has(l.id) && l.pts[0].dev === end.id) { l.kabel = uid(); const was = new Set(G.lines); layBetween(G, l.type, box, way[0].d, `${l.note} (${f.name})`); for (const m of G.lines) if (!was.has(m)) m.kabel = l.kabel; pass(way, { type: l.type, note: l.note, kabel: l.kabel }); }
  return { ...r, from: G.name };
}
