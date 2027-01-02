// Begehen: wo man im Haus stehen kann und wogegen man läuft. Ohne Oberfläche und ohne three, view3d.js zeichnet nur.
// Plan-Koordinaten in cm, z ist die Höhe über dem Fußboden des untersten Stockwerks.
import { OPEN } from './catalog.js';
import { edge, onEdge, project, inside, cutWall, outline, outerDepth, bbox, dist, clamp } from './geom.js';
import { byId, floorHeight, wallHoles, neighbor, OUTER, SLAB } from './model.js';
import { shape, toPlan, wells } from './treppe.js';

export const R = 22, UP = 32, DOWN = 45; // Körperradius; so hoch steigt man ohne Stufe, so tief tritt man hinab
const HEAD = 170, LAST = 55, SILL = 90, FAR = 4500;

/** Geht man durch diese Öffnung? Türen aller Art, auch Balkon- und Terrassentüren. */
export const isDoor = o => o.type !== 'wand' && (OPEN[o.type].kind === 'door' || o.type === 'balkon' || o.type === 'terrasse') && o.sill < 15;
// In den Ansichten Bestand und Umbau (phase) steht „wand“ immer für eine Lücke
const isGone = (f, o) => o.bau === 'weg' || f.phase === 'alt' || f.phase === 'neu';
/** Löcher in der Außenfläche der Außenwand: [{ x0, x1, z0, z1, o }] entlang der Kante e. */
export function facadeHoles(f, e, H = floorHeight(f)) {
  const hs = []; for (const o of f.openings) {
    const r = byId(f.rooms, o.room); if (!r || (o.type === 'wand' && !isGone(f, o))) continue; const w = edge(r.pts, o.edge % r.pts.length); if (w.n.x * e.n.x + w.n.y * e.n.y < .99 || neighbor(f, o)) continue;
    const q = project(onEdge(w, o.off), e); if (q.dn > OUTER - 3 && q.dn < outerDepth(f.rooms, w, o.off, OUTER) + 3 && q.off > 0 && q.off < e.len) hs.push({ x0: q.off - o.w / 2, x1: q.off + o.w / 2, z0: o.sill, z1: o.type === 'wand' ? H : o.sill + o.h, o });
  } return hs;
}

/** floors: Ansichten der Stockwerke von unten nach oben. ground: Nummer des ebenerdigen. out: Gelände { z(p) in cm zum Fußboden dieses Stockwerks, segs: [[a, b]] }. */
export function buildWorld(floors, ground, out = {}) {
  let base = 0, below = []; const all = [], segs = [], doors = [], stairs = [];
  floors.forEach((f, i) => {
    const H = floorHeight(f), z0 = base, put = (a, b) => dist(a, b) > .05 && segs.push({ a, b, z0, z1: z0 + H }), holes = wallHoles(f), open = h => h.z0 < 15 && (h.o.type === 'wand' || isDoor(h.o)), cut = (e, hs) => { for (const c of cutWall(e.len, 100, hs.filter(open).map(h => ({ ...h, z0: 0, z1: 100 })))) put(onEdge(e, c.x0), onEdge(e, c.x1)); };
    const rings = f.rooms.length ? outline(f.rooms, OUTER) : [];
    for (const r of f.rooms) r.pts.forEach((_, k) => cut(edge(r.pts, k), holes[`${r.id}:${k}`] ?? []));
    for (const q of rings) for (const L of [q.outer, ...q.holes]) L.forEach((_, k) => { const e = edge(L, k); cut(e, facadeHoles(f, e, H)); });
    for (const o of f.openings) {
      const r = byId(f.rooms, o.room); if (!r || !(o.type === 'wand' ? isGone(f, o) : isDoor(o))) continue; const e = edge(r.pts, o.edge % r.pts.length), nb = neighbor(f, o), D = nb?.gap ?? outerDepth(f.rooms, e, o.off, OUTER);
      for (const s of [-1, 1]) put(onEdge(e, o.off + s * o.w / 2), onEdge(e, o.off + s * o.w / 2, -D)); if (o.type === 'wand') continue;
      doors.push({ id: o.id, o, f, z: z0, p: onEdge(e, o.off, -D / 2) });
    }
    for (const d of f.devices) if (d.type === 'treppe' && (d.bau !== 'weg' || f.phase === 'alt')) { const q = shape(d), n = q.steps.length; stairs.push({ d, i, f, z: z0, top: z0 + q.s.h, steps: q.steps.map((t, k) => { const pts = toPlan(f, d, t.pts); return { pts, b: bbox(pts), z: z0 + t.z, last: k === n - 1 }; }) }); }
    all.push({ f, i, z: z0, H, rings, hole: below }); below = wells(f); base += H + SLAB;
  });
  const G = all[ground]; if (G) for (const [a, b] of out.segs ?? []) segs.push({ a, b, z0: G.z - 60, z1: G.z + 120 });
  const pts = G?.f.rooms.flatMap(r => r.pts) ?? [];
  return { floors: all, segs, doors, stairs, G, out, mid: pts.length ? bbox(pts) : null };
}
const under = (fl, p) => fl.rings.some(q => inside(p, q.outer) && !q.holes.some(h => inside(p, h)));
const on = (fl, p) => under(fl, p) && !fl.hole.some(h => inside(p, h));
/** Höhe des Geländes an einer Stelle, null unter dem Haus. */
export const soilAt = (w, p) => (!w.G || !w.mid || under(w.G, p) || Math.hypot(p.x - w.mid.x0 - w.mid.w / 2, p.y - w.mid.y0 - w.mid.h / 2) > FAR ? null : w.G.z + (w.out.z?.(p) ?? -SLAB));

/** Worauf man an der Stelle p steht, wenn die Füße vorher auf Fläche `from` in Höhe z waren: { z, i?, step?, out? }. Null: dort geht es nicht weiter (zu hoch, zu tief oder Kopf an der Decke). */
export function stand(w, p, z, from) {
  let best = null; const see = (s, free) => { const d = s.z - z, edge = s.last || from?.last, door = (s.out && from?.i != null) || (from?.out && s.i != null), up = door ? SILL : edge ? LAST : UP; if (d > up) return d >= free; if (d >= -(door ? SILL : edge ? LAST : DOWN) && (!best || s.z > best.z)) best = s; return true; };
  for (const fl of w.floors) if (Math.abs(fl.z - z) < HEAD && on(fl, p) && !see({ z: fl.z, i: fl.i }, HEAD)) return null;
  for (const t of w.stairs) for (const s of t.steps) if (p.x >= s.b.x0 && p.x <= s.b.x1 && p.y >= s.b.y0 && p.y <= s.b.y1 && inside(p, s.pts) && !see({ z: s.z, step: t, last: s.last }, 150)) return null;
  const e = soilAt(w, p); if (e != null && !see({ z: e, out: true }, HEAD)) return null;
  return best;
}
/** Aus Wänden herausschieben. */
function push(w, p, z) {
  const q = { ...p }, near = w.segs.filter(s => s.z0 < z + 165 && s.z1 > z + 40 && Math.min(s.a.x, s.b.x) < q.x + 60 && Math.max(s.a.x, s.b.x) > q.x - 60 && Math.min(s.a.y, s.b.y) < q.y + 60 && Math.max(s.a.y, s.b.y) > q.y - 60);
  for (let n = 0; n < 3; n++) for (const { a, b } of near) { const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2, t = clamp(((q.x - a.x) * (b.x - a.x) + (q.y - a.y) * (b.y - a.y)) / l2, 0, 1), x = q.x - a.x - t * (b.x - a.x), y = q.y - a.y - t * (b.y - a.y), d = Math.hypot(x, y); if (d < R && d > 1e-6) { q.x += (x / d) * (R - d); q.y += (y / d) * (R - d); } }
  return q;
}
/** Ein Schritt. me: { x, y, z, on }. Vor Geländern, Löchern und hohen Kanten gleitet man zur Seite, so folgt man auch gewendelten Treppen. Ergebnis: bewegt oder nicht. */
export function walk(w, me, dx, dy) {
  const L = Math.hypot(dx, dy); if (L > 8) { const n = Math.ceil(L / 8); let any = false; for (let i = 0; i < n; i++) any = walk(w, me, dx / n, dy / n) || any; return any; }
  for (const g of [0, .4, -.4, .8, -.8, 1.2, -1.2]) { const c = Math.cos(g), s = Math.sin(g), q = push(w, { x: me.x + (dx * c - dy * s) * c, y: me.y + (dx * s + dy * c) * c }, me.z); if (dist(q, me) > L * 2 + R) continue; const t = stand(w, q, me.z, me.on); if (t) { Object.assign(me, q, { z: t.z, on: t }); return true; } }
  return false;
}
export const roomIn = (w, i, p) => w.floors[i]?.f.rooms.find(r => inside(p, r.pts)) ?? null;
/** Auf welchem Stockwerk man ist. Auf der Treppe zählt das nähere. */
export function floorOf(w, me) { if (me.on?.i != null) return me.on.i; if (me.on?.out) return w.G.i; const t = me.on?.step; if (!t) return 0; return me.z - t.z > t.top - me.z && w.floors[t.i + 1] ? t.i + 1 : t.i; }

/** Weg über eine Treppe von dort, wo man steht, auf die andere Seite (dir: unterwegs weiter hinauf oder hinab): { pts, up } oder { error }. */
export function stairWay(w, me, id, dir) {
  const t = w.stairs.find(s => s.d.id === id); if (!t) return null; const q = shape(t.d), line = toPlan(t.f, t.d, q.walk), up = me.on?.step === t && dir != null ? dir : me.z < (t.z + t.top) / 2, next = w.floors[t.i + 1];
  if (!next?.f.rooms.length) return { error: 'Über dieser Treppe gibt es noch kein Stockwerk mit Räumen.' };
  if (Math.abs(t.top - next.z) > LAST) return { error: `Die Treppe endet ${Math.round(Math.abs(t.top - next.z))} cm ${t.top < next.z ? 'unter' : 'über'} dem Fußboden von „${next.f.name}“.` };
  const ex = toPlan(t.f, t.d, [q.exit[0], q.exit.at(-1)]), c = { x: (ex[0].x + ex[1].x) / 2, y: (ex[0].y + ex[1].y) / 2 }, l = dist(...ex) || 1; let n = { x: -(ex[1].y - ex[0].y) / l, y: (ex[1].x - ex[0].x) / l }; const e = line.at(-1), v = line.findLast(p => dist(p, e) > 4) ?? line[0]; if (n.x * (e.x - v.x) + n.y * (e.y - v.y) < 0) n = { x: -n.x, y: -n.y };
  const go = (c, n) => { const top = [60, 45, 30].map(k => ({ x: c.x + n.x * k, y: c.y + n.y * k })).find(p => roomIn(w, t.i + 1, p) && on(next, p)); return top && { c, top }; };
  let end = go(c, n); if (!end && q.rund) for (let i = q.steps.length - 1; !end && i > q.steps.length - 3; i--) { const L = toPlan(t.f, t.d, [q.steps[i].out[Math.floor(q.steps[i].out.length / 2)], { x: 0, y: 0 }]), l = dist(...L) || 1; end = go(L[0], { x: (L[0].x - L[1].x) / l, y: (L[0].y - L[1].y) / l }); } // Wendeltreppe mit mehr als einer Umdrehung: oben geht es nach außen hinaus
  if (!end) return { error: `Am Ende der Treppe ist auf „${next.f.name}“ kein Platz. Dort braucht es einen Raum.` };
  const a = line[0], b = line.find(p => dist(p, a) > 4) ?? e, m = dist(a, b) || 1, foot = { x: a.x - (b.x - a.x) / m * 40, y: a.y - (b.y - a.y) / m * 40 }, way = [...(roomIn(w, t.i, foot) ? [foot] : []), ...line, ...(end.c === c ? [c] : []), end.top]; if (!up) way.reverse();
  if (!me.on?.step && dist(me, way[0]) > 600) return { error: 'Geh etwas näher an die Treppe.' };
  let k = 0; if (me.on?.step === t) way.forEach((p, i) => { if (dist(p, me) < dist(way[k], me)) k = i; }); return { pts: way.slice(k), up };
}
