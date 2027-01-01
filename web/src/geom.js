// Alle Maße in cm, y zeigt im Plan nach unten. Raumpolygone laufen im Uhrzeigersinn (Innenkanten der Wände).
import pc from 'polygon-clipping';

export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const r1 = v => Math.round(v * 10) / 10;

export function area(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}
export const clockwise = pts => (area(pts) < 0 ? [...pts].reverse() : pts);

export function edge(pts, i) {
  const a = pts[i], b = pts[(i + 1) % pts.length];
  const len = dist(a, b) || 1e-6;
  const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  return { a, b, len, d, n: { x: -d.y, y: d.x } }; // n zeigt in den Raum
}
export const onEdge = (e, off, inset = 0) => ({
  x: e.a.x + e.d.x * off + e.n.x * inset, y: e.a.y + e.d.y * off + e.n.y * inset
});
export function project(p, e) {
  const v = sub(p, e.a);
  return { off: v.x * e.d.x + v.y * e.d.y, dn: v.x * e.n.x + v.y * e.n.y };
}
export function segDist(p, a, b) {
  const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  const t = l2 ? clamp(((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2, 0, 1) : 0;
  return Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y));
}
export function inside(p, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
export function bbox(pts) {
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), x1 = Math.max(...xs), y1 = Math.max(...ys);
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}
export function centroid(pts) {
  const A = area(pts);
  if (Math.abs(A) < 1) { const b = bbox(pts); return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }; }
  let x = 0, y = 0;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length], f = a.x * b.y - b.x * a.y;
    x += (a.x + b.x) * f; y += (a.y + b.y) * f;
  });
  return { x: x / (6 * A), y: y / (6 * A) };
}
// Punkt, der sicher im Raum liegt (L-Form!): Schwerpunkt oder bester Rasterpunkt
export function labelPoint(pts) {
  const c = centroid(pts);
  const wall = p => Math.min(...pts.map((a, i) => segDist(p, a, pts[(i + 1) % pts.length])));
  if (inside(c, pts) && wall(c) > 60) return c;
  const b = bbox(pts); let best = c, bd = inside(c, pts) ? wall(c) : -1;
  for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
    const p = { x: b.x0 + (b.w * i) / 12, y: b.y0 + (b.h * j) / 12 };
    if (inside(p, pts)) { const d = wall(p); if (d > bd + 1) { bd = d; best = p; } }
  }
  return best;
}
export function selfIntersects(pts) {
  const n = pts.length, o = (a, b, c) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (j === i + 1 || (i === 0 && j === n - 1)) continue;
    const a = pts[i], b = pts[(i + 1) % n], c = pts[j], d = pts[(j + 1) % n];
    if (o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b)) return true;
  }
  return false;
}
export function offsetPoly(pts, t) { // nach außen, auf Gehrung
  const n = pts.length;
  return pts.map((p, i) => {
    const e0 = edge(pts, (i + n - 1) % n), e1 = edge(pts, i);
    const cr = e0.d.x * e1.d.y - e0.d.y * e1.d.x;
    if (Math.abs(cr) < 0.05) return { x: p.x - e1.n.x * t, y: p.y - e1.n.y * t };
    const k = t / cr; // Schnitt der beiden verschobenen Geraden
    return { x: p.x + k * (e0.d.x - e1.d.x), y: p.y + k * (e0.d.y - e1.d.y) };
  });
}
const ring = pts => [pts.map(p => [p.x, p.y])];
const back = r => r.slice(0, -1).map(([x, y]) => ({ x, y }));
/** Umrisse der Räume samt Außenwand. Kleine Absätze bis step cm, zum Beispiel weil ein Raum etwas kürzer ist als der Nachbar, füllt die Wand aus: außen läuft sie gerade durch. */
export const STEP = 30;
const clean = pts => { let p = pts; for (let hit = true; hit && p.length > 3;) { hit = false; p = p.filter((b, i) => { if (hit) return true; const a = p[(i + p.length - 1) % p.length], c = p[(i + 1) % p.length]; if (dist(a, b) < .05 || Math.abs((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) < .01 * (dist(a, b) + dist(b, c))) { hit = true; return false; } return true; }); } return p; };
export function straighten(pts, step = STEP) { // pts im Uhrzeigersinn, edge().n zeigt nach innen
  let p = clean(pts); const no = new Set(), id = (a, b) => [a.x, a.y, b.x, b.y].map(v => v.toFixed(1)).join();
  for (let g = 0; g < 400 && p.length > 4; g++) {
    const n = p.length, at = i => p[((i % n) + n) % n]; let best = null;
    for (let i = 0; i < n; i++) { const e = edge(p, i), a = edge(p, (i + n - 1) % n), b = edge(p, (i + 1) % n), par = a.d.x * b.d.x + a.d.y * b.d.y; if (e.len > step + .05 || no.has(id(e.a, e.b)) || (best && best.len <= e.len)) continue;
      if (par > .998 && Math.abs(e.d.x * a.d.x + e.d.y * a.d.y) < .5) best = { i, len: e.len, out: e.d.x * a.n.x + e.d.y * a.n.y > 0 ? 'b' : 'a', a, b }; // Stufe: welche der beiden Wände liegt weiter innen?
      else if (par < -.998 && e.d.x * a.n.x + e.d.y * a.n.y < -.9) best = { i, len: e.len, out: 'u', a, b }; } // schmale Nut
    if (!best) break; const { i, a, b } = best, k = ((i % n) + n) % n;
    const meet = (l, m) => { const c = l.d.x * m.d.y - l.d.y * m.d.x; if (Math.abs(c) < .05) return null; const t = ((m.a.x - l.a.x) * m.d.y - (m.a.y - l.a.y) * m.d.x) / c; return { x: l.a.x + l.d.x * t, y: l.a.y + l.d.y * t }; };
    const q = p.map(v => ({ ...v })), set = (j, v) => { q[((j % n) + n) % n] = v; }, drop = (...js) => js.map(j => ((j % n) + n) % n); let gone;
    if (best.out === 'b') { const m = meet(a, edge(p, (i + 2) % n)); if (m) { set(i + 2, m); gone = drop(i, i + 1); } } else if (best.out === 'a') { const m = meet(edge(p, (i + n - 2) % n), b); if (m) { set(i - 1, m); gone = drop(i, i + 1); } }
    else { const L = Math.min(a.len, b.len); set(i, { x: at(i).x - a.d.x * L, y: at(i).y - a.d.y * L }); set(i + 1, { x: at(i + 1).x + b.d.x * L, y: at(i + 1).y + b.d.y * L }); gone = []; }
    const r = gone && clean(q.filter((_, j) => !gone.includes(j))); if (!r || r.length < 4 || area(r) < area(p) - 1 || selfIntersects(r)) { no.add(id(at(k), at(k + 1))); continue; } p = r;
  }
  return p;
}
/** Außenkanten der Außenwände: [{ outer, holes }], schmale Hohlräume zwischen Räumen zählen als Mauerwerk. */
const kept = new Map(); // der Plan zeichnet bei jeder Fingerbewegung neu
export function outline(rooms, t) { const k = t + JSON.stringify(rooms.map(r => r.pts)); if (!kept.has(k)) { if (kept.size > 11) kept.delete(kept.keys().next().value); kept.set(k, trace(rooms, t)); } return kept.get(k); }
function trace(rooms, t) { return pc.union(...rooms.map(r => ring(offsetPoly(r.pts, t)))).map(p => ({ outer: straighten(clockwise(back(p[0]))), holes: p.slice(1).map(back).filter(h => { const b = bbox(h); return Math.min(b.w, b.h) > STEP; }) })); }
// Wandfläche = Vereinigung der versetzten Räume minus Räume → [{outer, holes}]
// gaps: Flächen, an denen keine Wand steht
export function wallArea(rooms, t, gaps = []) {
  if (!rooms.length) return [];
  try {
    const all = outline(rooms, t).map(o => [ring(o.outer)[0], ...o.holes.map(h => ring(h)[0])]);
    return pc.difference(all, ...rooms.map(r => ring(r.pts)), ...gaps.map(ring))
      .map(p => ({ outer: back(p[0]), holes: p.slice(1).map(back) }));
  } catch { return []; }
}
const fine = pts => [pts.map(p => [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100])]; // runde Werte, sonst scheitert die Rechnung an Kanten, die sich fast berühren
const polys = L => L.map(p => ({ outer: back(p[0]), holes: p.slice(1).map(back) }));
/** Vereinigung und Differenz von Flächen: [{outer, holes}]. */
export const union = L => { try { return polys(pc.union(...L.map(fine))); } catch { return []; } };
export const difference = (pts, holes) => { try { return polys(pc.difference(fine(pts), ...holes.map(fine))); } catch { return [{ outer: pts, holes: [] }]; } };
/** Raum minus Streifen: die Teile, die übrig bleiben, im Uhrzeigersinn. Krümel unter 0,25 m² fallen weg. */
export function cutStrip(pts, strip) { try { return pc.difference(ring(pts), ring(strip)).map(p => clockwise(back(p[0]))).filter(p => Math.abs(area(p)) > 2500); } catch { return []; } }
export function outerRings(rooms, t) {
  if (!rooms.length) return [];
  try { return outline(rooms, t).map(o => o.outer); }
  catch { return []; }
}
/** Stärke der Außenwand an einer Stelle: t, oder mehr, wo die Wand einen Absatz ausfüllt. */
export function outerDepth(rooms, e, off, t) {
  let best = Infinity; const c = onEdge(e, off); for (const r of outerRings(rooms, t)) r.forEach((_, i) => { const g = edge(r, i); if (g.n.x * e.n.x + g.n.y * e.n.y < .99) return; const q = project(c, g); if (q.dn > t - 1 && q.dn < best && q.off > -.5 && q.off < g.len + .5) best = q.dn; });
  return best <= t + STEP * 2 ? best : t;
}
// Rechteck L×H mit rechteckigen Löchern in Rechtecke zerlegen
export function cutWall(L, H, holes) {
  const hs = holes.map(h => ({ x0: clamp(h.x0, 0, L), x1: clamp(h.x1, 0, L), z0: clamp(h.z0, 0, H), z1: clamp(h.z1, 0, H) }))
    .filter(h => h.x1 - h.x0 > 0.1 && h.z1 - h.z0 > 0.1);
  const xs = [...new Set([0, L, ...hs.flatMap(h => [h.x0, h.x1])])].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[i], x1 = xs[i + 1];
    if (x1 - x0 < 0.05) continue;
    const m = (x0 + x1) / 2;
    let z = 0;
    for (const h of hs.filter(h => h.x0 < m && h.x1 > m).sort((a, b) => a.z0 - b.z0)) {
      if (h.z0 > z) out.push({ x0, x1, z0: z, z1: h.z0 });
      z = Math.max(z, h.z1);
    }
    if (z < H) out.push({ x0, x1, z0: z, z1: H });
  }
  return out;
}
