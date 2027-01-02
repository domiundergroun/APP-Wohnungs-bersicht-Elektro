// Abgleich zwischen App und Server. Diese Datei benutzen beide Seiten, damit sie dieselben Regeln haben.
// Ein Projekt wird in einzelne Objekte zerlegt: { id, k: Art, f: Etagen-ID, d: Felder }.
// Felder, die nur zusammen Sinn ergeben (z. B. Raum + Wand + Abstand), bilden eine Gruppe und werden immer gemeinsam übertragen.
import { CATS, DEV, OPEN, LINES } from './catalog.js';

export const API = 1;
export const AREAS = { raeume: 'Räume und Wände', oeffnungen: 'Türen und Fenster', strom: CATS.strom.name, licht: CATS.licht.name, daten: CATS.daten.name, wasser: CATS.wasser.name, heizung: CATS.heizung.name, geraet: 'Geräte, Möbel und Garten' };
export const LEVELS = ['ausgeblendet', 'ansehen', 'bearbeiten']; // 0, 1, 2
export const fullPerms = (lv = 2) => Object.fromEntries(Object.keys(AREAS).map(a => [a, lv]));

const COLL = { room: 'rooms', opening: 'openings', device: 'devices', line: 'lines', part: 'parts', wire: 'wires', test: 'tests', photo: 'photos' };
export const KINDS = ['meta', 'floor', 'room', 'opening', 'device', 'line', 'part', 'wire', 'test', 'photo'];
// Diese Arten kennt jede App. Neuere nennt die App beim Abgleich, sonst schickt der Server sie nicht: Eine ältere App hielte sie für gelöscht.
export const BASE_KINDS = KINDS.slice(0, 6);
const TEST_NUM = ['rpe', 'zs', 'ik', 'ia', 'ta', 'ub', 'ra', 'rpa'], TEST_FLAG = ['skip', 'bad', 'last'];
const TEST_TXT = ['note', 'kind', 'netz', 'date', 'next', 'kunde', 'anlage', 'firma', 'pruefer', 'geraet'];
const TEST_LOOK = [...Array(12).keys()].map(i => 'b' + (i + 1)).concat([...Array(6).keys()].map(i => 'e' + (i + 1))); // Besichtigen und Erproben
const GROUPS = {
  meta: { name: ['name'], std: ['std'], created: ['created'], umbau: ['umbau'] },
  floor: { name: ['name'], ord: ['ord'] },
  room: { name: ['name'], pts: ['pts'], height: ['height'], floor: ['floor'], color: ['color'] },
  opening: { type: ['type'], pos: ['room', 'edge', 'off'], w: ['w'], hoch: ['h', 'sill'], hinge: ['hinge'], side: ['side'], bau: ['bau'] },
  device: { type: ['type'], pos: ['room', 'edge', 'off', 'x', 'y', 'rot'], hoch: ['z', 'hz'], w: ['w'], d: ['d'], h: ['h'], circuit: ['circuit'], note: ['note'], panel: ['rows', 'te'], bau: ['bau'], blind: ['blind'], teile: ['teile'], farbe: ['farbe'], platte: ['platte'], griff: ['griff'], stair: ['stair'], form: ['form'], steig: ['steig'] },
  line: { type: ['type', 'z'], pts: ['pts'], note: ['note'], bau: ['bau'], kabel: ['kabel'], lage: ['lage'], rohr: ['rohr'], schlitz: ['schlitz'] },
  part: { type: ['type'], pos: ['panel', 'row', 'x'], w: ['w'], werte: ['poles', 'char', 'amp', 'ma', 'rcd'], marke: ['brand', 'art'], name: ['name'], text: ['text'], cable: ['cable'], note: ['note'] },
  wire: { ends: ['panel', 'a', 'b'], ader: ['ader', 'mm', 'kind'] },
  // Prüfprotokoll: ein Objekt je Stromkreis oder FI, dazu eines mit part „@“ für die Angaben zur Prüfung. Jeder Wert ist eine eigene Gruppe, damit mehrere gleichzeitig messen können.
  test: { ziel: ['panel', 'part'], iso: ['iso', 'isoUp'], ...Object.fromEntries([...TEST_NUM, ...TEST_FLAG, ...TEST_TXT, ...TEST_LOOK].map(k => [k, [k]])) },
  photo: { pos: ['room', 'edge'], note: ['note'], bild: ['at', 'w', 'h'] }
};
export const groupsOf = k => GROUPS[k];
// Später dazugekommene Felder (Gruppe und Feld heißen gleich) und wie sie in der Antwort des Servers unter can heißen. Ein älterer Server nennt sie nicht und verwirft sie.
// Bis dahin schickt die App sie nicht und behält sie auf dem Handy. Dasselbe gilt für die Öffnungsart „wand“.
const LATE = { bau: 'umbau', blind: 'umbau', umbau: 'umbau', teile: 'moebel', farbe: 'moebel', platte: 'moebel', griff: 'moebel', stair: 'treppe', ord: 'etagen', steig: 'etagen', kabel: 'etagen', form: 'garten', lage: 'verlegung', rohr: 'verlegung', schlitz: 'verlegung' };
export const CAN = [...new Set(Object.values(LATE))];
const isWall = (k, d) => k === 'opening' && d?.type === 'wand';
const DEFAULTS = { floor: { name: 'Etage' }, room: { name: 'Raum' }, device: { circuit: '', note: '' }, line: { note: '' }, part: { name: '', text: '', cable: '', note: '' }, photo: { note: '' } };

// ---- Rechte ------------------------------------------------------------------
// Bereich eines Objekts; 'eines' = es genügt das höchste Recht in irgendeinem Bereich; null = unbekannte Bauart (neuere App), dann zählt das niedrigste Recht aller Bereiche
export function areaOf(k, d, group) {
  if (k === 'opening') return isWall(k, d) ? 'raeume' : 'oeffnungen';
  if (k === 'device') return Object.hasOwn(DEV, d?.type) ? (DEV[d.type].cat === 'garten' ? 'geraet' : DEV[d.type].cat) : null;
  if (k === 'line') return Object.hasOwn(LINES, d?.type) ? LINES[d.type].cat : null;
  if (k === 'part' || k === 'wire' || k === 'test') return 'strom';
  if (k === 'photo') return 'eines';
  return k === 'meta' && group === 'std' ? 'strom' : 'raeume';
}
export const level = (perms, area) => (area === 'eines' ? Math.max(...Object.keys(AREAS).map(a => perms[a] ?? 0)) : area ? perms[area] ?? 0 : Math.min(...Object.keys(AREAS).map(a => perms[a] ?? 0)));
export const canSee = (perms, k, d) => k === 'meta' || k === 'floor' || k === 'room' || k === 'photo' || level(perms, areaOf(k, d)) >= 1;
export const canEdit = (perms, k, d, group) => level(perms, areaOf(k, d, group)) >= 2;

// ---- Zerlegen und Zusammensetzen ------------------------------------------------
const empty = v => v === undefined || v === null || v === '';
const canon = v => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).filter(k => !empty(v[k])).sort().map(k => [k, canon(v[k])])) : v;
export const pick = (d, fields) => Object.fromEntries(fields.filter(f => !empty(d[f])).map(f => [f, d[f]]));
export const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const fieldsOf = k => Object.values(GROUPS[k]).flat();

export function toFlat(p) {
  const out = new Map(), put = (id, k, f, o) => out.set(id, { id, k, f, d: structuredClone(pick(o, fieldsOf(k))) });
  put('meta', 'meta', null, p);
  for (const f of p.floors) { put(f.id, 'floor', null, f); for (const k in COLL) for (const o of f[COLL[k]] ?? []) put(o.id, k, f.id, o); }
  return out;
}
export function fromFlat(flat, base) { // base: liefert Kopfdaten wie format, v und id
  const p = { ...base, floors: [] }, fl = new Map();
  const m = flat.get('meta')?.d ?? {}; for (const k of fieldsOf('meta')) if (!empty(m[k])) p[k] = structuredClone(m[k]);
  for (const o of flat.values()) if (o.k === 'floor') { const f = { id: o.id, ...DEFAULTS.floor, ...o.d, rooms: [], openings: [], devices: [], lines: [], parts: [], wires: [], tests: [], photos: [] }; fl.set(o.id, f); p.floors.push(f); }
  // Unterstes Stockwerk zuerst. Ohne ord (ältere App) ans Ende, bei Gleichstand bleibt die Reihenfolge des Anlegens.
  p.floors.sort((a, b) => (a.ord ?? 1e9) - (b.ord ?? 1e9));
  const rooms = new Set(); for (const o of flat.values()) if (o.k === 'room' && fl.has(o.f)) rooms.add(o.id);
  for (const o of flat.values()) if (COLL[o.k] && fl.has(o.f)) {
    if ((o.k === 'opening' || o.k === 'photo') && !rooms.has(o.d.room)) continue;
    const q = { id: o.id, ...DEFAULTS[o.k], ...structuredClone(o.d) }; if (o.k === 'device') q.room ??= null;
    fl.get(o.f)[COLL[o.k]].push(q);
  }
  return p;
}

// Änderungen von a nach b. neu = Objekt anlegen, g = geänderte Gruppen, set = alle Felder dieser Gruppen (fehlt eines, ist es leer)
export function diff(a, b) {
  const ops = [];
  for (const o of b.values()) {
    const old = a.get(o.id), G = GROUPS[o.k];
    const g = Object.keys(G).filter(n => !same(pick(o.d, G[n]), pick(old?.d ?? {}, G[n])));
    if (old ? g.length : true) ops.push({ id: o.id, k: o.k, f: o.f, ...(old ? {} : { neu: 1 }), g, set: pick(o.d, g.flatMap(n => G[n])) });
  }
  for (const o of a.values()) if (!b.has(o.id) && o.k !== 'meta') ops.push({ id: o.id, k: o.k, f: o.f, del: 1 });
  return ops;
}
export function setGroups(d, k, g, set) { const n = { ...d }; for (const x of g) for (const f of GROUPS[k][x] ?? []) { if (empty(set[f])) delete n[f]; else n[f] = set[f]; } return n; }

// ---- App-Seite ------------------------------------------------------------------
// state gehört zur Offline-Kopie und wird zusammen mit dem Projekt gespeichert (reines JSON).
// sig: welche Arten die App beim letzten Abgleich kannte. hid: Objekte, die erst diese App-Version zeigen kann.
const SIG = [KINDS, ...[DEV, LINES, OPEN].map(Object.keys)].map(l => l.length).join();
export const newState = () => ({ epoch: '', since: 0, pv: '', perms: fullPerms(), can: [], sig: SIG, hid: [], shadow: [], seen: {} });
// Bauarten, die diese App-Version noch nicht kennt, bleiben unsichtbar und werden nicht angetastet
const known = o => !KINDS.includes(o.k) ? false : o.k === 'device' ? Object.hasOwn(DEV, o.d.type) : o.k === 'line' ? Object.hasOwn(LINES, o.d.type) : o.k === 'opening' ? Object.hasOwn(OPEN, o.d.type) : true;
const shadowMap = (s, all) => new Map(s.shadow.filter(o => all || (known(o) && !s.hid?.includes(o.id))).map(o => [o.id, o]));
// Nach einem App-Update: Was die App bisher nicht zeigen konnte, fehlt im Projekt, ist aber nicht gelöscht. Ohne diesen Schritt ginge es als Löschung an den Server.
function settle(state, project) {
  if (state.sig === SIG) return;
  const have = toFlat(project); state.hid = state.shadow.filter(o => known(o) && o.k !== 'meta' && !have.has(o.id) && !(state.seen[o.id] && JSON.parse(state.seen[o.id].j)[2])).map(o => o.id); state.sig = SIG;
}

// Nach jeder Bearbeitung (beim Speichern) aufrufen: merkt sich, wann welches Objekt zuletzt geändert wurde.
// Rückgabe: Anzahl noch nicht übertragener Änderungen.
export function stamp(state, project, now = Date.now()) {
  settle(state, project);
  const ops = diff(shadowMap(state), toFlat(project)), seen = {};
  for (const o of ops) { const j = JSON.stringify([o.g, o.set, o.del]), old = state.seen[o.id]; seen[o.id] = old?.j === j ? old : { j, at: now }; }
  state.seen = seen;
  return ops.length;
}
// Baut den Inhalt für POST /sync. Das Ergebnis samt `sent` bis zur Antwort aufheben.
export function prepare(state, project, now = Date.now()) {
  stamp(state, project, now);
  const sent = toFlat(project), ops = diff(shadowMap(state), sent);
  for (const o of ops) o.at = state.seen[o.id].at;
  return { sent, body: { api: API, epoch: state.epoch, since: state.since, pv: state.pv, kinds: KINDS, now, ops: ops.map(o => early(state, o)).filter(Boolean) } };
}
/** Änderung ohne das, was ein älterer Server nicht kennt; null = bleibt nichts übrig. */
function early(state, o) {
  const no = can => !state.can?.includes(can); if (no('umbau') && o.k === 'opening' && (isWall(o.k, o.set) || isWall(o.k, state.shadow.find(s => s.id === o.id)?.d))) return null;
  if (o.del) return o; const g = o.g.filter(x => !LATE[x] || !no(LATE[x])); if (g.length === o.g.length) return o; return g.length || o.neu ? { ...o, g, set: pick(o.set, g.flatMap(n => GROUPS[o.k][n])) } : null;
}
// Übernimmt die Antwort. project ist der Stand JETZT (darf sich seit prepare geändert haben), Rückgabe ist der neue Stand.
export function finish(state, sent, project, res) {
  const was = shadowMap(state, true), shadow = res.full ? new Map() : shadowMap(state, true), no = can => !(state.can?.includes(can) && res.can?.includes(can));
  for (const c of res.changes) { if (c.x) shadow.delete(c.id); else shadow.set(c.id, { id: c.id, k: c.k, f: c.f, d: c.d }); }
  const cur = toFlat(project), next = new Map(), late = diff(sent, cur);
  for (const id of [...cur.keys(), ...shadow.keys()]) if (shadow.has(id) && known(shadow.get(id))) next.set(id, structuredClone(shadow.get(id)));
  // Ein älterer Server kennt neuere Arten noch nicht: Inhalt behalten, er geht nach dessen Update hinüber. Was an einem gelöschten Bauteil hing, geht mit.
  const held = id => !id || id === '@' || next.has(id);
  for (const o of cur.values()) {
    if (!BASE_KINDS.includes(o.k)) { if (!res.kinds?.includes(o.k) && held(o.d.panel) && held(o.d.part) && held(o.d.room)) next.set(o.id, structuredClone(o)); }
    else if (o.k === 'device' && !res.kinds?.includes('part') && next.has(o.id)) { const t = next.get(o.id); t.d = setGroups(t.d, 'device', ['panel'], o.d); }
  }
  if (CAN.some(no)) { // noch nicht gesendet, oder der Server kennt es nicht: diese eigenen Angaben bleiben obenauf
    for (const o of cur.values()) {
      const old = was.get(o.id)?.d ?? {}, t = next.get(o.id); if (isWall(o.k, o.d) && no('umbau')) { if (!same(o.d, old) && next.has(o.d.room)) next.set(o.id, structuredClone(o)); continue; }
      if (t) for (const g in LATE) if (no(LATE[g]) && GROUPS[o.k][g] && !same(pick(o.d, [g]), pick(old, [g]))) t.d = setGroups(t.d, o.k, [g], o.d);
    }
    if (no('umbau')) for (const o of was.values()) if (isWall(o.k, o.d) && known(o) && !cur.has(o.id) && !state.hid?.includes(o.id)) next.delete(o.id);
  }
  for (const o of late) { // was während der Übertragung bearbeitet wurde, bleibt obenauf
    if (o.del) { next.delete(o.id); continue; }
    const t = next.get(o.id);
    if (t) t.d = setGroups(t.d, t.k, o.g, o.set); else if (o.neu) next.set(o.id, structuredClone(cur.get(o.id)));
  }
  Object.assign(state, { epoch: res.epoch, since: res.rev, pv: res.pv, perms: res.perms, can: res.can ?? [], sig: SIG, hid: [], shadow: [...shadow.values()] });
  const { floors, ...head } = project, p = fromFlat(next, head);
  stamp(state, p);
  return p;
}

// ---- Prüfen (Server) ----------------------------------------------------------
export const ID = /^[\w-]{1,40}$/;
const num = v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e6;
const str = (v, n = 500) => typeof v === 'string' && v.length <= n;
const pt = q => q && num(q.x) && num(q.y);
const int = v => Number.isInteger(v) && v >= 0 && v < 1000;
const pos = v => num(v) && v > 0;
const min0 = v => num(v) && v >= 0;
const whole = (a, b) => v => Number.isInteger(v) && v >= a && v <= b;
const txt = n => v => str(v, n), bau = v => v === 'alt' || v === 'weg', one = v => v === 1, hex = v => /^#[0-9a-f]{6}$/i.test(v);
const teile = v => Array.isArray(v) && v.length > 0 && v.length <= 24 && v.every(q => q && typeof q === 'object' && typeof q.k === 'string' && /^[a-z0-9]{1,12}$/.test(q.k) && num(q.w) && q.w >= 5 && q.w <= 400);
// Die Treppenform prüft die App beim Lesen genauer, so braucht eine neue Treppenart kein Serverupdate
const stair = v => { if (!v || typeof v !== 'object' || Array.isArray(v)) return false; const e = Object.entries(v); return e.length > 0 && e.length <= 20 && e.every(([k, x]) => /^[a-z]{1,10}$/.test(k) && (typeof x === 'string' ? x.length <= 20 : num(x) && x >= 0 && x <= 5000)); };
const end = q => q && typeof q === 'object' && typeof q.p === 'string' && (q.p === '@' || ID.test(q.p)) && (q.k == null || str(q.k, 8));
const CHECK = {
  meta: { umbau: one, name: v => str(v, 200), created: v => Number.isSafeInteger(v) && v >= 0, std: v => v && typeof v === 'object' && ['dose', 'schalter', 'arbeit', 'tuer', 'ecke'].every(k => num(v[k]) && v[k] >= 0 && v[k] <= 1000) },
  floor: { name: v => str(v, 200), ord: int },
  room: { name: str, pts: v => Array.isArray(v) && v.length > 2 && v.length <= 500 && v.every(pt), height: v => num(v) && v >= 50 && v <= 2000, floor: v => str(v, 40), color: hex },
  opening: { type: v => Object.hasOwn(OPEN, v), room: v => ID.test(v), edge: int, off: num, w: pos, h: pos, sill: num, hinge: num, side: num, bau },
  device: { type: v => str(v, 40), room: v => ID.test(v), edge: int, off: num, x: num, y: num, rot: num, z: num, hz: v => str(v, 20), w: pos, d: pos, h: pos, circuit: str, note: str, rows: whole(1, 20), te: whole(4, 60), bau, blind: one, teile, farbe: hex, platte: txt(20), griff: txt(20), stair, form: v => Array.isArray(v) && v.length > 2 && v.length <= 200 && v.every(pt), steig: v => ID.test(v) },
  line: { type: v => str(v, 40), z: num, pts: v => Array.isArray(v) && v.length > 1 && v.length <= 2000 && v.every(q => pt(q) && (q.dev == null || ID.test(q.dev))), note: str, bau, kabel: v => ID.test(v), lage: v => v === 'ap' || v === 'kanal', rohr: one, schlitz: one },
  part: { panel: v => ID.test(v), row: whole(0, 19), x: v => min0(v) && v <= 60 && Number.isInteger(v * 2), type: txt(40), w: v => num(v) && v >= 0.5 && v <= 60, poles: txt(5), char: txt(5), amp: min0, ma: min0, rcd: txt(5), brand: txt(40), art: txt(60), name: str, text: str, cable: txt(40), note: str },
  wire: { panel: v => ID.test(v), a: end, b: end, ader: txt(5), mm: min0, kind: txt(5) },
  test: { panel: v => ID.test(v), part: v => v === '@' || ID.test(v), iso: min0, ...Object.fromEntries([...TEST_NUM.map(k => [k, min0]), ...['isoUp', ...TEST_FLAG].map(k => [k, v => v === 1]), ...TEST_TXT.map(k => [k, str]), ...TEST_LOOK.map(k => [k, txt(5)])]) },
  photo: { room: v => ID.test(v), edge: int, note: str, at: v => Number.isSafeInteger(v) && v >= 0, w: whole(1, 20000), h: whole(1, 20000) }
};
const NEED = { meta: ['name'], floor: [], room: ['pts', 'height'], opening: ['type', 'room', 'edge', 'off', 'w', 'h', 'sill'], device: ['type'], line: ['type', 'pts'], part: ['panel', 'row', 'x', 'type', 'w'], wire: ['panel', 'a', 'b', 'ader'], test: ['panel', 'part'], photo: ['room', 'edge', 'at', 'w', 'h'] };
export function clean(k, d) { // nur bekannte Felder mit gültigen Werten; null = unbrauchbar
  const o = {};
  for (const f of fieldsOf(k)) if (!empty(d[f])) { if (!CHECK[k][f](d[f])) return null; o[f] = d[f]; }
  if (NEED[k].some(f => empty(o[f]))) return null;
  if (k === 'device' && !(o.edge != null ? o.room && num(o.off) : num(o.x) && num(o.y))) return null;
  if (o.pts) o.pts = o.pts.map(q => ({ x: q.x, y: q.y, ...(q.dev ? { dev: q.dev } : {}) }));
  for (const e of ['a', 'b']) if (o[e]) o[e] = { p: o[e].p, k: o[e].k ?? '' };
  if (o.form) o.form = o.form.map(q => ({ x: q.x, y: q.y }));
  if (o.teile) o.teile = o.teile.map(q => ({ k: q.k, w: q.w }));
  if (o.std) o.std = Object.fromEntries(['dose', 'schalter', 'arbeit', 'tuer', 'ecke'].map(s => [s, o.std[s]]));
  return o;
}

// ---- Geometrie, die der Server zum Nachführen braucht ------------------------------
const r1 = v => Math.round(v * 10) / 10;
export const wallLen = (pts, i) => { const a = pts[i % pts.length], b = pts[(i + 1) % pts.length]; return Math.hypot(b.x - a.x, b.y - a.y); };
export function devicePoint(d, room) {
  if (d.edge == null || !room) return pt(d) ? { x: r1(d.x), y: r1(d.y) } : null;
  const P = room.pts, a = P[d.edge % P.length], b = P[(d.edge + 1) % P.length], len = Math.hypot(b.x - a.x, b.y - a.y) || 1e-6, t = Math.max(0, Math.min(len, d.off)) / len;
  return { x: r1(a.x + (b.x - a.x) * t), y: r1(a.y + (b.y - a.y) * t) };
}
export function inside(p, P) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i].y > p.y !== P[j].y > p.y && p.x < ((P[j].x - P[i].x) * (p.y - P[i].y)) / (P[j].y - P[i].y) + P[i].x) c = !c; return c; }
// Wurde der Raum nur verschoben oder gedreht? Dann { c, s, x, y }: p' = Drehung·p + Verschiebung, sonst null
export function rigid(A, B) {
  if (A.length !== B.length) return null;
  const u = { x: A[1].x - A[0].x, y: A[1].y - A[0].y }, v = { x: B[1].x - B[0].x, y: B[1].y - B[0].y }, n = Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y); if (n < 1) return null;
  const c = (u.x * v.x + u.y * v.y) / n, s = (u.x * v.y - u.y * v.x) / n, m = { c, s, x: B[0].x - c * A[0].x + s * A[0].y, y: B[0].y - s * A[0].x - c * A[0].y };
  return A.every((p, i) => { const q = moved(p, m); return Math.hypot(q.x - B[i].x, q.y - B[i].y) < 0.6; }) ? m : null;
}
export const moved = (p, m) => ({ ...p, x: r1(m.c * p.x - m.s * p.y + m.x), y: r1(m.s * p.x + m.c * p.y + m.y) });
export const turned = m => Math.round((Math.atan2(m.s, m.c) * 180) / Math.PI);
