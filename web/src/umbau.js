// Bestand und Umbau: was schon da ist (bau: 'alt'), was wegkommt ('weg') und was neu ist (ohne bau). Ohne Oberfläche.
// Wandstücke, die wegkommen oder neu entstehen, sind Öffnungen der Art „wand“. Neue Wände entstehen, indem splitRoom einen Raum teilt.
import { DEV, OPEN } from './catalog.js'; import { canLay, plain } from './verlegeart.js';
import { edge, onEdge, project, inside, dist, clamp, r1, cutStrip } from './geom.js';
import { byId, uid, devPos, fitOff, OUTER } from './model.js';

/** Ansichten eines Umbaus. */
export const VIEWS = { alles: 'Planung', alt: 'Jetzt', neu: 'Ergebnis' };
export const KINDS = ['openings', 'devices', 'lines'];
export const isWand = o => o.type === 'wand';
/** Ist das Projekt ein Umbau? Angaben an einzelnen Teilen genügen, falls der Schalter am Projekt fehlt. */
export const isUmbau = p => !!p?.umbau || !!p?.floors.some(f => KINDS.some(k => f[k].some(o => o.bau || isWand(o))));

/** Etage in einer Ansicht: 'alt' wie vorher, 'neu' wie nachher, 'alles' mit Kennzeichnung. Die Teile selbst bleiben dieselben Objekte, nur Listen und Leitungsenden sind neu. Zum Ansehen und Rechnen, nicht zum Bearbeiten. */
export function phaseFloor(f, view) {
  if (view === 'alles') return { ...f, phase: view };
  const on = o => (isWand(o) ? (view === 'alt' ? !o.bau : o.bau === 'weg') : view === 'alt' ? !!o.bau : o.bau !== 'weg'); // ein Wandstück zählt hier als Lücke
  const devices = f.devices.filter(on), gone = new Map(f.devices.filter(d => !on(d)).map(d => [d.id, d]));
  const lines = f.lines.filter(on).map(l => (l.pts.some(q => gone.has(q.dev)) ? { ...l, pts: l.pts.map(q => { const d = gone.get(q.dev); if (!d) return q; const p = devPos(f, d); return { x: p.x, y: p.y }; }) } : l));
  // Endet eine Leitung an einer Wand, die wegkommt, hört sie nach dem Umbau am letzten verbliebenen Bauteil auf
  const lost = view === 'neu' && lines.length ? onGone(f) : new Set();
  if (lost.size) for (let i = lines.length - 1; i >= 0; i--) { const src = f.lines.find(l => l.id === lines[i].id).pts; if (!lost.has(src.at(-1).dev)) continue; const n = src.findLastIndex(q => q.dev && !lost.has(q.dev)) + 1; if (n < 2) lines.splice(i, 1); else lines[i] = { ...lines[i], pts: lines[i].pts.slice(0, n) }; }
  return { ...f, phase: view, openings: f.openings.filter(on), devices, lines };
}
export const viewOf = (p, f, view) => (isUmbau(p) ? phaseFloor(f, view) : f);

/** Bei diesen Teilen lohnt der Vermerk „Leitungsverlauf unbekannt“. */
export const canBlind = d => ['strom', 'licht', 'daten'].includes(DEV[d.type].cat) && !['verteiler', 'zaehler', 'rauch'].includes(d.type);
/** Kennungen aller Bauteile mit unbekanntem Leitungsverlauf. Hängt eine Leitung daran, ist er bekannt. */
export function unknown(f) { const on = new Set(f.lines.filter(l => l.bau !== 'weg').flatMap(l => l.pts.map(q => q.dev).filter(Boolean))); return new Set(f.devices.filter(d => d.blind && !on.has(d.id)).map(d => d.id)); }

/** Neu angelegte Teile kennzeichnen: in der Ansicht Bestand sind sie Bestand, sonst neu, und neue Leitungen bekommen einen Kabelschlitz. had: Kennungen vorher. */
export function tagNew(f, had, view) {
  const line = new Set(f.lines.flatMap(l => l.pts.map(q => q.dev)));
  for (const k of KINDS) for (const o of f[k]) { if (had.has(o.id) || isWand(o)) continue; if (view === 'alt') { o.bau ??= 'alt'; if (k === 'devices' && canBlind(o) && !line.has(o.id)) o.blind = 1; } else { delete o.bau; if (k === 'devices') delete o.blind; if (k === 'lines' && !o.lage && canLay(o) && !plain.has(o)) o.schlitz = 1; } }
}
export const idsOf = f => new Set(KINDS.flatMap(k => f[k].map(o => o.id)));
/** Stand eines Teils setzen. */
export function setBau(o, v) { if (v === 'neu') { delete o.bau; delete o.blind; } else o.bau = v; }
/** Alles, was noch als neu gilt, zum Bestand machen. Ergebnis: Anzahl. */
export function allOld(p, may = () => true) { let n = 0; for (const f of p.floors) { const had = new Set(KINDS.flatMap(k => f[k].filter(o => o.bau || !may(k, o)).map(o => o.id))); n += KINDS.reduce((s, k) => s + f[k].filter(o => !isWand(o) && !had.has(o.id)).length, 0); tagNew(f, had, 'alt'); } return n; }

/** Das gerade Wandstück um eine Stelle, hinter dem durchgehend derselbe Raum (oder nichts) liegt: { a, b, nb }. */
export function wallSpan(f, r, i, off) {
  const e = edge(r.pts, i), cuts = [0, e.len]; let nb = null;
  for (const q of f.rooms) if (q !== r) q.pts.forEach((_, j) => {
    const g = edge(q.pts, j); if (g.n.x * e.n.x + g.n.y * e.n.y > -.995) return; const u = project(g.b, e), v = project(g.a, e), gap = -u.dn; if (gap < -1 || gap > OUTER * 2 || v.off < .5 || u.off > e.len - .5) return;
    cuts.push(clamp(u.off, 0, e.len), clamp(v.off, 0, e.len)); if (off >= u.off && off <= v.off && (!nb || gap < nb.gap)) nb = { room: q, gap, a: Math.max(0, u.off), b: Math.min(e.len, v.off) };
  });
  return nb ? { a: nb.a, b: nb.b, nb: nb.room } : { a: Math.max(...cuts.filter(c => c <= off)), b: Math.min(...cuts.filter(c => c >= off)), nb: null };
}
/** Wandstück wegnehmen. Was vom Bestand darauf sitzt, kommt mit weg. Ergebnis: { o, n: mitgenommene Teile, nb } oder null. */
export function removeWall(f, r, i, off, may = () => true) {
  const s = wallSpan(f, r, i, off), w = s.b - s.a; if (w < 5 || f.openings.some(o => isWand(o) && o.bau === 'weg' && o.room === r.id && o.edge === i && off > o.off - o.w / 2 && off < o.off + o.w / 2)) return null;
  const o = { id: uid(), type: 'wand', bau: 'weg', room: r.id, edge: i, off: r1(s.a + w / 2), w: r1(w), h: r.height, sill: 0, hinge: 0, side: 0 }; let n = 0;
  for (const [k, q] of onWall(f, r, i, s)) if (q.bau === 'alt' && may(k, q)) { q.bau = 'weg'; n++; }
  f.openings.push(o); return { o, n, nb: s.nb };
}
/** Bauteile und Öffnungen auf einem Wandstück, auch auf der Rückseite. */
function onWall(f, r, i, { a, b }) {
  const e = edge(r.pts, i), out = [];
  for (const k of ['devices', 'openings']) for (const q of f[k]) { if (q.edge == null || isWand(q)) continue; const R = byId(f.rooms, q.room); if (!R) continue; const g = edge(R.pts, q.edge % R.pts.length); if (Math.abs(g.n.x * e.n.x + g.n.y * e.n.y) < .995) continue; const p = project(onEdge(g, q.off), e); if (p.dn < 1 && p.dn > -OUTER * 2 - 1 && (R === r ? q.edge === i : p.dn <= .5 && g.n.x * e.n.x + g.n.y * e.n.y < 0) && p.off > a && p.off < b) out.push([k, q]); }
  return out;
}
/** Bauteile, die nach dem Umbau in der Luft hingen, weil ihre Wand wegkommt. */
export const floating = f => new Set([...onGone(f)].map(id => byId(f.devices, id)).filter(d => d.bau !== 'weg'));
/** Kennungen aller Bauteile auf Wandstücken, die wegkommen. */
function onGone(f) {
  const out = new Set(); for (const w of f.openings) if (isWand(w) && w.bau === 'weg') { const r = byId(f.rooms, w.room); if (r) for (const [k, q] of onWall(f, r, w.edge % r.pts.length, { a: w.off - w.w / 2, b: w.off + w.w / 2 })) if (k === 'devices') out.add(q.id); } return out;
}

/**
 * Neue Wand: teilt einen Raum rechtwinklig zur Wand i. left: lichtes Maß von der linken Ecke bis zur neuen Wand, thick: Wandstärke.
 * r behält seine Kennung und wird der Teil links der neuen Wand. old: die Wand gibt es schon, dann ohne Kennzeichnung. Ergebnis: { room, wall } oder { error }.
 */
export function splitRoom(f, r, i, { left, thick = 11.5, name, old = false }) {
  const e = edge(r.pts, i), a = left, b = left + thick; if (a < 20 || b > e.len - 20) return { error: 'Auf beiden Seiten der neuen Wand müssen mindestens 20 cm bleiben.' };
  const reach = o => { const s = onEdge(e, o, 1); let L = Infinity; r.pts.forEach((_, j) => { if (j === i) return; const g = edge(r.pts, j), c = e.n.x * g.d.y - e.n.y * g.d.x; if (Math.abs(c) < 1e-6) return; const v = { x: g.a.x - s.x, y: g.a.y - s.y }, t = (v.x * g.d.y - v.y * g.d.x) / c, u = (v.x * e.n.y - v.y * e.n.x) / c; if (t > 0 && u >= -.1 && u <= g.len + .1) L = Math.min(L, t); }); return L + 1; };
  const la = reach(a), lb = reach(b); if (!Number.isFinite(la + lb) || Math.abs(la - lb) > thick * 3) return { error: 'An dieser Stelle trifft die neue Wand auf eine Ecke. Bitte etwas verschieben.' };
  const over = 1, parts = cutStrip(r.pts, [onEdge(e, a, -over), onEdge(e, b, -over), onEdge(e, b, lb + over), onEdge(e, a, la + over)]);
  if (parts.length !== 2) return { error: 'Hier lässt sich der Raum nicht in zwei Teile trennen.' };
  const mid = (a + b) / 2, side = pts => project(pts.reduce((s, p) => ({ x: s.x + p.x / pts.length, y: s.y + p.y / pts.length }), { x: 0, y: 0 }), e).off; parts.sort((p, q) => side(p) - side(q)); // links zuerst
  const pos = []; // erst alles prüfen, dann ändern
  const find = (E, off, w) => { let best = null; parts.forEach((pts, k) => pts.forEach((_, j) => { const g = edge(pts, j); if (g.d.x * E.d.x + g.d.y * E.d.y < .999) return; const p = project(onEdge(E, off), g); if (Math.abs(p.dn) > 1) return; const miss = Math.max(0, w / 2 - p.off, p.off + w / 2 - g.len); if (!best || miss < best.miss) best = { k, j, off: p.off, miss, len: g.len }; })); return best; };
  for (const k of ['openings', 'devices', 'photos']) for (const o of f[k] ?? []) { if (o.room !== r.id || o.edge == null) continue; const E = edge(r.pts, o.edge % r.pts.length), w = k === 'photos' ? 0 : o.w ?? DEV[o.type]?.w ?? 0, q = find(E, k === 'photos' ? E.len / 2 : o.off, w); if (!q) return { error: 'Hier lässt sich der Raum nicht teilen.' };
    if (k === 'openings' && q.miss > 1 && !(isWand(o) && o.bau === 'weg')) return { error: `${OPEN[o.type].name} im Weg: Dort kann keine Wand anschließen.` }; if (k === 'openings' && q.miss > 1) return { error: 'Dort kommt eine Wand weg. Die neue Wand braucht einen anderen Platz.' }; pos.push([k, o, q, w]); }
  const B = { ...structuredClone(r), id: uid(), name: name || r.name + ' 2', pts: parts[1].map(round) }, rooms = [r, B]; r.pts = parts[0].map(round); f.rooms.splice(f.rooms.indexOf(r) + 1, 0, B);
  for (const [k, o, q, w] of pos) { o.room = rooms[q.k].id; o.edge = q.j; if (k !== 'photos') o.off = r1(fitOff(q.len, q.off, w)); }
  for (const d of f.devices) if (d.room === r.id && d.edge == null && !inside(d, r.pts) && (inside(d, B.pts) || project(d, e).off > mid)) d.room = B.id;
  // Die neue Wand liegt an der Kante, die parallel zum Schnitt verläuft
  let hit = null; rooms.forEach((R, k) => R.pts.forEach((_, j) => { const g = edge(R.pts, j), p = project(g.a, e), q = project(g.b, e), at = k ? b : a; if (Math.abs(p.off - at) < .5 && Math.abs(q.off - at) < .5 && dist(g.a, g.b) > 20 && Math.min(p.dn, q.dn) < 1 && (!hit || g.len < hit.len)) hit = { R, j, len: g.len }; }));
  let wall = null; if (hit && !old) f.openings.push(wall = { id: uid(), type: 'wand', room: hit.R.id, edge: hit.j, off: r1(hit.len / 2), w: r1(hit.len), h: r.height, sill: 0, hinge: 0, side: 0 });
  return { room: B, wall };
}
const round = p => ({ x: r1(p.x), y: r1(p.y) });
