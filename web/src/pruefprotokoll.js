// Prüfprotokoll: Messwerte je Stromkreis, Bewertung und Druckfassung. Reine Rechenlogik ohne Oberfläche.
// Die Werte liegen in floor.tests: ein Eintrag je Stromkreis oder FI (part = Bauteil im Verteiler) und einer mit part „@“ für die Angaben zur Prüfung.
import { ptype, partsOf, feeds, feedOf, rating, poleName, panelName } from './verteiler.js';
import { byId } from './model.js';
import { esc } from './util.js';

const U0 = 230;
/** Messwerte: Kurzname, Einheit und Erklärung. */
export const VALUES = {
  rpe: { name: 'Schutzleiter', sym: 'R<sub>PE</sub>', unit: 'Ω', ph: 'z. B. 0,3', tip: 'Durchgängigkeit bis zur entferntesten Stelle' },
  iso: { name: 'Isolation', sym: 'R<sub>iso</sub>', unit: 'MΩ', ph: 'z. B. >999', tip: 'Kleinster Wert der Messungen mit 500 V' },
  zs: { name: 'Schleifenimpedanz', sym: 'Z<sub>s</sub>', unit: 'Ω', ph: 'z. B. 0,6', tip: 'Größter Wert im Stromkreis' },
  ik: { name: 'Kurzschlussstrom', sym: 'I<sub>k</sub>', unit: 'A', ph: 'z. B. 380', tip: 'Kleinster Wert im Stromkreis' },
  ia: { name: 'Auslösestrom', sym: 'I<sub>Δ</sub>', unit: 'mA', ph: 'z. B. 22', tip: 'Gemessen mit ansteigendem Strom' },
  ta: { name: 'Auslösezeit', sym: 't<sub>A</sub>', unit: 'ms', ph: 'z. B. 28', tip: 'Gemessen mit dem Nennfehlerstrom' },
  ub: { name: 'Berührungsspannung', sym: 'U<sub>B</sub>', unit: 'V', ph: 'z. B. 0,5', tip: 'Bezogen auf den Nennfehlerstrom' },
  ra: { name: 'Erdungswiderstand', sym: 'R<sub>A</sub>', unit: 'Ω', ph: 'z. B. 8', tip: '' },
  rpa: { name: 'Potentialausgleich', sym: 'R<sub>PA</sub>', unit: 'Ω', ph: 'z. B. 0,1', tip: '' }
};
export const KINDS = { erst: 'Erstprüfung (DIN VDE 0100-600)', erw: 'Prüfung nach Erweiterung oder Änderung (DIN VDE 0100-600)', wdh: 'Wiederholungsprüfung (DIN VDE 0105-100)' };
export const NETS = ['TN-C-S', 'TN-S', 'TN-C', 'TT'];
export const CHECKS = [
  ['b1', 'Schutz gegen direktes Berühren, Abdeckungen vollständig'], ['b2', 'Betriebsmittel unbeschädigt und passend zum Raum'], ['b3', 'Leitungen richtig ausgewählt und verlegt'], ['b4', 'Absicherung passt zu den Leitungen'],
  ['b5', 'FI-Schutzschalter und Überspannungsschutz richtig ausgewählt'], ['b6', 'Neutral- und Schutzleiter gekennzeichnet'], ['b7', 'Stromkreise beschriftet, Unterlagen vorhanden'], ['b8', 'Klemmen und Verbindungen fest'],
  ['b9', 'Schutzpotentialausgleich angeschlossen'], ['b10', 'Schutzbereiche in Bad und Dusche eingehalten'],
  ['e1', 'FI-Schutzschalter lösen über die Prüftaste aus'], ['e2', 'Schalter, Steckdosen und Geräte funktionieren'], ['e3', 'Polarität der Steckdosen und Schalter richtig'], ['e4', 'Rechtsdrehfeld an Drehstromsteckdosen']
].map(([k, name]) => ({ k, name, part: k[0] === 'b' ? 'Besichtigen' : 'Erproben' }));
export const ANSWERS = { ok: 'In Ordnung', nein: 'Mangel', entf: 'Entfällt' };
export const TEXTS = ['note', 'kind', 'netz', 'date', 'next', 'kunde', 'anlage', 'firma', 'pruefer', 'geraet'], FLAGS = ['isoUp', 'skip', 'bad', 'last'];
export const ALL_KEYS = [...Object.keys(VALUES), ...TEXTS, ...FLAGS, ...CHECKS.map(c => c.k)];

// ---- Werte lesen und schreiben ----
/** Eingabe in gespeicherte Felder umsetzen. undefined löscht ein Feld, null heißt: nicht lesbar. Nur der Isolationswiderstand darf „größer als“ sein. */
export function parse(k, v) {
  const s = String(v ?? '').trim(), m = /^(>\s*)?(\d+(?:[.,]\d+)?)\s*(?:MΩ|Ω|mA|ms|A|V)?$/i.exec(s), up = k === 'iso';
  if (!s) return up ? { iso: undefined, isoUp: undefined } : { [k]: undefined }; if (!m || (m[1] && !up)) return null;
  const n = parseFloat(m[2].replace(',', '.')); if (n >= 1e6) return null; return up ? { iso: n, isoUp: m[1] ? 1 : undefined } : { [k]: n };
}
const de = v => String(v).replace('.', ',');
export const show = (k, t) => (t?.[k] == null ? '' : (k === 'iso' && t.isoUp ? '> ' : '') + de(t[k]));
const ref = part => (part === '@' ? '@' : part.id);
export const record = (f, d, part) => (f.tests ?? []).find(t => t.panel === d.id && t.part === ref(part)) ?? {};
export const head = (f, d) => record(f, d, '@');
/** Wert setzen. Liefert false, wenn die Eingabe keine Zahl ist. Die Kennung folgt aus dem Bauteil, so treffen sich zwei Geräte, die offline denselben Stromkreis messen, im selben Eintrag. */
export function put(f, d, part, k, v) {
  const set = k in VALUES ? parse(k, v) : { [k]: FLAGS.includes(k) ? (v ? 1 : undefined) : String(v ?? '').trim().slice(0, 500) || undefined }; if (!set) return false;
  let t = record(f, d, part); if (!t.id) { t = { id: ('t-' + (part === '@' ? d.id : part.id)).slice(0, 40), panel: d.id, part: ref(part) }; (f.tests ??= []).push(t); }
  for (const q in set) if (set[q] === undefined) delete t[q]; else t[q] = set[q]; return true;
}
/** Neue Prüfung beginnen: Messwerte, Sichtprüfung und Datum leeren, die Angaben zu Anlage und Messgerät bleiben. */
export function restart(f, d) {
  const h = f.tests?.find(t => t.panel === d.id && t.part === '@'); f.tests = (f.tests ?? []).filter(t => t.panel !== d.id || t === h);
  if (h) for (const k of ['date', 'next', 'note', 'ra', 'rpa', ...CHECKS.map(c => c.k)]) delete h[k];
}

// ---- Bewertung ----
const isRcd = p => ['fi', 'fils'].includes(p.type);
export const fieldsFor = p => [...(ptype(p).out ? ['rpe', 'iso', 'zs', 'ik'] : []), ...(isRcd(p) ? ['ia', 'ta', 'ub'] : [])];
// Strom, bei dem der Schutzschalter sicher sofort auslöst, als Vielfaches des Nennstroms
const FAST = { B: 5, C: 10, D: 20, K: 14, Z: 3 };
const fast = p => (p.amp && FAST[p.char] ? p.amp * FAST[p.char] : null);
/** Größte zulässige Schleifenimpedanz in Ohm, null wenn Kennlinie oder Nennstrom fehlen. */
export const zsMax = p => { const a = fast(p); return a ? U0 / a : null; };
/** Kleinster zulässiger Isolationswiderstand in MΩ: neu 1 MΩ (Tabelle 6.1), in Betrieb 1000 Ω/V, mit angeschlossenen Verbrauchern 300 Ω/V. */
export const isoMin = h => (h.kind === 'wdh' ? (h.last ? 300 : 1000) * U0 / 1e6 : 1);
const two = v => de(Math.floor(v * 100) / 100);

/** Alle Zeilen des Protokolls. lv: ok, bad (Mangel), open (Werte fehlen), skip (nicht geprüft). */
export function rows(f, d) {
  const F = feeds(f, d.id), h = head(f, d);
  return partsOf(f, d.id).filter(p => fieldsFor(p).length).map(p => {
    const t = record(f, d, p), out = !!ptype(p).out, rcd = p.type === 'fils' ? p : out ? feedOf(p, F)?.rcd ?? null : null, msgs = [], missing = [], say = (lv, text) => msgs.push({ lv, text }), r = { p, t, out, rcd, msgs, missing };
    if (t.skip) return { ...r, lv: 'skip' };
    if (t.bad) say('bad', 'Mangel vom Prüfer festgestellt.');
    if (out) {
      if (t.rpe == null) missing.push('Schutzleiter'); else if (t.rpe > 1) say('hint', 'Schutzleiter über 1 Ω. Einen festen Grenzwert gibt es nicht, der Wert muss zu Länge und Querschnitt passen.');
      const min = isoMin(h); if (t.iso == null) missing.push('Isolation'); else if (t.iso < min) say('bad', `Isolationswiderstand unter ${two(min)} MΩ.`); else if (t.iso < 1) say('hint', 'Isolationswiderstand unter 1 MΩ. Für eine bestehende Anlage reicht das, neu wäre es ein Mangel.');
      const a = fast(p), TT = h.netz === 'TT', any = t.zs != null || t.ik != null;
      if (TT && !rcd) { if (t.id) say('bad', 'Im TT-System ist ein FI davor nötig, in der Verdrahtung ist keiner zu finden.'); else missing.push('FI davor'); }
      else if (!any) { if (!rcd) missing.push('Schleifenimpedanz oder Kurzschlussstrom'); }
      else if (!TT && !a) say('hint', 'Kennlinie oder Nennstrom fehlen im Verteiler, die Abschaltung lässt sich nicht bewerten.');
      else if (!TT) {
        const zs = Math.max(t.zs ?? 0, t.ik != null ? (t.ik > 0 ? U0 / t.ik : Infinity) : 0), max = U0 / a, lim = `höchstens ${two(max)} Ω oder mindestens ${a} A`;
        if (zs > max * 1.0001) say(rcd ? 'hint' : 'bad', rcd ? `Der ${rating(p)} löst bei diesem Wert nicht sicher sofort aus (${lim}). Die Abschaltung muss der FI übernehmen.` : `${rating(p)} löst nicht sicher sofort aus: ${lim}.`);
        else if (zs > max * 2 / 3) say('hint', `Schleifenimpedanz über zwei Drittel des Grenzwerts (${two(max * 2 / 3)} Ω). Im warmen Zustand kann die Abschaltung zu spät kommen.`);
      }
    }
    if (isRcd(p)) {
      if (t.ia == null && t.ta == null) missing.push('Auslösestrom oder Auslösezeit');
      if (t.ia != null && p.ma) { if (t.ia > p.ma) say('bad', `Auslösestrom über ${p.ma} mA.`); else if (t.ia < p.ma / 2) say('hint', `Löst schon unter ${de(p.ma / 2)} mA aus. Oft sind es Ableitströme angeschlossener Geräte.`); }
      if (t.ta != null) { if (t.ta > 300) say('bad', 'Auslösezeit über 300 ms.'); else if (t.ta > 200 && h.netz === 'TT') say('hint', 'Auslösezeit über 200 ms. Im TT-System mit dem fünffachen Fehlerstrom nachmessen.'); }
      if (t.ub > 50) say('bad', 'Berührungsspannung über 50 V.');
    }
    return { ...r, lv: msgs.some(m => m.lv === 'bad') ? 'bad' : missing.length ? 'open' : 'ok' };
  });
}
/** Angaben, die für die ganze Anlage gelten. */
export function plant(f, d) {
  const h = head(f, d), out = [], ma = Math.max(0, ...partsOf(f, d.id).filter(isRcd).map(p => p.ma ?? 0));
  if (h.netz === 'TT' && h.ra != null && ma && h.ra > 50 / (ma / 1000)) out.push({ lv: 'bad', text: `Erdungswiderstand über ${Math.floor(50 / (ma / 1000))} Ω, dem Höchstwert für den FI mit ${ma} mA.` });
  if (h.rpa > 1) out.push({ lv: 'hint', text: 'Potentialausgleich über 1 Ω. Üblich sind höchstens etwa 0,1 Ω.' });
  return out;
}
const NEED = { kind: 'Art der Prüfung', date: 'Datum', netz: 'Netzform', pruefer: 'Prüfer', geraet: 'Messgerät' };
/** Gesamtergebnis: ok nur, wenn nichts fehlt und nirgends ein Mangel steht. */
export function summary(f, d) {
  const l = rows(f, d), h = head(f, d), n = lv => l.filter(r => r.lv === lv).length, todo = Object.keys(NEED).filter(k => !h[k]).map(k => NEED[k]);
  const look = CHECKS.filter(c => !h[c.k]).length, miss = l.filter(r => r.missing.length).length, pl = plant(f, d);
  if (look) todo.push(`${look} ${look === 1 ? 'Punkt' : 'Punkte'} der Sichtprüfung`); if (h.netz === 'TT' && h.ra == null) todo.push('Erdungswiderstand'); if (miss || !l.length) todo.push(l.length ? `Messwerte an ${miss} ${miss === 1 ? 'Stelle' : 'Stellen'}` : 'Stromkreise im Verteiler');
  const bad = n('bad') + CHECKS.filter(c => h[c.k] === 'nein').length + pl.filter(m => m.lv === 'bad').length;
  return { rows: l, all: l.length, done: n('ok'), skip: n('skip'), bad, todo, plant: pl, verdict: bad ? 'bad' : todo.length ? 'open' : 'ok' };
}

// ---- Druckfassung ----
export const day = s => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s ?? ''); return m ? `${m[3]}.${m[2]}.${m[1]}` : s ?? ''; };
export const LEVEL = { ok: 'i. O.', bad: 'Mangel', open: 'offen', skip: 'nicht geprüft' };
const CSS = '@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font:10pt/1.35 sans-serif;color:#1E2F38;margin:0}h1{font-size:18pt;margin:0 0 1mm}h2{font-size:12.5pt;margin:6mm 0 2mm;break-after:avoid}p{margin:0 0 2mm}small{color:#5B6B73}table{width:100%;border-collapse:collapse;font-size:8.5pt}thead{display:table-header-group}th,td{text-align:left;border:1px solid #b9c5c5;padding:1mm 1.4mm;vertical-align:top;overflow-wrap:anywhere}th{background:#EEF3F1;font-weight:600}th small{display:block;font-weight:400}tr{break-inside:avoid}.n{text-align:right;white-space:nowrap}.kv td:nth-child(odd){width:17%;color:#5B6B73;background:#F7FAF9}.kv td:nth-child(even){width:33%}.bad{color:#B3263A;font-weight:600}.res{border:1.5px solid #1E2F38;padding:3mm;margin-top:6mm;break-inside:avoid}.res b{font-size:12pt}.two{display:flex;gap:6mm}.two>div{flex:1}ul{margin:0;padding-left:5mm}li{break-inside:avoid;margin-bottom:.8mm}.sig{display:flex;gap:10mm;margin-top:16mm;break-inside:avoid}.sig div{flex:1;border-top:1px solid #1E2F38;padding-top:1mm;font-size:8.5pt}';
/** Ganzes Protokoll als druckbare Seite, daraus macht Android das PDF. */
export function protocol(project, f, d) {
  const h = head(f, d), s = summary(f, d), name = p => esc([p.name, p.text].filter(Boolean).join(' ') || ptype(p).name), td = (v, c = '') => `<td${c ? ` class="${c}"` : ''}>${v}</td>`, val = (t, k) => td(esc(show(k, t)) || '–', 'n'), lv = r => td(LEVEL[r.lv], r.lv === 'bad' ? 'bad' : '');
  const th = (k, n) => `<th>${VALUES[k].sym}<small>${VALUES[k].unit}${n ? ` ${n}` : ''}</small></th>`, kv = l => { let o = ''; for (let i = 0; i < l.length; i += 2) o += `<tr>${[l[i], l[i + 1] ?? ['', '']].map(([a, b]) => td(a) + td(esc(b ?? '') || (a ? '–' : ''))).join('')}</tr>`; return `<table class="kv">${o}</table>`; };
  const ik = t => (t.ik != null ? esc(show('ik', t)) : t.zs > 0 ? `≈ ${Math.round(U0 / t.zs)}` : '–'), out = s.rows.filter(r => r.out), rcds = s.rows.filter(r => isRcd(r.p)), room = byId(f.rooms, d.room)?.name;
  const faults = [...CHECKS.filter(c => h[c.k] === 'nein').map(c => `${c.part}: ${esc(c.name)}`), ...s.plant.filter(m => m.lv === 'bad').map(m => esc(m.text)), ...s.rows.filter(r => r.lv === 'bad').map(r => `${name(r.p)}: ${r.msgs.filter(m => m.lv === 'bad').map(m => esc(m.text)).join(' ')}`)];
  const hints = [...s.plant.filter(m => m.lv === 'hint').map(m => esc(m.text)), ...s.rows.flatMap(r => r.msgs.filter(m => m.lv === 'hint').map(m => `${name(r.p)}: ${esc(m.text)}`))], notes = s.rows.filter(r => r.t.note).map(r => `${name(r.p)}: ${esc(r.t.note)}`), list = l => `<ul>${l.map(x => `<li>${x}</li>`).join('')}</ul>`;
  const looks = part => `<div><h2>${part}</h2><table>${CHECKS.filter(c => c.part === part).map(c => `<tr>${td(c.name)}${td(h[c.k] ? ANSWERS[h[c.k]] ?? '–' : 'offen', h[c.k] === 'nein' ? 'bad' : '')}</tr>`).join('')}</table></div>`;
  const verdict = { ok: 'Die eingetragenen Werte halten die Grenzwerte ein. Es ist kein Mangel vermerkt.', bad: `${faults.length} ${faults.length === 1 ? 'Mangel' : 'Mängel'} festgestellt.`, open: 'Die Prüfung ist noch nicht vollständig.' }[s.verdict];
  return `<!doctype html><html lang="de"><meta charset="utf-8"><title>Prüfprotokoll ${esc(panelName(d))}</title><style>${CSS}</style>
<h1>Prüfprotokoll</h1><p>Elektrische Anlage, ${esc([project.name, panelName(d), f.name, room].filter(Boolean).join(', '))}</p>
${kv([['Auftraggeber', h.kunde], ['Prüfer', h.pruefer], ['Anlage, Anschrift', h.anlage], ['Firma', h.firma], ['Art der Prüfung', KINDS[h.kind]], ['Messgerät', h.geraet], ['Datum', day(h.date)], ['Nächste Prüfung', day(h.next)], ['Netzform', h.netz && `${h.netz}, 230/400 V`], ['Isolation gemessen', h.last ? 'mit Verbrauchern' : out.some(r => r.t.iso != null) && 'ohne Verbraucher'], ['Erdungswiderstand', h.ra != null && `${show('ra', h)} Ω`], ['Potentialausgleich', h.rpa != null && `${show('rpa', h)} Ω`]].map(([a, b]) => [a, b || '']))}
<div class="two">${looks('Besichtigen')}${looks('Erproben')}</div>
${out.length ? `<h2>Messen: Stromkreise</h2><table><thead><tr><th>Stromkreis</th><th>Leitung</th><th>Schutz</th>${th('rpe')}${th('iso', `≥ ${two(isoMin(h))}`)}${th('zs')}<th>Z<sub>s</sub> max.<small>Ω</small></th>${th('ik')}<th>FI</th><th>Ergebnis</th></tr></thead>${out.map(r => `<tr>${td(name(r.p))}${td(esc(r.p.cable) || '–')}${td(esc([rating(r.p), r.p.poles?.startsWith('3') ? '3-polig' : ''].filter(Boolean).join(' ')) || '–')}${val(r.t, 'rpe')}${val(r.t, 'iso')}${val(r.t, 'zs')}${td(zsMax(r.p) ? two(zsMax(r.p)) : '–', 'n')}${td(ik(r.t), 'n')}${td(r.rcd ? (r.rcd === r.p ? 'eingebaut' : esc(r.rcd.name)) : '–')}${lv(r)}</tr>`).join('')}</table>` : ''}
${rcds.length ? `<h2>Messen: FI-Schutzschalter</h2><table><thead><tr><th>Gerät</th><th>Ausführung</th><th>I<sub>Δn</sub><small>mA</small></th>${th('ia', '≤ I<sub>Δn</sub>')}${th('ta', '≤ 300')}${th('ub', '≤ 50')}<th>Ergebnis</th></tr></thead>${rcds.map(r => `<tr>${td(name(r.p))}${td(esc([r.p.amp && `${r.p.amp} A`, poleName(r.p), r.p.rcd && `Typ ${r.p.rcd}`].filter(Boolean).join(', ')))}${td(r.p.ma ? String(r.p.ma) : '–', 'n')}${val(r.t, 'ia')}${val(r.t, 'ta')}${val(r.t, 'ub')}${lv(r)}</tr>`).join('')}</table>` : ''}
<p style="margin-top:2mm"><small>≈ aus der Schleifenimpedanz berechnet. – nicht gemessen oder nicht angegeben. Z<sub>s</sub> max. aus 230 V und dem Sofortauslösestrom des Schutzschalters.</small></p>
${faults.length ? `<h2>Mängel</h2>${list(faults)}` : ''}${hints.length ? `<h2>Hinweise</h2>${list(hints)}` : ''}${notes.length || h.note ? `<h2>Bemerkungen</h2>${h.note ? `<p>${esc(h.note)}</p>` : ''}${notes.length ? list(notes) : ''}` : ''}
<div class="res"><b${s.verdict === 'bad' ? ' class="bad"' : ''}>${verdict}</b>${s.todo.length ? `<p>${s.verdict === 'bad' ? 'Die Prüfung ist noch nicht vollständig. ' : ''}Es fehlt: ${s.todo.join(', ')}.</p>` : ''}${s.skip ? `<p>Nicht geprüft: ${s.rows.filter(r => r.lv === 'skip').map(r => name(r.p)).join(', ')}.</p>` : ''}<p><small>Auswertung durch die App Raumader nach den eingetragenen Werten. Das Ergebnis der Prüfung bestätigt die Elektrofachkraft mit ihrer Unterschrift.</small></p></div>
<div class="sig"><div>Ort, Datum, Unterschrift Prüfer</div><div>Ort, Datum, Unterschrift Auftraggeber</div></div></html>`;
}
