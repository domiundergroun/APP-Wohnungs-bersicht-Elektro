// Eigenschaften von Gartenteilen im Editor: Belag oder Art, Farbe, Form. Maße, Drehung und Notiz kommen aus main.js.
import { DEV } from './catalog.js';
import { ARTEN, artVon, istFlaeche, istSockel, groesse, gelaende, stufenZahl, H, D } from './garten.js';
import { edge } from './geom.js';
import { fmt, m2 } from './util.js';
import { ecken } from './garten.js';

export const gartenSub = (f, o) => (istFlaeche(o) ? `${fmt(groesse(f, o), 1)} m² sichtbar, Umfang ${m2(ecken(o).reduce((s, _, i, l) => s + edge(l, i).len, 0))} m` : 'Garten');
/** Beschriftung des Höhenfelds. */
export const hoeheName = o => (o.type === 'terrasse_a' ? 'Anhöhung über Gelände' : o.type === 'sockel' ? 'Höhe über Gelände' : o.type === 'stufen' ? 'Höhe gesamt' : 'Höhe');
export function gartenHtml(app, o, ic, FARBEN) {
  const t = DEV[o.type], a = ARTEN[o.type], art = artVon(o), f = app.floor; let h = '';
  if (o.type === 'terrasse_a') { const u = -(gelaende(f) + H(o)); h += `<p class="hint">${u > .5 ? `Die Terrasse liegt ${fmt(u)} cm tiefer als der Fußboden im Haus.` : u < -.5 ? `Die Terrasse liegt ${fmt(-u)} cm höher als der Fußboden im Haus. An der Tür läuft dann Wasser ins Haus.` : 'Die Terrasse liegt auf gleicher Höhe wie der Fußboden im Haus. Vor der Tür braucht es eine Entwässerungsrinne.'}</p>`; }
  if (istSockel(o)) h += '<p class="hint">Der Sockel läuft ums ganze Haus. Seine Höhe bestimmt, wie weit das Gelände unter dem Fußboden liegt.</p>';
  if (o.type === 'stufen') { const n = stufenZahl(o); h += `<p class="hint">${n} ${n === 1 ? 'Stufe' : 'Stufen'}, je ${fmt(H(o) / n, 1)} cm hoch und ${fmt(D(o) / n, 1)} cm tief.</p><button type="button" class="btn wide" data-mb="treppe">${ic('up')}An die nächste Kante setzen</button>`; }
  if (istFlaeche(o)) h += `<p class="hint">Ecken ziehen ändert die Größe. Mit den kleinen Punkten dazwischen fügst du eine Ecke hinzu.</p>${o.form ? `<button type="button" class="btn wide" data-mb="eckig">${ic('room')}Wieder ein Rechteck</button>` : ''}`;
  if (a) h += `<div class="ga-art" role="group" aria-label="${a.name}"><span>${a.name}</span>${Object.entries(a).filter(([k]) => k !== 'name').map(([k, [n, c]]) => `<button type="button" data-mb="platte" data-mv="${k}" aria-pressed="${k === art}"><i style="background:${c}"></i>${n}</button>`).join('')}</div>`;
  else if (!istFlaeche(o) && !['nadelbaum', 'hecke', 'gras'].includes(o.type)) { const c0 = (o.farbe ?? t.farbe).toUpperCase(); h += `<div class="f mb-wide"><span>Farbe</span><div class="sw">${Object.entries(FARBEN).map(([c, n]) => `<button type="button" data-mb="farbe" data-mv="${c}" style="background:${c}" aria-label="${n}" title="${n}" aria-pressed="${c0 === c}"></button>`).join('')}</div></div>`; }
  return h && `<div class="mb">${h}</div>`;
}
