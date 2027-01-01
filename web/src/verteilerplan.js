// Ausdrucke zum Verteiler: Beschriftungsstreifen in Originalgröße, Stromkreisliste und Stromlaufplan. Alle Zeichnungen in mm.
import { DEV } from './catalog.js';
import { byId } from './model.js';
import { esc } from './util.js';
import { partsOf, wiresOf, ptype, pins, rowsOf, circuits, feeds, feedOf, loads, rating, poleName, longName, panelName, blockOf, readSupply, autoWire, ADER } from './verteiler.js';
import { circuitLines, lineText, cableType } from './leitungen.js';

const TE = 17.5, PW = 190, PH = 270; // Teilungseinheit, nutzbare Seite
const col = a => (a === 'L2' ? '#111' : ADER[a]?.[1] ?? '#555');
const T = (x, y, s, t, o = '') => `<text x="${x}" y="${y}" font-size="${s}" ${o}>${esc(t)}</text>`;
const cut = (s, n) => (s.length > n ? s.slice(0, Math.max(1, n - 1)) + '…' : s);
function wrap(s, n, max) { const l = []; for (const w of (s || '').split(/\s+/).filter(Boolean)) { const q = l.at(-1); if (q != null && (q + ' ' + w).length <= n) l[l.length - 1] = q + ' ' + w; else l.push(w); } if (l.length > max) l.splice(max - 1, l.length, l.slice(max - 1).join(' ')); return l.map(x => cut(x, n)); }
const page = (title, sub, body) => `<section class="pg"><h1>${esc(title)} <small>${esc(sub)}</small></h1>${body}</section>`;
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" font-family="Barlow,Arial,sans-serif" fill="#1E2F38">${body}</svg>`;
export const PLAN_CSS = '.pg>svg{max-width:100%}.list{width:100%;border-collapse:collapse;font-size:10pt}.list td,.list th{text-align:left;border:1px solid #9fb0b2;padding:1.6mm 2mm;vertical-align:top}.list tr{break-inside:avoid}.hinweis{font-size:9pt;color:#5B6B73;margin:2mm 0 4mm}';
export const printable = (title, pages) => `<!doctype html><html lang="de"><meta charset="utf-8"><title>${esc(title)}</title><style>@page{size:A4;margin:10mm}*{box-sizing:border-box}body{font:10pt/1.35 sans-serif;color:#1E2F38;margin:0}h1{font-size:14pt;margin:0 0 2mm}small{font-weight:400;color:#5B6B73;font-size:.75em}svg{display:block}.pg{page-break-after:always}.pg:last-child{page-break-after:auto}${PLAN_CSS}</style>${pages}</html>`;
const where = (f, d) => [f.name, byId(f.rooms, d.room)?.name].filter(Boolean).join(', ');

// ---- Beschriftungsstreifen -------------------------------------------------------------
/** Streifen stehen quer auf dem Blatt, damit auch 12 TE (21 cm) in voller Länge passen. */
export function labelPages(f, d) {
  const ps = partsOf(f, d.id), SH = 18, GAP = 6, maxTe = Math.floor((PH - 18) / TE), strips = [];
  for (let r = 0; r < Math.max(rowsOf(d), ...ps.map(p => p.row + 1)); r++) { // zu lange Reihen an einer Gerätekante teilen
    const l = ps.filter(p => p.row === r); if (!l.length) continue; let x0 = 0, q = []; for (const p of l) { if (q.length && p.x + p.w - x0 > maxTe) { strips.push({ r, x0, l: q }); q = []; x0 = p.x; } q.push(p); } strips.push({ r, x0, l: q });
  }
  const per = Math.floor((PW - 8) / (SH + GAP)), out = [];
  for (let i = 0; i < strips.length; i += per) out.push(page('Beschriftungsstreifen', panelName(d), `<p class="hinweis">In Originalgröße drucken (100 %, nicht „An Seite anpassen“). Der Maßstab rechts muss genau 5 cm lang sein. An den Linien ausschneiden.</p>` + svg(PW, PH - 25, strips.slice(i, i + per).map((s, k) => {
    const end = Math.max(...s.l.map(p => p.x + p.w)) - s.x0, X = 8 + k * (SH + GAP), o = [`<rect width="${end * TE}" height="${SH}" fill="#fff" stroke="#111" stroke-width=".2"/>`];
    for (const p of s.l) { const x = (p.x - s.x0) * TE, w = p.w * TE, c = x + w / 2, n = Math.max(4, Math.floor(w / .95)), txt = p.text || (p.type === 'blind' ? '' : p.type === 'zuleit' ? 'Zuleitung' : ptype(p).out ? '' : ptype(p).short ?? ptype(p).name); o.push(`<path d="M${x} 0V${SH}M${x + w} 0V${SH}" stroke="#111" stroke-width=".2"/>${p.w < 1 ? '' : T(c, 4.4, 3.6, p.name ?? '', 'font-weight="700"') + T(c, 7.4, 2.2, rating(p), 'fill="#444"') + wrap(txt, n, 4).map((t, j) => T(c, 10.3 + j * 2.5, Math.round(Math.min(2.5, (w - 1.5) / (t.length * .55)) * 100) / 100, t)).join('')}`); }
    return `<g transform="translate(${X + SH} 0) rotate(90)" text-anchor="middle">${o.join('')}</g><text transform="translate(${X - 3.4} 1) rotate(90)" font-size="2.6" fill="#5B6B73">Reihe ${s.r + 1}${s.x0 ? ` ab Platz ${s.x0 + 1}` : ''}</text>`;
  }).join('') + `<path d="M${PW - 4} 5v50m-2 0h4m-4 -50h4" stroke="#111" stroke-width=".3" fill="none"/><text transform="translate(${PW - 2.6} 24) rotate(90)" font-size="2.8">5 cm</text>`)));
  return out.join('');
}

// ---- Stromkreisliste ---------------------------------------------------------------------
function served(project, p) { const m = new Map(); for (const { f, d } of loads(project, p.name)) { const r = byId(f.rooms, d.room)?.name ?? 'Außerhalb', k = DEV[d.type].name, q = m.get(r) ?? m.set(r, new Map()).get(r); q.set(k, (q.get(k) ?? 0) + 1); } return [...m].map(([r, q]) => `${r}: ${[...q].map(([k, n]) => (n > 1 ? `${n} × ${k}` : k)).join(', ')}`).join('; '); }
export function listPage(project, f, d) {
  const F = feeds(f, d.id), L = circuitLines(project, f, d), zu = blockOf(f, d.id), row = c => `<tr>${c.map(x => `<td>${esc(x ?? '')}</td>`).join('')}</tr>`;
  return page('Stromkreisliste', `${panelName(d)}, ${where(f, d)}`, `${zu?.amp ? `<p>Zuleitung ${esc(cableType(zu.cable))}, Vorsicherung ${zu.amp} A</p>` : ''}<table class="list"><tr><th>Nr.</th><th>Stromkreis</th><th>Absicherung</th><th>FI</th><th>Phase</th><th>Leitung</th><th>Länge, Spannungsfall</th><th>Versorgt</th></tr>${circuits(f, d.id).map(p => { const v = feedOf(p, F); return row([p.name, p.text, [rating(p), poleName(p)].filter(Boolean).join(' '), v?.rcd ? (v.rcd === p ? 'eingebaut' : v.rcd.name) : '', v?.ph.join(' '), cableType(p.cable), lineText(L.get(p.id)), served(project, p)]); }).join('')}</table><p class="hinweis">Stand ${new Date().toLocaleDateString('de-DE')}. Spannungsfall bei Nennstrom, ab dem Zähler.</p>`);
}

// ---- Stromlaufplan -------------------------------------------------------------------------
const line = (x1, y1, x2, y2, c, o = '') => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${c}" stroke-width=".4" fill="none" ${o}/>`, dot = (x, y, c) => `<circle cx="${x}" cy="${y}" r=".7" fill="${c}"/>`;
/** Schaltkontakt von y bis y+12. kind: ls (Auslöser, Kreuz), trenn (Querstrich), fi */
function contact(x, y, c, kind) {
  return line(x, y, x, y + 3.5, c) + line(x, y + 8.5, x, y + 12, c) + `<path d="M${x} ${y + 8.5}L${x - 2.2} ${y + 3.8}" stroke="#111" stroke-width=".45"/>` + (kind === 'ls' ? `<path d="M${x - .9} ${y + 2.6}l1.8 1.8m0 -1.8l-1.8 1.8" stroke="#111" stroke-width=".35"/>` : `<path d="M${x - 1} ${y + 3.5}h2" stroke="#111" stroke-width=".35"/>`);
}
const link = (x1, x2, y) => (x2 > x1 ? `<path d="M${x1 - 1.1} ${y}H${x2 - 1.1}" stroke="#111" stroke-width=".3" stroke-dasharray="1 .8"/>` : '');
const trip = (x, y) => `<path d="M${x} ${y}v1h1.3v1.6h-1.3v1" stroke="#111" stroke-width=".35" fill="none"/>`;
/** Ein Gerät mit mehreren Polen; xs: x je Leiter. */
function gear(p, xs, y) {
  const o = [], n = xs.length, ls = ['ls', 'fils', 'afdd', 'sls'].includes(p.type), rc = ['fi', 'fils'].includes(p.type); xs.forEach(q => o.push(contact(q.x, y, col(q.a), ls ? 'ls' : 'trenn'), line(q.x, y + 12, q.x, y + 20, col(q.a)))); o.push(link(xs[0].x, xs[n - 1].x, y + 6.2));
  if (ls) xs.forEach(q => { if (q.a !== 'N') o.push(`<rect x="${q.x - .5}" y="${y + 12.6}" width="2.4" height="3.2" fill="#fff"/>`, trip(q.x, y + 12.4)); });
  if (rc) o.push(`<ellipse cx="${(xs[0].x + xs[n - 1].x) / 2}" cy="${y + 17.8}" rx="${(xs[n - 1].x - xs[0].x) / 2 + 1.8}" ry="1.1" fill="none" stroke="#111" stroke-width=".4"/>`, `<path d="M${xs[0].x - 1.8} ${y + 17.8}h-2v-11.6h1.6" stroke="#111" stroke-width=".3" stroke-dasharray="1 .8" fill="none"/>`);
  return o.join('');
}
const BUS = ['L1', 'L2', 'L3', 'N', 'PE'], BY = Object.fromEntries(BUS.map((k, i) => [k, i * 3.2]));
const railsTop = (w, y, list, from = 9) => list.map(k => { const yy = y + (BY[k] ?? 0); return line(from, yy, w, yy, col(k), k === 'PE' ? 'stroke-dasharray="3 1"' : '') + T(1, yy + .9, 2.8, k, 'font-weight="600"'); }).join('');
export function schematicPages(project, f, d) {
  if (!circuits(f, d.id).length) return ''; let note = '';
  if (!wiresOf(f, d.id).some(w => w.kind !== 'sch' && w.ader !== 'N')) { f = structuredClone(f); d = byId(f.devices, d.id); autoWire(f, d); project = { ...project, floors: project.floors.map(g => (g.id === f.id ? f : g)) }; note = 'Der Verteiler ist noch nicht verdrahtet. Gezeigt ist der übliche Anschluss. '; }
  const id = d.id, ps = partsOf(f, id), F = feeds(f, id), L = circuitLines(project, f, d), zu = blockOf(f, id), one = zu?.poles === '1N', used = one ? ['L1', 'N', 'PE'] : BUS, bands = [];
  // Einspeisung
  { const o = [], IN = ps.filter(p => ['sls', 'haupt', 'neozed', 'zaehler'].includes(p.type)), us = ps.filter(p => p.type === 'uess'), ph = used.filter(k => k !== 'PE'); let x = 26; const z = zu && readSupply(zu), by = 12;
    o.push(railsTop(PW, by, used, 60 + IN.length * 30)); used.forEach((k, i) => { const yy = by + BY[k]; o.push(line(9, yy, 62 + IN.length * 30, yy, col(k), k === 'PE' ? 'stroke-dasharray="3 1"' : ''), zu ? `<circle cx="${x}" cy="${yy}" r="1" fill="#fff" stroke="#111" stroke-width=".35"/>` : ''); void i; });
    if (zu) o.push(`<rect x="${x - 2.5}" y="${by - 2.5}" width="5" height="${BY.PE + 5}" fill="none" stroke="#111" stroke-width=".35" stroke-dasharray="1.5 1"/>`, T(x - 2.5, by - 4, 3, `${zu.name} Klemmblock`, 'font-weight="700"'));
    o.push(T(9, by + 20, 3, 'Zuleitung vom Zähler', 'font-weight="600"'), T(9, by + 24, 2.7, zu?.amp ? `${cableType(zu.cable)}, ${z.m ? `${z.m} m, ` : ''}Vorsicherung ${zu.amp} A ${z.geraet}` : 'noch nicht berechnet'));
    IN.forEach((p, i) => { const X = 58 + i * 30, n = parseInt(p.poles, 10) || 1; ph.forEach((k, j) => { if (k === 'N' ? !p.poles?.endsWith('N') : j >= n) return; const yy = by + BY[k]; o.push(`<rect x="${X - 1}" y="${yy - 1.5}" width="8" height="2.4" fill="#fff"/><path d="M${X + 7} ${yy}L${X + .6} ${yy - 1.9}" stroke="#111" stroke-width=".45"/><path d="M${X} ${yy - .9}v1.8" stroke="#111" stroke-width=".35"/>`); }); o.push(T(X - 2, by - 4, 3, `${p.name} ${ptype(p).short ?? ptype(p).name}`, 'font-weight="700"'), T(X - 2, by + 20, 2.7, rating(p))); });
    us.forEach((p, i) => { const X = PW - 46 + i * 24, l = ph.filter(k => (k === 'N' ? p.poles?.endsWith('N') : +k[1] <= parseInt(p.poles, 10))); l.forEach((k, j) => o.push(line(X + j * 4, by + BY[k], X + j * 4, by + 20, col(k)), dot(X + j * 4, by + BY[k], col(k)), `<rect x="${X + j * 4 - 1.3}" y="${by + 20}" width="2.6" height="6" fill="#fff" stroke="#111" stroke-width=".35"/><path d="M${X + j * 4} ${by + 21}v4m-.7 -1.2l.7 1.2l.7 -1.2" stroke="#111" stroke-width=".3" fill="none"/>`, line(X + j * 4, by + 26, X + j * 4, by + 29, col('PE')))); const e = X + (l.length - 1) * 4; o.push(line(X, by + 29, e + 5, by + 29, col('PE')), line(e + 5, by + 29, e + 5, by + BY.PE, col('PE')), dot(e + 5, by + BY.PE, col('PE')), T(X - 2, by + 33, 3, `${p.name} ${rating(p)}`, 'font-weight="700"')); });
    bands.push({ h: 52, s: o.join('') }); }
  // Je FI ein Abschnitt, danach alles ohne vorgeschalteten FI
  const groups = new Map(ps.filter(p => p.type === 'fi').map(p => [p, []])), free = []; for (const p of circuits(f, id)) (groups.get(feedOf(p, F)?.fi) ?? free).push(p);
  const fiNo = p => [...groups.keys()].indexOf(p) + 1;
  for (const [fi, list] of [...groups, ...(free.length ? [[null, free]] : [])]) {
    let rest = [...list], first = true;
    while (first || rest.length) {
      const o = [], by = 6, sub = fi ? by + 42 : by; let x = 12; o.push(railsTop(PW, by, used));
      const fph = fi ? [...new Set(pins(fi).filter(i => i.side === 'u' && typeof i.ph === 'number').map(i => F.get(`${fi.id}:${i.k}`)?.ph ?? 'L' + i.ph))] : [], sb = [...fph, 'N'], sy = k => sub + sb.indexOf(k) * 3.2, peY = fi ? sub + sb.length * 3.2 : by + BY.PE;
      if (fi) {
        sb.forEach(k => { const yy = sy(k); o.push(line(9, yy, PW, yy, col(k)), T(1, yy + .9, 2.8, k === 'N' ? `N${fiNo(fi)}` : k, 'font-weight="600"')); }); o.push(line(9, peY, PW, peY, col('PE'), 'stroke-dasharray="3 1"'), T(1, peY + .9, 2.8, 'PE', 'font-weight="600"'), line(PW - 3, by + BY.PE, PW - 3, peY, col('PE'), 'stroke-dasharray="3 1"'), dot(PW - 3, by + BY.PE, col('PE')), dot(PW - 3, peY, col('PE')));
        if (first) { const xs = sb.map((a, i) => ({ a, x: 15 + i * 4.5 })); xs.forEach(q => o.push(dot(q.x, by + BY[q.a], col(q.a)), line(q.x, by + BY[q.a], q.x, by + 18, col(q.a)), line(q.x, by + 38, q.x, sy(q.a), col(q.a)), dot(q.x, sy(q.a), col(q.a)))); o.push(gear(fi, xs, by + 18), T(xs.at(-1).x + 4, by + 25, 3.6, fi.name, 'font-weight="700"'), T(xs.at(-1).x + 4, by + 29, 2.8, `${rating(fi)} Typ ${fi.rcd ?? '?'}`), T(xs.at(-1).x + 4, by + 32.5, 2.6, [poleName(fi), fi.brand].filter(Boolean).join(', '), 'fill="#5B6B73"')); }
        else o.push(T(12, by + 30, 3.2, `${fi.name}, Fortsetzung`, 'font-weight="700"'));
      }
      const top = fi ? sub + 22 : by + 20; x = 14; let took = 0;
      while (rest.length) {
        const p = rest[0], v = feedOf(p, F), ph = v?.ph ?? [], w = ph.length >= 3 ? 32 : 24; if (x + w > PW + 2) break; rest.shift(); took++;
        const src = k => (fi && p.type !== 'fils' ? sy(k) : by + BY[k]), N = p.poles?.startsWith('3') ? p.poles === '3N' || /5/.test(cableType(p.cable)) : true, own = p.poles?.endsWith('N'), sw = [...ph.map(a => ({ a })), ...(own ? [{ a: 'N' }] : [])].map((q, i) => ({ ...q, x: x + i * 4 }));
        sw.forEach(q => o.push(dot(q.x, src(q.a), col(q.a)), line(q.x, src(q.a), q.x, top, col(q.a)))); if (sw.length) o.push(gear(p, sw, top)); let X = x + sw.length * 4; const ends = sw.map(q => ({ ...q }));
        if (N && !own) { o.push(dot(X, src('N'), col('N')), line(X, src('N'), X, top + 20, col('N'))); ends.push({ a: 'N', x: X }); X += 4; }
        o.push(dot(X, peY, col('PE')), line(X, peY, X, top + 20, col('PE'), 'stroke-dasharray="3 1"')); ends.push({ a: 'PE', x: X });
        ends.forEach(q => o.push(line(q.x, top + 20, q.x, top + 24, col(q.a), q.a === 'PE' ? 'stroke-dasharray="3 1"' : ''), `<path d="M${q.x - .8} ${top + 24}h1.6l-.8 1.4Z" fill="${col(q.a)}"/>`));
        const tx = X + 1.6, c = p.cable, lt = lineText(L.get(p.id)); o.push(`<text transform="translate(${tx + 2} ${top + 11}) rotate(-90)" font-size="3.4" font-weight="700" text-anchor="middle">${esc(p.name)}</text><text transform="translate(${tx + 5} ${top + 11}) rotate(-90)" font-size="2.6" text-anchor="middle">${esc([rating(p), p.type === 'fils' && p.ma ? `${p.ma} mA` : ''].filter(Boolean).join(' / '))}</text>`);
        const n = Math.floor(w / 1.35), y = top + 29, lines = [...wrap(p.text || 'Ohne Beschriftung', n - 1, 2).map(t => [2.6, t, 'font-weight="600"']), ...(c ? [[2.3, cableType(c), '']] : []), ...(lt ? [[2.3, lt, '']] : []), ...(ph.length ? [] : [[2.3, 'nicht angeschlossen', 'fill="#B3263A"']])]; lines.forEach(([s, t, a], i) => o.push(T(x - 2, y + i * 3.2, s, t, a))); x += w;
      }
      bands.push({ h: top + 48, s: o.join('') }); first = false; if (!took && rest.length) break;
    }
  }
  // Seiten füllen
  const out = [], H = PH - 22; let cur = [], h = 0; const flush = () => { if (!cur.length) return; let y = 0; out.push(svg(PW, H, cur.map(b => { const s = `<g transform="translate(0 ${y})">${b.s}</g>`; y += b.h; return s; }).join(''))); cur = []; h = 0; };
  for (const b of bands) { if (h + b.h > H) flush(); cur.push(b); h += b.h; } flush();
  const other = ps.filter(p => ['schalt', 'sonst'].includes(ptype(p).cat) && p.type !== 'blind'), end = e => (e.p === '@' ? e.k : (q => (q ? `${q.name || ptype(q).name}:${pins(q).find(i => i.k === e.k)?.label ?? e.k}` : ''))(ps.find(x => x.id === e.p)));
  const rows = other.flatMap(p => { const l = wiresOf(f, id).filter(w => w.a.p === p.id || w.b.p === p.id); return l.length ? l.map(w => { const a = w.a.p === p.id ? w.a : w.b, b = a === w.a ? w.b : w.a; return [longName(p), end(a), end(b), ADER[w.ader]?.[0] ?? w.ader, String(w.mm).replace('.', ',') + ' mm²']; }) : [[longName(p), p.name, 'nicht angeschlossen', '', '']]; });
  return out.map((s, i) => page('Stromlaufplan', `${panelName(d)}, ${where(f, d)}${out.length > 1 ? `, Blatt ${i + 1} von ${out.length}` : ''}`, `<p class="hinweis">${note}Planungshilfe, vor dem Ausführen von einer Elektrofachkraft prüfen lassen.</p>${s}`)).join('')
    + (rows.length ? page('Weitere Geräte und ihre Anschlüsse', panelName(d), `<table class="list"><tr><th>Gerät</th><th>Klemme</th><th>Ziel</th><th>Ader</th><th>Querschnitt</th></tr>${rows.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</table>`) : '');
}
