// Stromleitungen Raum für Raum verlegen. Jeder Raum bekommt eine eigene Zuleitung vom Verteiler zum Schalter an der Tür.
// Von dort geht es an den Wänden entlang zu den Steckdosen und im rechten Winkel über die Decke zu den Lampen, nie quer durch einen anderen Raum.
// Welche Installationszone eine Leitung an der Wand benutzt, entscheidet wallLeg in model.js.
import { DEV, LINES, OPEN } from './catalog.js';
import { edge, onEdge, project, inside, dist } from './geom.js';
import { keepArt } from './verlegeart.js';
import { byId, uid, devPos, nearestWall, wallHoles, wallLeg, OUTER } from './model.js';

const FIRST = 3, LANE = 3; // Abstand der ersten Leitung zur Wand und der Leitungen untereinander im Plan
const SOCKET = 'nym315'; // Steckdosenkreise in Wohnungen: NYM-J 3×1,5 mit 16 A
const OWN = { herd400: 'nym525', wallbox: 'nym525', cee16: 'nym525', cee32: 'nym56', boiler: 'nym525', waermepumpe: 'nym525' }; // große Verbraucher mit eigener Zuleitung
const LOADS = new Set(['steckdose', 'steckdose2', 'steckdose3', 'steckdose4', 'steckdose_fr', 'steckdose_usb', 'bodendose', 'festanschluss', 'jalousie', 'schluessel', 'dose']);
const isSwitch = d => !!DEV[d.type].sw || d.type === 'melder', isLamp = d => DEV[d.type].cat === 'licht', pair = d => ['wechsel', 'kreuz', 'dimmer', 'taster', 'melder'].includes(d.type);
export const isPower = l => l.type.startsWith('nym');
export const needsPower = d => isSwitch(d) || isLamp(d) || LOADS.has(d.type) || Object.hasOwn(OWN, d.type);
/** Was die App anschließen soll: nur Neues. Bestand behält seine Leitungen, und wo der Verlauf unbekannt ist, rät sie nicht. */
export const wantsPower = d => needsPower(d) && !d.bau && !d.blind;
export const powered = f => new Set(f.lines.filter(l => l.bau !== 'weg' && LINES[l.type].cat === 'strom').flatMap(l => l.pts.map(p => p.dev).filter(Boolean)));
// Ein neuer Verteiler geht vor dem alten
export const sourceOf = f => { const ok = f.devices.filter(d => d.bau !== 'weg' && d.edge != null && byId(f.rooms, d.room)).sort((a, b) => !!a.bau - !!b.bau); return ok.find(d => d.type === 'verteiler') ?? ok.find(d => d.type === 'zaehler'); };

// ---------- Wege an den Wänden: ein Ort ist {r: Raum, e: Wand, off: Abstand vom Wandanfang}, ein Weg eine Liste gerader Stücke {r, e, a, b} ----------
const spot = (f, d) => { if (d.edge == null) { const w = nearestWall(f, d); return { r: w.room, e: w.i, off: w.off }; } const r = byId(f.rooms, d.room), e = d.edge % r.pts.length; return { r, e, off: Math.max(0, Math.min(d.off, edge(r.pts, e).len)) }; };
const len = (r, e) => edge(r.pts, e).len, sum = runs => runs.reduce((s, q) => s + (q.hop ?? Math.abs(q.b - q.a)), 0);
function around(A, B) { // im selben Raum: beide Wege herum
  const r = A.r, n = r.pts.length, go = fwd => {
    if (A.e === B.e && (fwd ? B.off >= A.off : B.off <= A.off)) return [{ r, e: A.e, a: A.off, b: B.off }];
    const out = [{ r, e: A.e, a: A.off, b: fwd ? len(r, A.e) : 0 }];
    for (let i = (A.e + (fwd ? 1 : n - 1)) % n; ; i = (i + (fwd ? 1 : n - 1)) % n) {
      if (i === B.e) { out.push({ r, e: i, a: fwd ? 0 : len(r, i), b: B.off }); return out; }
      out.push({ r, e: i, a: fwd ? 0 : len(r, i), b: fwd ? len(r, i) : 0 });
    }
  };
  return [go(true), go(false)];
}
const ring = (A, B) => { const [a, b] = around(A, B); return sum(a) <= sum(b) ? a : b; };
const clear = (r, a, b) => { const n = Math.ceil(dist(a, b) / 10); for (let i = 1; i < n; i++) if (!inside({ x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n }, r.pts)) return false; return true; };
// Stellen an den Wänden, von denen es im rechten Winkel und ohne Hindernis zu einem Punkt im Raum geht
const landings = (r, p) => r.pts.flatMap((_, e) => { const E = edge(r.pts, e), q = project(p, E); return q.off > 2 && q.off < E.len - 2 && q.dn > 0 && clear(r, onEdge(E, q.off, 1), p) ? [{ r, e, off: q.off, dn: q.dn }] : []; });

// Kürzeste Wege von einem Ort durch das ganze Geschoss. Durch eine Wand geht es nur dort, wo zwei Räume aneinandergrenzen.
function ways(f, from, goals) {
  const marks = new Map(f.rooms.map(r => [r, r.pts.map(() => [])])), put = g => marks.get(g.r)[g.e].push(g.off); [from, ...goals].forEach(put);
  const nodes = [{ ...from }], links = new Map();
  f.rooms.forEach((A, i) => A.pts.forEach((_, ea) => { const a = edge(A.pts, ea); f.rooms.slice(i + 1).forEach(B => B.pts.forEach((_, eb) => {
    const b = edge(B.pts, eb); if (a.n.x * b.n.x + a.n.y * b.n.y > -0.995) return;
    const p = project(b.b, a), q = project(b.a, a), gap = -(p.dn + q.dn) / 2, lo = Math.max(0, p.off), hi = Math.min(a.len, q.off); if (gap < -1 || gap > OUTER * 2 || hi - lo < 20) return;
    const at = new Set([lo + 8, hi - 8, ...marks.get(A)[ea], ...marks.get(B)[eb].map(o => q.off - o)].filter(o => o >= lo + 4 && o <= hi - 4).map(o => Math.round(o * 10) / 10));
    for (const o of at) { const u = { r: A, e: ea, off: o }, v = { r: B, e: eb, off: Math.max(0, Math.min(b.len, q.off - o)) }; nodes.push(u, v); links.set(u, [v, gap]); links.set(v, [u, gap]); }
  })); }));
  // Im Flur und im Raum des Verteilers darf die Zuleitung auch gerade durch die Decke zur gegenüberliegenden Wand
  const hall = r => r === from.r || /flur|diele|gang|treppe/i.test(r.name), hops = new Map();
  for (const n of nodes.filter(n => hall(n.r))) { const E = edge(n.r.pts, n.e), p = onEdge(E, n.off, 1), to = landings(n.r, p).filter(q => { const G = edge(n.r.pts, q.e); return G.n.x * E.n.x + G.n.y * E.n.y < -.995; }).sort((a, b) => a.dn - b.dn)[0];
    if (to) { const m = { r: n.r, e: to.e, off: to.off }; nodes.push(m); hops.set(n, [m, to.dn]); hops.set(m, [n, to.dn]); } }
  const ends = goals.map(g => ({ ...g, goal: g })); nodes.push(...ends);
  const rooms = new Map(); for (const n of nodes) { if (!rooms.has(n.r)) rooms.set(n.r, []); rooms.get(n.r).push(n); n.d = Infinity; } nodes[0].d = 0;
  // Wände fremder Räume etwas teurer, damit die Zuleitung im Flur bleibt und erst am Ziel durch die Wand geht
  const open = new Set(nodes), dear = r => (hall(r) ? 1 : 1.15);
  const step = (n, m, c, runs) => { if (n.d + c < m.d - 1e-6) { m.d = n.d + c; m.by = n; m.runs = runs; } };
  while (open.size) {
    let n = null; for (const q of open) if (!n || q.d < n.d) n = q; if (n.d === Infinity) break; open.delete(n); if (n.goal) continue;
    for (const m of rooms.get(n.r)) if (open.has(m)) { const runs = ring(n, m); step(n, m, sum(runs) * dear(n.r), runs); }
    const h = hops.get(n); if (h && open.has(h[0])) step(n, h[0], h[1] + 90, [{ r: n.r, e: n.e, e2: h[0].e, off: n.off, off2: h[0].off, hop: h[1] }]);
    const l = links.get(n); if (l && open.has(l[0])) step(n, l[0], l[1] + 50, []);
  }
  return new Map(ends.filter(n => n.d < Infinity).map(n => { const runs = []; for (let q = n; q.by; q = q.by) runs.unshift(...q.runs); return [n.goal, { d: n.d, runs }]; }));
}

// ---------- Aus Wegen werden Leitungen: {type, note, steps: [{dev}, {runs}, {at: Punkt}, …]} ----------
const meet = (A, B, o) => { const a = onEdge(A, 0, o), b = onEdge(B, 0, o), c = A.d.x * B.d.y - A.d.y * B.d.x; if (Math.abs(c) < .05) return onEdge(B, 0, o); const k = ((b.x - a.x) * B.d.y - (b.y - a.y) * B.d.x) / c; return { x: a.x + A.d.x * k, y: a.y + A.d.y * k }; };
function lanes(f, skip) { // welche Spuren an welcher Wand schon belegt sind
  const used = new Map(), key = (r, e) => r.id + ':' + e, take = (r, e, a, b, lane) => { const k = key(r, e); if (!used.has(k)) used.set(k, []); used.get(k).push({ a: Math.min(a, b), b: Math.max(a, b), lane }); };
  for (const l of f.lines) if (!skip.has(l) && l.bau !== 'weg') for (let i = 1; i < l.pts.length; i++) for (const r of f.rooms) r.pts.forEach((_, e) => { const E = edge(r.pts, e), p = project(l.pts[i - 1], E), q = project(l.pts[i], E);
    if (Math.abs(p.dn - q.dn) < 1 && p.dn > -1 && p.dn < 25 && Math.min(p.off, q.off) < E.len && Math.max(p.off, q.off) > 0) take(r, e, p.off, q.off, Math.max(0, Math.round((p.dn - FIRST) / LANE))); });
  return { take, free: runs => { for (let n = 0; ; n++) if (!runs.some(q => used.get(key(q.r, q.e))?.some(u => u.lane === n && Math.min(Math.max(q.a, q.b), u.b) - Math.max(Math.min(q.a, q.b), u.a) > 1))) return n; } };
}
function draw(f, list, L) {
  for (const l of list) {
    const runs = l.steps.flatMap(s => s.runs ?? []), off = new Map();
    for (const r of new Set(runs.map(q => q.r))) { const own = runs.filter(q => q.r === r).map(q => (q.hop ? { r, e: 'quer' + Math.min(q.e, q.e2), a: (q.e < q.e2 ? q.off : q.off2) - 20, b: (q.e < q.e2 ? q.off : q.off2) + 20 } : q)), n = L.free(own); own.forEach(q => L.take(r, q.e, q.a, q.b, n)); off.set(r, FIRST + n * LANE); }
    const pts = [], push = p => { const q = pts.at(-1), v = { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, ...(p.dev ? { dev: p.dev } : {}) }; if (!q || q.dev !== v.dev || dist(q, v) > .5) pts.push(v); };
    for (const s of l.steps) {
      if (s.dev) push({ ...devPos(f, s.dev), dev: s.dev.id }); else if (s.at) push(s.at);
      else s.runs.forEach((q, i) => { const E = edge(q.r.pts, q.e), o = off.get(q.r), p = s.runs[i - 1], n = s.runs[i + 1]; if (q.hop) { const G = edge(q.r.pts, q.e2); push(onEdge(E, q.off, o)); push(onEdge(E, q.off + o - FIRST, o)); push(onEdge(G, q.off2 - o + FIRST, o)); push(onEdge(G, q.off2, o)); return; } if (!p || p.hop || p.r !== q.r || p.e === q.e) push(onEdge(E, q.a, o)); if (n && n.r === q.r && n.e !== q.e) push(meet(E, edge(n.r.pts, n.e), o)); else push(onEdge(E, q.b, o)); });
    }
    // Punkte auf gerader Strecke weglassen
    for (let i = pts.length - 2; i > 0; i--) { const a = pts[i - 1], b = pts[i], c = pts[i + 1]; if (!b.dev && !a.dev && !c.dev && Math.abs((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) < .5 && ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) >= 0 || dist(b, c) < 20)) pts.splice(i, 1); }
    if (pts.length > 1) f.lines.push({ id: uid(), type: l.type, note: l.note, pts });
  }
}

/** Eine einzelne Leitung an den Wänden entlang zwischen zwei Bauteilen, zum Beispiel vom Router zur Netzwerkdose. */
export function layBetween(f, type, a, b, note = '') {
  const g = spot(f, b), w = ways(f, spot(f, a), [g]).get(g); if (!w) return false;
  draw(f, [{ type, note, steps: [{ dev: a }, { runs: w.runs }, { dev: b }] }], lanes(f, new Set())); return true;
}

/** Verlegt in den Räumen alles, was noch keinen Strom hat. fresh: vorher die vorhandenen Stromleitungen dieser Räume entfernen. Ergebnis: {lines: Anzahl, lost: Räume ohne Weg zum Verteiler} oder null ohne Verteiler. */
export function layPower(f, rooms = f.rooms, { fresh = false, may = () => true, from = null } = {}) { // from: Durchbruch zum Stockwerk mit dem Verteiler
  const box = from ?? sourceOf(f); if (!box || !f.rooms.length) return null; const inRoom = new Set(rooms.map(r => r.id)), todo = [...rooms], before = f.lines.length;
  let gone = 0; let old = []; if (fresh) {
    const at = new Map(f.devices.map(d => [d.id, d])), hit = l => isPower(l) && !l.bau && may(l) && l.pts.some(p => p.dev && p.dev !== box.id && inRoom.has(at.get(p.dev)?.room)); old = f.lines.filter(hit); gone = old.length;
    f.lines = f.lines.filter(l => !old.includes(l));
    for (const l of old) for (const p of l.pts) { const r = byId(f.rooms, at.get(p.dev)?.room); if (r && p.dev !== box.id && !todo.includes(r)) todo.push(r); } // Räume, deren Leitung mit wegfiel
  }
  const holes = wallHoles(f), have = powered(f), feeds = [], local = [], lost = [], start = spot(f, box);
  const items = todo.map(r => { const ds = f.devices.filter(d => d.room === r.id && wantsPower(d)), wall = ds.filter(d => d.edge != null); return { r, ds, wall, free: ds.filter(d => d.edge == null).map(d => ({ d, p: { x: d.x, y: d.y }, land: landings(r, d) })) }; });
  const goals = new Map([[box, start]]), goal = d => { if (!goals.has(d)) goals.set(d, spot(f, d)); return goals.get(d); };
  const W = ways(f, start, items.flatMap(i => [...i.wall.map(goal), ...i.free.flatMap(q => q.land)]));
  for (const { r, wall, free } of items) {
    const need = d => !have.has(d.id), name = r.name || 'Raum', seen = new Map();
    // Kürzester Weg zwischen zwei Bauteilen mit allen senkrechten Stücken, zum Beispiel um eine Tür herum
    const on = (a, d) => { const k = a.id + d.id; if (!seen.has(k)) seen.set(k, around(goal(a), goal(d)).map(runs => ({ runs, l: wallLeg(f, r, runs, a, d, holes)?.len ?? sum(runs) + 2 * (r.height - 30) - a.z - d.z })).sort((x, y) => x.l - y.l)[0]); return seen.get(k); };
    const add = (type, note, from, to, runs, more = []) => { // an eine Leitung anhängen, die genau dort endet, sonst eine neue beginnen
      const l = local.find(l => l.type === type && l.last === from) ?? feeds.find(l => l.type === type && l.last === from), steps = [...(runs ? [{ runs }] : []), ...more, { dev: to }];
      if (l) { l.steps.push(...steps); l.last = to; } else local.push({ type, note, steps: [{ dev: from }, ...steps], last: to }); have.add(to.id);
    };
    const feed = (type, note, to) => { const w = W.get(goal(to)); if (!w) return false; feeds.push({ type, note, d: w.d, steps: [{ dev: box }, { runs: w.runs }, { dev: to }], last: to }); have.add(to.id); return true; };
    for (const d of wall) if (need(d) && OWN[d.type]) feed(OWN[d.type], `${name}: ${DEV[d.type].name}`, d);
    const sw = wall.filter(isSwitch), loads = wall.filter(d => LOADS.has(d.type)), wl = wall.filter(isLamp), atDoor = d => (holes[`${r.id}:${goal(d).e}`] ?? []).some(h => OPEN[h.o.type].kind === 'door' && Math.min(Math.abs(d.off - h.x0), Math.abs(d.off - h.x1)) < 45),
      cost = d => W.get(goal(d)).d + (isSwitch(d) && !atDoor(d) ? 250 : 0), near = l => l.filter(d => W.has(goal(d))).sort((a, b) => cost(a) - cost(b))[0]; // die Zuleitung endet am Schalter neben der Tür
    if (![...sw, ...loads, ...wl].some(need) && !free.some(q => need(q.d))) continue;
    let src = [...sw, ...loads].filter(d => !need(d)), live = sw.filter(d => !need(d));
    if (!src.length && !free.some(q => !need(q.d))) {
      const s = near(sw) ?? near(loads) ?? near(wl);
      if (s) { feed(SOCKET, `${name}: Zuleitung${loads.length ? ' und Steckdosen' : ''}`, s); src = r === start.r && !from ? [s, box] : [s]; // im Raum des Verteilers dürfen Steckdosen auch direkt von dort kommen
        if (isSwitch(s)) live = [s]; }
      else { const c = free.flatMap(q => q.land.filter(l => W.has(l)).map(l => ({ q, l, d: W.get(l).d + l.dn }))).sort((a, b) => a.d - b.d)[0]; if (c) { feeds.push({ type: 'nym315', note: `${name}: Licht`, d: c.d, steps: [{ dev: box }, { runs: W.get(c.l).runs }, { dev: c.q.d }], last: c.q.d }); have.add(c.q.d.id); } }
      if (!s && !free.some(q => !need(q.d))) { lost.push(r); continue; }
    }
    // Immer das nächstgelegene Bauteil anschließen: so bleibt an den Wänden die größte Lücke leitungsfrei
    // Ein Teil der Strecke bis dorthin zählt mit, damit keine unnötig lange Kette entsteht
    const deep = new Map(), best = (from, to) => { let b = null; for (const a of from) for (const d of to) { const w = on(a, d), c = w.l + .4 * (deep.get(a) ?? 0); if (!b || c < b.c - .01) b = { a, d, c, ...w }; } deep.set(b.d, (deep.get(b.a) ?? 0) + b.l); return b; };
    for (let t; (t = loads.filter(need)).length && src.length;) { const b = best(src, t); add(SOCKET, `${name}: Steckdosen`, b.a, b.d, b.runs); src.push(b.d); }
    for (let t; (t = sw.filter(need)).length && src.length;) { const p = t.filter(pair), from = live.filter(pair), b = p.length && from.length ? best(from, p) : best(src, t); add(pair(b.d) && pair(b.a) ? 'nym515' : 'nym315', `${name}: Schalter`, b.a, b.d, b.runs); live.push(b.d); }
    // Freie Bauteile (Deckenlampen, Bodendosen) und Wandlampen: vom nächsten Schalter oder von der vorigen Lampe aus
    const kind = a => (a.type === 'serie' ? 'nym515' : 'nym315'), done = free.filter(q => !need(q.d)), starts = live.length ? live : src;
    for (let t, u; (t = free.filter(q => need(q.d))).length + (u = wl.filter(need)).length;) {
      let b = null; const offer = c => { if (!b || c.l < b.l - .01) b = c; };
      for (const q of t) {
        const from = isLamp(q.d) ? starts : src; for (const a of from) for (const g of q.land) { const runs = ring(goal(a), g); offer({ l: sum(runs) + g.dn, go: () => add(isLamp(q.d) ? kind(a) : SOCKET, `${name}: ${isLamp(q.d) ? 'Licht' : 'Steckdosen'}`, a, q.d, runs) }); }
        if (isLamp(q.d)) for (const p of done) if (isLamp(p.d)) for (const c of [{ x: q.p.x, y: p.p.y }, { x: p.p.x, y: q.p.y }]) { const straight = Math.min(dist(c, q.p), dist(c, p.p)) < 3; if (straight ? clear(r, p.p, q.p) : inside(c, r.pts) && clear(r, p.p, c) && clear(r, c, q.p)) offer({ l: dist(p.p, c) + dist(c, q.p), go: () => add(p.type ?? 'nym315', `${name}: Licht`, p.d, q.d, null, straight ? [] : [{ at: c }]), type: p.type }); }
      }
      for (const d of u) for (const a of starts) { const w = on(a, d); offer({ l: w.l, go: () => add(kind(a), `${name}: Licht`, a, d, w.runs) }); }
      if (!b) break; b.go(); for (const q of t) if (!need(q.d) && !done.includes(q)) { q.type = local.find(l => l.last === q.d)?.type; done.push(q); } for (const d of u) if (!need(d)) starts.push(d);
    }
  }
  // Kurze Zuleitungen zuerst: sie liegen innen an der Wand und biegen ab, ohne die anderen zu kreuzen
  draw(f, [...feeds.sort((a, b) => a.d - b.d), ...local], lanes(f, new Set())); keepArt(old, f.lines.slice(before - gone));
  return { lines: f.lines.length - before + gone, gone, lost };
}
