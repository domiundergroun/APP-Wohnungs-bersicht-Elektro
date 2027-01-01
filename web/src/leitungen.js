// Leitungen der Stromkreise prüfen: Länge aus dem Plan oder von Hand, Querschnitt, Absicherung, Spannungsfall.
import { LINES } from './catalog.js';
import { lineLength, wallHoles } from './model.js';
import { unknown } from './umbau.js';
import { circuits, loads, key, cableMm, blockOf, readSupply, supplyDrop } from './verteiler.js';

const KAPPA = 56, MAX = 3; // Leitfähigkeit von Kupfer bei 20 °C in m/(Ω·mm²); empfohlener Spannungsfall vom Zähler bis zum Verbraucher in % (DIN 18015-1)
const de = (n, k = 1) => n.toFixed(k).replace('.', ',').replace(/,0+$/, '');
/** „NYM-J 3×1,5, 18 m“: Leitungstyp und von Hand eingetragene Länge. */
export const cableType = c => (c ?? '').split(/,\s+/)[0];
export const cableLen = c => { const m = /,\s+([\d,]+) m$/.exec(c ?? ''); return m ? parseFloat(m[1].replace(',', '.')) : null; };
export const joinCable = (type, m) => (type && m ? `${type}, ${de(m)} m` : type || '');
const cores = c => { const m = /(\d+)\s*[×x]/.exec(c ?? ''); return m ? +m[1] : null; };

/** Entfernung aller Bauteile vom Verteiler entlang der gezeichneten Stromleitungen: id → { m: Länge, r: Summe aus Länge durch Querschnitt, mm: kleinster Querschnitt }. */
function reach(f, d) {
  const holes = wallHoles(f), adj = new Map(), add = (a, b, e) => (adj.get(a) ?? adj.set(a, []).get(a)).push({ to: b, ...e });
  for (const l of f.lines) { const mm = cableMm(LINES[l.type]?.name); if (!l.type.startsWith('nym') || !mm || l.bau === 'weg') continue; let a = -1;
    l.pts.forEach((p, i) => { if (!p.dev) return; if (a >= 0 && l.pts[a].dev !== p.dev) { const m = lineLength(f, { ...l, pts: l.pts.slice(a, i + 1) }, holes) / 100; add(l.pts[a].dev, p.dev, { m, mm }); add(p.dev, l.pts[a].dev, { m, mm }); } a = i; }); }
  const out = new Map([[d.id, { m: 0, r: 0, mm: Infinity }]]), open = new Set([d.id]);
  while (open.size) { let n = null; for (const k of open) if (n == null || out.get(k).m < out.get(n).m) n = k; open.delete(n); const v = out.get(n);
    for (const e of adj.get(n) ?? []) { const m = v.m + e.m; if (!out.has(e.to) || m < out.get(e.to).m - 1e-6) { out.set(e.to, { m, r: v.r + e.m / e.mm, mm: Math.min(v.mm, e.mm) }); open.add(e.to); } } }
  return out;
}
/** Spannungsfall in % bei Nennstrom. r: Länge durch Querschnitt. */
const fall = (r, amp, three) => ((three ? Math.sqrt(3) : 2) * r * amp) / KAPPA / (three ? 400 : 230) * 100;

/** Je Abgang: m Länge bis zum entferntesten Bauteil, u Spannungsfall ab Verteiler, sum ab Zähler, mm, hand, off (zugeordnet, aber ohne Leitung im Plan), better (kleinster ausreichender Querschnitt). */
export function circuitLines(project, f, d) {
  const dark = new Map(project.floors.map(g => [g, unknown(g)])), R = reach(f, d), zu = blockOf(f, d.id), u0 = zu ? supplyDrop(readSupply(zu), zu.amp) : 0, out = new Map();
  for (const p of circuits(f, d.id)) {
    const three = p.poles?.startsWith('3'), type = cableType(p.cable), own = cableMm(type), hand = cableLen(p.cable), l = loads(project, p.name), hits = l.filter(x => x.f === f && R.has(x.d.id) && x.d.id !== d.id).map(x => R.get(x.d.id)), far = hits.sort((a, b) => b.r - a.r)[0], v = { off: l.length - hits.length, blind: l.filter(x => dark.get(x.f)?.has(x.d.id)).length, hand: hand != null, three, type };
    if (hand != null && own) Object.assign(v, { m: hand, r: hand / own, mm: own }); else if (far) Object.assign(v, { m: Math.max(...hits.map(h => h.m)), r: far.r, mm: Math.min(...hits.map(h => h.mm)) });
    if (v.m != null && p.amp) { v.u = fall(v.r, p.amp, three); v.sum = v.u + u0; if (v.sum > MAX) v.better = [1.5, 2.5, 4, 6, 10].find(q => q > v.mm && fall(v.m / q, p.amp, three) + u0 <= MAX); }
    out.set(p.id, v);
  }
  return out;
}
const LIMIT = { 1.5: 16, 2.5: 20, 4: 25, 6: 35, 10: 50, 16: 63 }, mmT = mm => String(mm).replace('.', ',') + ' mm²';
/** Meldungen für die Prüfung, im Format von check() aus verteiler.js. */
export function checkLines(project, f, d) {
  const out = [], none = [], dim = []; let some = false;
  const L = circuitLines(project, f, d);
  for (const p of circuits(f, d.id)) {
    const v = L.get(p.id), n = p.name || 'Abgang', say = (lv, text) => out.push({ lv, text: `${n}: ${text}`, id: p.id }), c = cores(v.type), need = p.poles?.startsWith('3') ? 4 : 3;
    if (c && c < need) say('warn', `Für ${p.poles.startsWith('3') ? 'einen 3-poligen Abgang' : 'diesen Abgang'} hat ${v.type} zu wenige Adern.`);
    if (v.m == null) { if (key(p.text) !== 'RESERVE') (v.blind ? dim : none).push(p); continue; } some = true;
    if (!v.hand && p.amp > (LIMIT[v.mm] ?? Infinity)) say('warn', `${p.amp} A sind für die im Plan gezeichnete Leitung mit ${mmT(v.mm)} zu viel. Üblich sind höchstens ${LIMIT[v.mm]} A.`);
    if (!v.hand && cableMm(v.type) && cableMm(v.type) !== v.mm) say('info', `Im Plan liegt ${mmT(v.mm)}, im Verteiler ist ${v.type} eingetragen.`);
    if (v.sum > MAX) say(v.sum > 5 ? 'warn' : 'info', `Spannungsfall ${de(v.sum)} % bei ${Math.ceil(v.m)} m und ${p.amp} A. Empfohlen sind höchstens ${MAX} %.${v.better ? ` Mit ${mmT(v.better)} passt es.` : ''}`);
  }
  if (dim.length) out.push({ lv: 'info', text: `Leitungsverlauf unbekannt: ${dim.slice(0, 14).map(p => p.name || 'Abgang').join(', ')}. Länge und Spannungsfall lassen sich nicht berechnen. Kennst du die Länge, trage sie beim Abgang ein.`, id: dim[0].id });
  if (none.length) out.push({ lv: 'info', text: `${some ? 'Ohne Länge, deshalb ohne Spannungsfall' : 'Für den Spannungsfall fehlen noch die Längen'}: ${none.slice(0, 14).map(p => p.name || 'Abgang').join(', ')}. Ordne Bauteile aus dem Plan zu und verlege dort die Leitungen, oder trage die Länge beim Abgang ein.`, id: none[0].id });
  return out;
}
/** „18 m, 2,4 %“ für Listen. */
export const lineText = v => (v?.m == null ? '' : `${Math.ceil(v.m)} m${v.u != null ? `, ${de(v.sum)} %` : ''}`);
