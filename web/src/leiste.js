// Die Leiste unten im Editor: vier Bereiche, jeder mit Reitern. dev: Bauteile, line: Leitungen aus catalog.js, open: Türen und Fenster, room: neuer Raum.
import { DEV, LINES, OPEN } from './catalog.js';
const dev = cat => Object.keys(DEV).filter(k => DEV[k].cat === cat), line = (...cats) => Object.keys(LINES).filter(k => cats.includes(LINES[k].cat));
export const DOCK = [
  { id: 'raum', icon: 'room', name: 'Räume', tabs: [{ id: 'raum', name: 'Räume', room: true }, { id: 'open', name: 'Türen und Fenster', open: Object.keys(OPEN).filter(k => OPEN[k].kind !== 'wall') },
    { id: 'garten', name: 'Garten', garten: true, dev: ['rasen', 'terrasse_a', 'weg', 'beet', 'sockel', 'stufen', 'hochbeet', 'teich', 'pool', 'mauer', 'zaun', 'gartentor'] },
    { id: 'pflanzen', name: 'Pflanzen', dev: ['laubbaum', 'nadelbaum', 'strauch', 'hecke', 'staude', 'gras', 'kuebel'] }] },
  { id: 'strom', icon: 'plug', name: 'Elektro', std: true, tabs: [
    { id: 'dosen', name: 'Steckdosen', dev: ['steckdose', 'steckdose2', 'steckdose3', 'steckdose4', 'steckdose_fr', 'steckdose_usb', 'bodendose', 'gartendose', 'festanschluss'] },
    { id: 'kraft', name: 'Starkstrom', dev: ['wallbox', 'cee16', 'cee32', 'herd400'] },
    { id: 'schalter', name: 'Schalter', dev: ['aus', 'wechsel', 'serie', 'kreuz', 'taster', 'dimmer', 'jalousie', 'schluessel', 'melder', 'thermostat'] },
    { id: 'licht', name: 'Licht', dev: dev('licht') }, { id: 'netz', name: 'Netzwerk', dev: dev('daten') }, { id: 'eline', name: 'Leitungen', line: line('strom', 'daten'), dev: ['steig'] },
    { id: 'emehr', name: 'Weiteres', dev: ['dose', 'verteiler', 'zaehler', 'erdung', 'rauch', 'sprech', 'klingel'] }] },
  { id: 'wasser', icon: 'drop', name: 'Wasser', tabs: [
    { id: 'wasser', name: 'Anschlüsse', dev: ['kalt', 'warm', 'abfluss', 'bodenablauf', 'wmanschluss', 'aussenhahn', 'gartenhahn', 'haupthahn', 'boiler'] },
    { id: 'heizung', name: 'Heizung', dev: dev('heizung') }, { id: 'wline', name: 'Leitungen', line: line('wasser', 'heizung'), dev: ['steigw'] }] },
  { id: 'ein', icon: 'sofa', name: 'Einrichtung', tabs: [
    { id: 'kueche', name: 'Küche', dev: ['kzeile', 'kunter', 'khaenge', 'khoch', 'kinsel', 'herd', 'spuele', 'spuelm', 'kuehl', 'kuehl2', 'haube', 'mikrowelle'] },
    { id: 'wohnen', name: 'Wohnen', dev: ['sofa', 'sofa3', 'ecksofa_l', 'ecksofa_r', 'sessel', 'couchtisch', 'tvbank', 'tv', 'sideboard', 'regal', 'kamin', 'stehlampe', 'teppich', 'pflanze', 'klavier'] },
    { id: 'schlafen', name: 'Schlafen', dev: ['bett90', 'bett140', 'bett180', 'babybett', 'nachttisch', 'kleiderschrank', 'kommode'] },
    { id: 'essen', name: 'Essen', dev: ['esstisch', 'rundtisch', 'essgruppe', 'stuhl', 'barhocker', 'bank'] },
    { id: 'bad', name: 'Bad', dev: ['waschbecken', 'waschtisch', 'wc', 'bidet', 'dusche', 'wanne', 'waschm', 'trockner', 'badschrank', 'spiegelschrank'] },
    { id: 'buero', name: 'Büro', dev: ['schreibtisch', 'buerostuhl', 'aktenschrank'] },
    { id: 'gmoebel', name: 'Garten', dev: ['gartentisch', 'lounge', 'liege', 'schirm', 'pergola', 'grill', 'feuerschale', 'gartenhaus', 'sandkasten', 'trampolin', 'schaukel'] },
    { id: 'mehr', name: 'Weiteres', dev: ['garderobe', 'schuhschrank', 'spiegel', 'auto', 'sonstiges'] },
    { id: 'treppe', name: 'Treppen', dev: ['treppe'], stairs: true }] }
];
