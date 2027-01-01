import { layPower, layBetween, needsPower } from './verlegen.js';
import { newProject, addRoom, rect, lshape, addDevice, addOpening, byId, devPos, hzOf, stdPlace, STD } from './model.js';
export function demoProject() {
  const p = newProject('Beispielwohnung'), f = p.floors[0];
  const R = (name, pts) => addRoom(f, { name, pts, height: 255 });
  R('Wohnzimmer', rect(0, 0, 480, 420));
  R('Küche', rect(491.5, 0, 300, 270));
  R('Flur', lshape(0, 431.5, 791.5, 150, 0.0001, 0.0001).filter((_, i) => i !== 2 && i !== 3).slice(0, 4));
  R('Schlafzimmer', rect(0, 593, 400, 360));
  R('Bad', rect(411.5, 593, 240, 260));
  f.rooms[2].pts = [{ x: 0, y: 431.5 }, { x: 491.5, y: 431.5 }, { x: 491.5, y: 281.5 }, { x: 791.5, y: 281.5 }, { x: 791.5, y: 581.5 }, { x: 0, y: 581.5 }];
  const O = (t, x, y, m = {}) => Object.assign(addOpening(f, t, { x, y }), m);
  O('tuer2', 240, 419); O('tuer', 640, 269, { hinge: 1 }); O('tuer', 200, 594); O('tuer', 540, 594, { hinge: 1 }); O('haustuer', 790, 430);
  O('terrasse', 240, 1); O('fenster2', 1, 210); O('fenster', 640, 1, { w: 120 }); O('fenster2', 200, 952); O('fenster', 540, 852, { w: 70, h: 80, sill: 130 });
  const V = (t, x, y, m) => addDevice(f, t, { x, y }, m);
  V('verteiler', 400, 433);
  [V('pendel', 240, 210), V('lampe', 640, 135), V('lampe', 200, 510), V('lampe', 640, 430), V('lampe', 200, 770), V('spot', 480, 660), V('spot', 580, 660), V('spot', 480, 780), V('spot', 580, 780)];
  V('serie', 340, 419); V('aus', 710, 269); V('wechsel', 275, 594); V('aus', 470, 594);
  V('wechsel', 60, 433); V('wechsel', 789, 510); V('dimmer', 2, 640);
  V('steckdose3', 478, 120); V('steckdose2', 478, 330); V('steckdose', 2, 60); V('steckdose2', 2, 380);
  V('steckdose2', 500, 1, { z: 115 }); V('steckdose2', 730, 1, { z: 115 }); V('steckdose2', 2, 720); V('steckdose2', 2, 900); V('steckdose', 398, 760);
  V('steckdose_fr', 414, 650, { z: 115 }); V('steckdose', 100, 580);
  V('tv', 478, 210); const lan = V('lan2', 478, 165); V('sat', 478, 255); const tae = V('tae', 493, 325); const rt = V('router', 493, 375); V('lan', 2, 935); V('wlan', 330, 510);
  V('sprech', 720, 580); V('rauch', 330, 330); V('rauch', 300, 700); V('rauch', 420, 520); V('thermostat', 140, 419);
  const h1 = V('heizkoerper', 2, 210, { w: 140 }), h2 = V('heizkoerper', 200, 951, { w: 120 }); V('handtuch', 650, 640);
  const bk = V('waschbecken', 413, 740); V('wc', 460, 851); V('dusche', 605, 851); 
  V('spuele', 560, 1); V('herd', 789, 120); V('spuelm', 493, 60, {}); V('kuehl', 789, 225); V('herd400', 789, 120);
  V('teppich', 250, 210, { rot: 90 }); V('sofa3', 135, 210, { rot: 270 }); V('couchtisch', 260, 210, { rot: 90 }); V('bett180', 295, 800, { rot: 90 });
  const kw = V('kalt', 550, 1), ww = V('warm', 570, 1); V('abfluss', 560, 1);
  const line = (type, pts, extra = {}) => f.lines.push({ id: 'l' + f.lines.length + p.id.slice(0, 8), type, note: '', pts: pts.map(q => (q.id ? { ...xy(q), dev: q.id } : { x: q[0], y: q[1] })), ...extra });
  const xy = d => { const q = devPos(f, d); return { x: q.x, y: q.y }; };
  // Schalter auf den üblichen Platz neben der Tür (DIN 18015-3)
  for (const d of f.devices) if (hzOf(d.type) === 'schalter') { const r = byId(f.rooms, d.room), q = stdPlace(f, r, d.edge, d.off, d.type, d.z, STD, 60); if (q) d.off = q.off; }
  // Stromkreise Raum für Raum, passend zur Vorlage im Verteiler
  const kreis = { Küche: 'F2', Wohnzimmer: 'F4', Bad: 'F7', Schlafzimmer: 'F9', Flur: 'F11' };
  for (const d of f.devices) if (needsPower(d)) d.circuit = d.type === 'herd400' ? 'F1' : kreis[byId(f.rooms, d.room)?.name] ?? '';
  layPower(f); layBetween(f, 'cat7', rt, lan, 'Router zum Fernseher');
  line('tel', [tae, rt]);
  line('kalt', [bk, [413.5, 430], [560, 430], [560, 60], kw]); line('warm', [bk, [412, 748], [418.5, 748], [418.5, 440], [570, 440], [570, 60], ww]);
  line('vor', [h2, [200, 935], [100, 935], [100, 210], h1]); line('rueck', [h2, [208, 952], [208, 925], [110, 925], [110, 218], [1, 218], h1]);
  return p;
}
