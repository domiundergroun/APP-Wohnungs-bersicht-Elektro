// Katalog aller Bauteile. mount: wall = an Wand, ceiling = Decke, floor = frei im Raum.
// w = Breite entlang der Wand, d = Tiefe, h = Höhe, z = Montagehöhe (Mitte bei Dosen, Unterkante bei Objekten) in cm.
export const CATS = {
  strom:   { name: 'Elektro',    color: '#C8501E' },
  licht:   { name: 'Licht',      color: '#B98900' },
  daten:   { name: 'Netzwerk',      color: '#1F7A4D' },
  wasser:  { name: 'Wasser',     color: '#1769B5' },
  heizung: { name: 'Heizung',    color: '#B3263A' },
  geraet:  { name: 'Geräte',     color: '#4A5568' }
};
const D = {};
const add = (id, cat, name, mount, w, d, h, z, sym, mesh, extra = {}) =>
  (D[id] = { id, cat, name, mount, w, d, h, z, sym, mesh, ...extra });

// Symbole: Koordinaten −50…50, Wand liegt bei y = −50 (oben), Raum darunter.
const arc = '<path d="M-26 -6a26 26 0 0 1 52 0"/><path d="M0 -32V-50"/>';
const schuko = arc + '<path d="M-30 -32H30"/>';
const cap = (t, y = 24, s = 22) => `<text x="0" y="${y}" font-size="${s}">${t}</text>`;
const sw = (x = '') => `<circle cx="0" cy="0" r="13"/><path d="M0 -13V-50"/><path d="M9 -9L34 -34L44 -24"/>${x}`;
const box = (t, s = 26) => `<rect x="-34" y="-34" width="68" height="60" rx="4"/><path d="M0 -34V-50"/><text x="0" y="6" font-size="${s}">${t}</text>`;
const lamp = '<circle cx="0" cy="0" r="32"/><path d="M-22.6 -22.6L22.6 22.6M22.6 -22.6L-22.6 22.6"/>';
const tap = (f, t) => `<circle cx="0" cy="0" r="26" ${f}/><path d="M0 -26V-50"/><text x="0" y="1" font-size="22" class="t">${t}</text>`;

add('steckdose', 'strom', 'Steckdose', 'wall', 8, 1, 8, 30, schuko, 'socket', { n: 1 });
add('steckdose2', 'strom', 'Steckdose 2-fach', 'wall', 15, 1, 8, 30, schuko + cap('2'), 'socket', { n: 2 });
add('steckdose3', 'strom', 'Steckdose 3-fach', 'wall', 22, 1, 8, 30, schuko + cap('3'), 'socket', { n: 3 });
add('steckdose4', 'strom', 'Steckdose 4-fach', 'wall', 29, 1, 8, 30, schuko + cap('4'), 'socket', { n: 4 });
add('steckdose_fr', 'strom', 'Feuchtraum-Steckdose', 'wall', 8, 5, 8, 105, schuko + cap('IP44', 22, 18), 'socketfr', { n: 1 });
add('steckdose_usb', 'strom', 'Steckdose mit USB', 'wall', 8, 1, 8, 30, schuko + cap('USB', 22, 18), 'socket', { n: 1 });
add('bodendose', 'strom', 'Bodensteckdose', 'floor', 14, 14, 1, 0, '<rect x="-30" y="-30" width="60" height="60" rx="4"/><path d="M-16 8a16 16 0 0 1 32 0M0 -8V-18M-18 -8H18"/>', 'floorbox');
add('herd400', 'strom', 'Herdanschluss 400 V', 'wall', 8, 2, 8, 60, box('400V', 20), 'plate');
add('cee16', 'strom', 'CEE-Steckdose 16 A', 'wall', 8, 9, 13, 110, arc + '<path d="M-30 -32H30M-12 -32V-41M12 -32V-41"/>' + cap('CEE16', 22, 19), 'cee');
add('cee32', 'strom', 'CEE-Steckdose 32 A', 'wall', 10, 10, 15, 110, arc + '<path d="M-30 -32H30M-12 -32V-41M12 -32V-41"/>' + cap('CEE32', 22, 19), 'cee');
add('wallbox', 'strom', 'Wallbox 11 kW', 'wall', 26, 12, 40, 110, box('EV', 28), 'wallbox');
add('festanschluss', 'strom', 'Festanschluss / Auslass', 'wall', 8, 1, 8, 105, '<circle cx="0" cy="-8" r="9" class="f"/><path d="M0 -17V-50"/>', 'plate');
add('aus', 'strom', 'Schalter (Aus)', 'wall', 8, 1, 8, 105, sw(), 'switch', { n: 1, sw: 1 });
add('wechsel', 'strom', 'Wechselschalter', 'wall', 8, 1, 8, 105, sw('<path d="M-9 9L-34 34L-44 24"/>'), 'switch', { n: 1, sw: 1 });
add('serie', 'strom', 'Serienschalter', 'wall', 8, 1, 8, 105, sw('<path d="M-9 -9L-34 -34L-44 -24"/>'), 'switch', { n: 2, sw: 1 });
add('kreuz', 'strom', 'Kreuzschalter', 'wall', 8, 1, 8, 105, sw('<path d="M-9 -9L-34 -34M9 9L34 34M-9 9L-34 34"/>'), 'switch', { n: 1, sw: 1 });
add('taster', 'strom', 'Taster', 'wall', 8, 1, 8, 105, '<circle cx="0" cy="0" r="22"/><circle cx="0" cy="0" r="9" class="f"/><path d="M0 -22V-50"/>', 'switch', { n: 1, sw: 1 });
add('dimmer', 'strom', 'Dimmer', 'wall', 8, 1, 8, 105, sw('<path d="M-22 34H22L22 20Z"/>'), 'dimmer', { sw: 1 });
add('jalousie', 'strom', 'Rollladenschalter', 'wall', 8, 1, 8, 105, box('↕', 34), 'switch', { n: 2 });
add('schluessel', 'strom', 'Schlüsselschalter', 'wall', 8, 2, 8, 105, box('⚿', 30), 'plate');
add('melder', 'strom', 'Bewegungsmelder', 'wall', 9, 6, 9, 220, box('PIR', 22), 'pir');
add('dose', 'strom', 'Abzweigdose', 'wall', 10, 1, 10, 225, '<circle cx="0" cy="-8" r="20"/><circle cx="0" cy="-8" r="5" class="f"/><path d="M0 -28V-50"/>', 'plate');
add('verteiler', 'strom', 'Sicherungskasten', 'wall', 36, 10, 60, 120, '<rect x="-46" y="-50" width="92" height="44"/><path d="M-46 -6L46 -50V-6Z" class="f"/>', 'panel', { real: 1 });
add('zaehler', 'strom', 'Zählerschrank', 'wall', 55, 21, 110, 70, '<rect x="-46" y="-50" width="92" height="60"/><text x="0" y="-18" font-size="26">kWh</text>', 'panel', { real: 1 });
add('steig', 'strom', 'Deckendurchbruch Elektro', 'floor', 8, 8, 1, 0, '<circle cx="0" cy="0" r="30"/><path d="M0 24V-24M-13 -9L0 -24L13 -9"/>', 'riser', { riser: 1 });
add('erdung', 'strom', 'Potentialausgleich', 'wall', 12, 3, 5, 30, '<path d="M0 -50V-6M-30 -6H30M-19 6H19M-8 18H8"/>', 'plate');
add('rauch', 'strom', 'Rauchmelder', 'ceiling', 11, 11, 4, 0, '<circle cx="0" cy="0" r="32"/><text x="0" y="1" font-size="24">RM</text>', 'smoke');
add('thermostat', 'strom', 'Raumthermostat', 'wall', 8, 2, 8, 150, box('ϑ', 34), 'thermostat');
add('sprech', 'strom', 'Türsprechanlage', 'wall', 13, 3, 20, 145, '<rect x="-24" y="-34" width="48" height="64" rx="4"/><path d="M0 -34V-50M-12 -20H12M-12 -11H12"/><circle cx="0" cy="12" r="7"/>', 'intercom');
add('klingel', 'strom', 'Klingel / Gong', 'wall', 12, 4, 12, 210, '<path d="M-26 6a26 26 0 0 1 52 0ZM0 -20V-50"/>', 'plate');

add('lampe', 'licht', 'Deckenlampe', 'ceiling', 40, 40, 12, 0, lamp, 'ceilinglamp', { light: 1 });
add('pendel', 'licht', 'Pendelleuchte', 'ceiling', 36, 36, 90, 0, lamp + '<circle cx="0" cy="0" r="40"/>', 'pendant', { light: 1 });
add('lampenauslass', 'licht', 'Lampenanschluss Decke', 'ceiling', 8, 8, 6, 0, '<path d="M-22.6 -22.6L22.6 22.6M22.6 -22.6L-22.6 22.6"/>', 'bulb', { light: 1 });
add('spot', 'licht', 'Einbaustrahler', 'ceiling', 9, 9, 2, 0, '<circle cx="0" cy="0" r="22"/><circle cx="0" cy="0" r="8" class="f"/>', 'spot', { light: 1 });
add('wandlampe', 'licht', 'Wandleuchte', 'wall', 14, 10, 20, 180, '<circle cx="0" cy="-12" r="24"/><path d="M-17 -29L17 5M17 -29L-17 5M0 -36V-50"/>', 'walllamp', { light: 1 });
add('wandauslass', 'licht', 'Lampenanschluss Wand', 'wall', 8, 5, 8, 180, '<path d="M-17 -29L17 5M17 -29L-17 5M0 -12V-50"/>', 'bulb', { light: 1 });
add('roehre', 'licht', 'Langfeldleuchte', 'ceiling', 120, 10, 7, 0, '<rect x="-48" y="-12" width="96" height="24"/><path d="M-36 0H36"/>', 'tube', { light: 1 });

add('lan', 'daten', 'Netzwerkdose', 'wall', 8, 1, 8, 30, box('LAN', 23), 'data', { n: 1 });
add('lan2', 'daten', 'Netzwerkdose 2-fach', 'wall', 8, 1, 8, 30, box('2×LAN', 18), 'data', { n: 2 });
add('tae', 'daten', 'Telefondose (TAE)', 'wall', 8, 1, 8, 30, box('TAE', 23), 'data', { n: 1 });
add('sat', 'daten', 'Antennendose TV/SAT', 'wall', 8, 1, 8, 30, box('TV', 26), 'data', { n: 2, round: 1 });
add('glasfaser', 'daten', 'Glasfaser-Anschluss', 'wall', 12, 3, 12, 60, box('GF', 26), 'plate');
add('wlan', 'daten', 'WLAN-Access-Point', 'ceiling', 20, 20, 4, 0, '<path d="M-28 -6a40 40 0 0 1 56 0M-17 7a24 24 0 0 1 34 0"/><circle cx="0" cy="19" r="5" class="f"/>', 'smoke');
add('router', 'daten', 'Router', 'wall', 25, 5, 18, 120, box('WLAN', 19), 'router');
add('netzschrank', 'daten', 'Netzwerkschrank', 'wall', 60, 45, 50, 150, '<rect x="-46" y="-46" width="92" height="80"/><text x="0" y="-4" font-size="26">RACK</text>', 'rack', { real: 1 });
add('lautsprecher', 'daten', 'Lautsprecherdose', 'wall', 8, 1, 8, 30, box('LS', 26), 'data', { n: 2, round: 1 });
add('kamera', 'daten', 'Kamera', 'wall', 8, 12, 8, 230, box('CAM', 22), 'pir');

add('kalt', 'wasser', 'Kaltwasseranschluss', 'wall', 6, 6, 6, 55, tap('', 'K'), 'valve', { tint: '#2F86D6' });
add('warm', 'wasser', 'Warmwasseranschluss', 'wall', 6, 6, 6, 55, tap('', 'W'), 'valve', { tint: '#D33A3A' });
add('abfluss', 'wasser', 'Abfluss Wand', 'wall', 8, 5, 8, 50, tap('', 'A'), 'drain');
add('bodenablauf', 'wasser', 'Bodenablauf', 'floor', 15, 15, 1, 0, '<rect x="-30" y="-30" width="60" height="60"/><path d="M-30 -30L30 30M30 -30L-30 30"/>', 'floordrain');
add('wmanschluss', 'wasser', 'Waschmaschinenanschluss', 'wall', 10, 8, 10, 90, tap('', 'WM'), 'valve', { tint: '#2F86D6' });
add('aussenhahn', 'wasser', 'Wasserhahn', 'wall', 6, 12, 8, 60, tap('', 'H'), 'valve', { tint: '#9AA3AD' });
add('haupthahn', 'wasser', 'Hauptwasserhahn / Zähler', 'wall', 30, 12, 16, 80, box('m³', 26), 'meter');
add('steigw', 'wasser', 'Deckendurchbruch Wasser und Heizung', 'floor', 12, 12, 1, 0, '<circle cx="0" cy="0" r="30"/><path d="M0 24V-24M-13 -9L0 -24L13 -9"/>', 'riser', { riser: 1 });
add('waschbecken', 'wasser', 'Waschbecken', 'wall', 60, 46, 16, 70, '<rect x="-50" y="-50" width="100" height="100" rx="18"/><ellipse cx="0" cy="8" rx="34" ry="28"/><circle cx="0" cy="-32" r="5"/>', 'basin', { real: 1 });
add('wc', 'wasser', 'WC', 'wall', 38, 56, 42, 0, '<rect x="-46" y="-50" width="92" height="20"/><ellipse cx="0" cy="10" rx="44" ry="39"/>', 'wc', { real: 1 });
add('dusche', 'wasser', 'Dusche', 'wall', 90, 90, 210, 0, '<rect x="-50" y="-50" width="100" height="100"/><path d="M-50 -50L50 50M50 -50L-50 50" opacity=".4"/><circle cx="0" cy="0" r="6"/>', 'shower', { real: 1 });
add('wanne', 'wasser', 'Badewanne', 'wall', 170, 75, 56, 0, '<rect x="-50" y="-50" width="100" height="100" rx="3"/><rect x="-46" y="-40" width="92" height="80" rx="16"/><circle cx="-36" cy="0" r="3"/>', 'tub', { real: 1 });
add('spuele', 'wasser', 'Küchenspüle', 'wall', 80, 60, 90, 0, '<rect x="-50" y="-50" width="100" height="100"/><rect x="-42" y="-30" width="44" height="66" rx="8"/><path d="M12 -24V32M22 -24V32M32 -24V32"/>', 'sink', { real: 1 });
add('boiler', 'wasser', 'Boiler / Durchlauferhitzer', 'wall', 40, 25, 60, 130, '<rect x="-48" y="-50" width="96" height="90" rx="6"/><text x="0" y="-4" font-size="30">DLE</text>', 'boiler', { real: 1 });

add('heizkoerper', 'heizung', 'Heizkörper', 'wall', 100, 10, 60, 12, '<rect x="-50" y="-44" width="100" height="88"/><path d="M-36 -44V44M-24 -44V44M-12 -44V44M0 -44V44M12 -44V44M24 -44V44M36 -44V44"/>', 'radiator', { real: 1 });
add('handtuch', 'heizung', 'Handtuchheizkörper', 'wall', 50, 8, 120, 60, '<rect x="-50" y="-44" width="100" height="88"/><path d="M-50 0H50"/>', 'towel', { real: 1 });
add('therme', 'heizung', 'Heiztherme', 'wall', 45, 35, 75, 120, '<rect x="-48" y="-50" width="96" height="96"/><path d="M0 24c-24 -10 -10 -28 0 -46c10 18 24 36 0 46Z"/>', 'boiler', { real: 1 });
add('hkv', 'heizung', 'Heizkreisverteiler', 'wall', 70, 12, 60, 30, '<rect x="-48" y="-50" width="96" height="96"/><text x="0" y="0" font-size="26">HKV</text>', 'panel', { real: 1 });
add('fbh', 'heizung', 'Fußbodenheizung (Feld)', 'floor', 200, 200, 1, 0, '<rect x="-50" y="-50" width="100" height="100" stroke-dasharray="4 3"/><path d="M-44 -40H40V-24H-40V-8H40V8H-40V24H40V40H-44"/>', 'fbh', { real: 1 });
add('waermepumpe', 'heizung', 'Wärmepumpe', 'floor', 110, 45, 90, 0, '<rect x="-50" y="-50" width="100" height="100"/><circle cx="-14" cy="0" r="28"/><text x="32" y="2" font-size="20">WP</text>', 'ac', { real: 1 });
add('klima', 'heizung', 'Klimagerät', 'wall', 85, 22, 29, 210, '<rect x="-50" y="-50" width="100" height="90"/><path d="M-40 20H40"/>', 'ac', { real: 1 });

add('herd', 'geraet', 'Herd / Backofen', 'wall', 60, 60, 90, 0, '<rect x="-50" y="-50" width="100" height="100"/><circle cx="-22" cy="-20" r="15"/><circle cx="22" cy="-20" r="11"/><circle cx="-22" cy="20" r="11"/><circle cx="22" cy="20" r="15"/>', 'stove', { real: 1 });
add('spuelm', 'geraet', 'Geschirrspüler', 'wall', 60, 60, 85, 0, '<rect x="-50" y="-50" width="100" height="100"/><text x="0" y="0" font-size="30">GS</text>', 'whitebox', { real: 1 });
add('waschm', 'geraet', 'Waschmaschine', 'wall', 60, 60, 85, 0, '<rect x="-50" y="-50" width="100" height="100"/><circle cx="0" cy="0" r="30"/><text x="0" y="0" font-size="24">WM</text>', 'washer', { real: 1 });
add('trockner', 'geraet', 'Trockner', 'wall', 60, 60, 85, 0, '<rect x="-50" y="-50" width="100" height="100"/><circle cx="0" cy="0" r="30"/><text x="0" y="0" font-size="24">TR</text>', 'washer', { real: 1 });
add('kuehl', 'geraet', 'Kühlschrank', 'wall', 60, 65, 180, 0, '<rect x="-50" y="-50" width="100" height="100"/><path d="M0 -26V26M-22 -13L22 13M22 -13L-22 13"/>', 'fridge', { real: 1 });
add('tv', 'geraet', 'Fernseher', 'wall', 123, 6, 71, 90, '<rect x="-50" y="-50" width="100" height="100"/>', 'tv', { real: 1 });
add('treppe', 'geraet', 'Treppe', 'floor', 100, 300, 280, 0, '<rect x="-50" y="-50" width="100" height="100"/><path d="M-50 -37H50M-50 -25H50M-50 -12H50M-50 0H50M-50 12H50M-50 25H50M-50 37H50M0 44V-44M-10 -36L0 -46L10 -36"/>', 'stairs', { real: 1 });
add('sonstiges', 'geraet', 'Sonstiger Anschluss', 'wall', 8, 2, 8, 105, box('?', 32), 'plate');
export const DEV = D;
// Ohne Strom: kein Stromkreis, weder im Eigenschaftenfeld noch im Verteiler. Merkmal ohneStrom im Katalog, Wasseranschlüsse gehören von sich aus dazu.
for (const id of ['treppe', 'steig', 'heizkoerper', 'fbh', 'erdung', 'lan', 'lan2', 'tae', 'sat', 'lautsprecher']) D[id].ohneStrom = 1;
for (const t of Object.values(D)) if (t.cat === 'wasser' && t.id !== 'boiler') t.ohneStrom = 1;
export const hasCircuit = type => !!D[type] && !D[type].ohneStrom;
/** Stromkreis eines Bauteils. Was in älteren Projekten an einem Teil ohne Strom eingetragen war, zählt nicht. */
export const circuitOf = d => (hasCircuit(d.type) ? d.circuit ?? '' : '');

export const OPEN = {
  tuer:      { name: 'Tür', w: 88.5, h: 201, sill: 0, kind: 'door' },
  tuer2:     { name: 'Doppeltür', w: 150, h: 201, sill: 0, kind: 'door' },
  schiebe:   { name: 'Schiebetür', w: 88.5, h: 201, sill: 0, kind: 'door' },
  haustuer:  { name: 'Haustür', w: 101, h: 210, sill: 0, kind: 'door' },
  durchgang: { name: 'Durchgang', w: 100, h: 210, sill: 0, kind: 'door' },
  fenster:   { name: 'Fenster', w: 100, h: 125, sill: 90, kind: 'window' },
  fenster2:  { name: 'Fenster 2-flügelig', w: 160, h: 125, sill: 90, kind: 'window' },
  balkon:    { name: 'Balkontür', w: 90, h: 215, sill: 0, kind: 'window' },
  terrasse:  { name: 'Terrassentür', w: 180, h: 215, sill: 0, kind: 'window' },
  // Wandstück, das beim Umbau wegkommt (bau: 'weg') oder neu entsteht (ohne bau). Immer so hoch wie der Raum.
  wand:      { name: 'Wand', w: 100, h: 250, sill: 0, kind: 'wall' }
};
// Bestand und Umbau: Feld „bau“ an Bauteilen, Öffnungen und Leitungen. Fehlt es, ist das Teil neu.
export const BAU = { alt: { name: 'Bestand', color: '#7B8991' }, weg: { name: 'Kommt weg', color: '#C99700' }, neu: { name: 'Neu', color: '#CF3329' } };
// z: Standard-Verlegehöhe; 'top' = Abstand unter Decke
export const LINES = {
  nym315: { name: 'Strom NYM-J 3×1,5', cat: 'strom', color: '#D9531E', top: 30, r: 0.5 },
  nym515: { name: 'Strom NYM-J 5×1,5', cat: 'strom', color: '#A83E12', top: 30, r: 0.6 },
  nym325: { name: 'Strom NYM-J 3×2,5', cat: 'strom', color: '#E8871E', top: 30, r: 0.6 },
  nym525: { name: 'Strom NYM-J 5×2,5', cat: 'strom', color: '#7A2E0E', top: 30, r: 0.8 },
  nym56:  { name: 'Strom NYM-J 5×6', cat: 'strom', color: '#8E2A5B', top: 30, r: 1 },
  cat7:   { name: 'Netzwerk Cat 7', cat: 'daten', color: '#1F9D5B', z: 15, dash: '10 5', r: 0.5 },
  tel:    { name: 'Telefon J-Y(St)Y', cat: 'daten', color: '#6B9E1F', z: 15, dash: '3 4', r: 0.4 },
  koax:   { name: 'Koax TV/SAT', cat: 'daten', color: '#0F766E', z: 15, dash: '10 4 2 4', r: 0.5 },
  rohr:   { name: 'Leerrohr M25', cat: 'strom', color: '#7C6F64', z: 15, dash: '14 6', r: 1.25 },
  kalt:   { name: 'Kaltwasser', cat: 'wasser', color: '#1B7FD4', z: 5, r: 1.2 },
  warm:   { name: 'Warmwasser', cat: 'wasser', color: '#D63A5A', z: 9, r: 1.2 },
  abw:    { name: 'Abwasser DN 50', cat: 'wasser', color: '#6B4F3A', z: 3, r: 2.5 },
  vor:    { name: 'Heizung Vorlauf', cat: 'heizung', color: '#C4182F', z: 6, r: 1 },
  rueck:  { name: 'Heizung Rücklauf', cat: 'heizung', color: '#4457C9', z: 3, dash: '10 4', r: 1 },
  gas:    { name: 'Gas', cat: 'heizung', color: '#C9A200', z: 20, r: 1.2 }
};
export const FLOORS = { parkett: 'Parkett', dielen: 'Helle Dielen', fliesen: 'Fliesen hell', fliesen2: 'Fliesen dunkel', teppich: 'Teppich', beton: 'Beton / Estrich' };
export const WALLS = ['#F6F3EC', '#FFFFFF', '#E4EAE6', '#D7E1E8', '#EBDDCB', '#E9D3CF', '#C5CFC0', '#B9BEC6'];
export const ROOMS = ['Wohnzimmer', 'Schlafzimmer', 'Küche', 'Bad', 'Flur', 'Kinderzimmer', 'Arbeitszimmer', 'Esszimmer', 'Gäste-WC', 'Abstellraum', 'Keller', 'Garage'];
export const floorFor = name => /bad|wc|küche|kueche|dusch|hauswirt|wasch/i.test(name) ? 'fliesen' : /flur|diele|eingang/i.test(name) ? 'fliesen2'
  : /keller|garage|abstell|heiz/i.test(name) ? 'beton' : /schlaf|kinder/i.test(name) ? 'dielen' : 'parkett';
