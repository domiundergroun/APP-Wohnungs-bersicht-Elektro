// Möbel und Küche: Schränke aus einzelnen Elementen, Farben, Zeichnung für Plan und Wandansicht, Einrasten an Wänden und Nachbarn. Ohne Oberfläche.
// Ein Bauteil mit „satz“ im Katalog trägt teile: [{ k: Art, w: Breite }] von links nach rechts (von vorn gesehen), dazu farbe, platte und griff. Fehlt etwas, gilt die Vorgabe aus catalog.js.
// teile wird nie verändert, sondern immer ersetzt: Kopien eines Bauteils teilen sich die Liste.
import { DEV } from './catalog.js';
import { edge, onEdge, project, clamp, r1 } from './geom.js'; import * as Ga from './garten.js';

export const TEILE = {
  unter: { tuer: 'Tür', tuer2: 'Doppeltür', schub: 'Schubladen', auszug: 'Große Auszüge', offen: 'Offenes Regal', spuele: 'Spüle', herd: 'Herd mit Backofen', kochfeld: 'Kochfeld über Schubladen', spuelm: 'Geschirrspüler', ecke: 'Eckschrank' },
  haenge: { tuer: 'Tür', tuer2: 'Doppeltür', klappe: 'Klappen', glas: 'Glastür', spiegel: 'Spiegeltür', offen: 'Offenes Regal', haube: 'Dunstabzug', leer: 'Lücke' },
  hoch: { tuer: 'Tür', tuer2: 'Doppeltür', schub: 'Schubladen und Tür', ofen: 'Backofen', ofen2: 'Backofen und Mikrowelle', kuehl: 'Einbaukühlschrank', offen: 'Offenes Regal' },
  schrank: { tuer: 'Tür', tuer2: 'Doppeltür', schiebe: 'Schiebetür', spiegel: 'Spiegeltür', glas: 'Glastür', schub: 'Schubladen', klappe: 'Klappen', offen: 'Offenes Fach' }
};
export const FARBEN = { '#F4F4F1': 'Weiß', '#E9E1D1': 'Creme', '#C9CDCD': 'Hellgrau', '#8A9AA0': 'Graublau', '#3C4347': 'Anthrazit', '#1F2326': 'Schwarz', '#9DAE97': 'Salbei', '#3A6A74': 'Petrol', '#2E4059': 'Nachtblau', '#B9794E': 'Cognac', '#C79F6B': 'Eiche', '#7B5236': 'Nussbaum' };
export const PLATTEN = { eiche: ['Eiche', '#B98B5A'], nuss: ['Nussbaum', '#6E4A31'], weiss: ['Weiß', '#F1F1EE'], beton: ['Beton', '#9C9E9B'], granit: ['Granit dunkel', '#34383A'] };
export const GRIFFE = { stange: 'Stangengriff', knopf: 'Knopf', ohne: 'Ohne Griff' };
/** Übliche Breiten von Küchen- und Schrankelementen in cm. */
export const BREITEN = [30, 40, 45, 50, 60, 80, 90, 100, 120];
export const MIN = 15, MAX_TEILE = 24;
const FEST = ['spuelm', 'herd', 'kuehl', 'ofen', 'ofen2']; // Geräte behalten beim Ändern der Gesamtbreite ihr Maß

const W = d => d.w ?? DEV[d.type].w, H = d => d.h ?? DEV[d.type].h, D = d => d.d ?? DEV[d.type].d;
export const istSatz = d => !!DEV[d.type]?.satz;
export const farbeVon = d => d.farbe ?? DEV[d.type].farbe, griffVon = d => d.griff ?? DEV[d.type].griff, platteVon = d => (PLATTEN[d.platte] ?? PLATTEN[DEV[d.type].platte])?.[1];
/** Elemente mit ihrer Lage von links, auf die Gesamtbreite gerechnet: [{ k, w, x }]. */
export function elemente(d) {
  const l = d.teile?.length ? d.teile : DEV[d.type].teile.map(([k, w]) => ({ k, w })), f = W(d) / l.reduce((s, t) => s + t.w, 0); let x = 0;
  return l.map(t => { const w = t.w * f, q = { k: t.k, w, x }; x += w; return q; });
}
const pack = l => { const teile = l.map(({ k, w }) => ({ k, w: r1(w) })); return { teile, w: r1(teile.reduce((s, t) => s + t.w, 0)) }; };
export const setTeil = (d, i, patch) => pack(elemente(d).map((t, n) => (n === i ? { ...t, ...patch } : t)));
export const addTeil = (d, i, t) => { const l = elemente(d); l.splice(i, 0, t); return pack(l); };
export const delTeil = (d, i) => pack(elemente(d).filter((_, n) => n !== i));
export function moveTeil(d, i, to) { const l = elemente(d), [t] = l.splice(i, 1); l.splice(to, 0, t); return pack(l); }
/** Gesamtbreite ändern: Schränke gleichen aus, Geräte behalten ihr Maß, solange das geht. */
export function setBreite(d, w) {
  const l = elemente(d), flex = t => !FEST.includes(t.k), sum = a => a.reduce((s, t) => s + t.w, 0), a = sum(l.filter(flex)), fest = sum(l) - a, k = a ? (w - fest) / a : 0;
  const ok = a && l.every(t => !flex(t) || t.w * k >= MIN), q = pack(l.map(t => ({ ...t, w: ok ? (flex(t) ? t.w * k : t.w) : t.w * w / (a + fest) }))); return { ...q, w };
}
/** Felder aus Dateien prüfen; Unbekanntes fällt weg. */
export function saubereFelder(d) {
  const t = DEV[d.type], o = {}; if (t?.garten) return Ga.felder(d); if (!t?.moebel) return o; if (t.farbe && /^#[0-9a-f]{6}$/i.test(d.farbe)) o.farbe = d.farbe;
  if (!t.satz) return o; for (const k of ['platte', 'griff']) if (typeof d[k] === 'string' && /^[a-z0-9]{1,20}$/.test(d[k])) o[k] = d[k];
  if (Array.isArray(d.teile)) { const l = d.teile.slice(0, MAX_TEILE).filter(q => typeof q?.k === 'string' && /^[a-z0-9]{1,12}$/.test(q.k) && Number.isFinite(q.w) && q.w >= 5 && q.w <= 400).map(q => ({ k: q.k, w: q.w })); if (l.length) o.teile = l; } return o;
}

/** Aufbau der Vorderseite: Sockel, Platte und die einzelnen Fronten in cm, x von links, y von unten. art: front, glas, spiegel, offen, ofen, haube. griff: Seite, an der der Griff sitzt (o, l, r), boden: Fachböden. */
export function fronten(d) {
  const art = DEV[d.type].satz, h = H(d), sockel = art === 'unter' || art === 'hoch' ? 10 : art === 'schrank' ? Math.min(6, h * .08) : 0, platte = art === 'unter' ? 4 : art === 'schrank' ? 2 : 0, y0 = sockel, hh = Math.max(5, h - sockel - platte), out = [];
  elemente(d).forEach((t, i) => {
    const put = (x, y, w, h, a, griff) => out.push({ i, x: t.x + x * t.w, y: y0 + y * hh, w: w * t.w, h: h * hh, art: a, griff, ...(a === 'offen' ? { boden: Math.max(1, Math.round(h * hh / 36)) - 1 } : {}) });
    const col = (l, x = 0, w = 1) => { let y = 1; for (const [h, a = 'front', g = 'o'] of l) { y -= h; put(x, Math.max(0, y), w, h, a, g); } }, tueren = (n, y = 0, h = 1, a = 'front') => { for (let q = 0; q < n; q++) put(q / n, y, 1 / n, h, a, n > 1 ? (q % 2 ? 'l' : 'r') : 'r'); };
    const laden = n => Array.from({ length: n }, () => [1 / n]);
    switch (t.k) {
      case 'tuer2': return art === 'hoch' ? (tueren(2, 0, .62), tueren(2, .62, .38)) : tueren(2);
      case 'schub': return art === 'hoch' ? col([[.6, 'front', 'r'], [.2], [.2]]) : art === 'unter' ? col([[.2], [.4], [.4]]) : col(laden(clamp(Math.round(hh / 24), 1, 8)));
      case 'auszug': return col([[.5], [.5]]); case 'kochfeld': return col([[.2], [.4], [.4]]); case 'klappe': return col(laden(hh > 55 ? clamp(Math.round(hh / 38), 2, 5) : 1));
      case 'spuele': return tueren(t.w >= 75 ? 2 : 1); case 'herd': return col([[.18, 'blende', ''], [.66, 'ofen', 'o'], [.16, 'front', '']]); case 'spuelm': return col([[1]]);
      case 'ofen': return col([[.3, 'front', 'r'], [60 / hh, 'ofen', 'o'], [Math.max(.05, .7 - 60 / hh)]]); case 'ofen2': return col([[.18, 'front', 'r'], [38 / hh, 'ofen', 'o'], [60 / hh, 'ofen', 'o'], [Math.max(.05, .82 - 98 / hh)]]);
      case 'kuehl': return col([[.64, 'front', 'r'], [.36, 'front', 'r']]); case 'glas': case 'spiegel': return put(0, 0, 1, 1, t.k, 'r'); case 'schiebe': return put(0, 0, 1, 1, 'front', 'm');
      case 'offen': return put(0, 0, 1, 1, 'offen', ''); case 'haube': return put(0, 0, 1, 1, 'haube', ''); case 'leer': return; case 'ecke': return put(.5, 0, .5, 1, 'front', 'l'), put(0, 0, .5, 1, 'front', '');
      default: return art === 'hoch' ? (put(0, 0, 1, .62, 'front', 'r'), put(0, .62, 1, .38, 'front', 'r')) : put(0, 0, 1, 1, 'front', 'r');
    }
  });
  return { sockel, platte, teile: out };
}
/** Vorderansicht als SVG-Formen. x0, y0: linke obere Ecke, c: Strichfarbe, nur: nur dieses Element. */
export function frontSvg(d, x0, y0, c, nur) {
  const F = fronten(d), h = H(d), o = [], R = (x, y, w, hh, more = '') => o.push(`<rect x="${(x0 + x).toFixed(1)}" y="${(y0 + h - y - hh).toFixed(1)}" width="${w.toFixed(1)}" height="${hh.toFixed(1)}" ${more}/>`), P = s => o.push(`<path d="${s}"/>`);
  for (const q of F.teile) {
    if (nur != null && q.i !== nur) continue; const mx = q.x + q.w / 2, top = q.y + q.h, Y = y => (y0 + h - y).toFixed(1), X = x => (x0 + x).toFixed(1);
    R(q.x + .4, q.y + .4, q.w - .8, q.h - .8, q.art === 'ofen' ? `fill="${c}" fill-opacity=".3"` : q.art === 'glas' || q.art === 'spiegel' ? 'fill="#CFE6EE" fill-opacity=".7"' : '');
    for (let n = 1; n <= (q.boden ?? 0); n++) P(`M${X(q.x + .4)} ${Y(q.y + q.h * n / (q.boden + 1))}h${(q.w - .8).toFixed(1)}`);
    if (q.art === 'haube') P(`M${X(q.x)} ${Y(q.y + q.h * .3)}H${X(q.x + q.w)}M${X(mx - q.w * .2)} ${Y(top)}V${Y(q.y + q.h * .3)}M${X(mx + q.w * .2)} ${Y(top)}V${Y(q.y + q.h * .3)}`);
    if (q.art === 'blende') for (const k of [-.3, -.1, .1, .3]) o.push(`<circle cx="${X(mx + k * q.w)}" cy="${Y(q.y + q.h / 2)}" r="1.6"/>`);
    if (q.griff && griffVon(d) !== 'ohne' && q.art !== 'offen') { const l = Math.min(14, q.w * .4, q.h * .4); q.griff === 'o' ? P(`M${X(mx - l / 2)} ${Y(top - 4)}h${l.toFixed(1)}`) : q.griff === 'm' ? P(`M${X(mx - l / 2)} ${Y(q.y + q.h / 2)}h${l.toFixed(1)}`) : P(`M${X(q.griff === 'r' ? q.x + q.w - 4 : q.x + 4)} ${Y(clamp(griffHoehe(d, q), q.y + l / 2 + 2, top - l / 2 - 2) + l / 2)}v${l.toFixed(1)}`); }
  }
  return o.join('');
}
/** Türgriffe: unten an Hängeschränken, oben an Unterschränken, sonst in Greifhöhe. Höhe über der Unterkante des Möbels. */
export const griffHoehe = (d, q) => { const art = DEV[d.type].satz; return art === 'haenge' ? q.y + 10 : art === 'unter' ? q.y + q.h - 12 : q.y > 90 ? q.y + 14 : Math.min(q.y + q.h - 12, 105); };

// ---------- Plan ----------
const mix = (c, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) * (1 - k) + 255 * k).toString(16).padStart(2, '0')).join('');
/** Füllfarbe im Plan: helle Tönung, damit Symbole und Schrift lesbar bleiben. */
export const planFarbe = d => DEV[d.type].garten ? Ga.planFarbe(d) : mix(farbeVon(d) ?? '#FFFFFF', .62);
/** Symbol im Plan. Bei zusammengestellten Schränken aus den Elementen, sonst aus dem Katalog. */
export function planSym(d) {
  const t = DEV[d.type]; if (!t.satz) return t.sym; const w = W(d), dd = D(d), sx = 100 / w, sy = 100 / dd, o = [`<rect x="-50" y="-50" width="100" height="100" ${t.over ? 'stroke-dasharray="5 3"' : 'class="m"'}/>`];
  const el = (x, y, r) => `<ellipse cx="${(x * sx - 50).toFixed(1)}" cy="${(y * sy - 50).toFixed(1)}" rx="${(r * sx).toFixed(1)}" ry="${(r * sy).toFixed(1)}"/>`, rc = (x, y, a, b) => `<rect x="${(x * sx - 50).toFixed(1)}" y="${(y * sy - 50).toFixed(1)}" width="${(a * sx).toFixed(1)}" height="${(b * sy).toFixed(1)}"/>`;
  const txt = (x, s) => `<text x="${(x * sx - 50).toFixed(1)}" y="0" font-size="26">${s}</text>`;
  for (const q of elemente(d)) {
    const m = q.x + q.w / 2; if (q.x > .1) o.push(`<path d="M${(q.x * sx - 50).toFixed(1)} -50V50"/>`);
    if (q.k === 'spuele') { const a = Math.min(q.w - 12, 50), b = Math.min(40, dd - 16); o.push(rc(m - a / 2, dd / 2 - b / 2 + 3, a, b), el(m, dd / 2 + 3, 2.5)); }
    else if (q.k === 'herd' || q.k === 'kochfeld') { const a = q.w * .23, r = Math.min(q.w * .15, 10); for (const [x, y, k] of [[-a, .3, 1], [a, .3, .75], [-a, .72, .75], [a, .72, 1]]) o.push(el(m + x, dd * y, r * k)); }
    else if (q.k === 'spuelm') o.push(txt(m, 'GS')); else if (q.k === 'ofen' || q.k === 'ofen2') o.push(txt(m, 'BO')); else if (q.k === 'kuehl') o.push(txt(m, 'KS'));
    else if (q.k === 'haube') o.push(el(m, dd / 2, Math.min(9, q.w * .2)));
  }
  if (!t.over) o.push(`<path d="M-50 ${(50 - 3 * sy).toFixed(1)}H50"/>`); return o.join('');
}

// ---------- Einrasten ----------
const SNAP = new Set(['herd', 'spuele', 'spuelm', 'kuehl', 'waschm', 'trockner']), wandMoebel = t => t.mount === 'wall' && (t.moebel || SNAP.has(t.id));
/** Setzt sich dieses Bauteil bündig neben andere Möbel? */
export const rastetAn = type => wandMoebel(DEV[type]);
/** Türen und Fenster auf der Höhe dieses Möbels. */
const verdeckt = (d, holes) => { const z0 = d.z ?? DEV[d.type].z, z1 = z0 + H(d); return holes.filter(h => h.o.type !== 'wand' && h.z0 < z1 - 5 && h.z1 > z0 + 5).map(h => ({ a: h.x0, b: h.x1, h })); };
/** Öffnung, vor der das Möbel steht, oder undefined. */
export const davor = (d, off, holes) => verdeckt(d, holes).find(q => off + W(d) / 2 > q.a + .6 && off - W(d) / 2 < q.b - .6)?.h;
/** Platz an der Wand: bündig an Nachbarn und Ecken, nie in ein anderes Möbel auf gleicher Höhe hinein, solange daneben Platz ist. d: { type, z, w?, h? }. holes: Türen und Fenster dieser Wand aus wallHoles, vor die nichts gestellt werden soll. */
export function rasten(f, room, i, off, d, thr, self, holes = []) {
  const e = edge(room.pts, i), w = W(d), z0 = d.z ?? DEV[d.type].z, z1 = z0 + H(d), lim = o => (w >= e.len ? e.len / 2 : clamp(o, w / 2, e.len - w / 2)); off = lim(off);
  const near = f.devices.filter(q => q !== self && q.bau !== 'weg' && q.room === room.id && q.edge === i && wandMoebel(DEV[q.type])).map(q => ({ a: q.off - W(q) / 2, b: q.off + W(q) / 2, same: q.z < z1 - 1 && q.z + H(q) > z0 + 1 })), zu = verdeckt(d, holes), block = [...near.filter(q => q.same), ...zu], free = o => !block.some(q => o + w / 2 > q.a + .6 && o - w / 2 < q.b - .6);
  const spots = [w / 2, e.len - w / 2, ...zu.flatMap(q => [q.a - w / 2, q.b + w / 2]), ...near.flatMap(q => (q.same ? [q.a - w / 2, q.b + w / 2] : [q.a + w / 2, q.b - w / 2, q.a - w / 2, q.b + w / 2]))].filter(o => o >= w / 2 - .1 && o <= e.len - w / 2 + .1 && free(o)).sort((a, b) => Math.abs(a - off) - Math.abs(b - off));
  return r1(spots.length && (Math.abs(spots[0] - off) <= thr || !free(off)) ? spots[0] : off);
}
/** Frei stehendes Möbel an nahe Wände schieben, auch in die Ecke. thr: Fangweite; was in der Wand steckt, kommt heraus. */
export function anWand(room, d, thr) {
  if (!room) return; const a = (d.rot || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), w = W(d) / 2, dd = D(d) / 2;
  room.pts.forEach((_, i) => {
    const e = edge(room.pts, i), ext = Math.abs(c * e.n.x + s * e.n.y) * w + Math.abs(-s * e.n.x + c * e.n.y) * dd, along = Math.abs(c * e.d.x + s * e.d.y) * w + Math.abs(-s * e.d.x + c * e.d.y) * dd, q = project(d, e);
    if (q.dn < 0 || q.off < -along * .5 || q.off > e.len + along * .5 || q.dn - ext > thr) return; d.x = r1(d.x + e.n.x * (ext - q.dn)); d.y = r1(d.y + e.n.y * (ext - q.dn));
  });
}
/** Beim Setzen: mit dem Rücken zur nächsten Wand drehen, wenn sie nah genug ist. */
export function anlehnen(room, d, reach = 130) {
  if (!room) return; let best = null; room.pts.forEach((_, i) => { const e = edge(room.pts, i), q = project(d, e); if (q.dn >= 0 && q.off >= 0 && q.off <= e.len && q.dn < reach && (!best || q.dn < best.dn)) best = { e, dn: q.dn, off: q.off }; });
  if (best) { const p = onEdge(best.e, best.off, D(d) / 2); Object.assign(d, { rot: (Math.round(Math.atan2(best.e.d.y, best.e.d.x) * 180 / Math.PI) + 360) % 360, x: r1(p.x), y: r1(p.y) }); } anWand(room, d, 30);
}
/** Nächste Steckdose an derselben Wand, in die ein Steckdosen-Accesspoint passt. */
export const steckplatz = (f, room, i, off, reach = 60) => f.devices.filter(q => q.room === room.id && q.edge === i && /^steckdose/.test(q.type) && q.bau !== 'weg' && Math.abs(q.off - off) <= reach).sort((a, b) => Math.abs(a.off - off) - Math.abs(b.off - off))[0];
/** Hängt an diesem Accesspoint schon ein Netzwerkkabel? */
export const hatNetz = (f, d) => f.lines.some(l => l.bau !== 'weg' && l.type === 'cat7' && l.pts.some(p => p.dev === d.id));
