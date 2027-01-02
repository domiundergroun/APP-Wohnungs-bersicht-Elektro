// Die Leiste unten im Editor: fünf Bereiche, jeder mit Gruppen. Erst wählt man die Gruppe, dann das Teil.
// dev: Bauteile, line: Leitungen aus catalog.js, open: Türen und Fenster, room: neuer Raum, walls: Wand einziehen oder entfernen, cmd: öffnet etwas Eigenes. Häufiges steht vorn, der Rest hinter „weitere anzeigen“.
import { DEV, LINES, OPEN } from './catalog.js';
const dev = (cat, ...not) => Object.keys(DEV).filter(k => DEV[k].cat === cat && !not.includes(k)), line = (ok, ...cats) => Object.keys(LINES).filter(k => cats.includes(LINES[k].cat) && ok(LINES[k]));
const open = ok => Object.keys(OPEN).filter(k => OPEN[k].kind !== 'wall' && ok(OPEN[k].kind === 'window' || k === 'balkon' || k === 'terrasse'));
const erde = l => !!l.erde, innen = l => !l.erde;
export const DOCK = [
  { id: 'raum', icon: 'room', name: 'Räume', tabs: [{ id: 'raum', icon: 'room', name: 'Neuer Raum', room: true }, { id: 'tuer', icon: 'door', name: 'Türen', open: open(w => !w) }, { id: 'fenster', icon: 'window', name: 'Fenster', open: open(w => w) }, { id: 'wand', icon: 'split', name: 'Wände ändern', walls: true }] },
  { id: 'strom', icon: 'plug', name: 'Elektro', tabs: [
    { id: 'dosen', icon: 'plug', name: 'Steckdosen', dev: ['steckdose', 'steckdose2', 'steckdose3', 'steckdose_usb', 'steckdose_fr', 'festanschluss', 'steckdose4', 'bodendose'] },
    { id: 'schalter', icon: 'toggle', name: 'Schalter', dev: ['aus', 'wechsel', 'serie', 'kreuz', 'taster', 'dimmer', 'jalousie', 'schluessel', 'melder', 'thermostat'] },
    { id: 'licht', icon: 'bulb', name: 'Licht', dev: dev('licht', 'wegleuchte', 'gartenstrahler') },
    { id: 'eline', icon: 'route', name: 'Leitungen', line: line(innen, 'strom', 'daten'), dev: ['steig'], lay: true },
    { id: 'netz', icon: 'net', name: 'Netzwerk', dev: dev('daten') },
    { id: 'vert', icon: 'panelbox', name: 'Verteiler', cmd: 'panel' },
    { id: 'kraft', icon: 'bolt', name: 'Starkstrom', dev: ['wallbox', 'cee16', 'cee32', 'herd400'] },
    { id: 'emehr', icon: 'dots', name: 'Weiteres', dev: ['dose', 'verteiler', 'zaehler', 'erdung', 'rauch', 'sprech', 'klingel'] }] },
  { id: 'wasser', icon: 'drop', name: 'Wasser', tabs: [
    { id: 'wasser', icon: 'tap', name: 'Anschlüsse', dev: ['kalt', 'warm', 'abfluss', 'bodenablauf', 'wmanschluss', 'aussenhahn', 'haupthahn', 'boiler'] },
    { id: 'heizung', icon: 'heater', name: 'Heizung', dev: dev('heizung') }, { id: 'wline', icon: 'route', name: 'Leitungen', line: line(innen, 'wasser', 'heizung'), dev: ['steigw'] }] },
  { id: 'ein', icon: 'sofa', name: 'Einrichtung', tabs: [
    { id: 'kueche', icon: 'pot', name: 'Küche', dev: ['kzeile', 'kunter', 'khaenge', 'khoch', 'kinsel', 'herd', 'spuele', 'spuelm', 'kuehl', 'kuehl2', 'haube', 'mikrowelle'] },
    { id: 'wohnen', icon: 'sofa', name: 'Wohnen', dev: ['sofa', 'sofa3', 'ecksofa_l', 'ecksofa_r', 'sessel', 'couchtisch', 'tvbank', 'tv', 'sideboard', 'regal', 'kamin', 'stehlampe', 'teppich', 'pflanze', 'klavier'] },
    { id: 'schlafen', icon: 'bed', name: 'Schlafen', dev: ['bett90', 'bett140', 'bett180', 'babybett', 'nachttisch', 'kleiderschrank', 'kommode'] },
    { id: 'essen', icon: 'fork', name: 'Essen', dev: ['esstisch', 'rundtisch', 'essgruppe', 'stuhl', 'barhocker', 'bank'] },
    { id: 'bad', icon: 'bath', name: 'Bad', dev: ['waschbecken', 'waschtisch', 'wc', 'bidet', 'dusche', 'wanne', 'waschm', 'trockner', 'badschrank', 'spiegelschrank'] },
    { id: 'buero', icon: 'desk', name: 'Büro', dev: ['schreibtisch', 'buerostuhl', 'aktenschrank'] },
    { id: 'mehr', icon: 'dots', name: 'Weiteres', dev: ['garderobe', 'schuhschrank', 'spiegel', 'auto', 'sonstiges'] },
    { id: 'treppe', icon: 'stairs', name: 'Treppen', dev: ['treppe'], stairs: true }] },
  { id: 'garten', icon: 'trees', name: 'Garten', tabs: [
    { id: 'terrasse', icon: 'stack', name: 'Terrasse und Sockel', dev: ['terrasse_a', 'stufen', 'sockel', 'pergola'] },
    { id: 'beete', icon: 'shovel', name: 'Beete und Wege', dev: ['hochbeet', 'beet', 'rasen', 'weg'] },
    { id: 'pflanzen', icon: 'leaf', name: 'Pflanzen', dev: ['laubbaum', 'nadelbaum', 'strauch', 'hecke', 'staude', 'gras', 'kuebel'] },
    { id: 'zaun', icon: 'fence', name: 'Zaun und Mauer', dev: ['zaun', 'mauer', 'gartentor'] },
    { id: 'gmoebel', icon: 'umb', name: 'Gartenmöbel', dev: ['gartentisch', 'lounge', 'liege', 'schirm', 'grill', 'feuerschale', 'gartenhaus', 'sandkasten', 'trampolin', 'schaukel'] },
    { id: 'teich', icon: 'waves', name: 'Teich und Pool', dev: ['teich', 'pool'] },
    { id: 'gstrom', icon: 'bolt', name: 'Strom, Licht, Wasser', dev: ['gartendose', 'wegleuchte', 'gartenstrahler', 'gartenhahn'], line: line(erde, 'strom', 'daten', 'wasser', 'heizung') }] }
];
/** So viele Kacheln stehen sofort da, bevor „weitere anzeigen“ kommt. Zwei oder weniger zu verstecken lohnt erst ab dieser Länge. */
export const short = (n, wide) => { const k = wide ? 8 : 6; return n > k + 1 ? k : n; };
