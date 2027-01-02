// Katalog aller Bauteile. mount: wall = an Wand, ceiling = Decke, floor = frei im Raum.
// w = Breite entlang der Wand, d = Tiefe, h = Höhe, z = Montagehöhe (Mitte bei Dosen, Unterkante bei Objekten) in cm.
export const CATS = {
  strom:   { name: 'Elektro',    color: '#C8501E' },
  licht:   { name: 'Licht',      color: '#B98900' },
  daten:   { name: 'Netzwerk',      color: '#1F7A4D' },
  wasser:  { name: 'Wasser',     color: '#1769B5' },
  heizung: { name: 'Heizung',    color: '#B3263A' },
  geraet:  { name: 'Geräte und Möbel', color: '#4A5568' },
  garten:  { name: 'Garten', color: '#4C7A3A' } // gehört bei den Rechten zu „Geräte und Möbel“, siehe areaOf in abgleich.js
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
add('gartendose', 'strom', 'Steckdosensäule Garten', 'floor', 14, 14, 35, 0, '<circle cx="0" cy="4" r="30"/><path d="M-16 12a16 16 0 0 1 32 0M0 -4V-16M-18 -4H18"/>', 'postsocket', { aussen: 1 });

add('lampe', 'licht', 'Deckenlampe', 'ceiling', 40, 40, 12, 0, lamp, 'ceilinglamp', { light: 1 });
add('pendel', 'licht', 'Pendelleuchte', 'ceiling', 36, 36, 90, 0, lamp + '<circle cx="0" cy="0" r="40"/>', 'pendant', { light: 1 });
add('lampenauslass', 'licht', 'Lampenanschluss Decke', 'ceiling', 8, 8, 6, 0, '<path d="M-22.6 -22.6L22.6 22.6M22.6 -22.6L-22.6 22.6"/>', 'bulb', { light: 1 });
add('spot', 'licht', 'Einbaustrahler', 'ceiling', 9, 9, 2, 0, '<circle cx="0" cy="0" r="22"/><circle cx="0" cy="0" r="8" class="f"/>', 'spot', { light: 1 });
add('wandlampe', 'licht', 'Wandleuchte', 'wall', 14, 10, 20, 180, '<circle cx="0" cy="-12" r="24"/><path d="M-17 -29L17 5M17 -29L-17 5M0 -36V-50"/>', 'walllamp', { light: 1 });
add('wandauslass', 'licht', 'Lampenanschluss Wand', 'wall', 8, 5, 8, 180, '<path d="M-17 -29L17 5M17 -29L-17 5M0 -12V-50"/>', 'bulb', { light: 1 });
add('roehre', 'licht', 'Langfeldleuchte', 'ceiling', 120, 10, 7, 0, '<rect x="-48" y="-12" width="96" height="24"/><path d="M-36 0H36"/>', 'tube', { light: 1 });
add('wegleuchte', 'licht', 'Wegleuchte', 'floor', 14, 14, 60, 0, lamp + '<path d="M0 32V48M-14 48H14"/>', 'bollard', { light: 1, aussen: 1 });
add('gartenstrahler', 'licht', 'Gartenstrahler', 'floor', 12, 14, 25, 0, '<circle cx="0" cy="8" r="20"/><path d="M-14 -6L-26 -34M0 -12V-42M14 -6L26 -34"/>', 'gardenspot', { light: 1, aussen: 1 });

add('lan', 'daten', 'Netzwerkdose', 'wall', 8, 1, 8, 30, box('LAN', 23), 'data', { n: 1 });
add('lan2', 'daten', 'Netzwerkdose 2-fach', 'wall', 8, 1, 8, 30, box('2×LAN', 18), 'data', { n: 2 });
add('tae', 'daten', 'Telefondose (TAE)', 'wall', 8, 1, 8, 30, box('TAE', 23), 'data', { n: 1 });
add('sat', 'daten', 'Antennendose TV/SAT', 'wall', 8, 1, 8, 30, box('TV', 26), 'data', { n: 2, round: 1 });
add('glasfaser', 'daten', 'Glasfaser-Anschluss', 'wall', 12, 3, 12, 60, box('GF', 26), 'plate');
// Accesspoints: über PoE kommt der Strom durchs Netzwerkkabel (poe, kein Stromkreis), der für die Steckdose hängt am Stromkreis der Dose
const waves = '<path d="M-28 -6a40 40 0 0 1 56 0M-17 7a24 24 0 0 1 34 0"/><circle cx="0" cy="19" r="5" class="f"/>';
add('wlan', 'daten', 'Accesspoint Decke (PoE)', 'ceiling', 20, 20, 4, 0, waves, 'smoke', { poe: 1, ohneStrom: 1 });
add('ap_wand', 'daten', 'Accesspoint Wand (PoE)', 'wall', 20, 5, 20, 220, waves + '<path d="M0 -24V-50"/>', 'apwall', { poe: 1, ohneStrom: 1 });
add('ap_up', 'daten', 'Accesspoint Unterputz (PoE)', 'wall', 8, 1, 8, 30, box('') + '<path d="M-20 -8a28 28 0 0 1 40 0M-11 2a16 16 0 0 1 22 0"/><circle cx="0" cy="13" r="4" class="f"/>', 'apflush', { poe: 1, ohneStrom: 1 });
add('ap_stecker', 'daten', 'Accesspoint in Steckdose', 'wall', 7, 6, 12, 30, schuko + '<path d="M-20 14a28 28 0 0 1 40 0M-11 23a16 16 0 0 1 22 0"/><circle cx="0" cy="34" r="4" class="f"/>', 'applug');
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
add('gartenhahn', 'wasser', 'Wasserzapfsäule Garten', 'floor', 14, 14, 95, 0, '<circle cx="0" cy="0" r="28"/><path d="M0 -14C14 4 10 16 0 16S-14 4 0 -14Z"/>', 'posttap', { aussen: 1 });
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
add('fbh', 'heizung', 'Fußbodenheizung (Feld)', 'floor', 200, 200, 1, 0, '<rect x="-50" y="-50" width="100" height="100" stroke-dasharray="4 3"/><path d="M-44 -40H40V-24H-40V-8H40V8H-40V24H40V40H-44"/>', 'fbh', { real: 1, under: 1 });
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
// ---- Küche und Möbel: nur zur Einrichtung, ohne Stromkreis und nie in der Materialliste (Bereich „geraet“, „ohneStrom“) ----
// satz: lässt sich aus einzelnen Schränken zusammenstellen, teile = Vorgabe [Art, Breite], Arten stehen in moebel.js. farbe, platte, griff: Vorgaben zum Ändern.
// class="m" wird im Plan in der Farbe des Möbels gefüllt. dock: dreht sich beim Setzen mit dem Rücken zur Wand. over: hängt über anderem, under: liegt darunter.
const M = (id, name, mount, w, d, h, z, sym, mesh, extra = {}) => add(id, 'geraet', name, mount, w, d, h, z, sym, mesh, { real: 1, moebel: 1, ohneStrom: 1, ...extra });
const satz = (id, name, art, teile, d, h, z, extra = {}) => M(id, name, extra.mount ?? 'wall', teile.reduce((s, t) => s + t[1], 0), d, h, z, '', 'satz', { satz: art, teile, farbe: '#F4F4F1', griff: 'stange', ...extra });
const rc = (x, y, w, h, r = 0, c = 'class="m"') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${c}/>`, el = (x, y, a, b, c = 'class="m"') => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" ${c}/>`, full = rc(-50, -50, 100, 100), ln = p => `<path d="${p}"/>`;
satz('kzeile', 'Küchenzeile', 'unter', [['spuelm', 60], ['spuele', 60], ['schub', 60], ['herd', 60], ['tuer', 40]], 60, 91, 0, { platte: 'eiche' });
satz('kunter', 'Unterschrank', 'unter', [['tuer', 60]], 60, 91, 0, { platte: 'eiche' });
satz('khaenge', 'Hängeschränke', 'haenge', [['tuer', 60], ['tuer', 60], ['tuer', 60], ['haube', 60], ['tuer', 40]], 35, 72, 145, { over: 1 });
satz('khoch', 'Hochschrank', 'hoch', [['kuehl', 60], ['ofen', 60]], 60, 217, 0);
satz('kinsel', 'Kochinsel', 'unter', [['auszug', 60], ['kochfeld', 80], ['auszug', 60]], 95, 91, 0, { mount: 'floor', platte: 'eiche' });
M('haube', 'Dunstabzugshaube', 'wall', 60, 45, 70, 155, rc(-50, -50, 100, 100, 0, 'stroke-dasharray="4 3"') + ln('M-18 -50V-10H18V-50M-50 50L-18 -10M50 50L18 -10'), 'hood', { over: 1, ohneStrom: 0 });
M('mikrowelle', 'Mikrowelle', 'wall', 50, 35, 29, 95, full + '<text x="0" y="0" font-size="40">MW</text>', 'micro', { over: 1, ohneStrom: 0 });
M('kuehl2', 'Kühlschrank 2-türig', 'wall', 91, 70, 178, 0, full + ln('M0 50V38M0 -26V26M-22 -13L22 13M22 -13L-22 13'), 'fridge2', { ohneStrom: 0 });

const seat = (n, back = 22) => { const w = 76 / n; return rc(-50, -50, 100, 100, 8) + ln(`M-38 50V${-50 + back}H38V50`) + Array.from({ length: n - 1 }, (_, i) => ln(`M${-38 + (i + 1) * w} ${-50 + back}V50`)).join(''); };
M('sofa', 'Sofa 2-Sitzer', 'floor', 165, 90, 82, 0, seat(2), 'sofa', { dock: 1, farbe: '#8A9AA0', n: 2 });
M('sofa3', 'Sofa 3-Sitzer', 'floor', 220, 92, 82, 0, seat(3), 'sofa', { dock: 1, farbe: '#8A9AA0', n: 3 });
M('ecksofa_l', 'Ecksofa, Ecke links', 'floor', 270, 180, 82, 0, '<path class="m" d="M-50 -50H50V2H-14V50H-50Z"/>' + ln('M-41 50V-38H42V2M-14 2V-38M14 2V-38'), 'corner', { dock: 1, farbe: '#8A9AA0', n: -1 });
M('ecksofa_r', 'Ecksofa, Ecke rechts', 'floor', 270, 180, 82, 0, '<path class="m" d="M50 -50H-50V2H14V50H50Z"/>' + ln('M41 50V-38H-42V2M14 2V-38M-14 2V-38'), 'corner', { dock: 1, farbe: '#8A9AA0', n: 1 });
M('sessel', 'Sessel', 'floor', 85, 85, 85, 0, seat(1), 'sofa', { dock: 1, farbe: '#B9794E', n: 1 });
M('couchtisch', 'Couchtisch', 'floor', 110, 60, 42, 0, rc(-50, -50, 100, 100, 4), 'table', { farbe: '#C79F6B' });
satz('tvbank', 'TV-Lowboard', 'schrank', [['klappe', 60], ['offen', 60], ['klappe', 60]], 42, 45, 0, { griff: 'ohne' });
satz('sideboard', 'Sideboard', 'schrank', [['tuer', 50], ['schub', 60], ['tuer', 50]], 42, 80, 0);
satz('regal', 'Regal', 'schrank', [['offen', 80]], 30, 200, 0, { farbe: '#C79F6B' });
M('kamin', 'Kaminofen', 'floor', 55, 50, 120, 0, full + ln('M0 30c-22 -10 -9 -26 0 -44c9 17 22 34 0 44Z'), 'oven', { dock: 1 });
M('stehlampe', 'Stehlampe', 'floor', 40, 40, 160, 0, el(0, 0, 50, 50) + el(0, 0, 8, 8, 'class="f"'), 'floorlamp', { farbe: '#E9E1D1' });
M('teppich', 'Teppich', 'floor', 240, 170, 1, 0, full + rc(-44, -42, 88, 84, 0, 'opacity=".5"'), 'rug', { under: 1, farbe: '#D8CDBB' });
M('pflanze', 'Pflanze', 'floor', 50, 50, 120, 0, el(0, 0, 50, 50) + ln('M0 0L0 -42M0 0L37 -20M0 0L37 22M0 0L0 42M0 0L-37 22M0 0L-37 -20'), 'plant', { farbe: '#6F9A5B' });

const bed = n => full + ln('M-50 -41H50M-50 -12H50') + (n > 1 ? rc(-44, -37, 40, 20, 4, '') + rc(4, -37, 40, 20, 4, '') : rc(-34, -37, 68, 20, 4, ''));
M('bett90', 'Einzelbett 90 × 200', 'floor', 98, 210, 90, 0, bed(1), 'bed', { dock: 1, farbe: '#C79F6B', n: 1 });
M('bett140', 'Bett 140 × 200', 'floor', 148, 210, 90, 0, bed(2), 'bed', { dock: 1, farbe: '#C79F6B', n: 2 });
M('bett180', 'Doppelbett 180 × 200', 'floor', 188, 210, 90, 0, bed(2), 'bed', { dock: 1, farbe: '#C79F6B', n: 2 });
M('babybett', 'Babybett 70 × 140', 'floor', 77, 144, 85, 0, full + rc(-36, -42, 72, 84, 6, ''), 'crib', { dock: 1, farbe: '#F4F4F1' });
M('nachttisch', 'Nachttisch', 'floor', 45, 40, 50, 0, full + ln('M-50 40H50M-12 45H12'), 'night', { dock: 1, farbe: '#C79F6B' });
satz('kleiderschrank', 'Kleiderschrank', 'schrank', [['tuer2', 100], ['spiegel', 50], ['tuer2', 100]], 60, 220, 0);
satz('kommode', 'Kommode', 'schrank', [['schub', 100]], 48, 95, 0);

const chair = rc(-50, -50, 100, 100, 14) + ln('M-50 -30H50');
M('esstisch', 'Esstisch', 'floor', 160, 90, 75, 0, rc(-50, -50, 100, 100, 3), 'table', { farbe: '#C79F6B' });
M('rundtisch', 'Esstisch rund', 'floor', 120, 120, 75, 0, el(0, 0, 50, 50), 'roundtable', { farbe: '#C79F6B' });
M('essgruppe', 'Tisch mit 4 Stühlen', 'floor', 160, 180, 75, 0, [[-32, -50], [8, -50], [-32, 26], [8, 26]].map(([x, y]) => rc(x, y, 24, 24, 4)).join('') + rc(-50, -26, 100, 52, 2), 'group', { farbe: '#C79F6B' });
M('stuhl', 'Stuhl', 'floor', 45, 50, 88, 0, chair, 'chair', { farbe: '#C79F6B' });
M('barhocker', 'Barhocker', 'floor', 38, 38, 68, 0, el(0, 0, 50, 50) + el(0, 0, 34, 34, ''), 'stool', { farbe: '#C79F6B' });
M('bank', 'Sitzbank', 'floor', 140, 38, 46, 0, full + ln('M-50 0H50'), 'table', { dock: 1, farbe: '#C79F6B' });

M('schreibtisch', 'Schreibtisch', 'floor', 160, 80, 74, 0, full + rc(-22, -40, 44, 8, 0, 'class="f"') + rc(-20, 8, 40, 20, 2, ''), 'desk', { dock: 1, farbe: '#C79F6B' });
M('buerostuhl', 'Bürostuhl', 'floor', 62, 62, 110, 0, el(0, 4, 42, 42) + ln('M-34 -34Q0 -58 34 -34'), 'office', { farbe: '#3C4347' });
satz('aktenschrank', 'Aktenschrank', 'schrank', [['tuer2', 80]], 42, 195, 0, { farbe: '#C9CDCD' });

satz('schuhschrank', 'Schuhschrank', 'schrank', [['klappe', 75]], 20, 115, 0);
M('garderobe', 'Garderobe', 'wall', 100, 30, 190, 0, full + ln('M-36 -50V-8M-12 -50V-8M12 -50V-8M36 -50V-8'), 'coat', { farbe: '#C79F6B' });
M('spiegel', 'Wandspiegel', 'wall', 60, 3, 130, 55, full, 'mirror', { over: 1, farbe: '#3C4347' });

add('waschtisch', 'wasser', 'Waschtisch mit Schrank', 'wall', 80, 48, 86, 0, full + el(0, 6, 32, 26, '') + '<circle cx="0" cy="-34" r="5"/>', 'vanity', { real: 1, moebel: 1, farbe: '#F4F4F1' });
add('bidet', 'wasser', 'Bidet', 'wall', 37, 54, 40, 0, rc(-50, -50, 100, 100, 26) + el(0, 8, 32, 28, '') + '<circle cx="0" cy="-32" r="5"/>', 'bidet', { real: 1, moebel: 1 });
satz('badschrank', 'Badschrank hoch', 'schrank', [['tuer', 40]], 35, 175, 0);
satz('spiegelschrank', 'Spiegelschrank', 'haenge', [['spiegel', 40], ['spiegel', 40]], 15, 70, 120, { over: 1, griff: 'ohne' });

M('klavier', 'Klavier', 'floor', 150, 60, 125, 0, full + ln('M-46 10H46V44H-46Z') + ln('M-30 10V30M-15 10V30M0 10V30M15 10V30M30 10V30'), 'piano', { dock: 1, farbe: '#1F2326' });
M('auto', 'Auto', 'floor', 185, 450, 150, 0, rc(-50, -50, 100, 100, 18) + ln('M-40 -22Q0 -34 40 -22L34 -8H-34ZM-34 26H34L38 38Q0 44 -38 38ZM-34 -8V26M34 -8V26'), 'car', { farbe: '#5C7C94' });

// ---- Außenbereich und Garten: stehen frei auf dem Gelände (room: null), Regeln und Flächen in garten.js ----
// garten: flaeche = Fläche mit eigener Form (form), sockel = läuft ums ganze Haus, reihe = lang und schmal mit Griffen an den Enden, teil = einzelnes Stück. fest: dort läuft man nicht durch.
const A = (id, name, garten, w, d, h, sym, mesh, extra = {}) => add(id, 'garten', name, 'floor', w, d, h, 0, sym, mesh, { real: 1, moebel: 1, ohneStrom: 1, aussen: 1, garten, ...extra });
const krone = (n, r = 44, b = 9) => { let p = ''; for (let i = 0; i < n; i++) { const a = i * 2 * Math.PI / n, e = (i + 1) * 2 * Math.PI / n, c = [Math.cos(a) * r, Math.sin(a) * r, Math.cos(e) * r, Math.sin(e) * r].map(v => v.toFixed(1)); p += `${i ? '' : `M${c[0]} ${c[1]}`}A${b * 1.6} ${b * 1.6} 0 0 1 ${c[2]} ${c[3]}`; } return `<path class="m" d="${p}Z"/>`; };
A('rasen', 'Rasen', 'flaeche', 800, 600, 2, full, '', { farbe: '#8DB068' });
A('terrasse_a', 'Terrasse', 'flaeche', 400, 300, 15, full, '', { platte: 'holz', farbe: '#C79F6B' });
A('weg', 'Weg oder Hof', 'flaeche', 400, 120, 2, full, '', { platte: 'pflaster', farbe: '#A8ABA8' });
A('beet', 'Beet', 'flaeche', 300, 100, 3, full, '', { platte: 'stauden', farbe: '#9A7B5C' });
A('teich', 'Teich', 'flaeche', 300, 200, 2, full, '', { farbe: '#7DB4C8', fest: 1 });
A('pool', 'Pool', 'flaeche', 600, 300, 3, full, '', { farbe: '#6CC4DD', fest: 1 });
A('sockel', 'Haussockel', 'sockel', 100, 4, 30, rc(-50, -50, 100, 100) + rc(-34, -34, 68, 68, 0, '') + ln('M-50 0H-34M34 0H50M0 -50V-34M0 34V50'), '', { platte: 'putz', farbe: '#9A9C98' });
A('stufen', 'Außentreppe', 'teil', 150, 60, 30, full + ln('M-50 -17H50M-50 17H50M0 40V-34M-8 -24L0 -36L8 -24'), 'gsteps', { platte: 'stein', farbe: '#B9BBB6' });
A('hochbeet', 'Hochbeet', 'teil', 200, 90, 80, full + rc(-45, -40, 90, 80, 0, '') + el(-26, 0, 12, 22, '') + el(0, 0, 12, 22, '') + el(26, 0, 12, 22, ''), 'raisedbed', { platte: 'holz', farbe: '#B08A5E', fest: 1, eckig: 1 });
A('mauer', 'Gartenmauer', 'reihe', 300, 24, 60, full + ln('M-25 -50V0M25 -50V0M-50 0H50M0 0V50'), 'gwall', { platte: 'stein', farbe: '#A9A79F', fest: 1 });
A('zaun', 'Zaun', 'reihe', 400, 8, 120, full + ln('M-50 0H50'), 'fence', { platte: 'latten', farbe: '#A9774B', fest: 1 });
A('gartentor', 'Gartentor', 'reihe', 100, 8, 120, rc(-50, -50, 12, 100) + rc(38, -50, 12, 100) + ln('M-38 0H38'), 'ggate', { platte: 'latten', farbe: '#A9774B' });
A('hecke', 'Hecke', 'reihe', 400, 60, 150, rc(-50, -50, 100, 100, 6) + ln('M-50 -20Q-38 -44 -25 -20T0 -20T25 -20T50 -20M-50 24Q-38 0 -25 24T0 24T25 24T50 24'), 'hedge', { farbe: '#5E8A4A', fest: 1 });
A('laubbaum', 'Laubbaum', 'teil', 400, 400, 550, krone(14) + el(0, 0, 5, 5, 'class="f"') + ln('M0 0L-22 -18M0 0L24 -12M0 0L6 28'), 'tree', { platte: 'gruen', farbe: '#7FA65E', over: 1, stamm: 15 });
A('nadelbaum', 'Nadelbaum', 'teil', 260, 260, 600, '<path class="m" d="M0 -50L10 -22L35 -35L22 -10L50 0L22 10L35 35L10 22L0 50L-10 22L-35 35L-22 10L-50 0L-22 -10L-35 -35L-10 -22Z"/>' + el(0, 0, 5, 5, 'class="f"'), 'conifer', { farbe: '#4F7D5A', over: 1, stamm: 14 });
A('strauch', 'Strauch', 'teil', 120, 120, 130, krone(9, 42, 13) + el(0, 0, 14, 14, ''), 'shrub', { platte: 'gruen', farbe: '#7FA65E', stamm: 25 });
A('staude', 'Blumen', 'teil', 60, 60, 60, krone(7, 36, 14) + el(0, 0, 12, 12, 'class="f"'), 'flowers', { platte: 'lavendel', farbe: '#B49BC8' });
A('gras', 'Ziergras', 'teil', 80, 80, 130, el(0, 0, 46, 46) + ln('M0 0L0 -46M0 0L33 -33M0 0L46 0M0 0L33 33M0 0L0 46M0 0L-33 33M0 0L-46 0M0 0L-33 -33'), 'grass', { farbe: '#B9B36E' });
A('kuebel', 'Kübelpflanze', 'teil', 60, 60, 120, el(0, 0, 50, 50) + el(0, 0, 30, 30, '') + ln('M0 0L0 -28M0 0L26 12M0 0L-26 12'), 'tub_plant', { farbe: '#6B7378', fest: 1 });
A('gartentisch', 'Gartentisch mit Stühlen', 'teil', 180, 190, 75, D.essgruppe.sym, 'group', { farbe: '#8A9AA0', eckig: 1 });
A('lounge', 'Gartenlounge', 'teil', 220, 85, 70, seat(3), 'glounge', { farbe: '#8A9AA0', eckig: 1 });
A('liege', 'Gartenliege', 'teil', 70, 200, 35, rc(-50, -50, 100, 100, 10) + ln('M-50 -12H50'), 'lounger', { farbe: '#E9E1D1', eckig: 1 });
A('schirm', 'Sonnenschirm', 'teil', 300, 300, 250, '<path class="m" d="M0 -50L35 -35L50 0L35 35L0 50L-35 35L-50 0L-35 -35Z"/>' + ln('M0 -50V50M-50 0H50M-35 -35L35 35M35 -35L-35 35'), 'parasol', { farbe: '#E9E1D1', over: 1 });
A('pergola', 'Überdachung', 'teil', 400, 300, 250, rc(-50, -50, 100, 100, 0, 'stroke-dasharray="5 3"') + ln('M-25 -50V50M0 -50V50M25 -50V50') + rc(-50, 44, 5, 6, 0, 'class="f"') + rc(45, 44, 5, 6, 0, 'class="f"'), 'pergola', { platte: 'lamellen', farbe: '#3C4347', over: 1, eckig: 1 });
A('gartenhaus', 'Gartenhaus', 'teil', 250, 220, 240, full + ln('M-50 0H50M-14 50V36H14V50'), 'shed', { farbe: '#A9774B', fest: 1, eckig: 1 });
A('grill', 'Grill', 'teil', 130, 60, 110, rc(-50, -50, 100, 100, 8) + el(0, 0, 22, 38, ''), 'grill', { farbe: '#3C4347', fest: 1 });
A('feuerschale', 'Feuerschale', 'teil', 80, 80, 40, el(0, 0, 50, 50) + el(0, 0, 36, 36, '') + ln('M0 22C-16 14 -6 -2 0 -18C7 -4 16 12 0 22Z'), 'firebowl', { farbe: '#8B5E45', fest: 1 });
A('sandkasten', 'Sandkasten', 'teil', 150, 150, 25, full + rc(-40, -40, 80, 80, 0, '') + '<circle cx="-16" cy="-10" r="2"/><circle cx="14" cy="4" r="2"/><circle cx="-4" cy="20" r="2"/><circle cx="18" cy="-22" r="2"/>', 'sandbox', { farbe: '#C79F6B', eckig: 1 });
A('trampolin', 'Trampolin', 'teil', 305, 305, 250, el(0, 0, 50, 50) + el(0, 0, 41, 41, ''), 'trampoline', { farbe: '#3A6A74', fest: 1 });
A('schaukel', 'Schaukel', 'teil', 240, 180, 215, ln('M-50 0H50M-50 -50V50M50 -50V50') + rc(-30, -7, 20, 14) + rc(10, -7, 20, 14), 'swing', { farbe: '#A9774B' });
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
  nyy315: { name: 'Erdkabel NYY-J 3×1,5', cat: 'strom', color: '#5B4B3A', top: 30, r: 0.7, erde: 1 },
  nyy325: { name: 'Erdkabel NYY-J 3×2,5', cat: 'strom', color: '#45372A', top: 30, r: 0.8, erde: 1 },
  nyy525: { name: 'Erdkabel NYY-J 5×2,5', cat: 'strom', color: '#2F2620', top: 30, r: 1, erde: 1 },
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
