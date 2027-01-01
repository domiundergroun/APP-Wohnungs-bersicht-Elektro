// Maße im Plan: Maßlinien für das ausgewählte Teil und die Ebene „Maße der Bauteile“. Reine Zeichnung, Längen in cm bis zur Mitte der äußeren Dose, bei Geräten und Öffnungen bis zur Kante.
import { edge, onEdge, project, inside } from './geom.js';
import { DEV } from './catalog.js';
import { byId, measure, wallHoles, OUTER } from './model.js';
import { esc, fmt } from './util.js';

const INK = '#1E2F38', OR = '#B84A10';
export const cm = v => { const r = Math.round(v * 10) / 10; return fmt(r, r % 1 ? 1 : 0); };
const turn = E => { const a = (Math.atan2(E.d.y, E.d.x) * 180) / Math.PI; return a > 90.1 || a <= -90 ? a + 180 : a; };
const at = (E, off, dn) => { const p = onEdge(E, off, dn); return `${p.x.toFixed(1)} ${p.y.toFixed(1)}`; };
const chip = (p, t, px, deg, fill = OR, ink = '#fff') => { const w = (t.length * 6.6 + 12) * px; return `<g transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${deg.toFixed(1)})"><rect x="${-w / 2}" y="${-9.5 * px}" width="${w}" height="${19 * px}" rx="${6 * px}" fill="${fill}"/><text font-size="${13 * px}" font-weight="600" fill="${ink}">${esc(t)}</text></g>`; };
/** So weit ragen die Symbole an dieser Wand in den Raum, damit die Maßlinie dahinter liegt. */
const depth = (items, E, test, px) => Math.max(0, ...items.filter(test).map(i => project(i, E).dn + Math.min(i.w, i.h) / 2)) + 10 * px;
/** Passt die Maßlinie nicht mehr in den Raum (schmaler Flur), rückt sie vor die Wand nach außen. */
const fits = (r, E, a, b, dn) => [a, (a + b) / 2, b].every(o => inside(onEdge(E, Math.min(E.len - 1, Math.max(1, o)), dn), r.pts));
/** Eine Maßkette: stops in cm ab Wandanfang, dn = Abstand der Linie von der Wand. */
function chain(E, stops, dn, px, small) {
  const a = stops[0], b = stops.at(-1), t = 4.5 * px, deg = turn(E); let h = `<path class="ln" d="M${at(E, a, dn)}L${at(E, b, dn)}${stops.map(o => `M${at(E, o, 0)}L${at(E, o, dn + 4 * px)}`).join('')}" fill="none" stroke="${small ? '#6B7C84' : OR}" stroke-width="1" opacity="${small ? .8 : 1}"/><path class="ln" d="${stops.map(o => `M${at(E, o - t, dn - t)}L${at(E, o + t, dn + t)}`).join('')}" fill="none" stroke="${small ? '#41545E' : OR}" stroke-width="2"/>`;
  let low = false; for (let i = 1; i < stops.length; i++) { const v = stops[i] - stops[i - 1], s = cm(v), w = (s.length * (small ? 6 : 6.6) + (small ? 4 : 16)) * px, tight = v < w; low = tight && !low;
    if (small) { const p = onEdge(E, (stops[i] + stops[i - 1]) / 2, dn + (tight && low ? 19 : 8) * px); h += `<text x="${p.x.toFixed(1)}" y="${p.y.toFixed(1)}" transform="rotate(${deg.toFixed(1)} ${p.x.toFixed(1)} ${p.y.toFixed(1)})" font-size="${11.5 * px}" font-weight="600" fill="${INK}" stroke="#fff" stroke-width="${3 * px}" paint-order="stroke" style="stroke:#fff">${s}</text>`; }
    else { const mid = (stops[i] + stops[i - 1]) / 2, side = i === 1 ? stops[0] - w / 2 - 2 * px : i === stops.length - 1 ? b + w / 2 + 2 * px : mid; h += chip(onEdge(E, tight ? side : mid, dn), `${s}`, px, deg); } }
  return h;
}
/** Maßlinien für ein ausgewähltes Bauteil oder eine Öffnung. items: Ergebnis von layout() aus plan2d.js. */
export function pickedDims(f, sel, items, s) {
  const px = 1 / s, o = sel && byId(f[sel.kind] ?? [], sel.id); if (!o || (sel.kind !== 'devices' && sel.kind !== 'openings')) return ''; const r = byId(f.rooms, o.room); if (!r) return '';
  if (sel.kind === 'openings') { const E = edge(r.pts, o.edge), hs = (wallHoles(f)[`${r.id}:${o.edge % r.pts.length}`] ?? []).filter(h => h.o !== o), a = o.off - o.w / 2, b = o.off + o.w / 2, L = Math.max(0, ...hs.map(h => h.x1).filter(x => x <= a + .5)), R = Math.min(E.len, ...hs.map(h => h.x0).filter(x => x >= b - .5)), dn = 16 * px;
    return chain(E, [L, a, b, R].filter((x, i, l) => !i || x - l[i - 1] > .4), dn, px) + (o.type === 'wand' ? '' : chip(onEdge(E, o.off, dn + 24 * px), `${o.sill ? `Brüstung ${cm(o.sill)}, ` : ''}Höhe ${cm(o.h)}`, px, turn(E), INK)); }
  const t = DEV[o.type], it = items.find(i => i.d === o);
  if (o.edge != null) { const m = measure(f, o), E = edge(r.pts, m.e); let dn = (it ? project(it, E).dn + Math.min(it.w, it.h) / 2 : 0) + 22 * px; const a = m.left?.at ?? 0, b = m.right?.at ?? m.len, deep = dn + 26 * px; if (!fits(r, E, m.a, m.b, deep)) dn = -OUTER - 16 * px;
    return chain(E, [a, m.a, m.b, b].filter((x, i, l) => !i || x - l[i - 1] > .4), dn, px) + chip(onEdge(E, o.off, dn < 0 ? dn - 24 * px : deep), `${t.real ? 'Unterkante' : 'Höhe'} ${cm(o.z)}`, px, turn(E), INK); }
  // Freistehend oder an der Decke: gerade zur nächsten Wand, je einmal in beide Richtungen des Raums
  const E0 = r.pts.map((_, i) => edge(r.pts, i)).sort((a, b) => b.len - a.len)[0]; let h = '';
  for (const d of [E0.d, E0.n]) { const hit = [1, -1].flatMap(k => r.pts.map((_, i) => { const E = edge(r.pts, i), v = { x: d.x * k, y: d.y * k }, n = -(v.x * E.n.x + v.y * E.n.y), dn = project(o, E).dn; if (n < .2 || dn <= 0) return null; const l = dn / n, p = { x: o.x + v.x * l, y: o.y + v.y * l }, off = project(p, E).off; return off >= -.1 && off <= E.len + .1 ? { l, p } : null; })).filter(Boolean).sort((a, b) => a.l - b.l)[0]; if (!hit || hit.l < 2) continue;
    const E = { a: hit.p, d: { x: (o.x - hit.p.x) / hit.l, y: (o.y - hit.p.y) / hit.l }, len: hit.l }; h += `<path class="ln" d="M${hit.p.x} ${hit.p.y}L${o.x} ${o.y}" stroke="${OR}" stroke-width="1.6" fill="none"/><circle cx="${hit.p.x}" cy="${hit.p.y}" r="${3.5 * px}" fill="${OR}"/>` + chip({ x: (o.x + hit.p.x) / 2, y: (o.y + hit.p.y) / 2 }, cm(hit.l), px, turn(E)); }
  return h;
}
/** Ebene „Maße der Bauteile“: Höhe an jedem Bauteil, ab near (Maßstab) dazu eine Maßkette je Wand. */
export function allDims(f, items, s, { near = .85 } = {}) {
  const px = 1 / s, holes = wallHoles(f), walls = new Map(); let h = '';
  for (const it of items) { const { d, t } = it; if (t.real || d.edge == null) continue; const p = it.p; h += `<text x="${(it.x + p.n.y * it.w * .5 + p.n.x * it.h * .32).toFixed(1)}" y="${(it.y - p.n.x * it.w * .5 + p.n.y * it.h * .32).toFixed(1)}" font-size="${11.5 * px}" font-weight="600" fill="${OR}" stroke-width="${3 * px}" paint-order="stroke" style="stroke:#fff">${cm(d.z)}</text>`; const k = `${d.room}:${d.edge}`; walls.set(k, [...(walls.get(k) ?? []), it]); }
  if (s < near) return h;
  for (const [k, l] of walls) { const [id, e] = k.split(':'), r = byId(f.rooms, id), E = r && edge(r.pts, e % r.pts.length); if (!E) continue;
    const stops = [0, E.len, ...(holes[`${id}:${e % r.pts.length}`] ?? []).flatMap(q => [q.x0, q.x1]), ...l.flatMap(({ d }) => { const m = measure(f, d, holes); return [m.a, m.b]; })].sort((a, b) => a - b).filter((x, i, q) => !i || x - q[i - 1] > .6);
    h += chain(E, stops, depth(items, E, i => l.includes(i), px), px, true); }
  return h;
}
