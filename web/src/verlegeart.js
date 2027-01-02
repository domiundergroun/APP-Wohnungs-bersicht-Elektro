// Verlegeart je Leitung und die Kabelschlitze, die daraus entstehen. Ohne Oberfläche.
// Felder an der Leitung, alle freiwillig: lage 'ap' (Aufputz) oder 'kanal', fehlt = unterputz; rohr: 1 = Kabel liegt im Rohr; schlitz: 1 = dafür wird ein Schlitz in die Wand gefräst.
// Ein leeres Rohr ist die Leitungsart „rohr“ aus catalog.js. Schlitze werden nie gespeichert, sie folgen immer den Leitungen.
import { LINES } from './catalog.js';
import { edge, onEdge, project } from './geom.js';
import { wallHoles, linePath3, OUTER } from './model.js';

export const LAGE = { up: ['Unterputz', 'in der Wand'], ap: ['Aufputz', 'mit Schellen'], kanal: ['Im Kanal', 'auf der Wand'] };
export const INHALT = { kabel: ['Kabel', 'ohne Rohr'], rohr: ['Im Rohr', 'Kabel im Rohr'], leer: ['Nur Rohr', 'noch ohne Kabel'] };
export const SLIT = '#CF3329';
/** Nur Strom- und Netzwerkleitungen haben eine Verlegeart. Erdkabel liegen im Boden. */
export const canLay = l => ['strom', 'daten'].includes(LINES[l.type].cat) && !LINES[l.type].erde;
export const lageOf = l => (canLay(l) && Object.hasOwn(LAGE, l.lage ?? '') ? l.lage : 'up');
export const inhaltOf = l => (l.type === 'rohr' ? 'leer' : l.rohr && lageOf(l) !== 'kanal' ? 'rohr' : 'kabel');
/** Braucht die Leitung einen neuen Schlitz? Bestand liegt schon in der Wand, und was wegkommt, braucht keinen. */
export const hasSlit = l => !!l.schlitz && !l.bau && canLay(l) && lageOf(l) === 'up';
export const artText = l => [LAGE[lageOf(l)][0], { rohr: 'Kabel im Rohr', leer: 'nur Leerrohr' }[inhaltOf(l)], hasSlit(l) && 'Schlitz'].filter(Boolean).join(', ');
/** Verlegeart setzen und dabei aufräumen, was nicht zusammenpasst. cable: Leitungsart, wenn aus einem leeren Rohr wieder ein Kabel wird. */
export function setArt(l, { lage, inhalt, schlitz }, cable = 'nym315') {
  if (lage) { if (lage === 'up') delete l.lage; else l.lage = lage; if (lage === 'kanal' && l.type === 'rohr') { inhalt = 'kabel'; } }
  if (inhalt) { if (inhalt === 'leer') l.type = 'rohr'; else if (l.type === 'rohr') l.type = cable; if (inhalt === 'rohr') l.rohr = 1; else delete l.rohr; if (inhalt === 'leer' && l.lage === 'kanal') delete l.lage; }
  if (schlitz != null) { if (schlitz) l.schlitz = 1; else delete l.schlitz; }
  if (l.lage) delete l.schlitz; if (l.lage === 'kanal') delete l.rohr; return l;
}

/** Neu verlegte Leitungen, die ausdrücklich ohne Schlitz bleiben sollen (siehe tagNew in umbau.js). */
export const plain = new WeakSet();
/** Werden Leitungen neu verlegt, bekommen sie die Verlegeart der alten, wenn die alle gleich war. */
export function keepArt(old, lines) {
  const k = l => JSON.stringify([l.lage ?? '', !!l.rohr, !!l.schlitz]), o = old[0]; if (!o || old.some(l => k(l) !== k(o))) return;
  for (const l of lines) { if (o.lage) l.lage = o.lage; if (o.rohr) l.rohr = 1; if (o.schlitz) l.schlitz = 1; else plain.add(l); }
}

// Außenmaße in cm, gerundet: Mantelleitung, Datenkabel, Rohr
const OD = { nym315: 1, nym515: 1.1, nym325: 1.1, nym525: 1.4, nym56: 1.8, cat7: .8, tel: .6, koax: .7 }, PIPE = { nym525: 25, nym56: 32 };
/** Rohrgröße: M20 genügt für dünne Leitungen, dickere brauchen mehr Platz zum Einziehen. */
export const pipeOf = l => (l.type === 'rohr' ? 25 : PIPE[l.type] ?? 20);
const od = l => (inhaltOf(l) === 'kabel' ? OD[l.type] ?? 1 : pipeOf(l) / 10);
const half = v => Math.ceil(v * 2 - 1e-6) / 2;

/**
 * Gerade Stücke der ausgewählten Leitungen an den Wänden, nebeneinander liegende zusammengefasst, Türen und Fenster ausgespart.
 * Ergebnis: [{ r, i: Wand, up: senkrecht, a, b: Anfang und Ende, c0, c1: Lage quer dazu, n: Anzahl, d: dickste Leitung }], Maße in cm. Waagerecht ist a, b der Abstand von der linken Ecke und c die Höhe, senkrecht umgekehrt.
 */
export function wallRuns(f, ok, holes = wallHoles(f)) {
  const by = new Map();
  for (const l of f.lines) { if (!ok(l)) continue; const path = linePath3(f, l, holes), d = od(l);
    for (let k = 1; k < path.length; k++) { const p = path[k - 1], q = path[k]; let hit = null;
      for (const r of f.rooms) for (let i = 0; i < r.pts.length; i++) { const e = edge(r.pts, i), u = project(p, e), v = project(q, e), miss = Math.max(Math.abs(u.dn - 2), Math.abs(v.dn - 2)); if (miss > 2.5 || Math.min(u.off, v.off) < -3 || Math.max(u.off, v.off) > e.len + 3) continue; const up = Math.abs(q.z - p.z) > Math.abs(u.off - v.off); if (!hit || miss < hit.miss - .1) hit = { miss, r, i, e, up, s: up ? [p.z, q.z] : [u.off, v.off], c: up ? (u.off + v.off) / 2 : (p.z + q.z) / 2 }; }
      if (!hit) continue; const { r, i, e, up, c } = hit, a = Math.max(0, Math.min(...hit.s)), b = Math.min(up ? r.height : e.len, Math.max(...hit.s)); if (b - a < .5) continue;
      const id = `${r.id}:${i}:${up ? 1 : 0}`; (by.get(id) ?? by.set(id, { r, i, up, l: [] }).get(id)).l.push({ a, b, c, d, id: l.id }); } }
  const out = [];
  for (const { r, i, up, l } of by.values()) {
    const hs = holes[`${r.id}:${i}`] ?? [], cuts = [...new Set([...l.flatMap(q => [q.a, q.b]), ...hs.flatMap(h => (up ? [h.z0, h.z1] : [h.x0, h.x1]))].map(v => Math.round(v * 10) / 10))].sort((a, b) => a - b); let open = [];
    for (let k = 1; k < cuts.length; k++) { const a = cuts[k - 1], b = cuts[k], m = (a + b) / 2, now = [];
      for (const q of l.filter(q => q.a < m && q.b > m && !hs.some(h => (up ? h.z0 < m && h.z1 > m && h.x0 < q.c && h.x1 > q.c : h.x0 < m && h.x1 > m && h.z0 < q.c && h.z1 > q.c))).sort((x, y) => x.c - y.c)) { const g = now.at(-1); if (g && q.c - g.hi <= 5) { g.hi = q.c; g.ids.add(q.id); g.d = Math.max(g.d, q.d); } else now.push({ lo: q.c, hi: q.c, d: q.d, ids: new Set([q.id]) }); }
      open = now.map(g => { const c0 = g.lo - g.d / 2, c1 = g.hi + g.d / 2, t = open.find(o => Math.abs(o.b - a) < .05 && Math.abs(o.c0 - c0) < .3 && Math.abs(o.c1 - c1) < .3); if (t) { t.b = b; t.n = Math.max(t.n, g.ids.size); return t; } const o = { r, i, up, a, b, c0, c1, n: g.ids.size, d: g.d }; out.push(o); return o; }); }
  }
  return out;
}
/** Kabelschlitze mit Breite w (mindestens 3 cm) und Tiefe t in cm. Die App rechnet 5 mm Luft zur Leitung und lässt den Putz außen vor. */
export const slits = (f, holes) => (f.lines.some(hasSlit) ? wallRuns(f, hasSlit, holes).map(q => { const m = (q.c0 + q.c1) / 2, w = Math.max(3, half(q.c1 - q.c0 + 1)); return { ...q, w, t: half(q.d + .5), c0: m - w / 2, c1: m + w / 2 }; }) : []);

/** Wandstärke an einer Stelle: Abstand zum Raum dahinter, sonst null (Außenwand, Stärke unbekannt). */
function thick(f, r, i, off) {
  const e = edge(r.pts, i); let t = null; for (const q of f.rooms) if (q !== r) q.pts.forEach((_, j) => { const g = edge(q.pts, j); if (g.n.x * e.n.x + g.n.y * e.n.y > -.995) return; const u = project(g.b, e), v = project(g.a, e), gap = -u.dn; if (gap > 1 && gap <= OUTER * 2 && off >= u.off && off <= v.off && (t == null || gap < t)) t = gap; }); return t;
}
/** Erlaubte Tiefe ohne statischen Nachweis nach DIN EN 1996-1-1/NA (nachträgliche Schlitze in Mauerwerk), in cm. */
export const maxDepth = (wall, up, len) => (up ? (wall < 15 ? 1 : wall < 17.5 ? 2 : 3) : wall < 17.5 ? 0 : wall < 24 ? (len <= 125 ? 2.5 : 0) : wall < 30 ? (len <= 125 ? 2.5 : 1.5) : len <= 125 ? 3 : 2);
/** Hinweise zu den Schlitzen einer Wand. list: Ergebnis von slits für diese Wand. Die Grenzen gelten für Mauerwerk, nicht für Beton oder Trockenbau. */
export function slitHints(f, list) {
  const out = new Map(), cm = v => String(Math.round(v * 10) / 10).replace('.', ','), deep = new Map();
  for (const q of list) { const H = q.r.height, wall = thick(f, q.r, q.i, q.up ? (q.c0 + q.c1) / 2 : (q.a + q.b) / 2), len = q.b - q.a; if (len < 10) continue;
    if (!q.up && q.c0 > 40 && q.c1 < H - 40) out.set('zone', 'Waagerechte Schlitze sind ohne statischen Nachweis nur bis 40 cm über dem Boden und bis 40 cm unter der Decke erlaubt.');
    if (wall != null && q.t > maxDepth(wall, q.up, len)) { const m = maxDepth(wall, q.up, len), id = `${q.up}:${m}:${cm(wall)}`; if ((deep.get(id) ?? 0) >= q.t) continue; deep.set(id, q.t); out.set(id, `${q.up ? 'Senkrechte' : 'Waagerechte'} Schlitze${!q.up && wall >= 17.5 && len > 125 ? ' über 1,25 m Länge' : ''} dürfen in einer ${cm(wall)} cm dicken Mauer ohne Nachweis ${m ? `höchstens ${cm(m)} cm tief sein, hier sind ${cm(q.t)} cm nötig` : 'gar nicht gefräst werden'}.`); } }
  return [...out.values()];
}
/** Länge der Schlitze in cm, waagerecht und senkrecht. */
export const slitLength = list => list.reduce((s, q) => { s[q.up ? 'up' : 'flat'] += q.b - q.a; return s; }, { up: 0, flat: 0 });

// ---------- Zeichnen ----------
/** Eine Leitung in drei Schichten: [unten, mitte, oben]. Alle Leitungen Schicht für Schicht gezeichnet, verdeckt ein Kanal nie das Kabel daneben. c: Farbe, w: Strichbreite, k: Maßstab der Umrandung. */
export function lineArt(d, l, { c, w, k = 1, dash = '', attr = '' }) {
  const p = (s, sw, da = '') => `<path ${attr} d="${d}" fill="none" stroke="${s}" stroke-width="${+(sw * k).toFixed(3)}" stroke-linejoin="round"${da ? ` stroke-dasharray="${da}"` : ''}/>`, g = lageOf(l), i = inhaltOf(l), mid = [], low = [];
  if (g === 'kanal') { low.push(p('#4A5B63', 11)); mid.push(p('#E3E9E8', 8.6)); } else if (i !== 'kabel') { low.push(p(i === 'leer' ? c : '#66757C', 7.4)); mid.push(p('#fff', 4.8)); }
  const top = i === 'leer' ? [] : [p(c, w / k, dash)]; if (g === 'ap') top.push(p(c, 11, `${1.8 * k} ${15 * k}`)); // Querstriche wie Schellen
  return [low.join(''), mid.join(''), top.join('')];
}
/** Kabelschlitze im Plan: rote Kerben in der Wand, senkrechte tiefer als waagerechte. */
export function slitPlan(list) {
  return list.map(q => { const e = edge(q.r.pts, q.i), [a, b] = q.up ? [q.c0 - 1, q.c1 + 1] : [q.a, q.b], D = q.up ? 9 : 5, pt = [[a, 0], [b, 0], [b, -D], [a, -D]].map(([o, n]) => { const p = onEdge(e, o, n); return `${p.x.toFixed(1)} ${p.y.toFixed(1)}`; }); return `<path class="w sl" d="M${pt.join('L')}Z" fill="${q.up ? SLIT : '#F4A79F'}" stroke="${SLIT}" stroke-width="1"/>`; }).sort((a, b) => a.includes(`fill="${SLIT}"`) - b.includes(`fill="${SLIT}"`)).join('');
}
/** Zeilen für die Legende: [kleines Bild, Text]. Nur, was vorkommt. */
export function artLegend(f, lines = f.lines) {
  const has = ok => lines.some(l => canLay(l) && ok(l)), svg = l => `<svg width="22" height="22">${lineArt('M1 11H21', l, { c: '#D9531E', w: 2, k: .9 }).join('')}</svg>`, out = [];
  if (has(l => lageOf(l) === 'ap')) out.push([svg({ type: 'nym315', lage: 'ap' }), 'Aufputz']); if (has(l => lageOf(l) === 'kanal')) out.push([svg({ type: 'nym315', lage: 'kanal' }), 'Im Kabelkanal']); if (has(l => inhaltOf(l) === 'rohr')) out.push([svg({ type: 'nym315', rohr: 1 }), 'Kabel im Rohr']);
  if (has(hasSlit)) out.push([`<svg width="22" height="22"><rect x="1" y="7" width="20" height="8" fill="#F4A79F" stroke="${SLIT}"/></svg>`, 'Kabelschlitz']); return out;
}
