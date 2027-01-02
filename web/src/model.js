import { area, clockwise, edge, onEdge, project, dist, bbox, centroid, clamp, inside, segDist, r1 } from './geom.js';
import { DEV, OPEN, LINES, floorFor } from './catalog.js';
import { clean } from './abgleich.js';
import { NORM, risers, workRoom, lockDir } from './norm.js';
import { saubereFelder } from './moebel.js';
import { spec, pack } from './treppe.js'; import * as Ga from './garten.js';
import { sane, isPanel, removePanel, copyPanel } from './verteiler.js';

export const SLAB = 30; // Decke zwischen zwei Stockwerken, cm
export const OUTER = 24, INNER = 11.5, FORMAT = 'raumstrom', VERSION = 1;
// Weltweit eindeutige Kennungen, damit später mehrere Geräte dasselbe Projekt abgleichen können
export const uid = () => (globalThis.crypto?.randomUUID?.() ?? Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10)).join('')).replaceAll('-', '').slice(0, 20);

// Übliche Maße in Deutschland (cm, Mitte der Dose): Höhen über fertigem Fußboden und Abstände nach DIN 18015-3.
// Senkrechte Zone: 10 bis 30 cm neben Rohbaukante oder Ecke; 15 cm liegt darin und lässt Platz für Zarge und Rahmen.
const r2 = v => Math.round(v * 100) / 100;
export const STD = { dose: 30, schalter: 105, arbeit: 115, tuer: 15, ecke: 15 };
export const HZ = { dose: 'Steckdosenhöhe', schalter: 'Schalterhöhe', arbeit: 'Über Arbeitsfläche' };
export const stdOf = p => (p.std ??= { ...STD });
// Welche Standardhöhe gehört zu diesem Bauteil? null = keine (z. B. Heizkörper)
export const hzOf = type => { const t = DEV[type]; return t?.mount === 'wall' && !t.real && t.h === 8 ? (t.z === 30 ? 'dose' : t.z === 105 ? 'schalter' : null) : null; };
// Bei Mehrfachdosen zählt das Maß bis zur Mitte der ersten Dose
export const halfGang = type => (hzOf(type) ? (DEV[type].w - 8) / 2 : 0);

export const newFloor = name => ({ id: uid(), name, rooms: [], openings: [], devices: [], lines: [], parts: [], wires: [], tests: [], photos: [] });
export const newProject = name => ({ format: FORMAT, v: VERSION, id: uid(), name, created: Date.now(), updated: Date.now(), std: { ...STD }, floors: [newFloor('Erdgeschoss')] });

export const byId = (a, id) => a.find(o => o.id === id);
export const floorHeight = f => Math.max(0, ...f.rooms.map(r => r.height)) || 250;

export function addRoom(f, { name, pts, height = 250, floor }) {
  pts = clockwise(pts.map(p => ({ x: r1(p.x), y: r1(p.y) })));
  const room = { id: uid(), name: name || 'Raum', pts, height, floor: floor || floorFor(name || ''), color: '#F6F3EC' };
  f.rooms.push(room);
  return room;
}
export const rect = (x, y, w, h) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
export const lshape = (x, y, w, h, cw, ch) => // Ecke rechts unten ausgespart
  [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h - ch }, { x: x + w - cw, y: y + h - ch }, { x: x + w - cw, y: y + h }, { x, y: y + h }];
export function freeSpot(f) {
  if (!f.rooms.length) return { x: 0, y: 0 };
  const b = bbox(f.rooms.flatMap(r => r.pts));
  return { x: b.x1 + INNER, y: b.y0 };
}

export function devPos(f, d) { // Grundpunkt + Richtung in den Raum
  const r = byId(f.rooms, d.room);
  if (d.edge != null && r) {
    const e = edge(r.pts, d.edge % r.pts.length);
    const p = onEdge(e, clamp(d.off, 0, e.len));
    return { ...p, n: e.n, rot: Math.atan2(e.d.y, e.d.x) };
  }
  const rot = ((d.rot || 0) * Math.PI) / 180;
  return { x: d.x, y: d.y, rot, n: { x: -Math.sin(rot), y: Math.cos(rot) } };
}
export const devZ = (f, d) => {
  const t = DEV[d.type];
  if (t.mount === 'ceiling') return (byId(f.rooms, d.room)?.height ?? floorHeight(f)) - (d.type === 'pendel' ? 0 : 1);
  if (t.riser) return d.z; // Deckendurchbruch, siehe etagen.js
  return t.mount === 'floor' ? (!d.room && Ga.hatGarten(f) ? Ga.standHoehe(f, d) + (t.garten ? 0 : 5) : 0) : t.real ? d.z + (d.h ?? t.h) / 2 : d.z;
};
export function nearestWall(f, p, max = Infinity) {
  let best = null;
  for (const r of f.rooms) r.pts.forEach((_, i) => {
    const e = edge(r.pts, i);
    let dd = segDist(p, e.a, e.b);
    if (project(p, e).dn < 0) dd += 3; // bei Doppelwand den Raum bevorzugen, in dem der Finger liegt
    if (dd < max && (!best || dd < best.dd)) best = { room: r, i, e, off: clamp(project(p, e).off, 0, e.len), dd };
  });
  return best;
}
export const roomAt = (f, p) => f.rooms.findLast(r => inside(p, r.pts));

export function addDevice(f, type, p, opts = {}) {
  const t = DEV[type];
  const d = { id: uid(), type, z: t.z, circuit: '', note: '' };
  if (t.mount === 'wall') {
    const w = nearestWall(f, p);
    if (!w) return null;
    Object.assign(d, { room: w.room.id, edge: w.i, off: r1(fitOff(w.e.len, w.off, t.w)) });
  } else {
    const r = roomAt(f, p);
    Object.assign(d, { room: r?.id ?? null, x: r1(p.x), y: r1(p.y), rot: 0 });
  }
  if (hzOf(type)) d.hz = opts.z == null || 'hz' in opts ? hzOf(type) : ['dose', 'schalter', 'arbeit'].find(k => STD[k] === opts.z); // ein vorgegebenes Maß soll beim Ändern der Standardhöhe nicht verrutschen
  Object.assign(d, opts); if (!d.hz) delete d.hz;
  f.devices.push(d);
  return d;
}
export const fitOff = (len, off, w) => (w >= len ? len / 2 : clamp(off, w / 2, len - w / 2));

/** Woran ein Maß endet: Tür, Fenster oder Ecke. Ein Wandstück, das wegkommt, hinterlässt eine Ecke. */
const sideOf = h => (h.o.type === 'wand' ? 'ecke' : OPEN[h.o.type].kind === 'door' || h.z0 < 1 ? 'tuer' : 'fenster');
// Alle Standardplätze an einer Wand: neben Türen, Fenstern und in den Ecken
export function stdSpots(f, room, i, type, z, std = STD) {
  const len = edge(room.pts, i).len, half = halfGang(type), W = DEV[type].w, holes = (wallHoles(f)[`${room.id}:${i}`] || []).filter(h => z > h.z0 - 8 && z < h.z1 + 8), out = [];
  const put = (off, dir, by, ref) => { if (off - W / 2 >= 0 && off + W / 2 <= len && !holes.some(h => off + W / 2 > h.x0 && off - W / 2 < h.x1)) out.push({ off: r2(off), dir, by, ref }); };
  for (const h of holes) { const by = sideOf(h), gap = by === 'ecke' ? std.ecke : std.tuer, d = hzOf(type) === 'schalter' ? lockDir(h) : 0; if (d <= 0) put(h.x0 - gap - half, -1, by, h.x0); if (d >= 0) put(h.x1 + gap + half, 1, by, h.x1); } // Schalter an einflügeligen Türen nur an die Schlossseite
  put(std.ecke + half, 1, 'ecke', 0); put(len - std.ecke - half, -1, 'ecke', len);
  return Object.assign(out, { holes, len });
}
// Nächster Standardplatz zur angetippten Stelle; ist er belegt, rückt das Bauteil im Rahmenraster daneben
export function stdPlace(f, room, i, off, type, z, std = STD, reach = 35, self) {
  const s = stdSpots(f, room, i, type, z, std), W = DEV[type].w, inHole = s.holes.some(h => off > h.x0 && off < h.x1);
  const best = s.filter(c => inHole ? c.by !== 'ecke' : Math.abs(c.off - off) <= reach).sort((a, b) => Math.abs(a.off - off) - Math.abs(b.off - off))[0]; if (!best) return null;
  let o = best.off; const others = f.devices.filter(d => d !== self && d.room === room.id && d.edge === i && Math.abs((d.z ?? 0) - z) < 7 && !DEV[d.type].real);
  for (let n = 0, hit; n < 8 && (hit = others.find(d => Math.abs(d.off - o) < ((d.w ?? DEV[d.type].w) + W) / 2 - 1)); n++) o = r2(hit.off + best.dir * (((hit.w ?? DEV[hit.type].w) + W) / 2 - 0.9));
  if (o - W / 2 < 0 || o + W / 2 > s.len || s.holes.some(h => o + W / 2 > h.x0 && o - W / 2 < h.x1)) return null;
  return { ...best, off: o, moved: o !== best.off };
}
// Abstand zur nächsten Tür oder zum nächsten Fenster auf derselben Wand
export function openDist(f, d) {
  const r = byId(f.rooms, d.room), half = halfGang(d.type); let best = null; if (!r || d.edge == null) return null;
  for (const h of wallHoles(f)[`${r.id}:${d.edge}`] || []) if (h.o.type !== 'wand') for (const [ref, dir] of [[h.x0, -1], [h.x1, 1]]) { const v = (d.off - ref) * dir - half; if (v > 0 && (!best || v < best.dist)) best = { dist: r1(v), ref, dir, by: sideOf(h) }; }
  return best;
}
/** Alle Maße eines Bauteils an der Wand, bis zur Mitte der äußeren Dose: nächste Kante links und rechts (Tür, Fenster, Ecke) und beide Ecken. */
export function measure(f, d, holes = wallHoles(f)) {
  const r = byId(f.rooms, d.room); if (!r || d.edge == null) return null; const e = d.edge % r.pts.length, len = edge(r.pts, e).len, half = halfGang(d.type), a = d.off - half, b = d.off + half;
  const refs = [{ at: 0, by: 'ecke' }, { at: len, by: 'ecke' }, ...(holes[`${r.id}:${e}`] ?? []).flatMap(h => [h.x0, h.x1].map(at => ({ at, by: sideOf(h) })))];
  const left = refs.filter(q => q.at <= a + .5).sort((x, y) => y.at - x.at)[0], right = refs.filter(q => q.at >= b - .5).sort((x, y) => x.at - y.at)[0];
  return { room: r, e, len, z: d.z, a, b, left: left && { ...left, dist: r1(a - left.at) }, right: right && { ...right, dist: r1(right.at - b) }, fromLeft: r1(a), fromRight: r1(len - b) };
}
/** Bauteil an seiner Wand verschieben und die Leitungspunkte daneben mitnehmen. */
export function shiftDevice(f, d, fn) {
  const r = byId(f.rooms, d.room), e0 = d.edge, off0 = d.off; fn(); if (!r || e0 == null || d.edge !== e0 || d.room !== r.id || Math.abs(d.off - off0) < .05) return;
  const E = edge(r.pts, e0 % r.pts.length), k = d.off - off0;
  for (const l of f.lines) l.pts.forEach((q, i) => { if (q.dev !== d.id) return; for (const s of [-1, 1]) for (let j = i + s; l.pts[j] && !l.pts[j].dev; j += s) { const p = project(l.pts[j], E); if (Math.abs(p.off - off0) > 1 || Math.abs(p.dn) > 70) break; l.pts[j].x = r1(l.pts[j].x + E.d.x * k); l.pts[j].y = r1(l.pts[j].y + E.d.y * k); } });
}
export function applyStd(p, std) {
  p.std = { ...std };
  for (const f of p.floors) for (const d of f.devices) if (d.hz) d.z = Math.min(std[d.hz], byId(f.rooms, d.room)?.height ?? 1000);
}

export function addOpening(f, type, p) {
  const t = OPEN[type], w = nearestWall(f, p);
  if (!w) return null;
  const width = Math.min(t.w, w.e.len);
  const o = { id: uid(), type, room: w.room.id, edge: w.i, off: r1(fitOff(w.e.len, w.off, width)), w: width,
    h: Math.min(t.h, w.room.height - t.sill), sill: t.sill, hinge: 0, side: 0 };
  f.openings.push(o);
  return o;
}
// Art wechseln: die Oberkante bleibt, wo sie ist; Türen reichen bis zum Boden, Fenster bekommen eine Brüstung
export function setOpening(o, type) {
  const top = o.sill + o.h, floor = OPEN[type].sill === 0; o.type = type;
  if (floor) o.sill = 0; else if (o.sill < 20) o.sill = Math.min(OPEN[type].sill, Math.max(20, top - 40)); o.h = r1(top - o.sill);
}
// Gegenüberliegende Raumwand hinter einer Öffnung
export function neighbor(f, o) {
  const r = byId(f.rooms, o.room); if (!r) return null;
  const e = edge(r.pts, o.edge % r.pts.length), c = onEdge(e, o.off);
  let best = null;
  for (const q of f.rooms) if (q !== r) q.pts.forEach((_, i) => {
    const g = edge(q.pts, i);
    if (g.n.x * e.n.x + g.n.y * e.n.y > -0.995) return;
    const pr = project(c, g), gap = -pr.dn;
    if (gap < -1 || gap > OUTER * 2 || pr.off < o.w / 2 - 3 || pr.off > g.len - o.w / 2 + 3) return;
    if (!best || gap < best.gap) best = { room: q, i, off: pr.off, gap: Math.max(gap, 0) };
  });
  return best;
}
// Löcher je Wand: eigene Öffnungen plus die der Nachbarräume. Beim Umbau gilt der Stand danach, außer die Etage kommt aus phaseFloor in umbau.js und zeigt schon eine bestimmte Ansicht.
const isGap = (f, o) => f.phase === 'alt' || f.phase === 'neu' || (o.type === 'wand' ? o.bau === 'weg' : o.bau !== 'weg');
export function wallHoles(f) {
  const map = {}, put = (r, i, h) => (map[`${r}:${i}`] ??= []).push(h);
  for (const o of f.openings) {
    const r = byId(f.rooms, o.room); if (!r || !isGap(f, o)) continue;
    const mk = (off, q = r) => ({ x0: off - o.w / 2, x1: off + o.w / 2, z0: o.sill, z1: o.type === 'wand' ? q.height : o.sill + o.h, o });
    put(r.id, o.edge % r.pts.length, mk(o.off));
    const nb = neighbor(f, o);
    if (nb) put(nb.room.id, nb.i, { ...mk(nb.off, nb.room), foreign: true });
  }
  return map;
}

export function moveRoom(f, r, dx, dy) {
  const mv = p => { p.x = r1(p.x + dx); p.y = r1(p.y + dy); };
  r.pts.forEach(mv);
  f.devices.forEach(d => d.room === r.id && d.edge == null && mv(d));
  const box = f.rooms.filter(q => q !== r);
  f.lines.forEach(l => l.pts.forEach(p => { // Leitungspunkte, die nur in diesem Raum liegen
    const old = { x: p.x - dx, y: p.y - dy };
    if (!p.dev && inRoom({ x: p.x + dx, y: p.y + dy }, r) && !box.some(q => inside(p, q.pts))) mv(p); void old;
  }));
}
const inRoom = (p, r) => inside(p, r.pts) || r.pts.some((a, i) => segDist(p, a, r.pts[(i + 1) % r.pts.length]) < 3);

export function snapRoom(f, r, thr) { // zieht den Raum an Nachbarwände (Wandstärke dazwischen) oder auf Fluchten
  let bx = null, by = null;
  const cand = (best, v) => (Math.abs(v) <= thr && (!best || Math.abs(v) < Math.abs(best.v)) ? { v } : best);
  for (let i = 0; i < r.pts.length; i++) {
    const e = edge(r.pts, i);
    for (const q of f.rooms) if (q !== r) for (let j = 0; j < q.pts.length; j++) {
      const g = edge(q.pts, j), anti = e.n.x * g.n.x + e.n.y * g.n.y < -0.99;
      const same = e.n.x * g.n.x + e.n.y * g.n.y > 0.99;
      if (!anti && !same) continue;
      if (Math.abs(e.n.x) > 0.99) bx = cand(bx, g.a.x + (anti ? -g.n.x * INNER : 0) - e.a.x);
      if (Math.abs(e.n.y) > 0.99) by = cand(by, g.a.y + (anti ? -g.n.y * INNER : 0) - e.a.y);
    }
  }
  return { x: bx?.v ?? 0, y: by?.v ?? 0 };
}
export function rotateRoom(f, r) {
  const c = centroid(r.pts), rot = p => { const x = p.x - c.x, y = p.y - c.y; p.x = r1(c.x - y); p.y = r1(c.y + x); };
  r.pts.forEach(rot);
  f.devices.forEach(d => { if (d.room === r.id && d.edge == null) { rot(d); d.rot = ((d.rot || 0) + 90) % 360; } });
}
export function setEdgeLength(f, r, i, len) { // verschiebt die folgende Wand parallel
  const n = r.pts.length, e = edge(r.pts, i), k = len - e.len;
  const a = r.pts[(i + 1) % n], b = r.pts[(i + 2) % n];
  for (const p of [a, b]) { p.x = r1(p.x + e.d.x * k); p.y = r1(p.y + e.d.y * k); }
  refit(f, r);
}
export function refit(f, r) { // Bauteile nach Größenänderung wieder auf die Wand holen
  const W = o => o.w ?? DEV[o.type]?.w ?? 0;
  for (const o of [...f.openings, ...f.devices]) if (o.room === r.id && o.edge != null) {
    const len = edge(r.pts, o.edge).len;
    if (OPEN[o.type]) o.w = Math.min(o.w, r1(len));
    o.off = r1(fitOff(len, o.off, W(o)));
  }
}
export function removeRoom(f, r) {
  f.rooms = f.rooms.filter(x => x !== r);
  f.openings = f.openings.filter(o => o.room !== r.id); f.photos = (f.photos ?? []).filter(o => o.room !== r.id);
  const gone = f.devices.filter(d => d.room === r.id);
  gone.forEach(d => { freeze(f, d, r); if (isPanel(d)) removePanel(f, d.id); });
  f.devices = f.devices.filter(d => d.room !== r.id);
}
function freeze(f, d, r) { // Leitungsenden behalten ihre Lage
  const p = d.edge != null ? onEdge(edge(r.pts, d.edge), d.off) : d;
  f.lines.forEach(l => l.pts.forEach(q => { if (q.dev === d.id) { q.x = p.x; q.y = p.y; delete q.dev; } }));
}
export function removeObj(f, kind, o) {
  if (kind === 'rooms') return removeRoom(f, o);
  if (kind === 'devices') { const r = byId(f.rooms, o.room); freeze(f, o, r ?? { pts: [] }); if (isPanel(o)) removePanel(f, o.id); }
  f[kind] = f[kind].filter(x => x !== o);
}
export function duplicateRoom(f, r) {
  const s = freeSpot(f), b = bbox(r.pts), dx = s.x - b.x0, dy = s.y - b.y0;
  const c = structuredClone(r); c.id = uid(); c.name = r.name + ' 2';
  c.pts.forEach(p => { p.x += dx; p.y += dy; });
  f.rooms.push(c);
  for (const k of ['openings', 'devices']) for (const o of f[k].filter(o => o.room === r.id)) {
    const q = { ...o, id: uid(), room: c.id };
    if (q.edge == null) { q.x += dx; q.y += dy; }
    f[k].push(q); if (k === 'devices' && isPanel(o)) copyPanel(f, o.id, f, q.id);
  }
  return c;
}

/** Obere Leitungsebene eines Raums, innerhalb der oberen Zone nach DIN 18015-3 (15 bis 45 cm unter der Decke): meist 30 cm unter der Decke. Sind über einem Fenster oder einer Tür weniger als 15 cm Luft, rückt die Leitung in die Mitte zwischen Sturz und Decke. */
export function topZ(r, holes) {
  let z = r.height - 30; r.pts.forEach((_, i) => { for (const h of holes[`${r.id}:${i}`] ?? []) if (h.o.type !== 'wand' && z - h.z1 < 15) z = Math.max(z, (r.height + h.z1) / 2); }); return Math.min(z, r.height - NORM.oben[0]);
}
/** Reicht eine Öffnung so hoch, dass in der Wand darüber kein Platz bleibt, führt die Leitung dort durch die Decke. */
const tooHigh = (r, h) => h.z1 > r.height - NORM.oben[0] - 3;
export const lineZ = (f, l) => l.z ?? (LINES[l.type].top != null ? floorHeight(f) - LINES[l.type].top : LINES[l.type].z);
/** Verlegehöhe für die Anzeige: bei selbst gewählter Höhe diese, sonst die Ebene im Raum des ersten Bauteils. */
export const shownZ = (f, l) => { const d = l.pts.map(p => p.dev && byId(f.devices, p.dev)).find(Boolean), r = d && byId(f.rooms, d.room); return l.z == null && LINES[l.type].top != null && r ? topZ(r, wallHoles(f)) : lineZ(f, l); };
export const linePts = (f, l) => l.pts.map(p => {
  const d = p.dev && byId(f.devices, p.dev);
  return d ? { ...devPos(f, d), dev: d } : { x: p.x, y: p.y }; // Anschluss fehlt oder ist für diesen Nutzer ausgeblendet
});
// Wand, in der ein Leitungspunkt liegt: bis 18 cm davor (so weit liegen mehrere Leitungen im Plan nebeneinander) oder im Mauerwerk. Ergebnis: Ort direkt an der Wand und Höhenversatz; null = frei im Raum
const NEAR = 18;
function inWall(f, p, d) { // d: Bauteil an diesem Punkt, dann zählt nur dessen Wand, auch wenn es dicht an einer Ecke sitzt
  const own = d && byId(f.rooms, d.room), r = own ?? f.rooms.findLast(r => inside(p, r.pts)); let hit = null;
  if (!r) return f.rooms.some(r => r.pts.some((a, i) => segDist(p, a, r.pts[(i + 1) % r.pts.length]) <= OUTER + 1)) ? { x: p.x, y: p.y, up: 0, r: null } : null;
  r.pts.forEach((_, i) => {
    if (own && i !== d.edge % r.pts.length) return; const e = edge(r.pts, i), q = project(p, e); if (q.dn > NEAR + .5 || q.off < -NEAR - 1 || q.off > e.len + NEAR + 1) return;
    hit ??= { x: p.x, y: p.y, up: Math.max(0, q.dn - 3), r }; const k = Math.min(0, 2 - q.dn); hit.x += e.n.x * k; hit.y += e.n.y * k;
  });
  return hit;
}
/** Weg einer Stromleitung an den Wänden eines Raums zwischen zwei Bauteilen, nach DIN 18015-3: Steckdosen in der unteren Zone, um Türen herum über die obere, senkrecht nur neben Ecken, Türen und Fenstern oder direkt am Bauteil.
 * runs: [{e: Wand, a, b: Abstände vom Wandanfang}]. Ergebnis: {len, at: [[t, z], …]} mit t = Weglänge ab A, oder null, wenn die Leitung ganz in der oberen Zone bleibt. */
export function wallLeg(f, r, runs, A, B, holes = wallHoles(f)) {
  const lowly = d => d.z <= 60, mid = d => !DEV[d.type].sw && d.z > 60 && d.z <= NORM.mitte[1], inZone = (z, [a, b]) => z >= a && z <= b;
  const kind = lowly(A) || lowly(B) ? NORM.unten : (mid(A) || mid(B)) && workRoom(r, f.devices) ? NORM.mitte : null; if (!kind) return null;
  const fit = [A, B].map(d => d.z).find(z => inZone(z, kind)), Z = fit ?? (kind === NORM.unten ? STD.dose : STD.arbeit), top = topZ(r, holes);
  let T = 0; const rise = [], block = [];
  for (const q of runs) { const E = edge(r.pts, q.e), hs = holes[`${r.id}:${q.e}`] ?? [], s = q.b >= q.a ? 1 : -1, lo = Math.min(q.a, q.b), hi = Math.max(q.a, q.b), t0 = T, t = o => t0 + (o - q.a) * s;
    for (const o of risers(E.len, hs)) if (o >= lo && o <= hi) rise.push(t(o));
    for (const h of hs) if (h.z0 < Z + 5 && h.z1 > Z - 5 && h.x1 > lo + 1 && h.x0 < hi - 1) if (tooHigh(r, h)) return null; else block.push([t(Math.max(lo, Math.min(hi, s > 0 ? h.x0 : h.x1))), t(Math.max(lo, Math.min(hi, s > 0 ? h.x1 : h.x0)))]);
    T += hi - lo; }
  const over = []; for (const [a, b] of block.sort((x, y) => x[0] - y[0])) { const u = Math.max(0, ...rise.filter(t => t <= a)), d = Math.min(T, ...rise.filter(t => t >= b)), last = over.at(-1); if (last && u <= last[1] + 1) last[1] = Math.max(last[1], d); else over.push([u, d]); }
  if (over.length === 1 && over[0][0] <= 0 && over[0][1] >= T) return null;
  const at = [[0, Z]]; for (const [u, d] of over) { if (u > 0) at.push([u, Z]); else at.length = 0; at.push([u, top], [d, top]); if (d < T) at.push([d, Z]); }
  if (at.at(-1)[1] === Z) at.push([T, Z]); return { at, T, len: [...at.map(q => q[1]), B.z].reduce((q, z) => [z, q[1] + Math.abs(z - q[0])], [A.z, T])[1] };
}
export function linePath3(f, l, holes) { // {x,y,z} inklusive der senkrechten Stücke an den Anschlüssen
  const pts = linePts(f, l), out = [], t = LINES[l.type], z = lineZ(f, l), cable = t.cat === 'strom' || t.cat === 'daten', H = floorHeight(f);
  const stub = i => [pts[i], pts[i - 1], pts[i + 1]].find((q, n) => q?.dev && q.dev.edge != null && (!n || (!pts[i].dev && Math.abs((q.x - pts[i].x) * q.n.y - (q.y - pts[i].y) * q.n.x) < 1 && dist(q, pts[i]) <= NEAR + 1)))?.dev;
  const wall = pts.map((p, i) => (cable ? inWall(f, p, stub(i)) : null)), at = pts.map((p, i) => (wall[i] ? { x: wall[i].x, y: wall[i].y } : { x: p.x, y: p.y }));
  const top = t.top != null && (l.z == null || l.z > H / 2), base = i => { // mehrere Leitungen liegen übereinander, aber nie außerhalb der Zone
    if (!top || l.z != null || !wall[i]) return z; const r = wall[i].r; if (!r) return H - t.top; const b = topZ(r, holes ??= wallHoles(f)), u = wall[i].up; return b + 15 <= r.height - NORM.oben[0] + .1 ? b + u : b - u * .6; };
  const low = d => d && DEV[d.type].mount === 'floor' && !DEV[d.type].riser, onWall = p => p.dev && p.dev.edge != null;
  // An der Wand verläuft eine Stromleitung waagerecht in einer Installationszone, quer durch den Raum dagegen in der Decke
  const garden = Ga.hatGarten(f), runs = pts.slice(1).map((q, i) => {
    const p = pts[i], mid = k => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k }), erde = l.z == null && garden ? Ga.imErdreich(f, l, mid(.5)) : null; if (erde != null) return [erde, erde, true];
    if (top && [.25, .5, .75].some(k => !inWall(f, mid(k)))) { const c = low(p.dev) || low(q.dev) ? 1 : (roomAt(f, mid(.5))?.height ?? H) - 1; return [c, c, true]; }
    if (top && l.z == null) for (const r of f.rooms) for (let e = 0; e < r.pts.length; e++) { const E = edge(r.pts, e), u = project(p, E), v = project(q, E); if (u.dn < -2 || v.dn < -2 || u.dn > NEAR + 1 || v.dn > NEAR + 1) continue; const lo = Math.min(u.off, v.off), hi = Math.max(u.off, v.off); if ((holes ??= wallHoles(f))[`${r.id}:${e}`]?.some(h => tooHigh(r, h) && h.x1 > lo + 1 && h.x0 < hi - 1)) return [r.height - 1, r.height - 1]; }
    const a = base(i), b = base(i + 1), k = onWall(p) && !onWall(q) ? b : onWall(q) && !onWall(p) ? a : null; if (k != null) return [k, k];
    return top && Math.abs(a - b) <= NEAR ? [Math.min(a, b), Math.min(a, b)] : [a, b]; // waagerecht, auch wenn die Leitung an der nächsten Wand weiter vorn liegt
  });
  const put = (q, h) => { const o = out.at(-1); if (!o || Math.hypot(o.x - q.x, o.y - q.y) > .05 || Math.abs(o.z - h) > 1) out.push({ x: q.x, y: q.y, z: h }); };
  // Abschnitt zwischen zwei Bauteilen an der Wand desselben Raums: Weg in der unteren Zone suchen
  const leg = i => {
    const A = pts[i].dev, r = onWall(pts[i]) && byId(f.rooms, A.room); if (!top || l.z != null || !r) return null; let j = i + 1; while (j < pts.length && !pts[j].dev) j++;
    if (!(j < pts.length && onWall(pts[j]) && pts[j].dev.room === A.room)) return null; const way = [];
    for (let k = i; k < j; k++) { if (runs[k][2]) return null; const d = dist(pts[k], pts[k + 1]); if (d < .6 || (d <= NEAR + 1 && (k === i || k === j - 1) && !(onWall(pts[k]) && onWall(pts[k + 1])))) continue;
      const e = r.pts.findIndex((_, e) => { const E = edge(r.pts, e), p = project(pts[k], E), q = project(pts[k + 1], E); return Math.abs(p.dn - q.dn) < 1.5 && p.dn > -2 && p.dn < NEAR + 1 && p.off > -NEAR - 1 && p.off < E.len + NEAR + 1 && q.off > -NEAR - 1 && q.off < E.len + NEAR + 1; }); if (e < 0) return null;
      const E = edge(r.pts, e), fit = o => clamp(o, 0, E.len); way.push({ e, a: fit(project(pts[k], E).off), b: fit(project(pts[k + 1], E).off), dn: project(pts[k], E).dn }); }
    const w = way.length && wallLeg(f, r, way, A, pts[j].dev, holes ??= wallHoles(f)); if (!w) return null;
    const up = Math.min(15, Math.max(0, way[0].dn - 3)), marks = [], here = T => { let t = 0; for (const q of way) { const L = Math.abs(q.b - q.a); if (T <= t + L + .01) { const p = onEdge(edge(r.pts, q.e), q.a + Math.sign(q.b - q.a) * (T - t), 2); return p; } t += L; } const q = way.at(-1); return onEdge(edge(r.pts, q.e), q.b, 2); };
    let t = 0; const corners = way.slice(0, -1).map(q => (t += Math.abs(q.b - q.a)));
    w.at.forEach(([T, h], n) => { const p = w.at[n - 1]; if (p && Math.abs(p[1] - h) < 1) for (const c of corners) if (c > p[0] + .5 && c < T - .5) { const k = corners.indexOf(c), a = edge(r.pts, way[k].e), b = edge(r.pts, way[k + 1].e), q = onEdge(a, way[k].b, 2); marks.push({ x: q.x + b.n.x * 2, y: q.y + b.n.y * 2, z: h + up }); } marks.push({ ...here(T), z: h + up }); });
    return { end: j, marks };
  };
  let zin = null;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = !wall[i] && onWall(p) && p.n ? { x: p.x + p.n.x * 2, y: p.y + p.n.y * 2 } : at[i], dz = p.dev ? devZ(f, p.dev) : null, L = leg(i);
    const hs = [zin, dz, L ? null : runs[i]?.[0]].filter(v => v != null); let last = null; for (const h of hs) if (last == null || Math.abs(h - last) > 1) { put(q, h); last = h; }
    if (L) { for (const m of L.marks) put(m, m.z); zin = L.marks.at(-1).z; i = L.end - 1; } else zin = runs[i]?.[1];
  }
  return out;
}
export function lineLength(f, l, holes) {
  const p = linePath3(f, l, holes); let s = 0;
  for (let i = 1; i < p.length; i++) s += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y, p[i].z - p[i - 1].z);
  return s;
}
export function snapPoint(f, p, { devR = 0, wallR = 0, prev = null, grid = 5 } = {}) {
  let best = null;
  for (const d of f.devices) { const q = devPos(f, d), dd = dist(p, q); if (dd < devR && (!best || dd < best.dd)) best = { x: q.x, y: q.y, dev: d.id, dd }; }
  if (best) { delete best.dd; return best; }
  let q = { x: p.x, y: p.y };
  if (prev) { // waagerecht / senkrecht einrasten
    const a = Math.abs(q.x - prev.x), b = Math.abs(q.y - prev.y);
    if (b < a * 0.16) q.y = prev.y; else if (a < b * 0.16) q.x = prev.x;
  }
  const w = wallR && nearestWall(f, p, wallR);
  if (w) return roundP(onEdge(w.e, project(q, w.e).off < 0 || project(q, w.e).off > w.e.len ? w.off : project(q, w.e).off, 2));
  if (grid) { if (!prev || q.x !== prev.x) q.x = Math.round(q.x / grid) * grid; if (!prev || q.y !== prev.y) q.y = Math.round(q.y / grid) * grid; }
  return roundP(q);
}
const roundP = p => ({ x: r1(p.x), y: r1(p.y) });

// ---- Scan übernehmen --------------------------------------------------------
export function squareUp(pts, tol = 12) {
  const n = pts.length;
  let li = 0; for (let i = 0; i < n; i++) if (edge(pts, i).len > edge(pts, li).len) li = i;
  const d = edge(pts, li).d, a = -Math.atan2(d.y, d.x), c = Math.cos(a), s = Math.sin(a);
  const rot = pts.map(p => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c }));
  const kind = rot.map((_, i) => { const g = Math.abs((Math.atan2(edge(rot, i).d.y, edge(rot, i).d.x) * 180) / Math.PI); return Math.min(g, 180 - g) < tol ? 'h' : Math.abs(g - 90) < tol ? 'v' : 'x'; });
  if (n % 2 || kind.some((k, i) => k === 'x' || k === kind[(i + 1) % n])) return { pts: rot, squared: false };
  const val = rot.map((p, i) => { const q = rot[(i + 1) % n]; return kind[i] === 'h' ? (p.y + q.y) / 2 : (p.x + q.x) / 2; });
  return { squared: true, pts: rot.map((_, i) => { const j = (i + n - 1) % n; return kind[i] === 'h' ? { x: val[j], y: val[i] } : { x: val[i], y: val[j] }; }) };
}
export function importScan(f, scan, name) {
  let pts = scan.pts.map(p => ({ x: p[0], y: p[1] })), n = pts.length;
  if (n < 3) throw new Error('Scan enthält zu wenige Ecken');
  const lens0 = pts.map((_, i) => edge(pts, i).len);
  const flip = area(pts) < 0;
  const free0 = (scan.devices || []).filter(d => d.edge == null);
  // Bauteile ohne Wand relativ zum Polygon mitdrehen
  const sq = squareUp(pts), c0 = centroid(pts), c1 = centroid(sq.pts);
  let li = 0; for (let i = 0; i < n; i++) if (lens0[i] > lens0[li]) li = i;
  const ed = edge(pts, li).d, a = -Math.atan2(ed.y, ed.x);
  const turn = p => ({ x: c1.x + (p.x - c0.x) * Math.cos(a) - (p.y - c0.y) * Math.sin(a), y: c1.y + (p.x - c0.x) * Math.sin(a) + (p.y - c0.y) * Math.cos(a) });
  let out = sq.pts;
  const lens1 = out.map((_, i) => edge(out, i).len);
  if (flip) out = [...out].reverse();
  const s = freeSpot(f), b = bbox(out), dx = s.x - b.x0, dy = s.y - b.y0;
  const room = addRoom(f, { name, height: Math.round(scan.height || 250), pts: out.map(p => ({ x: p.x + dx, y: p.y + dy })) });
  const map = (i, off) => { // Kante + Abstand in neue Reihenfolge und Länge
    const o = off * (lens1[i] / lens0[i]);
    return flip ? { edge: (((n - 2 - i) % n) + n) % n, off: lens1[i] - o } : { edge: i, off: o };
  };
  for (const o of scan.openings || []) {
    const t = OPEN[o.type]; if (!t) continue;
    const m = map(o.edge, o.off), len = edge(room.pts, m.edge).len, w = Math.min(Math.round(o.w), len);
    f.openings.push({ id: uid(), type: o.type, room: room.id, edge: m.edge, off: r1(fitOff(len, m.off, w)), w, h: Math.round(o.h), sill: Math.round(o.sill), hinge: 0, side: 0 });
  }
  for (const d of (scan.devices || [])) if (DEV[d.type] && d.edge != null) {
    const m = map(d.edge, d.off), t = DEV[d.type], len = edge(room.pts, m.edge).len;
    f.devices.push({ id: uid(), type: d.type, room: room.id, edge: m.edge, off: r1(fitOff(len, m.off, t.w)), z: t.real || d.z == null ? t.z : Math.round(d.z), ...(hzOf(d.type) && Object.hasOwn(HZ, d.hz) ? { hz: d.hz } : {}), circuit: '', note: '' });
  }
  for (const d of free0) if (DEV[d.type]) { const p = turn(d); f.devices.push({ id: uid(), type: d.type, room: room.id, x: r1(p.x + dx), y: r1(p.y + dy), rot: 0, z: 0, circuit: '', note: '' }); }
  return room;
}

// ---- Online-Projekte ---------------------------------------------------------
// Objekte, die diese App nicht zeichnen kann (Wand gibt es nicht mehr, unbekannte Bauart, ungültige Werte), werden beiseitegelegt statt gelöscht,
// sonst hielte der Abgleich sie für gelöscht und nähme sie allen anderen weg.
export function takeHidden(p) {
  const out = [], num = v => Number.isFinite(v);
  for (const f of p.floors) {
    const cut = (k, ok) => { f[k] = f[k].filter(o => (clean(k.slice(0, -1), o) && ok(o)) || (out.push({ k, f: f.id, o }), false)); };
    cut('rooms', r => Array.isArray(r.pts) && r.pts.length > 2 && r.pts.every(q => num(q.x) && num(q.y)) && num(r.height));
    const wall = o => { const r = byId(f.rooms, o.room); return r && Number.isInteger(o.edge) && o.edge >= 0 && o.edge < r.pts.length && num(o.off); };
    cut('openings', o => Object.hasOwn(OPEN, o.type) && wall(o) && num(o.w) && num(o.h) && num(o.sill));
    cut('devices', d => Object.hasOwn(DEV, d.type) && (d.edge != null ? wall(d) : num(d.x) && num(d.y)));
    cut('lines', l => Object.hasOwn(LINES, l.type) && l.pts.length > 1);
    f.parts ??= []; f.wires ??= []; cut('parts', p => isPanel(byId(f.devices, p.panel)));
    const end = (e, w) => e.p === '@' || byId(f.parts, e.p)?.panel === w.panel; cut('wires', w => isPanel(byId(f.devices, w.panel)) && end(w.a, w) && end(w.b, w));
    f.tests ??= []; cut('tests', t => isPanel(byId(f.devices, t.panel)) && (t.part === '@' || byId(f.parts, t.part)?.panel === t.panel));
    f.photos ??= []; cut('photos', o => { const r = byId(f.rooms, o.room); return r && o.edge < r.pts.length; });
    for (const r of f.rooms) { r.color ??= '#F6F3EC'; r.floor ??= 'parkett'; } for (const d of f.devices) d.z ??= DEV[d.type].z;
  }
  if (!p.floors.length) p.floors.push({ ...newFloor('Erdgeschoss'), id: 'eg-' + p.id.slice(0, 30) });
  p.std = { ...STD, ...p.std }; return out;
}
export function withHidden(p, hidden) {
  if (!hidden?.length) return p; const q = { ...p, floors: p.floors.map(f => ({ ...f })) };
  for (const h of hidden) { const f = byId(q.floors, h.f); if (f && !byId(f[h.k], h.o.id)) f[h.k] = [...f[h.k], h.o]; } return q;
}

// ---- Prüfen / Import --------------------------------------------------------
export function parseProject(text) {
  let p; try { p = JSON.parse(text); } catch { throw new Error('Die Datei ist keine gültige Projektdatei.'); }
  if (p?.format !== FORMAT || !Array.isArray(p.floors)) throw new Error('Das ist keine Raumader-Projektdatei.');
  if (p.v > VERSION) throw new Error('Die Datei stammt aus einer neueren App-Version. Bitte die App aktualisieren.');
  const num = v => Number.isFinite(v) && Math.abs(v) < 1e6, str = v => (typeof v === 'string' ? v.slice(0, 500) : ''), arr = v => (Array.isArray(v) ? v : []), bau = o => (o.bau === 'alt' || o.bau === 'weg' ? { bau: o.bau } : {});
  const ID = { test: v => typeof v === 'string' && /^[\w-]{1,40}$/.test(v) }, seen = new Set(), once = id => (seen.has(id) ? uid() : (seen.add(id), id)); // doppelte Kennungen bekommen eine neue
  let size = p.floors.length; for (const f of p.floors) for (const k of ['rooms', 'openings', 'devices', 'lines', 'parts', 'wires', 'tests', 'photos']) for (const o of arr(f?.[k])) size += 1 + arr(o?.pts).length / 8;
  if (size > 40000) throw new Error('Die Datei ist zu groß für die App.');
  if (!ID.test(p.id)) p.id = uid();
  p.name = str(p.name) || 'Import'; p.updated = Number.isFinite(p.updated) ? p.updated : Date.now();
  p.floors = p.floors.filter(f => f && Array.isArray(f.rooms)).map(f => {
    const g = { id: ID.test(f.id) ? once(f.id) : uid(), name: str(f.name) || 'Etage', ...(Number.isInteger(f.ord) && f.ord >= 0 && f.ord < 1000 ? { ord: f.ord } : {}) };
    g.rooms = f.rooms.filter(r => ID.test(r?.id) && Array.isArray(r.pts) && r.pts.length > 2 && r.pts.every(q => num(q?.x) && num(q?.y)))
      .map(r => ({ id: once(r.id), name: str(r.name), pts: clockwise(r.pts.map(q => ({ x: q.x, y: q.y }))), height: num(r.height) ? clamp(r.height, 100, 1000) : 250, floor: str(r.floor) || 'parkett', color: /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : '#F6F3EC' }));
    const okWall = o => { const r = byId(g.rooms, o.room); return r && Number.isInteger(o.edge) && o.edge >= 0 && o.edge < r.pts.length && num(o.off); };
    g.openings = arr(f.openings).filter(o => ID.test(o?.id) && Object.hasOwn(OPEN, o.type) && okWall(o) && num(o.w) && num(o.h) && num(o.sill) && o.w > 0 && o.h > 0)
      .map(o => ({ id: once(o.id), type: o.type, room: o.room, edge: o.edge, off: o.off, w: o.w, h: o.h, sill: o.sill, hinge: o.hinge ? 1 : 0, side: o.side ? 1 : 0, ...bau(o) }));
    g.devices = arr(f.devices).filter(d => ID.test(d?.id) && Object.hasOwn(DEV, d.type) && (d.edge != null ? okWall(d) : num(d.x) && num(d.y))).map(d => {
      const o = { id: once(d.id), type: d.type, room: byId(g.rooms, d.room) ? d.room : null, z: num(d.z) ? d.z : DEV[d.type].z, circuit: str(d.circuit), note: str(d.note), ...bau(d), ...(d.blind ? { blind: 1 } : {}) };
      if (d.edge != null) Object.assign(o, { edge: d.edge, off: d.off }); else Object.assign(o, { x: d.x, y: d.y, rot: num(d.rot) ? d.rot : 0 });
      for (const k of ['w', 'd', 'h']) if (num(d[k]) && d[k] > 0) o[k] = d[k]; Object.assign(o, saubereFelder(d));
      if (d.type === 'treppe' && d.stair && typeof d.stair === 'object') o.stair = pack(spec({ h: o.h, stair: d.stair }));
      if (isPanel(d)) for (const [k, a, b] of [['rows', 1, 20], ['te', 4, 60]]) if (Number.isInteger(d[k])) o[k] = clamp(d[k], a, b);
      if (DEV[d.type].riser && ID.test(d.steig)) o.steig = d.steig;
      // Dateien aus Version 1.0 kennen die Höhenart noch nicht
      const hz = p.std ? d.hz : Object.keys(HZ).find(k => STD[k] === o.z); if (o.edge != null && hzOf(o.type) && typeof hz === 'string' && Object.hasOwn(HZ, hz)) o.hz = hz;
      return o;
    });
    g.lines = arr(f.lines).filter(l => ID.test(l?.id) && Object.hasOwn(LINES, l.type) && Array.isArray(l.pts) && l.pts.length > 1 && l.pts.every(q => num(q?.x) && num(q?.y)))
      .map(l => ({ id: once(l.id), type: l.type, note: str(l.note), ...bau(l), ...(num(l.z) ? { z: l.z } : {}), ...(ID.test(l.kabel) ? { kabel: l.kabel } : {}), ...(l.lage === 'ap' || l.lage === 'kanal' ? { lage: l.lage } : {}), ...(l.rohr ? { rohr: 1 } : {}), ...(l.schlitz ? { schlitz: 1 } : {}), pts: l.pts.map(q => ({ x: q.x, y: q.y, ...(byId(g.devices, q.dev) ? { dev: q.dev } : {}) })) }));
    g.photos = arr(f.photos).filter(o => ID.test(o?.id) && !seen.has(o.id) && byId(g.rooms, o.room) && Number.isInteger(o.edge) && o.edge >= 0 && o.edge < byId(g.rooms, o.room).pts.length && [o.at, o.w, o.h].every(v => Number.isSafeInteger(v) && v >= 0) && o.w > 0 && o.h > 0 && Math.max(o.w, o.h) <= 20000 && !!seen.add(o.id))
      .map(o => ({ id: o.id, room: o.room, edge: o.edge, note: str(o.note), at: o.at, w: o.w, h: o.h }));
    return Object.assign(g, sane({ ...f, devices: g.devices }, clean, once));
  });
  if (!p.floors.length) p.floors = [newFloor('Erdgeschoss')];
  const std = { ...STD }; for (const k in std) if (num(p.std?.[k])) std[k] = clamp(p.std[k], k === 'tuer' || k === 'ecke' ? 5 : 0, 250);
  return { format: FORMAT, v: VERSION, id: p.id, name: p.name, created: Number.isFinite(p.created) ? p.created : Date.now(), updated: p.updated, ...(p.umbau ? { umbau: 1 } : {}), std, floors: p.floors };
}
// Sicherung aller Projekte in einer Datei
export const BACKUP = 'raumader-sicherung';
export const backup = list => JSON.stringify({ format: BACKUP, v: 1, at: Date.now(), projects: list });
/** Eine Projektdatei oder eine Sicherung: liefert immer eine Liste. */
export function parseFile(text) {
  let j; try { j = JSON.parse(text); } catch { throw new Error('Die Datei ist keine gültige Projektdatei.'); }
  if (j?.format !== BACKUP) return { projects: [parseProject(text)], backup: false };
  if (j.v !== 1 || !Array.isArray(j.projects)) throw new Error('Die Sicherung stammt aus einer neueren App-Version. Bitte die App aktualisieren.');
  return { projects: j.projects.map(p => parseProject(JSON.stringify(p))), backup: true };
}
/** Was gebraucht wird: nur Neues. all: auch Bestand und was wegkommt, zum Beispiel für die Legende. */
export function materials(p, all = false) {
  const dev = {}, line = {}, open = {}, on = o => all || !o.bau;
  for (const f of p.floors) {
    f.devices.filter(on).forEach(d => (dev[d.type] = (dev[d.type] || 0) + 1));
    f.openings.filter(o => on(o) && o.type !== 'wand').forEach(o => (open[o.type] = (open[o.type] || 0) + 1));
    f.lines.filter(on).forEach(l => (line[l.type] = (line[l.type] || 0) + lineLength(f, l) / 100));
  }
  return { dev, line, open };
}
export { area };

// ---- Fotos der Wände: hängen an Raum und Wand (edge wie bei Bauteilen), die Bilder selbst liegen daneben ----
export const wallPhotos = (f, room, i) => (f.photos ?? []).filter(o => o.room === room && (i == null || o.edge === i)).sort((a, b) => b.at - a.at);
export const allPhotos = p => p.floors.flatMap(f => f.photos ?? []);
