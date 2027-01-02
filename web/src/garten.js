// Außenbereich und Garten: Flächen mit eigener Form, Höhen über dem Gelände, Einrasten, Zeichnung für den Plan. Ohne Oberfläche und ohne 3D.
// Gartenteile sind Bauteile mit room: null und „garten“ im Katalog. Eine Fläche ist ein Rechteck (w, d) oder trägt form: Ecken um ihren Mittelpunkt, vor der Drehung, im Uhrzeigersinn.
// form wird nie verändert, sondern immer ersetzt: Kopien teilen sich die Liste. Alle Höhen in cm gegenüber dem fertigen Fußboden der Etage, das Gelände liegt deshalb im Minus.
import { DEV, LINES } from './catalog.js';
import { edge, onEdge, project, inside, bbox, area, clockwise, clamp, r1, dist, segDist, labelPoint, outerRings, offsetPoly, difference, selfIntersects } from './geom.js';
import { uid, OUTER } from './model.js';
import { esc, fmt, m2 } from './util.js';

/** Gelände unter dem Fußboden, solange kein Sockel eingezeichnet ist. */
export const GELAENDE = -30;
/** So tief liegen Leitungen im Garten: Kabel nach DIN VDE 0100-520, Wasser frostfrei. */
export const TIEF = { strom: 60, daten: 60, wasser: 100, heizung: 80 };
// Auswahl je Bauart im Feld platte: [Name, Farbe im Plan]. Muster im Plan und Texturen in 3D heißen genauso.
const PLATTE = { stein: ['Naturstein', '#B3ADA0'], platten: ['Steinplatten', '#C3C4C0'], beton: ['Beton', '#B4B6B3'] };
export const ARTEN = {
  terrasse_a: { name: 'Belag', holz: ['Holzdielen', '#C79F6B'], wpc: ['Dielen grau', '#8D9093'], platten: PLATTE.platten, stein: PLATTE.stein, klinker: ['Klinker', '#B0705A'] },
  weg: { name: 'Belag', pflaster: ['Pflaster', '#A8ABA8'], platten: PLATTE.platten, stein: PLATTE.stein, klinker: ['Klinker', '#B0705A'], kies: ['Kies', '#CFC8B8'], mulch: ['Rindenmulch', '#8A6546'] },
  beet: { name: 'Bepflanzung', stauden: ['Bunte Stauden', '#9A7B5C'], lavendel: ['Lavendel', '#9A7B5C'], rosen: ['Rosen', '#9A7B5C'], gemuese: ['Gemüse', '#9A7B5C'], boden: ['Bodendecker', '#8A9A62'], leer: ['Nur Erde', '#9A7B5C'] },
  sockel: { name: 'Oberfläche', putz: ['Sockelputz', '#9A9C98'], klinker: ['Klinker', '#B0705A'], stein: PLATTE.stein },
  stufen: { name: 'Material', stein: PLATTE.stein, beton: PLATTE.beton, holz: ['Holz', '#C79F6B'], klinker: ['Klinker', '#B0705A'] },
  hochbeet: { name: 'Material', holz: ['Holz', '#B08A5E'], stein: PLATTE.stein, metall: ['Cortenstahl', '#9C5B39'], beton: PLATTE.beton },
  mauer: { name: 'Material', stein: PLATTE.stein, gabione: ['Gabione', '#9FA19C'], klinker: ['Klinker', '#B0705A'], putz: ['Verputzt', '#DAD6CB'], beton: PLATTE.beton },
  zaun: { name: 'Art', latten: ['Lattenzaun', '#A9774B'], sicht: ['Sichtschutz', '#A9774B'], stab: ['Doppelstab', '#4F5A58'], metall: ['Schmiedeeisen', '#34383A'] },
  gartentor: { name: 'Art', latten: ['Holzlatten', '#A9774B'], stab: ['Doppelstab', '#4F5A58'], metall: ['Schmiedeeisen', '#34383A'] },
  laubbaum: { name: 'Art', gruen: ['Grün', '#7FA65E'], bluete: ['Blühend', '#E3B7C6'], obst: ['Apfelbaum', '#86A95C'], rot: ['Rotes Laub', '#A4604F'], birke: ['Birke', '#A7BE72'] },
  strauch: { name: 'Art', gruen: ['Grün', '#7FA65E'], hortensie: ['Hortensie', '#9DB2DC'], flieder: ['Flieder', '#BBA0D0'], rosen: ['Rosen', '#D88C9A'], buchs: ['Buchsbaumkugel', '#5E8A4A'] },
  staude: { name: 'Art', lavendel: ['Lavendel', '#B49BC8'], rosen: ['Rosen', '#D88C9A'], sonne: ['Sonnenhut', '#E3BE57'], margerite: ['Margeriten', '#EDEBDD'] },
  pergola: { name: 'Dach', lamellen: ['Lamellen', '#3C4347'], glas: ['Glas', '#3C4347'], stoff: ['Stoff', '#3C4347'], gruen: ['Bewachsen', '#3C4347'] }
};
const T = d => DEV[d.type];
export const W = d => d.w ?? T(d).w, D = d => d.d ?? T(d).d, H = d => d.h ?? T(d).h;
export const istFlaeche = d => T(d)?.garten === 'flaeche', istSockel = d => T(d)?.garten === 'sockel', istReihe = d => T(d)?.garten === 'reihe', istGarten = d => !!T(d)?.garten;
export const artVon = d => { const a = ARTEN[d.type]; return a ? (d.platte !== 'name' && Object.hasOwn(a, d.platte ?? '') ? d.platte : T(d).platte) : null; };
export const farbe = d => { const a = artVon(d); return a ? ARTEN[d.type][a][1] : d.farbe ?? T(d).farbe; };
/** Darf dieses Bauteil im Freien stehen? Auch Möbel, Auto und Wärmepumpe. */
export const darfRaus = type => { const t = DEV[type]; return !!t.aussen || (t.mount === 'floor' && (!!t.moebel || type === 'waermepumpe')); };
/** Felder aus Dateien prüfen; Unbekanntes fällt weg. */
export function felder(d) {
  const o = {}; if (T(d).farbe && !ARTEN[d.type] && /^#[0-9a-f]{6}$/i.test(d.farbe)) o.farbe = d.farbe; if (ARTEN[d.type] && typeof d.platte === 'string' && /^[a-z0-9]{1,20}$/.test(d.platte)) o.platte = d.platte;
  if (istFlaeche(d) && Array.isArray(d.form) && d.form.length > 2 && d.form.length <= 200 && d.form.every(q => Number.isFinite(q?.x) && Number.isFinite(q?.y) && Math.abs(q.x) < 1e6 && Math.abs(q.y) < 1e6)) o.form = clockwise(d.form.map(q => ({ x: q.x, y: q.y }))); return o;
}

// ---------- Formen ----------
const rect = (w, d) => [{ x: -w / 2, y: -d / 2 }, { x: w / 2, y: -d / 2 }, { x: w / 2, y: d / 2 }, { x: -w / 2, y: d / 2 }];
const turn = (d, back) => { const a = (d.rot || 0) * Math.PI / 180 * (back ? -1 : 1), c = Math.cos(a), s = Math.sin(a); return q => ({ x: q.x * c - q.y * s, y: q.x * s + q.y * c }); };
/** Ecken vor der Drehung, um den Mittelpunkt. */
export const lokal = d => (istFlaeche(d) && d.form) || rect(W(d), D(d));
/** Ecken im Plan, so wie man sie anfasst. */
export const ecken = d => { const t = turn(d); return lokal(d).map(q => { const p = t(q); return { x: d.x + p.x, y: d.y + p.y }; }); };
/** Abgerundete Form: Teiche haben keine Ecken. */
function weich(pts) { for (let n = 0; n < 3; n++) pts = pts.flatMap((a, i) => { const b = pts[(i + 1) % pts.length]; return [{ x: a.x * .75 + b.x * .25, y: a.y * .75 + b.y * .25 }, { x: a.x * .25 + b.x * .75, y: a.y * .25 + b.y * .75 }]; }); return pts; }
export const umriss = d => (d.type === 'teich' ? weich(ecken(d)) : ecken(d));
/** Neue Ecken im Plan übernehmen: Mitte, Breite und Tiefe rechnen sich daraus. Ein Rechteck braucht keine eigene Form. */
export function setEcken(d, pts) {
  const t = turn(d, true), L = clockwise(pts.map(p => t({ x: p.x - d.x, y: p.y - d.y }))), b = bbox(L), c = { x: b.x0 + b.w / 2, y: b.y0 + b.h / 2 }, m = turn(d)(c), form = L.map(q => ({ x: r1(q.x - c.x), y: r1(q.y - c.y) }));
  const eck = form.length === 4 && form.every(q => Math.abs(Math.abs(q.x) - b.w / 2) < .3 && Math.abs(Math.abs(q.y) - b.h / 2) < .3); Object.assign(d, { x: r1(d.x + m.x), y: r1(d.y + m.y), w: r1(b.w), d: r1(b.h) }); if (eck) delete d.form; else d.form = form;
}
/** Breite oder Tiefe ändern: eine freie Form wird mitgestreckt. */
export function setMass(d, k, v) { if (d.form) { const f = v / (k === 'w' ? W(d) : D(d)); d.form = d.form.map(q => (k === 'w' ? { x: r1(q.x * f), y: q.y } : { x: q.x, y: r1(q.y * f) })); } d[k] = v; }
/** Ecke i ziehen. Ein Rechteck bleibt rechtwinklig, die Ecke gegenüber bleibt stehen. */
export function zieheEcke(d, i, p) {
  const pts = ecken(d); if (d.form) { pts[i] = p; } else { const t = turn(d, true), u = turn(d), a = pts[(i + 2) % 4], q = t({ x: p.x - a.x, y: p.y - a.y }), s = lokal(d)[i], v = { x: Math.sign(s.x) * Math.max(20, q.x * Math.sign(s.x)), y: Math.sign(s.y) * Math.max(20, q.y * Math.sign(s.y)) }, m = u({ x: v.x / 2, y: v.y / 2 }); Object.assign(d, { x: r1(a.x + m.x), y: r1(a.y + m.y), w: r1(Math.abs(v.x)), d: r1(Math.abs(v.y)) }); return true; }
  if (selfIntersects(pts) || Math.abs(area(pts)) < 400) return false; setEcken(d, pts); return true;
}
/** Zwischen Ecke i und der nächsten eine neue einfügen. */
export function neueEcke(d, i, p) { const pts = ecken(d); pts.splice(i + 1, 0, p); if (selfIntersects(pts) || Math.abs(area(pts)) < 400) return false; setEcken(d, pts); return true; }
/** Die Ecke, die am wenigsten ausmacht, wegnehmen; zurück zum Rechteck geht es mit form weg. */
export const eckig = d => { delete d.form; };
/** Enden von Mauer, Zaun, Hecke und Tor. */
export const enden = d => { const t = turn(d); return [-1, 1].map(s => { const q = t({ x: s * W(d) / 2, y: 0 }); return { x: d.x + q.x, y: d.y + q.y }; }); };
export function setEnden(d, a, b) { const l = dist(a, b); if (l < 10) return; Object.assign(d, { x: r1((a.x + b.x) / 2), y: r1((a.y + b.y) / 2), w: r1(l), rot: r1((Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI + 360) % 360) }); }
/** Ein Ende ziehen: rastet waagerecht, senkrecht und am Ende anderer Reihen ein. */
export function zieheEnde(f, d, i, p, thr) {
  const E = enden(d), o = E[1 - i]; let q = { ...p }; if (Math.abs(q.x - o.x) < thr) q.x = o.x; if (Math.abs(q.y - o.y) < thr) q.y = o.y;
  const near = f.devices.filter(x => x !== d && istReihe(x)).flatMap(enden).sort((a, b) => dist(a, p) - dist(b, p))[0]; if (near && dist(near, p) < thr * 1.4) q = near; i ? setEnden(d, o, q) : setEnden(d, q, o);
}

// ---------- Höhen ----------
export const sockel = f => f.devices.find(istSockel);
/** Höhe des Geländes gegenüber dem Fußboden, negativ. */
export const gelaende = f => { const s = sockel(f); return s ? -H(s) : GELAENDE; };
export const hatGarten = f => f.devices.some(d => T(d).aussen || istGarten(d));
/** Etage, auf der der Garten liegt, sonst -1. */
export const gartenEtage = p => p.floors.findIndex(hatGarten);
const ringe = f => outerRings(f.rooms, OUTER);
/** Liegt diese Stelle außerhalb der Außenwände? */
export const draussen = (f, p) => !ringe(f).some(r => inside(p, r) || r.some((a, i) => segDist(p, a, r[(i + 1) % r.length]) < .5));
const RANG = { rasen: 0, weg: 1, terrasse_a: 2, beet: 3, teich: 4, pool: 4 };
let memo = { k: '', v: [] };
/** Alle Flächen von unten nach oben: [{ d, pts, top, teile }]. teile: was davon zu sehen ist, ohne Haus und ohne das, was darüber liegt. */
export function flaechen(f) {
  const ds = f.devices.filter(istFlaeche); if (!ds.length) return []; const g = gelaende(f), R = ringe(f), k = JSON.stringify([ds.map(d => [d.id, d.type, d.x, d.y, d.w, d.d, d.h, d.rot, d.form]), R, g]);
  if (memo.k === k) return memo.v.map((q, i) => ({ ...q, d: ds.find(d => d.id === memo.ids[i]) }));
  const l = ds.map((d, n) => ({ d, n, pts: clockwise(umriss(d)) })).sort((a, b) => RANG[a.d.type] - RANG[b.d.type] || (a.d.type === 'terrasse_a' ? H(a.d) - H(b.d) : 0) || a.n - b.n);
  l.forEach((q, i) => { const c = labelPoint(q.pts), u = RANG[q.d.type] > 2 ? l.slice(0, i).findLast(x => inside(c, x.pts)) : null; q.top = (u?.top ?? g) + H(q.d); });
  l.forEach((q, i) => { const weg = [...R, ...l.slice(i + 1).map(x => x.pts)].filter(p => beruehrt(p, q.pts)); q.teile = weg.length ? difference(q.pts, weg) : [{ outer: q.pts, holes: [] }]; });
  memo = { k, v: l, ids: l.map(q => q.d.id) }; return l;
}
const beruehrt = (a, b) => { const p = bbox(a), q = bbox(b); return p.x0 < q.x1 && p.x1 > q.x0 && p.y0 < q.y1 && p.y1 > q.y0; };
/** Sichtbare Größe einer Fläche in m². */
export const groesse = (f, d) => { const q = flaechen(f).find(q => q.d === d || q.d?.id === d.id); return q ? q.teile.reduce((s, t) => s + Math.abs(area(t.outer)) - t.holes.reduce((h, r) => h + Math.abs(area(r)), 0), 0) / 1e4 : 0; };
export const stufenZahl = d => Math.max(1, Math.round(H(d) / 16));
/** Begehbare Höhe an einer Stelle draußen. Im Haus 0. ohne: dieses Teil nicht mitzählen. */
export function bodenHoehe(f, p, ohne) {
  if (!draussen(f, p)) return 0; const top = flaechen(f).findLast(q => inside(p, q.pts)), z = top ? (top.d.type === 'pool' || top.d.type === 'teich' ? top.top - 10 : top.top) : gelaende(f); let best = z;
  for (const s of f.devices) if (s.type === 'stufen' && s !== ohne) { const q = turn(s, true)({ x: p.x - s.x, y: p.y - s.y }), n = stufenZahl(s); if (Math.abs(q.x) > W(s) / 2 || Math.abs(q.y) > D(s) / 2) continue; const k = clamp(Math.ceil((D(s) / 2 - q.y) / (D(s) / n)), 1, n); best = Math.max(best, standHoehe(f, s) + H(s) * k / n); }
  return best;
}
/** Worauf ein Teil steht. Außentreppen stehen mit dem Fuß vorn auf dem Boden. */
export function standHoehe(f, d) { if (d.edge != null || d.room) return 0; if (d.type !== 'stufen') return bodenHoehe(f, d, d); const q = turn(d)({ x: 0, y: D(d) / 2 + 8 }), p = { x: d.x + q.x, y: d.y + q.y }; if (!draussen(f, p)) return gelaende(f); const top = flaechen(f).findLast(x => inside(p, x.pts)); return top?.top ?? gelaende(f); }
/** Strecken, durch die man beim Begehen nicht läuft. */
export function hindernisse(f) {
  const out = [], rund = pts => pts.forEach((a, i) => out.push([a, pts[(i + 1) % pts.length]]));
  for (const d of f.devices) { const t = T(d); if (!t.garten) continue; if (t.stamm) { const k = d.type === 'strauch' ? W(d) * .3 : t.stamm; rund(rect(2 * k, 2 * k).map(q => ({ x: q.x + d.x, y: q.y + d.y }))); } else if (d.type === 'trampolin' || d.type === 'feuerschale' || d.type === 'kuebel') rund(Array.from({ length: 10 }, (_, i) => ({ x: d.x + Math.cos(i * Math.PI / 5) * W(d) / 2, y: d.y + Math.sin(i * Math.PI / 5) * D(d) / 2 }))); else if (t.fest) rund(umriss(d)); }
  return out;
}
/** Löcher in der Bodenscheibe: Pool und Teich liegen tiefer als das Gelände. */
export const loecher = f => flaechen(f).filter(q => q.d.type === 'pool' || q.d.type === 'teich').map(q => q.pts);
/** Höhe einer Leitung im Erdreich, wenn das Stück zwischen zwei Punkten draußen liegt, sonst null. */
export const imErdreich = (f, l, p) => (hatGarten(f) && draussen(f, p) ? gelaende(f) - TIEF[LINES[l.type].cat] : null);
/** Eckpunkte von allem, was draußen liegt. nah: höchstens so weit vom Haus weg. */
export function umfeld(f, nah = Infinity) {
  const pts = f.devices.filter(d => d.edge == null && !d.room && !istSockel(d) && (istGarten(d) || draussen(f, d))).flatMap(d => (istGarten(d) ? ecken(d) : [{ x: d.x, y: d.y }])); if (!Number.isFinite(nah) || !f.rooms.length) return pts;
  const b = bbox(f.rooms.flatMap(r => r.pts)); return pts.map(p => ({ x: clamp(p.x, b.x0 - nah, b.x1 + nah), y: clamp(p.y, b.y0 - nah, b.y1 + nah) }));
}
/** Räume und Garten zusammen, zum Einpassen der Ansicht. */
export const alles = (f, mit = true) => [...f.rooms.flatMap(r => r.pts), ...(mit ? umfeld(f) : [])];

// ---------- Setzen und Einrasten ----------
const kanten = pts => { const q = clockwise(pts); return q.map((_, i) => edge(q, i)); };
/** Bündig an Hauswände und Kanten anderer Flächen rücken, in zwei Richtungen. Haus: von außen anlegen. Flächen: daneben oder auf gleiche Flucht. */
export function einrasten(f, d, thr) {
  if (!istFlaeche(d) && !T(d).eckig && !istReihe(d)) return; const haus = ringe(f).flatMap(kanten), rest = f.devices.filter(x => x !== d && istFlaeche(x)).flatMap(x => kanten(ecken(x))); let erste = null;
  for (let n = 0; n < 2; n++) { let best = null;
    for (const e of kanten(ecken(d))) for (const [L, h] of [[haus, 1], [rest, 0]]) for (const g of L) { const c = e.n.x * g.n.x + e.n.y * g.n.y; if (Math.abs(c) < .9995 || (h && c > 0) || (erste && Math.abs(erste.x * g.n.x + erste.y * g.n.y) > .1)) continue;
      const u = project(e.a, g), v = project(e.b, g), lo = Math.min(u.off, v.off), hi = Math.max(u.off, v.off); if (hi < -thr || lo > g.len + thr) continue; const dn = u.dn; if (Math.abs(dn) <= thr && (!best || Math.abs(dn) < Math.abs(best.dn) - (h ? -.01 : .01))) best = { dn, n: g.n }; }
    if (!best) break; d.x = r1(d.x - best.n.x * best.dn); d.y = r1(d.y - best.n.y * best.dn); erste = best.n; }
}
/** Punkt auf eine nahe Hauswand oder die Kante einer anderen Fläche ziehen, sonst null. In einer Ecke auf beide Kanten. */
export function amRand(f, d, p, thr) {
  const L = [...ringe(f).flatMap(kanten), ...f.devices.filter(x => x !== d && istFlaeche(x)).flatMap(x => kanten(ecken(x)))].map(e => ({ e, q: project(p, e) })).filter(({ e, q }) => Math.abs(q.dn) < thr && q.off > -thr && q.off < e.len + thr).sort((a, b) => Math.abs(a.q.dn) - Math.abs(b.q.dn)); if (!L.length) return null;
  let q = onEdge(L[0].e, L[0].q.off); const g = L.find(x => Math.abs(x.e.n.x * L[0].e.n.x + x.e.n.y * L[0].e.n.y) < .1); if (g) { const u = project(q, g.e); q = { x: q.x - g.e.n.x * u.dn, y: q.y - g.e.n.y * u.dn }; } return { x: r1(q.x), y: r1(q.y) };
}
/** Außentreppe an die nächste Kante setzen, an der es hinaufgeht: Hauswand, Terrasse oder Podest. Höhe und Tiefe ergeben sich daraus. */
export function treppeAnlegen(f, d, reach = 120) {
  const g = gelaende(f), L = [...ringe(f).flatMap(r => kanten(r).map(e => ({ e, z: 0 }))), ...flaechen(f).filter(q => q.d.type === 'terrasse_a').flatMap(q => kanten(q.pts).map(e => ({ e, z: q.top })))]; let best = null;
  for (const q of L) { const p = project(d, q.e), off = clamp(p.off, 0, q.e.len), dd = dist(d, onEdge(q.e, off)), vor = bodenHoehe(f, onEdge(q.e, off, -20), d); if (dd > reach || q.z - vor < 5 || !draussen(f, onEdge(q.e, off, -20))) continue; if (!best || dd < best.dd) best = { ...q, off, dd, vor }; }
  if (!best) return false; const h = Math.round(best.z - best.vor), n = Math.max(1, Math.round(h / 16)), w = W(d), off = w >= best.e.len ? best.e.len / 2 : clamp(best.off, w / 2, best.e.len - w / 2), t = n * 30, p = onEdge(best.e, off, -t / 2);
  Object.assign(d, { h, d: t, x: r1(p.x), y: r1(p.y), rot: Math.round((Math.atan2(-best.e.d.y, -best.e.d.x) * 180 / Math.PI + 360) % 360) }); void g; return true;
}
const neu = (type, x, y, more = {}) => ({ id: uid(), type, z: 0, circuit: '', note: '', room: null, x: r1(x), y: r1(y), rot: 0, ...more });
/** Gartenteil anlegen. Der Sockel läuft ums Haus, es gibt ihn nur einmal. */
export function setzen(f, type, p) {
  const t = DEV[type]; if (type === 'sockel') { const da = sockel(f); if (da) return da; const b = bbox(f.rooms.flatMap(r => r.pts)); p = { x: b.x0 - OUTER, y: b.y0 - OUTER }; }
  const d = neu(type, p.x, p.y); f.devices.push(d); if (type === 'stufen') treppeAnlegen(f, d, 200); else if (t.garten) einrasten(f, d, 40); return d;
}
/** Ein ganzer Garten in einem Schritt: Rasen ums Haus, Sockel und eine Terrasse vor jeder Terrassen- und Balkontür nach draußen. */
export function anlegen(f, rand = 500) {
  const b = bbox(ringe(f).flat()), out = []; out.push(neu('rasen', b.x0 + b.w / 2, b.y0 + b.h / 2, { w: r1(b.w + 2 * rand), d: r1(b.h + 2 * rand) })); if (!sockel(f)) out.push(neu('sockel', b.x0, b.y0));
  const belegt = f.devices.filter(d => d.type === 'terrasse_a').map(umriss);
  for (const o of f.openings) { if (!['terrasse', 'balkon'].includes(o.type) || o.bau === 'weg') continue; const r = f.rooms.find(r => r.id === o.room); if (!r) continue; const e = edge(r.pts, o.edge % r.pts.length), c = onEdge(e, o.off), g = ringe(f).flatMap(kanten).map(k => ({ k, q: project(c, k) })).filter(({ k, q }) => k.n.x * e.n.x + k.n.y * e.n.y > .99 && q.dn > 0 && q.dn < OUTER * 3 && q.off > 0 && q.off < k.len).sort((x, y) => x.q.dn - y.q.dn)[0];
    if (!g || belegt.some(p => inside(onEdge(g.k, g.q.off, -60), p))) continue; const w = Math.max(300, Math.min(500, o.w + 200)), p = onEdge(g.k, clamp(g.q.off, Math.min(w / 2, g.k.len / 2), Math.max(g.k.len - w / 2, g.k.len / 2)), -160), d = neu('terrasse_a', p.x, p.y, { w, d: 320, rot: Math.round((Math.atan2(g.k.d.y, g.k.d.x) * 180 / Math.PI + 360) % 360) }); belegt.push(umriss(d)); out.push(d); }
  f.devices.push(...out); return out;
}

// ---------- Plan ----------
const P = pts => pts.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join('') + 'Z';
const hell = (c, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) * (1 - k) + 255 * k).toString(16).padStart(2, '0')).join('');
export const planFarbe = d => hell(farbe(d), ['laubbaum', 'strauch', 'nadelbaum', 'hecke', 'staude', 'gras'].includes(d.type) ? .35 : .5);
// Muster in cm: [Breite, Höhe, Zeichnung]
const MUSTER = {
  rasen: [90, 90, 'M12 20l3-9l3 9M58 40l3-9l3 9M30 74l3-9l3 9M76 82l3-9l3 9'], holz: [400, 14, 'M0 0H400'], wpc: [400, 14, 'M0 0H400'], platten: [60, 60, 'M0 0H60M0 0V60'], stein: [120, 90, 'M0 0H120M0 45H120M50 0V45M90 45V90M20 45V90'], klinker: [25, 14, 'M0 0H25M0 7H25M0 0V7M12.5 7V14'], pflaster: [40, 20, 'M0 0H40M0 10H40M0 0V10M20 0V10M10 10V20M30 10V20'],
  kies: [40, 40, 'M6 8h3M24 5h3M15 20h3M33 24h3M5 32h3M24 35h3'], mulch: [40, 40, 'M5 6l7 3M26 4l-5 6M14 20l7-2M34 24l-3 6M6 33l6 2M25 34l6-3'], beet: [60, 60, 'M15 15m-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0M45 42m-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0'], wasser: [90, 40, 'M5 12q8-6 16 0t16 0M50 30q8-6 16 0t16 0']
};
const musterVon = d => (d.type === 'rasen' ? 'rasen' : d.type === 'beet' ? (artVon(d) === 'leer' ? 'mulch' : 'beet') : d.type === 'teich' || d.type === 'pool' ? 'wasser' : artVon(d));
/** Flächen und Sockel. Sie liegen im Plan unter dem Haus. */
export function flaechenSvg(f, { sel = null, s = 1, glow = null, mm = 0, farben } = {}) {
  const l = flaechen(f), o = [], px = 1 / s, used = new Set(l.map(q => `${musterVon(q.d)}|${farbe(q.d)}`)), fs = Math.max(2.4 * mm, clamp(13 / s, 9, 34)); if (!l.length && !sockel(f)) return '';
  const id = k => 'gm' + k.replace(/[|#]/g, '-'); o.push('<defs>' + [...used].map(k => { const [m, c] = k.split('|'), [w, h, p] = MUSTER[m]; return `<pattern id="${id(k)}" patternUnits="userSpaceOnUse" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${hell(c, .5)}"/><path d="${p}" fill="none" stroke="${c}" stroke-width="${m === 'rasen' || m === 'wasser' ? 1.6 : 1.2}"/></pattern>`; }).join('') + '</defs>');
  for (const { d, pts } of l) { const on = sel === d.id, w = d.type === 'terrasse_a' ? 2 : 1.2, bau = farben && farben(d); o.push(`<path class="w" d="${P(pts)}" fill="url(#${id(`${musterVon(d)}|${farbe(d)}`)})" stroke="${on ? '#E2661F' : bau || '#5F7A55'}" stroke-width="${on ? 3 : w}"${bau && d.bau === 'weg' ? ' stroke-dasharray="6 5"' : ''}${glow ? ' opacity=".4"' : ''}/>`);
    if (d.type === 'pool') { const q = offsetPoly(pts, -25); if (!selfIntersects(q) && area(q) > 0) o.push(`<path class="w" d="${P(q)}" fill="none" stroke="#4E9DB5" stroke-width="1"/>`); } }
  const k = sockel(f); if (k) for (const r of ringe(f)) o.push(`<path class="w" d="${P(offsetPoly(r, Math.max(3, D(k))))}" fill="${hell(farbe(k), .25)}" stroke="${sel === k.id ? '#E2661F' : '#6E716D'}" stroke-width="${sel === k.id ? 4 : 1}"/>`);
  if (!glow) for (const { d, teile, top } of l) { const t = teile.map(q => ({ q, A: Math.abs(area(q.outer)) })).sort((a, b) => b.A - a.A)[0]; if (!t) continue; const c = labelAt(f, t.q, d), b = bbox(t.q.outer), name = esc(d.note || T(d).name), info = `${fmt(groesse(f, d), 1)} m²${d.type === 'terrasse_a' ? `, +${fmt(top - gelaende(f))} cm` : ''}`; if (!c || Math.min(b.w, b.h) < fs * 2.2 || Math.max(b.w, b.h) < name.length * fs * .5) continue;
    o.push(`<g fill="#3B5232" stroke-width="${fs * .25}" paint-order="stroke" style="stroke:#fff"><text style="stroke:inherit" x="${c.x}" y="${c.y - fs * .5}" font-size="${fs}" font-weight="600">${name}</text><text style="stroke:inherit" x="${c.x}" y="${c.y + fs * .55}" font-size="${fs * .8}">${info}</text></g>`); }
  return o.join('');
}
/** Platz für die Beschriftung: in der sichtbaren Fläche, möglichst frei von Pflanzen und Möbeln. */
function labelAt(f, q, d) {
  const b = bbox(q.outer), ds = f.devices.filter(x => x !== d && x.edge == null && !x.room && !istFlaeche(x) && !istSockel(x)); let best = null, bs = -Infinity; const R = [q.outer, ...q.holes];
  for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) { const p = { x: b.x0 + b.w * i / 16, y: b.y0 + b.h * j / 16 }; if (!inside(p, q.outer) || q.holes.some(h => inside(p, h))) continue; const e = Math.min(...R.flatMap(r => r.map((a, n) => segDist(p, a, r[(n + 1) % r.length])))), v = Math.min(e, 120, ...ds.map(x => dist(p, x) - Math.max(W(x), D(x)) / 2)) - Math.hypot(i - 8, j - 8) * .5; if (v > bs) { bs = v; best = p; } } return best;
}
/** Griffe zum Anfassen: { ecken, mitten } bei Flächen, { enden } bei Mauer, Zaun und Hecke. */
export function griffe(d) { if (istReihe(d)) return { enden: enden(d) }; if (!istFlaeche(d)) return null; const e = ecken(d); return { ecken: e, mitten: e.map((a, i) => { const b = e[(i + 1) % e.length]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, len: dist(a, b) }; }) }; }
export function griffeSvg(d, s) {
  const px = 1 / s, g = griffe(d); if (!g) return ''; const punkt = (p, r, more) => `<circle cx="${p.x}" cy="${p.y}" r="${r * px}" ${more}/>`, rand = `fill="#fff" stroke="#E2661F" stroke-width="${3 * px}"`, mass = (p, v, dx = 0, dy = 0) => `<g transform="translate(${p.x + dx} ${p.y + dy})"><rect x="${-23 * px}" y="${-12 * px}" width="${46 * px}" height="${24 * px}" rx="${12 * px}" fill="#E2661F"/><text font-size="${14 * px}" font-weight="600" fill="#fff">${m2(v)}</text></g>`;
  if (g.enden) { const [a, b] = g.enden, l = dist(a, b) || 1, n = { x: -(b.y - a.y) / l, y: (b.x - a.x) / l }, k = (D(d) / 2 + 20 * px); return g.enden.map(p => punkt(p, 9, rand)).join('') + mass({ x: d.x, y: d.y }, W(d), n.x * k, n.y * k); }
  return g.mitten.map((p, i) => { const a = g.ecken[i], b = g.ecken[(i + 1) % g.ecken.length], l = p.len || 1, n = { x: (b.y - a.y) / l, y: -(b.x - a.x) / l }, k = 22 * px; return (l * s > 70 ? punkt(p, 6.5, `fill="#FDE9DC" stroke="#E2661F" stroke-width="${2 * px}"`) : '') + (l * s > 46 ? mass(p, p.len, n.x * k, n.y * k) : ''); }).join('') + g.ecken.map(p => punkt(p, 9, rand)).join('');
}
/** Was liegt unter dem Finger? Erst der Sockel, dann die oberste Fläche. */
export function treffer(f, p, tol) { const k = sockel(f); if (k && ringe(f).some(r => r.some((a, i) => segDist(p, a, r[(i + 1) % r.length]) < Math.max(tol * .6, D(k))))) return k; return flaechen(f).findLast(q => inside(p, q.pts))?.d ?? null; }
