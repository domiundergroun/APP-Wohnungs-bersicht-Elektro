// Abgleich eines Projekts. Läuft in einer Datenbank-Transaktion, deshalb sieht jeder Aufruf einen vollständigen Stand.
import * as A from '../../web/src/abgleich.js';
import { DEV, OPEN, LINES } from '../../web/src/catalog.js';

const KIND_NAME = { meta: 'Projekt', floor: 'Etage', room: 'Raum', part: 'Verteilerbauteil', wire: 'Verdrahtung', test: 'Messwerte im Prüfprotokoll', photo: 'Foto' };
const FIELD = { name: 'Name', std: 'Standardmaße', pts: 'Form und Lage', pos: 'Position', hoch: 'Höhe', type: 'Art', height: 'Raumhöhe', floor: 'Boden', color: 'Wandfarbe', w: 'Breite', d: 'Tiefe', h: 'Höhe', circuit: 'Stromkreis', note: 'Notiz', hinge: 'Anschlag', side: 'Öffnungsseite', created: 'Anlagedatum', panel: 'Reihen und Breite', werte: 'Werte', marke: 'Hersteller', text: 'Beschriftung', cable: 'Leitung', ends: 'Anschlüsse', ader: 'Ader', ziel: 'Stromkreis', iso: 'Isolationswiderstand', rpe: 'Schutzleiterwiderstand', zs: 'Schleifenimpedanz', ik: 'Kurzschlussstrom', ia: 'Auslösestrom', ta: 'Auslösezeit', ub: 'Berührungsspannung', ra: 'Erdungswiderstand', rpa: 'Potentialausgleich', bild: 'Bild', bau: 'Bestand oder Umbau', blind: 'Leitungsverlauf unbekannt', umbau: 'Umbau', teile: 'Schränke', farbe: 'Farbe', platte: 'Arbeitsplatte', griff: 'Griffe', stair: 'Treppenform', form: 'Form der Fläche', ord: 'Reihenfolge der Etagen', steig: 'Deckendurchbruch', kabel: 'Kabel über mehrere Etagen', lage: 'Verlegeart', rohr: 'Kabel im Rohr', schlitz: 'Kabelschlitz' };
const MAX_OBJ = 30000, UNSEEN = 'darin liegt etwas, das deine App-Version noch nicht anzeigt. Bitte die App aktualisieren';

export const permKey = (perms, lead) => Object.keys(A.AREAS).map(a => perms[a] ?? 0).join('') + (lead ? 'L' : '');
// Arten, die über den Grundbestand hinaus bekannt sind, stehen hinter dem +. Nach einem App-Update passt der Wert nicht mehr und die App bekommt alles neu.
const kindsKey = kinds => { const n = kinds.filter(k => !A.BASE_KINDS.includes(k)); return n.length ? '+' + n.join('.') : ''; };
export const samePerms = (pv, perms, lead) => String(pv ?? '').split('+')[0] === permKey(perms, lead);
export function cleanPerms(p) { const o = {}; for (const a of Object.keys(A.AREAS)) o[a] = [0, 1, 2].includes(p?.[a]) ? p[a] : 0; o.raeume = Math.max(1, o.raeume); return o; }

export function load(db, project) {
  const m = new Map();
  for (const r of db.all('SELECT * FROM obj WHERE project=? ORDER BY seq', project)) m.set(r.id, { id: r.id, seq: r.seq, k: r.k, f: r.f, d: JSON.parse(db.dec(r.d)), g: JSON.parse(r.g), m: r.m ? JSON.parse(r.m) : [], rev: r.rev, del: r.del });
  return m;
}
const store = (db, project, o) => db.run(`INSERT INTO obj(project,id,seq,k,f,d,g,m,rev,del) VALUES(?,?,?,?,?,?,?,?,?,?)
  ON CONFLICT(project,id) DO UPDATE SET f=excluded.f, d=excluded.d, g=excluded.g, m=excluded.m, rev=excluded.rev, del=excluded.del`,
  project, o.id, o.seq, o.k, o.f, db.enc(JSON.stringify(o.d)), JSON.stringify(o.g), o.m.length ? JSON.stringify(o.m) : null, o.rev, o.del);

export function toProject(db, p, perms = A.fullPerms()) {
  const all = load(db, p.id), seen = new Map();
  for (const o of all.values()) if (!o.del && A.canSee(perms, o.k, o.d)) seen.set(o.id, { id: o.id, k: o.k, f: o.f, d: viewData(all, perms, o) });
  return A.fromFlat(seen, { format: 'raumstrom', v: 1, id: p.id, name: p.name, created: p.created, updated: p.updated });
}
const roomOf = (all, d) => (d.room ? all.get(d.room)?.d : null);
const pointOf = (all, id) => { const o = all.get(id); return o?.k === 'device' ? A.devicePoint(o.d, roomOf(all, o.d)) : null; };
// Leitungen, die an einem ausgeblendeten Bauteil enden, bekommen dort einen einfachen Endpunkt
function viewData(all, perms, o) {
  if (o.k !== 'line' || !o.d.pts.some(q => q.dev)) return o.d;
  return { ...o.d, pts: o.d.pts.map(q => { const v = q.dev && all.get(q.dev); if (!v || A.canSee(perms, v.k, v.d)) return q; return pointOf(all, q.dev) ?? { x: q.x, y: q.y }; }) };
}

export function runSync(db, { user, session, project, perms, lead }, body, now = Date.now()) {
  const all = load(db, project.id), R = project.rev + 1;
  const kinds = A.KINDS.filter(k => A.BASE_KINDS.includes(k) || (Array.isArray(body.kinds) && body.kinds.includes(k))), pv = permKey(perms, lead) + kindsKey(kinds);
  const known = body.epoch === project.epoch && Number.isInteger(body.since) && body.since >= 0 && body.since <= project.rev;
  const base = known ? body.since : 0, full = !known || body.pv !== pv;
  const skew = Number.isFinite(body.now) ? now - body.now : 0, results = [], back = new Set(), dirty = new Set();
  let seq = Math.max(0, ...[...all.values()].map(o => o.seq)), live = 0; for (const o of all.values()) if (!o.del) live++;

  const label = o => { const t = o.k === 'device' ? DEV : o.k === 'opening' ? OPEN : o.k === 'line' ? LINES : null, r = roomOf(all, o.d)?.name;
    const n = t ? t[o.d.type]?.name ?? 'Bauteil' : o.d.name ? `${KIND_NAME[o.k]} „${o.d.name}“` : KIND_NAME[o.k]; return r ? `${n} in „${r}“` : n; };
  const say = (id, k, r, message) => { back.add(id); if (results.length < 200) results.push({ id, k, r, message }); };
  const touch = (o, groups, at) => { for (const g of groups) o.g[g] = { r: R, a: at, s: session, u: user.id }; o.rev = R; dirty.add(o); };
  const foreign = o => Object.values(o.g).some(g => g.r > base && g.s !== session);
  const conflict = (o, g, winner, loser, kept, lost) => db.run('INSERT INTO conflicts(project,at,label,field,winner,loser,kept,lost) VALUES(?,?,?,?,?,?,?,?)', project.id, now, db.enc(label(o)), FIELD[g] ?? g, winner, loser, db.enc(JSON.stringify(kept)), db.enc(JSON.stringify(lost)));
  // Was ohne dieses Objekt nicht bestehen kann: Bauteile, Verdrahtung und Messwerte im Verteiler, Verdrahtung und Messwerte an einem Bauteil
  const INNER = ['part', 'wire', 'test'], ends = o => (o.k === 'wire' ? [o.d.a.p, o.d.b.p] : o.k === 'test' ? [o.d.part] : []).filter(p => p !== '@');
  const partOf = (c, o) => (o.k === 'device' ? INNER.includes(c.k) && c.d.panel === o.id : o.k === 'part' && ends(c).includes(o.id));
  // Holt auch zurück, was beim Löschen mit verschwunden ist
  function revive(o, at) {
    const gone = o.rev; o.del = 0; live++; touch(o, [], at); if (o.k !== 'device' && o.k !== 'part') return;
    const inner = [...all.values()].filter(c => c.del && c.rev === gone && partOf(c, o));
    for (const kind of INNER) for (const c of inner) if (c.k === kind && c.del && [c.d.panel, ...ends(c)].every(id => all.get(id) && !all.get(id).del)) { c.del = 0; live++; touch(c, [], at); }
  }

  // Sorgt dafür, dass Etage, Raum, Verteiler und angeschlossene Bauteile eines Objekts da sind. false = nicht möglich
  function missing(o, list) {
    const need = []; if (o.k !== 'floor' && o.k !== 'meta') need.push([o.f, 'floor']); if (o.d.room) need.push([o.d.room, 'room']);
    if (o.d.panel) need.push([o.d.panel, 'device']); for (const p of ends(o)) need.push([p, 'part']);
    for (const [id, k] of need) {
      const c = all.get(id); if (!c || c.k !== k || (k !== 'floor' && c.f !== o.f)) return false;
      if (c.del) { if (!(c.rev > base && A.canEdit(perms, k, c.d)) || !missing(c, list)) return false; list.add(c); }
    }
    return true;
  }
  function container(o, at) {
    const list = new Set(); if (!missing(o, list)) return false;
    for (const c of list) if (c.del) { revive(c, at); say(c.id, c.k, 'restored', `${label(c)} war gelöscht und ist wieder da, weil du darin gearbeitet hast.`); }
    return true;
  }

  const ops = (Array.isArray(body.ops) ? body.ops : []).filter(op => op && typeof op.id === 'string' && A.ID.test(op.id) && kinds.includes(op.k));
  const order = op => A.KINDS.indexOf(op.k), covered = new Set(), shaped = [];
  // ---- Anlegen und Ändern ----
  for (const op of ops.filter(o => !o.del).sort((a, b) => order(a) - order(b))) {
    const at = Math.min(now, Number.isFinite(op.at) ? op.at + skew : now), G = A.groupsOf(op.k), set = op.set && typeof op.set === 'object' ? op.set : {};
    let g = (Array.isArray(op.g) ? op.g : []).filter(x => typeof x === 'string' && Object.hasOwn(G, x)), o = all.get(op.id);
    if (o && o.k !== op.k) { say(op.id, op.k, 'invalid', 'Eine Änderung war ungültig und wurde verworfen.'); continue; }
    if (!o && !op.neu) { say(op.id, op.k, 'gone', 'Ein bearbeitetes Objekt gibt es nicht mehr.'); continue; }
    if (!o && live >= MAX_OBJ) { say(op.id, op.k, 'invalid', 'Das Projekt ist zu groß.'); continue; }
    const old = o?.d ?? {};
    // Endpunkte an ausgeblendeten Bauteilen wieder anschließen
    if (op.k === 'line' && g.includes('pts') && o && Array.isArray(set.pts)) {
      const hid = o.d.pts.filter(q => q.dev && all.get(q.dev) && !A.canSee(perms, 'device', all.get(q.dev).d)).map(q => ({ q, p: pointOf(all, q.dev) }));
      if (hid.length) set.pts = set.pts.map(q => { const h = q && !q.dev && hid.find(h => h.p && Math.abs(h.p.x - q.x) < 0.3 && Math.abs(h.p.y - q.y) < 0.3); return h ? h.q : q; });
    }
    // Raum wurde inzwischen von anderen verschoben: frei stehende Bauteile dorthin mitnehmen
    if (op.k === 'device' && g.includes('pos') && set.edge == null && set.room && Number.isFinite(set.x) && Number.isFinite(set.y)) {
      const room = all.get(set.room); if (room?.k === 'room' && room.g.pts?.r !== R) for (const m of room.m) if (m.r > base && m.s !== session) { Object.assign(set, A.moved({ x: set.x, y: set.y }, m)); set.rot = (((set.rot || 0) + A.turned(m)) % 360 + 360) % 360; }
    }
    const want = A.setGroups(old, op.k, g, set), allowed = g.filter(x => (o ? A.canEdit(perms, op.k, old, x) : true) && A.canEdit(perms, op.k, want, x));
    if (allowed.length < g.length || (!g.length && !A.canEdit(perms, op.k, want))) {
      say(op.id, op.k, 'denied', `${o && !A.canSee(perms, o.k, o.d) ? 'Ein Bauteil' : label(o ?? { ...op, d: want })}: Du darfst diesen Bereich nicht bearbeiten.`);
      if (!allowed.length) continue; g = allowed;
    }
    if (o) g = g.filter(x => {
      const mine = A.pick(want, G[x]), cur = A.pick(old, G[x]), s = o.g[x]; if (A.same(mine, cur)) return false;
      if (!s || s.r <= base || s.s === session) return true;
      const other = db.get('SELECT name FROM users WHERE id=?', s.u)?.name ?? 'jemand';
      if (s.a > at) { conflict(o, x, other, user.name, cur, mine); say(op.id, op.k, 'older', `${label(o)}: ${other} hat „${FIELD[x]}“ später geändert, dieser Wert gilt.`); return false; }
      conflict(o, x, user.name, other, mine, cur); return true;
    });
    if (o && !g.length && !o.del) continue;
    const d = A.clean(op.k, A.setGroups(old, op.k, g, set));
    const next = { id: op.id, k: op.k, f: o ? o.f : op.k === 'floor' || op.k === 'meta' ? null : typeof op.f === 'string' ? op.f : null, d };
    if (!d) { say(op.id, op.k, 'invalid', 'Eine Änderung enthielt ungültige Werte und wurde verworfen.'); continue; }
    if (o?.del && !op.neu && o.rev <= base) { say(op.id, op.k, 'gone', 'Ein bearbeitetes Objekt gibt es nicht mehr.'); continue; }
    if (!container(next, at)) { say(op.id, op.k, 'gone', `${label(next)}: ${INNER.includes(op.k) ? 'Der Verteiler oder ein angeschlossenes Bauteil' : 'Der Raum oder die Etage'} wurde inzwischen gelöscht.`); continue; }
    if (d.edge != null) { const n = roomOf(all, d).pts.length; if (d.edge >= n) d.edge %= n; }
    if (!o) { o = { ...next, seq: ++seq, g: {}, m: [], rev: R, del: 0 }; all.set(o.id, o); live++; touch(o, Object.keys(G), at); }
    else {
      if (o.del) { const again = op.neu && o.rev <= base; revive(o, at); if (!again) say(o.id, o.k, 'restored', `${label(next)} war gelöscht und ist durch deine Änderung wieder da.`); }
      if (o.k === 'room' && g.includes('pts')) shaped.push({ room: o, a: o.d.pts, b: d.pts });
      o.d = d; touch(o, g, at);
    }
    if (g.includes('pos') || g.includes('pts')) covered.add(o.id);
    if (o.k === 'meta' && g.includes('name')) project.name = d.name;
  }
  // ---- Räume wurden verschoben oder geändert: nachführen, was der Bearbeiter nicht kennt oder nicht darf ----
  for (const { room, a, b } of shaped) {
    const m = A.rigid(a, b), others = [...all.values()].filter(q => q.k === 'room' && !q.del && q !== room);
    if (m) room.m = [...room.m, { r: R, s: session, ...m }].slice(-200);
    for (const o of all.values()) {
      if (o.del || covered.has(o.id)) continue; const gn = o.k === 'line' ? 'pts' : 'pos';
      if (kinds.includes(o.k) && A.canEdit(perms, o.k, o.d) && !(o.g[gn]?.r > base && o.g[gn].s !== session)) continue;
      if (o.k === 'line') { if (!m) continue; let hit = false;
        const pts = o.d.pts.map(q => { if (q.dev || !A.inside(q, a) || others.some(r => A.inside(q, r.d.pts))) return q; hit = true; return A.moved(q, m); });
        if (hit) { o.d = { ...o.d, pts }; touch(o, ['pts'], now); }
      } else if (o.k === 'photo' && o.d.room === room.id) { if (o.d.edge >= b.length) { o.d = { ...o.d, edge: o.d.edge % b.length }; touch(o, ['pos'], now); }
      } else if ((o.k === 'device' || o.k === 'opening') && o.d.room === room.id) {
        if (o.d.edge == null) { if (m) { o.d = { ...A.moved(o.d, m), rot: (((o.d.rot || 0) + A.turned(m)) % 360 + 360) % 360 }; touch(o, ['pos'], now); } continue; }
        const e = o.d.edge % b.length, len = A.wallLen(b, e), w = o.d.w ?? DEV[o.d.type]?.w ?? 8, off = w >= len ? len / 2 : Math.max(w / 2, Math.min(len - w / 2, o.d.off));
        if (e !== o.d.edge || Math.abs(off - o.d.off) > 0.05) { o.d = { ...o.d, edge: e, off: Math.round(off * 10) / 10 }; touch(o, ['pos'], now); }
        if (o.k === 'opening' && o.d.w > len) { o.d = { ...o.d, w: Math.round(len * 10) / 10 }; touch(o, ['w'], now); }
      }
    }
  }
  // ---- Löschen: Raum, Etage und Verteiler gehen nur, wenn auch der ganze Inhalt gelöscht werden darf. Den Inhalt eines Verteilers löscht der Server mit. ----
  const dels = new Map(); for (const op of ops) { const o = op.del && all.get(op.id); if (o && !o.del && o.k !== 'meta' && o.k === op.k) dels.set(o.id, op); }
  const extra = new Set(), kids = new Map(), inside = id => kids.get(id) ?? [];
  for (const c of all.values()) if (!c.del && INNER.includes(c.k)) for (const id of new Set([c.d.panel, ...ends(c)])) kids.set(id, [...inside(id), c]);
  for (const id of dels.keys()) for (const c of inside(id)) if (!dels.has(c.id)) { dels.set(c.id, {}); extra.add(c.id); }
  const deny = new Map(), why = o => !dels.has(o.id) ? !kinds.includes(o.k) ? UNSEEN : 'es liegt noch etwas darin' : !A.canEdit(perms, o.k, o.d) ? 'dir fehlt die Berechtigung' : foreign(o) ? 'jemand anders hat inzwischen daran gearbeitet' : null;
  for (const id of dels.keys()) { const w = why(all.get(id)); if (w) deny.set(id, w); }
  for (const kind of ['part', 'device', 'room', 'floor']) for (const id of dels.keys()) { const o = all.get(id); if (o.k !== kind) continue;
    let inner = kind === 'part' || kind === 'device' ? inside(id) : [...all.values()].filter(c => !c.del && (kind === 'room' ? c.d.room === id && (c.k === 'device' || c.k === 'opening' || c.k === 'photo') : c.f === id));
    if (kind === 'room') inner = inner.flatMap(c => [c, ...inside(c.id)]);
    let w = deny.get(id); if (!w) for (const c of inner) { const cw = deny.get(c.id) ?? why(c); if (cw) { w = cw === 'dir fehlt die Berechtigung' ? 'darin liegen Bauteile, die du nicht bearbeiten darfst' : cw === UNSEEN ? cw : 'darin wurde inzwischen gearbeitet'; break; } }
    if (w) { deny.set(id, w); for (const c of inner) if (dels.has(c.id) && !deny.has(c.id)) deny.set(c.id, ''); }
  }
  for (const [id] of dels) { const o = all.get(id);
    if (deny.has(id)) { back.add(id); if (deny.get(id) && !extra.has(id)) say(id, o.k, deny.get(id) === 'dir fehlt die Berechtigung' ? 'denied' : 'kept', `${A.canSee(perms, o.k, o.d) ? label(o) : 'Ein Bauteil'} wurde nicht gelöscht: ${deny.get(id)}.`); continue; }
    o.del = 1; live--; touch(o, [], now); }
  // ---- Leitungsenden: gelöschte Bauteile hinterlassen einen festen Punkt, verschobene ziehen die Leitung mit ----
  for (const o of all.values()) if (o.k === 'line' && !o.del) {
    if (o.d.pts.some(q => q.dev && all.get(q.dev)?.k !== 'device' || all.get(q.dev)?.del)) {
      o.d = { ...o.d, pts: o.d.pts.map(q => (!q.dev || (all.get(q.dev)?.k === 'device' && !all.get(q.dev).del) ? q : pointOf(all, q.dev) ?? { x: q.x, y: q.y })) }; touch(o, ['pts'], o.g.pts?.a ?? now);
    } else if (o.d.pts.some(q => q.dev && (dirty.has(all.get(q.dev)) || dirty.has(all.get(all.get(q.dev).d.room))))) touch(o, [], now);
  }
  if (dirty.size) {
    for (const o of dirty) store(db, project.id, o);
    project.rev = R; project.updated = now;
    db.run('UPDATE projects SET rev=?, updated=?, name=? WHERE id=?', R, now, db.enc(project.name), project.id);
  }
  const changes = [];
  for (const o of all.values()) {
    if (!kinds.includes(o.k)) continue;
    if (!full && o.rev <= base && !back.has(o.id)) continue;
    if (!o.del && A.canSee(perms, o.k, o.d)) changes.push({ id: o.id, k: o.k, f: o.f, d: viewData(all, perms, o) }); else if (!full) changes.push({ id: o.id, x: 1 });
  }
  if (!full) for (const id of back) if (!all.has(id)) changes.push({ id, x: 1 });
  return { epoch: project.epoch, rev: project.rev, pv, kinds, can: A.CAN, perms, lead: !!lead, name: project.name, full, changes, results, changed: dirty.size > 0 };
}
