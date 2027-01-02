// Ansicht und Menü: die beiden beschrifteten Knöpfe der Kopfzeile. Liefert nur die Blätter, gehandelt wird in main.js.
import { CATS } from './catalog.js';
const SPARTEN = Object.keys(CATS), nur = (...on) => Object.fromEntries(SPARTEN.map(k => [k, !on.length || on.includes(k)]));
/** Fertige Ansichten: schalten die Sparten, alles andere bleibt, wie es ist. */
export const VORGABEN = {
  alles: { name: 'Alles', layers: { ...nur(), lines: true } },
  elektro: { name: 'Nur Elektro', layers: { ...nur('strom', 'licht', 'daten'), lines: true } },
  wasser: { name: 'Nur Wasser und Heizung', layers: { ...nur('wasser', 'heizung'), lines: true } },
  raeume: { name: 'Nur Räume und Möbel', layers: { ...nur('geraet', 'garten'), lines: true } }
};
/** Welche fertige Ansicht gerade gilt, sonst undefined (dann wurde einzeln ausgewählt). */
export const vorgabe = layers => Object.keys(VORGABEN).find(k => Object.entries(VORGABEN[k].layers).every(([l, on]) => (layers[l] !== false) === on));
/** b: Kennung in click() von main.js. */
export const MENU = [
  { name: 'Hilft beim Planen', rows: [{ b: 'lay', icon: 'wand', name: 'Leitungen verlegen lassen' }, { b: 'wall', icon: 'wall', name: 'Wand von vorne ansehen' }, { b: 'pics', icon: 'camera', name: 'Fotos offener Wände' }, { b: 'umbau', icon: 'hammer', name: 'Bestand und Umbau' }, { b: 'std', icon: 'ruler', name: 'Standardmaße' }] },
  { name: 'Prüfen', rows: [{ b: 'norm', icon: 'okc', name: 'Norm prüfen' }, { b: 'proto', icon: 'clip', name: 'Prüfprotokoll' }] },
  { name: 'Weitergeben', rows: [{ b: 'mat', icon: 'list', name: 'Materialliste' }, { b: 'drucken', icon: 'print', name: 'Pläne drucken' }, { b: 'export', icon: 'share', name: 'Exportieren' }] }
];
export const menuSheet = (app, { head, ic, may }) => head('Menü') + `<div class="mcol">${MENU.map(g => [g.name, g.rows.filter(r => may(r.b))]).filter(g => g[1].length).map(([n, l]) => `<div><h3>${n}</h3>${l.map(r => `<button class="mrow" data-b="${r.b}">${ic(r.icon)}${r.name}</button>`).join('')}</div>`).join('')}</div>`;
export function viewSheet(app, { head, ic, umbau }) {
  const L = app.layers, on = vorgabe(L), t = (k, n, v) => `<label class="tg"><span>${n}</span><input type="checkbox" data-see="${k}"${v ? ' checked' : ''}></label>`;
  return head('Ansicht') + `<h3>Was willst du sehen?</h3><div class="vor" role="group">${Object.entries(VORGABEN).map(([k, v]) => `<button data-vor="${k}" aria-pressed="${k === on}">${v.name}</button>`).join('')}</div><h3>Dazu</h3><div class="vtg">${t('masse', 'Höhen und Abstände', L.masse === true)}${app.floor.lines.some(l => l.schlitz) ? t('schlitze', 'Kabelschlitze', L.schlitze !== false) : ''}${app.floor.photos?.length ? t('fotos', 'Fotos an den Wänden', L.fotos !== false) : ''}${umbau && app.stand !== 'alt' ? t('neu', 'Nur das Ergebnis der Planung', app.stand === 'neu') : ''}${t('look', 'Nur ansehen, nichts ändern', app.look)}</div><button class="mehr" data-b="layers">${ic('layers')}Einzeln auswählen</button>`;
}
