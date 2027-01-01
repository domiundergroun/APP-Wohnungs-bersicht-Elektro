// Prüft die Elektroplanung eines Geschosses: Lage und Höhe nach DIN 18015-3, Abstände im Bad nach DIN VDE 0100-701. Ohne Oberfläche.
import { DEV } from './catalog.js';
import { NORM, REACH, lockDir, workRoom } from './norm.js';
import { byId, devPos, measure, stdPlace, stdSpots, wallHoles, hzOf, lineLength, STD } from './model.js';
import { isPower, sourceOf } from './verlegen.js';
import { phaseFloor, floating } from './umbau.js';
import { fmt } from './util.js';

const cm = v => fmt(v, v % 1 ? 1 : 0), isSocket = d => d.type.startsWith('steckdose') || d.type === 'bodendose';
/** Abstand eines Punktes zur Grundfläche eines Bauteils an der Wand. */
function gap(f, tub, p) { const q = devPos(f, tub), t = DEV[tub.type], v = { x: p.x - q.x, y: p.y - q.y }, along = Math.abs(v.x * q.n.y - v.y * q.n.x) - (tub.w ?? t.w) / 2, deep = v.x * q.n.x + v.y * q.n.y; return Math.hypot(Math.max(0, along), Math.max(0, deep - (tub.d ?? t.d), -deep)); }

/** Weg vom Verteiler zu jedem Bauteil: Länge in cm mit allen senkrechten Stücken und Anteil am erlaubten Spannungsfall bei 16 A (1 = ausgeschöpft). */
export function reach(f) {
  const box = sourceOf(f), out = new Map(); if (!box) return out; const holes = wallHoles(f), next = new Map(), link = (a, b, len, type) => { if (!next.has(a)) next.set(a, []); next.get(a).push([b, len, type]); };
  for (const l of f.lines) if (isPower(l) && l.bau !== 'weg') { let i = l.pts.findIndex(q => q.dev); for (let j = i + 1; i >= 0 && j < l.pts.length; j++) if (l.pts[j].dev) { const len = lineLength(f, { ...l, pts: l.pts.slice(i, j + 1) }, holes); link(l.pts[i].dev, l.pts[j].dev, len, l.type); link(l.pts[j].dev, l.pts[i].dev, len, l.type); i = j; } }
  const todo = [[box.id, 0, 0]]; while (todo.length) { todo.sort((a, b) => a[1] - b[1]); const [id, len, use] = todo.shift(); if (out.has(id)) continue; out.set(id, { len, use }); for (const [to, l, t] of next.get(id) ?? []) if (!out.has(to)) todo.push([to, len + l, use + l / 100 / (REACH[t] ?? 17)]); }
  return out;
}

/** Geprüft wird der Stand nach dem Umbau. Am Bestand zählen nur die Schutzbereiche im Bad, Höhen und Abstände genießen Bestandsschutz. Ergebnis: [{dev, bad, text, why, fix?}]. bad = Sicherheit im Bad, sonst Empfehlung. fix ändert das Bauteil. */
export function checkFloor(all, std = STD) {
  const f = phaseFloor(all, 'neu'), out = [...floating(all)].map(dev => ({ dev, text: `${DEV[dev.type].name} sitzt auf einer Wand, die wegkommt`, why: 'An eine andere Wand ziehen oder als „Kommt weg“ kennzeichnen' })), holes = wallHoles(f), tubs = f.devices.filter(d => d.type === 'dusche' || d.type === 'wanne');
  for (const d of f.devices) {
    const r = byId(f.rooms, d.room), t = DEV[d.type]; if (!r) continue;
    if ((isSocket(d) || d.type.startsWith('cee')) && d.z < NORM.nassHoch) for (const b of tubs) if (b.room === d.room) { const g = gap(f, b, devPos(f, d)); if (g < NORM.nass) { out.push({ dev: d, bad: true, text: `${t.name} nur ${cm(Math.round(g))} cm neben ${b.type === 'dusche' ? 'der Dusche' : 'der Wanne'}`, why: 'Mindestens 60 cm Abstand bis 2,25 m Höhe (DIN VDE 0100-701)' }); break; } }
    if (d.edge == null || t.real || d.bau) continue; const m = measure(f, d, holes), e = `${r.id}:${m.e}`;
    if (t.sw && hzOf(d.type) === 'schalter') {
      const doors = (holes[e] ?? []).filter(h => h.o.type !== 'terrasse' && (h.o.type === 'tuer' || h.o.type === 'tuer2' || h.o.type === 'haustuer' || h.o.type === 'schiebe')).map(h => (m.b <= h.x0 + .5 ? { h, dir: -1, dist: h.x0 - m.b } : { h, dir: 1, dist: m.a - h.x1 })).filter(q => q.dist >= -.5 && q.dist <= 60).sort((a, b) => a.dist - b.dist), q = doors[0];
      if (q) { const lock = lockDir(q.h), wrong = lock && lock !== q.dir, near = q.dist >= NORM.rand[0] - .05 && q.dist <= NORM.rand[1] + .05;
        const s = (wrong || !near) && stdSpots(f, r, m.e, d.type, d.z, std).filter(c => c.by === 'tuer' && (c.ref === q.h.x0 || c.ref === q.h.x1)).map(c => stdPlace(f, r, m.e, c.off, d.type, d.z, std, 35, d)).filter(Boolean).sort((a, b) => Math.abs(a.off - d.off) - Math.abs(b.off - d.off))[0], fix = s ? { off: s.off } : undefined;
        // Zweiter Schalter im selben Rahmen rückt weiter weg, das ist richtig so
        const mate = f.devices.some(o => o !== d && o.room === d.room && o.edge === d.edge && Math.abs(o.z - d.z) < 7 && !DEV[o.type].real && Math.abs(o.off - d.off) < ((o.w ?? DEV[o.type].w) + t.w) / 2 + 1);
        if (wrong) out.push({ dev: d, text: `${t.name} sitzt an der Scharnierseite der Tür`, why: 'Bei einflügeligen Türen gehört er an die Schlossseite', fix }); else if (!near && !mate) out.push({ dev: d, text: `${t.name} ${cm(Math.max(0, q.dist))} cm neben der Tür`, why: 'Die senkrechte Zone liegt 10 bis 30 cm neben der Tür', fix }); }
      if (d.z > NORM.schalter + .05 || d.z < 80) out.push({ dev: d, text: `${t.name} auf ${cm(d.z)} cm Höhe`, why: 'Die Mitte liegt höchstens auf 105 cm, barrierefrei auf 85 cm', fix: { z: Math.min(std.schalter, NORM.schalter), hz: std.schalter <= NORM.schalter ? 'schalter' : undefined } });
    } else if (isSocket(d)) {
      const [a, b] = NORM.unten, [c, e2] = NORM.mitte, above = d.z >= c && d.z <= e2, wet = d.type === 'steckdose_fr' || /bad|wc|dusch/i.test(r.name);
      if (!(d.z >= a && d.z <= b) && !(above && (wet || workRoom(r, f.devices)))) out.push({ dev: d, text: `${t.name} auf ${cm(d.z)} cm Höhe`, why: above ? 'Die mittlere Zone gibt es nur über Arbeitsflächen, sonst 15 bis 45 cm' : 'Üblich sind 15 bis 45 cm, über Arbeitsflächen 100 bis 130 cm', fix: workRoom(r, f.devices) && d.z > 70 ? { z: std.arbeit, hz: 'arbeit' } : { z: std.dose, hz: 'dose' } });
    }
  }
  return out.sort((a, b) => !!b.bad - !!a.bad);
}
export const applyFix = (f, list, move) => { for (const { dev, fix } of list) if (fix) move(f, dev, () => { Object.assign(dev, fix); if ('hz' in fix && !fix.hz) delete dev.hz; }); };
/** Alles zurechtrücken, was sich selbst lösen lässt. Nach jedem Schritt wird neu geprüft, damit zwei Bauteile nicht auf denselben Platz rücken. */
export function fixAll(f, std, may, move) { const tried = new Set(); let n = 0; for (;;) { const q = checkFloor(f, std).find(q => q.fix && !tried.has(q.dev.id + q.why) && may(q.dev)); if (!q) return n; tried.add(q.dev.id + q.why); applyFix(f, [q], move); n++; } }
