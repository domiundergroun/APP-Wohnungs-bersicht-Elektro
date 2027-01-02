// Treppen: Arten, Maße und Form. Ohne Oberfläche. Der Plan (plan2d.js), das 3D-Modell (treppe3d.js) und das Eigenschaftenfeld (treppeui.js) rechnen alle hiermit.
// Koordinaten in cm um die Mitte der Grundfläche: Antritt unten (y groß), es geht nach oben (y klein). n Steigungen ergeben n − 1 Stufen, die letzte Steigung endet auf dem Boden der oberen Etage.
import { dist, inside, clamp, r1, edge, project, bbox, union, difference } from './geom.js';
import { devPos, byId, floorHeight, roomAt, addDevice } from './model.js';

export const ARTEN = {
  gerade:   { name: 'Gerade' },
  podest:   { name: 'Gerade mit Podest', podest: 1, k: 1 },
  viertel:  { name: 'Viertelgewendelt', k: 1, dir: 1 },
  halb:     { name: 'Halbgewendelt', k: 1, e: 1, dir: 1 },
  lpodest:  { name: 'Winkel mit Podest', k: 1, dir: 1 },
  upodest:  { name: 'U-Form mit Podest', podest: 1, k: 1, e: 1, dir: 1 },
  wendel:   { name: 'Wendeltreppe', rund: 1, dir: 1 },
  raumspar: { name: 'Raumspartreppe' }
};
export const MATERIAL = { holz: 'Holz', weiss: 'Holz und Weiß', stein: 'Stein', beton: 'Beton', stahl: 'Stahl' };
export const RAILS = { beide: 'Beidseitig', links: 'Links', rechts: 'Rechts', ohne: 'Ohne' };
export const SLAB = 30; // angenommene Decke zwischen zwei Etagen, wie im 3D-Modell
// Zahlenfelder mit Grenzen: n Steigungen, a Auftritt, b Laufbreite, k Stufen vor Ecke oder Podest, p Podesttiefe, e Treppenauge, dm Durchmesser, sp Spindel, w Drehung in Grad
export const RANGE = { n: [3, 40], a: [8, 60], b: [40, 400], k: [0, 38], p: [40, 500], e: [0, 400], dm: [80, 600], sp: [5, 100], w: [90, 1080] };
const pickOf = (o, v, d) => (Object.hasOwn(o, v ?? '') ? v : d);

/** Bequeme Maße für eine Höhe: Steigung bis 18,5 cm und Schrittmaß 63 cm. */
export function comfy(h, art) {
  if (art === 'raumspar') return { n: clamp(Math.round(h / 21.5), ...RANGE.n), a: 14 };
  const n = clamp(Math.ceil(h / 18.5), ...RANGE.n); return { n, a: clamp(Math.round(63 - 2 * h / n), 23, 37) };
}
/** Drehung einer Wendeltreppe, bei der die Stufen in der Mitte gerade tief genug sind. */
export const roundTurn = (h, n, dm, sp) => clamp(Math.ceil(Math.max(23, 59.5 - 2 * h / n) * (n - 1) / ((dm + sp) / 4) * 180 / Math.PI / 5) * 5, ...RANGE.w);
/** Vollständige, gültige Angaben zu einer Treppe. Treppen aus älteren Versionen haben nur Breite, Tiefe und Höhe und sind gerade. */
export function spec(d) {
  const h = d.h > 0 ? d.h : 280, s = d.stair && typeof d.stair === 'object' ? d.stair : null, old = !s && { art: 'gerade', b: d.w ?? 100, n: clamp(Math.round(h / 18.5), ...RANGE.n) };
  if (old) old.a = (d.d ?? 300) / (old.n - 1);
  const q = s ?? old, art = pickOf(ARTEN, q.art, 'gerade'), c = comfy(h, art), num = (k, std) => { const v = Number.isFinite(q[k]) ? clamp(q[k], ...RANGE[k]) : std; return k === 'n' || k === 'k' ? Math.round(v) : v; };
  const n = num('n', c.n), b = num('b', art === 'raumspar' ? 65 : 90);
  const dm = num('dm', 200), sp = num('sp', 15);
  return { art, h, n, a: num('a', c.a), b, k: Math.min(num('k', Math.floor((n - 2) / 2)), n - 2), p: num('p', Math.max(b, 100)), e: num('e', 10), dm, sp, w: num('w', roundTurn(h, n, dm, sp)),
    dir: q.dir === 'l' ? 'l' : 'r', rail: pickOf(RAILS, q.rail, 'beide'), offen: q.offen ? 1 : 0, mat: pickOf(MATERIAL, q.mat, 'holz') };
}
/** Nur die Angaben, die zu dieser Art gehören: so werden sie gespeichert. */
export function pack(s) {
  const t = ARTEN[s.art], o = { art: s.art, n: s.n, rail: s.rail, mat: s.mat }; if (s.offen) o.offen = 1; if (t.dir) o.dir = s.dir;
  for (const k of t.rund ? ['dm', 'sp', 'w'] : ['a', 'b', t.k && 'k', t.podest && 'p', t.e && 'e'].filter(Boolean)) o[k] = r1(s[k]); return o;
}

// ---------- Form ----------
const P = (x, y) => ({ x, y }), mid = (a, b) => P((a.x + b.x) / 2, (a.y + b.y) / 2), lenOf = L => L.slice(1).reduce((s, p, i) => s + dist(L[i], p), 0);
/** Punkt auf einem Linienzug nach der Strecke u; mit v: alle Punkte von u bis v samt Ecken. */
function along(L, u, v) {
  const at = u => { let s = 0; for (let i = 1; i < L.length; i++) { const l = dist(L[i - 1], L[i]); if (l && (u <= s + l + 1e-6 || i === L.length - 1)) { const k = (u - s) / l; return P(L[i - 1].x + (L[i].x - L[i - 1].x) * k, L[i - 1].y + (L[i].y - L[i - 1].y) * k); } s += l; } return L[0]; };
  if (v == null) return at(u); const out = [at(u)]; let s = 0; for (let i = 1; i < L.length - 1; i++) { s += dist(L[i - 1], L[i]); if (s > u + .05 && s < v - .05) out.push(L[i]); } out.push(at(v)); return out;
}
// Strahl von a durch b bis zum äußeren Rand: Strecke auf dem Linienzug
function ray(L, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y; let s = 0, best = null, bt = Infinity;
  for (let i = 1; i < L.length; i++) { const p = L[i - 1], q = L[i], l = dist(p, q), ex = (q.x - p.x) / (l || 1), ey = (q.y - p.y) / (l || 1), c = dx * ey - dy * ex; if (l && Math.abs(c) > 1e-9) { const t = ((p.x - a.x) * ey - (p.y - a.y) * ex) / c, u = ((p.x - a.x) * dy - (p.y - a.y) * dx) / c; if (t > .5 && t < bt && u > -.01 && u < l + .01) { bt = t; best = s + clamp(u, 0, l); } } s += l; }
  return best;
}
// Linke und rechte Begrenzung (innen = Seite der Drehung) und die Vorderkanten der Stufen als Strecken darauf
function lanes(s) {
  const { art, n, b, e, p } = s, m = n - 1; let { a, k } = s;
  if (art === 'gerade' || art === 'raumspar' || art === 'podest') {
    const u = [0]; for (let i = 0; i < m; i++) u.push(u[i] + (art === 'podest' && i === k ? p : a)); const L = u[m];
    return { inner: [P(b, 0), P(b, -L)], outer: [P(0, 0), P(0, -L)], E: u.map(x => [x, x]), walk: [P(b / 2, 0), P(b / 2, -L)], land: art === 'podest' ? k : -1 };
  }
  if (art === 'lpodest' || art === 'upodest') {
    const U = art === 'upodest', A = k * a, B = (m - 1 - k) * a, t = U ? p : b, inner = U ? [P(b, 0), P(b, -A), P(b + e, -A), P(b + e, B - A)] : [P(b, 0), P(b, -A), P(b + B, -A)], outer = U ? [P(0, 0), P(0, -A - t), P(2 * b + e, -A - t), P(2 * b + e, B - A)] : [P(0, 0), P(0, -A - b), P(b + B, -A - b)];
    const over = lenOf(outer) - A - B, E = [...Array(n).keys()].map(i => (i <= k ? [i * a, i * a] : [A + (U ? e : 0) + (i - k - 1) * a, A + over + (i - k - 1) * a]));
    return { inner, outer, E, land: k, walk: U ? [P(b / 2, 0), P(b / 2, -A - t / 2), P(1.5 * b + e, -A - t / 2), P(1.5 * b + e, B - A)] : [P(b / 2, 0), P(b / 2, -A - b / 2), P(b + B, -A - b / 2)] };
  }
  // Gewendelt: Auf der Lauflinie sind alle Stufen gleich tief. Innen werden sie zur Ecke hin nach und nach schmaler (verzogen), statt alle in einem Punkt zusammenzulaufen.
  const U = art === 'halb', arc = Math.PI * b / 4, turn = U ? 2 * arc + e : arc; a = Math.max(a, turn / m); const L = a * m, A = Math.min(k * a, L - turn), B = L - turn - A, c = A + turn / 2, lose = U ? arc : arc / 2, flat = U ? e / 2 : 0;
  const inner = U ? [P(b, 0), P(b, -A), P(b + e, -A), P(b + e, B - A)] : [P(b, 0), P(b, -A), P(b + B, -A)], outer = U ? [P(0, 0), P(0, -A - b), P(2 * b + e, -A - b), P(2 * b + e, B - A)] : [P(0, 0), P(0, -A - b), P(b + B, -A - b)];
  // Strecke innen vom Wendepunkt aus: dort am dichtesten, nach außen wieder wie auf der Lauflinie
  const inn = (x, leg) => { const W = Math.min(leg, lose * 2) + flat + lose, cc = lose / W, t = x / W; return t >= 1 ? x - lose : cc > .5 ? x * (1 - cc) : W * ((1 - 2 * cc) * t + cc * t * t); };
  const ci = A + flat, turnPt = (o, f) => P(o.x + b / 2 * Math.cos(f), o.y + b / 2 * Math.sin(f));
  const step = x => x <= A ? P(b / 2, -x) : x <= A + arc ? turnPt(P(b, -A), Math.PI + (x - A) / arc * Math.PI / 2) : !U ? P(b + x - A - arc, -A - b / 2) : x <= A + arc + e ? P(b + x - A - arc, -A - b / 2) : x <= A + turn ? turnPt(P(b + e, -A), Math.PI * 1.5 + (x - A - arc - e) / arc * Math.PI / 2) : P(1.5 * b + e, -A + x - A - turn);
  const E = [...Array(n).keys()].map(i => { const x = i * a, g = x < c ? ci - inn(c - x, A) : ci + inn(x - c, B), w = step(x), q = along(inner, g); return [g, i === 0 ? 0 : i === m ? lenOf(outer) : ray(outer, q, w) ?? x]; });
  const walk = []; for (let x = 0; x < L; x += 6) walk.push(step(x)); walk.push(step(L)); return { inner, outer, E, walk, land: -1, a };
}
function round(s) {
  const R = s.dm / 2, r = Math.min(s.sp / 2, R - 20), m = s.n - 1, da = s.w / m * Math.PI / 180, at = (q, f) => P(q * Math.cos(f), q * Math.sin(f)), steps = [], f0 = Math.PI, arc = (q, f, g) => { const k = Math.max(1, Math.ceil(Math.abs(g - f) / .14)); return [...Array(k + 1).keys()].map(i => at(q, f + (g - f) * i / k)); };
  for (let i = 0; i < m; i++) { const f = f0 + i * da, o = arc(R, f, f + da), n = arc(r, f, f + da); steps.push({ pts: [...o, ...n.reverse()], front: [at(r, f), at(R, f)], out: o, inn: n.reverse() }); }
  const end = f0 + m * da, rm = (r + R) / 2; return { steps, exit: [at(r, end), at(R, end)], walk: arc(rm, f0, end - .02), a: rm * da, inMin: r * da, land: -1, rund: { R, r } };
}
const memo = new Map();
/** Die fertige Form: { s, steps: [{pts, front, out, inn, z}], exit, walk, rise, a, w, d }. pts ist die Trittfläche, z ihre Oberkante über dem Boden. */
export function shape(d) {
  const s = spec(d), key = JSON.stringify(s); if (memo.has(key)) return memo.get(key); let q;
  if (ARTEN[s.art].rund) q = round(s); else {
    const L = lanes(s), m = s.n - 1, zig = s.art === 'raumspar' ? s.a * .3 : 0; q = { steps: [], walk: L.walk, land: L.land, a: L.a ?? s.a, inMin: Infinity };
    // Vorderkante; bei der Raumspartreppe springt sie in der Mitte, damit jeder Fuß eine tiefe Trittfläche hat
    const front = i => { const [u, v] = L.E[i], A = along(L.inner, u), B = along(L.outer, v); if (!zig || !i || i === m) return [A, B]; const k = i % 2 ? zig : -zig, c = mid(A, B); return [P(A.x, A.y - k), P(c.x, c.y - k), P(c.x, c.y + k), P(B.x, B.y + k)]; };
    for (let i = 0; i < m; i++) { const f = front(i), g = front(i + 1), [u, v] = L.E[i], [u2, v2] = L.E[i + 1], out = along(L.outer, v, v2), inn = along(L.inner, u, u2); if (s.art === 'viertel' || s.art === 'halb') q.inMin = Math.min(q.inMin, u2 - u); q.steps.push({ pts: [...f, ...out.slice(1, -1), ...[...g].reverse(), ...inn.slice(1, -1).reverse()], front: f, out, inn }); }
    q.exit = front(m);
  }
  const all = q.steps.flatMap(t => t.pts), sx = s.dir === 'l' && ARTEN[s.art].dir ? -1 : 1, box = q.rund ? [-q.rund.R, q.rund.R, -q.rund.R, q.rund.R] : [Math.min(...all.map(p => p.x)), Math.max(...all.map(p => p.x)), Math.min(...all.map(p => p.y)), Math.max(...all.map(p => p.y))], cx = (box[0] + box[1]) / 2, cy = (box[2] + box[3]) / 2, T = L => L.map(p => P((p.x - cx) * sx, p.y - cy));
  const rise = s.h / s.n, res = { ...q, s, rise, flip: sx < 0, w: r1(box[1] - box[0]), d: r1(box[3] - box[2]), exit: T(q.exit), walk: T(q.walk), steps: q.steps.map((t, i) => ({ pts: T(t.pts), front: T(t.front), out: T(t.out), inn: T(t.inn), z: (i + 1) * rise })) };
  if (memo.size > 200) memo.clear(); memo.set(key, res); return res;
}
/** Form an ihrem Platz im Plan. */
export function toPlan(f, d, L) { const p = devPos(f, d), c = Math.cos(p.rot), s = Math.sin(p.rot); return L.map(q => P(p.x + q.x * c - q.y * s, p.y + q.x * s + q.y * c)); }
/** Liegt der Punkt (gedrehte Koordinaten um die Mitte) auf der Treppe? */
export const onStair = (d, p) => { const q = shape(d); return (q.rund && Math.hypot(p.x, p.y) < q.rund.r) || q.steps.some(t => inside(p, t.pts)); };
/** Öffnung in der Decke: überall dort, wo sonst weniger als 2 m Platz über den Stufen wäre. */
export function wells(f, H = floorHeight(f)) {
  const out = []; for (const d of f.devices) if (d.type === 'treppe' && (d.bau !== 'weg' || f.phase === 'alt')) { const q = shape(d); if (q.s.h < H) continue; const up = q.steps.filter(t => t.z > H - 200), L = up.map(t => toPlan(f, d, t.pts)), eye = ARTEN[q.s.art].e && q.s.e > 1 && q.s.e <= 60 && up.length && bbox(up.flatMap(t => t.inn)); if (eye) L.push(toPlan(f, d, [P(eye.x0, eye.y0), P(eye.x1, eye.y0), P(eye.x1, eye.y1), P(eye.x0, eye.y1)])); // das schmale Treppenauge bleibt auch oben offen
    if (L.length) out.push(...union(L).map(p => p.outer)); } return out;
}
/** Fläche ohne die Öffnungen: [{outer, holes}]. */
export const without = (pts, holes) => (holes.length ? difference(pts, holes) : [{ outer: pts, holes: [] }]);

// ---------- Anlegen und Ändern ----------
/** Felder für eine neue oder geänderte Treppe. Die Außenmaße stehen zusätzlich in w, d und h, damit ältere Versionen die richtige Größe zeigen. */
export function fields(s) { const o = { h: r1(s.h), stair: pack(s) }, q = shape(o); return { ...o, w: q.w, d: q.d }; }
export const fresh = (art, h) => fields(spec({ h, stair: { art } }));
const start = (f, d, k) => { const q = shape(d); return !k || q.rund ? devPos(f, d) : toPlan(f, d, [q.steps[0].front.at(-1)])[0]; };
// Lage der Grundfläche im umschließenden Rechteck des Raums: ragt sie hinaus, wird sie hineingeschoben, solange sie hineinpasst
const boxOf = (f, d) => { const r = byId(f.rooms, d.room), q = shape(d), B = bbox(toPlan(f, d, [P(-q.w / 2, -q.d / 2), P(q.w / 2, -q.d / 2), P(q.w / 2, q.d / 2), P(-q.w / 2, q.d / 2)])); return r && { R: bbox(r.pts), B }; };
const within = o => !!o && ['x', 'y'].every(k => o.B[k + 0] > o.R[k + 0] - 1 && o.B[k + 1] < o.R[k + 1] + 1);
function keepIn(f, d) { const o = boxOf(f, d); if (o) for (const [k, n] of [['x', 'w'], ['y', 'h']]) { const { R, B } = o; d[k] = r1(d[k] + (B[n] >= R[n] ? R[k + 0] + R[n] / 2 - B[k + 0] - B[n] / 2 : Math.max(0, R[k + 0] - B[k + 0]) - Math.max(0, B[k + 1] - R[k + 1]))); } }
/** Angaben ändern. Der Antritt bleibt dabei an seinem Platz, bei anderer Art oder Drehrichtung die Mitte. Was im Raum war, bleibt im Raum. */
export function change(f, d, more) {
  const s = spec(d), n = { ...s, ...more }; if (more.art && more.art !== s.art) { const c = comfy(n.h, n.art), was = s.art === 'raumspar', now = n.art === 'raumspar'; if (was !== now) Object.assign(n, c, { b: now ? 65 : 90 }); n.k = Math.floor((n.n - 2) / 2); n.p = Math.max(n.b, 100); }
  if ('b' in more && !('p' in more) && n.p < n.b) n.p = n.b; if ('n' in more && !('k' in more) && s.k === Math.floor((s.n - 2) / 2)) n.k = Math.floor((n.n - 2) / 2);
  const o = fields(spec({ h: n.h, stair: n })), k = 'art' in more || 'dir' in more ? 0 : 1, was = within(boxOf(f, d)), a = start(f, d, k); Object.assign(d, o); const b = start(f, d, k); d.x = r1(d.x + a.x - b.x); d.y = r1(d.y + a.y - b.y); if (was) keepIn(f, d);
}
/** Neue Treppe an der angetippten Stelle: reicht bis zum Boden der nächsten Etage, längs zum Raum gedreht und an die nächste Wand geschoben. */
export function place(f, p, art, opts = {}) {
  const r = roomAt(f, p), b = bbox(r.pts), d = addDevice(f, 'treppe', p, { ...opts, ...fresh(ARTEN[art] ? art : 'gerade', floorHeight(f) + SLAB) }); if (d.d > b.h && b.w > b.h) d.rot = 90;
  keepIn(f, d); snap(f, d, 60); if (fits(f, d)) return d;
  // Passt so nicht: die nächste Stelle im Raum suchen, auch gedreht. Gibt es keine, bleibt die Treppe hier, und das Eigenschaftenfeld sagt es.
  const old = { x: d.x, y: d.y, rot: d.rot }, L = []; for (let x = b.x0 + 10; x < b.x1; x += 20) for (let y = b.y0 + 10; y < b.y1; y += 20) L.push({ x, y }); L.sort((m, n) => dist(m, p) - dist(n, p));
  for (const q of L) for (const rot of [old.rot, (old.rot + 90) % 360, (old.rot + 180) % 360, (old.rot + 270) % 360]) { Object.assign(d, q, { rot, room: r.id }); snap(f, d, 25); if (d.room === r.id && fits(f, d)) return d; }
  return Object.assign(d, old, { room: r.id });
}
/** Liegt die Treppe ganz in ihrem Raum? 1,5 cm Überstand zählen nicht. */
export function fits(f, d) {
  const r = byId(f.rooms, d.room); if (!r) return false; const q = shape(d), small = q.steps.map(t => t.pts.map(p => { const l = Math.hypot(p.x, p.y), k = l > 1.5 ? 1 - 1.5 / l : 1; return P(p.x * k, p.y * k); })), at = small.map(L => toPlan(f, d, L));
  return at.every(L => L.every(p => inside(p, r.pts))) && !r.pts.some(c => at.some(L => inside(c, L)));
}
/** Treppe an nahe Wände ihres Raums schieben. */
export function snap(f, d, reach) {
  const r = roomAt(f, d) ?? byId(f.rooms, d.room); if (!r) return; d.room = r.id; const q = shape(d), done = [];
  for (let n = 0; n < 2; n++) {
    const pts = toPlan(f, d, q.rund ? [0, 1, 2, 3].map(i => P(q.rund.R * Math.cos(i * Math.PI / 2), q.rund.R * Math.sin(i * Math.PI / 2))) : q.steps.flatMap(t => t.pts)); let best = null;
    r.pts.forEach((_, i) => { const e = edge(r.pts, i); if (done.some(x => Math.abs(x.n.x * e.n.x + x.n.y * e.n.y) > .5)) return; const L = pts.map(p => project(p, e)); if (Math.max(...L.map(v => v.off)) < 5 || Math.min(...L.map(v => v.off)) > e.len - 5) return; const m = Math.min(...L.map(v => v.dn)); if (Math.abs(m) < reach && (!best || Math.abs(m) < Math.abs(best.m))) best = { e, m }; });
    if (!best) return; done.push(best.e); d.x = r1(d.x - best.e.n.x * best.m); d.y = r1(d.y - best.e.n.y * best.m);
  }
}

// ---------- Prüfen: DIN 18065, Werte für Wohnungen und Häuser mit bis zu zwei Wohnungen ----------
const de = v => String(r1(v)).replace('.', ',');
export function rate(d) {
  const q = shape(d), { s, rise, a } = q, out = [], step = 2 * rise + a, say = t => out.push(t), width = q.rund ? q.rund.R - q.rund.r : s.b;
  if (s.art === 'raumspar') say('Nur als zusätzliche Treppe erlaubt, nicht als einziger Weg zu Wohnräumen.');
  else {
    if (rise > 20.05) say(`Stufenhöhe ${de(rise)} cm ist zu hoch, erlaubt sind höchstens 20 cm.`); else if (rise < 13.95) say(`Stufenhöhe ${de(rise)} cm ist zu niedrig, mindestens 14 cm.`);
    if (a < 22.95) say(`Stufentiefe ${de(a)} cm ist zu klein, mindestens 23 cm.`); else if (a > 37.05) say(`Stufentiefe ${de(a)} cm ist zu groß, höchstens 37 cm.`);
    if (step < 58.95 || step > 65.05) say(`Schrittmaß ${de(step)} cm liegt nicht zwischen 59 und 65 cm.`);
    if (width < 79.95) say(`Stufenlänge ${de(width)} cm ist zu kurz, mindestens 80 cm.`);
    if (q.inMin < 4.95 && !q.rund) say('Die Stufen sind innen schmaler als 5 cm. Mehr Stufen vor oder nach der Ecke helfen.');
    if (q.land >= 0 && ARTEN[s.art].podest && s.p < s.b - .05) say('Das Podest muss mindestens so tief sein, wie die Stufen lang sind.');
  }
  if (q.rund && s.w > 360) { const free = (s.n - 1) * 360 / s.w * rise - 5; if (free < 200) say(`Zwischen den Windungen bleiben nur ${Math.round(free)} cm Kopfhöhe, nötig sind 200 cm.`); }
  return { ok: !out.length, list: out, step, angle: Math.atan2(rise, a) * 180 / Math.PI };
}
/** Kurzform wie im Bauplan: 16 Steigungen 17,5/28. */
export const label = d => { const q = shape(d); return [`${q.s.n} Stg.`, `${de(q.rise)}/${de(q.a)}`]; };

// ---------- Zeichnung im Plan ----------
const path = L => L.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join('');
export function stairSvg(d, { deg = 0, fill = '#fff', text = true, fs = 14 } = {}) {
  const q = shape(d), W = q.walk, e = W.at(-1), v = W.findLast(p => dist(p, e) > 4) ?? W[0], l = dist(v, e) || 1, ux = (e.x - v.x) / l, uy = (e.y - v.y) / l, t = 9, at = q.steps[Math.floor(q.steps.length * (q.land >= 0 && q.land < 3 ? .75 : .25))], c = q.rund ? P(0, q.rund.R * .5) : mid(at.out[0], at.inn[0]);
  const tx = text ? label(d).map((x, i) => `<text x="${c.x.toFixed(1)}" y="${c.y.toFixed(1)}" dy="${(i - .5) * fs * 1.05}" font-size="${fs}" fill="currentColor" style="stroke:#fff;stroke-width:${fs * .3}px;paint-order:stroke" transform="rotate(${-deg} ${c.x.toFixed(1)} ${c.y.toFixed(1)})">${x}</text>`).join('') : '';
  return q.steps.map((s, i) => `<path d="${path(s.pts)}Z" fill="${fill}" fill-opacity=".9"${i === q.land ? ' stroke-width="1.6"' : ''}/>`).join('') + (q.rund ? `<circle r="${q.rund.r}" fill="currentColor" fill-opacity=".3"/>` : '')
    + `<path d="${path(W)}M${(e.x - ux * t - uy * t * .6).toFixed(1)} ${(e.y - uy * t + ux * t * .6).toFixed(1)}L${e.x.toFixed(1)} ${e.y.toFixed(1)}L${(e.x - ux * t + uy * t * .6).toFixed(1)} ${(e.y - uy * t - ux * t * .6).toFixed(1)}"/><circle cx="${W[0].x.toFixed(1)}" cy="${W[0].y.toFixed(1)}" r="3.5" fill="${fill}"/>` + tx;
}
/** Bild für die Auswahlkacheln. */
export function stairIcon(art, color, w = 84, h = 62) { const d = { h: 280, stair: { art } }, q = shape(d), k = Math.min((w - 6) / q.w, (h - 6) / q.d), turn = q.w < q.d * .4; const m = turn ? Math.min((w - 6) / q.d, (h - 6) / q.w) : k; return `<svg class="sy" width="${w}" height="${h}" viewBox="${-w / 2} ${-h / 2} ${w} ${h}" stroke="${color}" color="${color}" stroke-width="1.3"><g transform="rotate(${turn ? 90 : 0}) scale(${m})">${stairSvg(d, { text: false })}</g></svg>`; }
