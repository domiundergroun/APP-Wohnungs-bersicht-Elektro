import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { edge, onEdge, cutWall, wallArea, outerRings, outerDepth, bbox, inside, labelPoint, project, clamp, area, segDist } from './geom.js';
import { DEV, OPEN, LINES } from './catalog.js';
import { byId, wallHoles, neighbor, devPos, linePath3, floorHeight, OUTER, SLAB } from './model.js';
import { viewOf } from './umbau.js';
import { wells, without } from './treppe.js';
import { slits, lageOf, inhaltOf, pipeOf, SLIT } from './verlegeart.js'; import { GLOW } from './verbund.js';
import { buildDevice, box, MAT } from './meshes3d.js'; import './moebel3d.js';
import { floorMat } from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x / 100, y / 100, z / 100);

class Quads { // sammelt Rechtecke; Ecken im Umlauf, Seite nach Normale
  p = []; n = []; u = []; i = []; c = null;
  add(c, n, uv) {
    const k = this.p.length / 3, a = c[1].clone().sub(c[0]).cross(c[2].clone().sub(c[0]));
    c.forEach((q, j) => { this.p.push(q.x, q.y, q.z); this.n.push(n.x, n.y, n.z); this.u.push(...(uv?.[j] ?? [q.x, q.z])); });
    this.i.push(...(a.dot(n) > 0 ? [k, k + 1, k + 2, k, k + 2, k + 3] : [k, k + 2, k + 1, k, k + 3, k + 2]));
  }
  poly(pts, holes, y, up) {
    const all = [...pts, ...holes.flat()], k = this.p.length / 3, v2 = a => a.map(p => new THREE.Vector2(p.x, p.y));
    const tri = THREE.ShapeUtils.triangulateShape(v2(pts), holes.map(v2));
    all.forEach(p => { this.p.push(p.x / 100, y / 100, p.y / 100); this.n.push(0, up ? 1 : -1, 0); this.u.push(p.x / 100, p.y / 100); });
    for (const [a, b, c] of tri) {
      const A = all[a], B = all[b], C = all[c], s = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
      this.i.push(k + a, ...((s < 0) === up ? [k + b, k + c] : [k + c, k + b]));
    }
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); if (this.c) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); return g;
  }
}
const wallQuad = (Q, e, r, dn = 0, nrm = e.n) => {
  const at = (off, z) => { const p = onEdge(e, off, dn); return V(p.x, z, p.y); };
  Q.add([at(r.x0, r.z0), at(r.x1, r.z0), at(r.x1, r.z1), at(r.x0, r.z1)], new THREE.Vector3(nrm.x, 0, nrm.y), [[r.x0 / 100, r.z0 / 100], [r.x1 / 100, r.z0 / 100], [r.x1 / 100, r.z1 / 100], [r.x0 / 100, r.z1 / 100]]);
};

// Wandstück mit weich abgedunkelten Raumkanten
function shadedWall(Q, e, r, H) {
  Q.c ??= []; const B = 28, cut = (a, b, L) => [a, ...[B, L - B].filter(v => v > a + .5 && v < b - .5 && L > B * 2.2), b], xs = cut(r.x0, r.x1, e.len), zs = cut(r.z0, r.z1, H);
  const sh = (v, L) => (L > B * 2.2 ? .84 + .16 * Math.min(1, Math.min(v, L - v) / B) : .92);
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
    const q = { x0: xs[i], x1: xs[i + 1], z0: zs[j], z1: zs[j + 1] }; wallQuad(Q, e, q);
    for (const [x, z] of [[q.x0, q.z0], [q.x1, q.z0], [q.x1, q.z1], [q.x0, q.z1]]) { const c = sh(x, e.len) * sh(z, H); Q.c.push(c, c, c * .995); }
  }
}

export class View3D {
  constructor(host, app) {
    this.host = host; this.app = app; this.mode = 'model'; this.night = false; this.showLines = true; this.lit = null; this.open = new Set(); this.closed = new Set();
    this.move = { x: 0, y: 0 }; this.keys = new Set(); this.yaw = 0; this.pitch = 0; this.pos = { x: 0, y: 0 };
  }
  init() {
    const r = (this.r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false;
    this.host.prepend(r.domElement); r.domElement.style.touchAction = 'none';
    this.scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(r); this.scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose();
    this.cam = new THREE.PerspectiveCamera(45, 1, .04, 200); this.cam.rotation.order = 'YXZ';
    this.orbit = new OrbitControls(this.cam, r.domElement); Object.assign(this.orbit, { enableDamping: true, dampingFactor: .12, maxPolarAngle: 1.45, minDistance: 1.5, maxDistance: 80 });
    this.orbit.addEventListener('change', () => this.wake());
    this.sun = new THREE.DirectionalLight('#FFF1DC', 3); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -.0004; this.sun.shadow.normalBias = .025; this.sun.shadow.radius = 4;
    this.hemi = new THREE.HemisphereLight('#F2F7FF', '#DDD3C6', .8);
    this.pool = Array.from({ length: 4 }, () => new THREE.PointLight('#FFD9A0', 0, 9, 1.6));
    this.scene.add(this.sun, this.sun.target, this.hemi, ...this.pool);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(90, 48).rotateX(-Math.PI / 2), (this.groundMat = new THREE.MeshStandardMaterial({ color: '#E9EFEC', roughness: 1 })));
    ground.position.y = -.32; ground.receiveShadow = true; this.scene.add(ground); this.ground = ground;
    this.lampOn = new THREE.MeshStandardMaterial({ color: '#FFF4DF', emissive: '#FFD894', emissiveIntensity: 2.2 }); this.lampOff = new THREE.MeshStandardMaterial({ color: '#FBF8F0', roughness: .3 });
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.bind(); new ResizeObserver(() => this.resize()).observe(this.host);
  }
  resize() { const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !this.r) return; this.r.setSize(w, h); this.cam.aspect = w / h; this.setFov(); this.wake(); }
  setFov() { this.cam.fov = this.mode === 'walk' ? (this.cam.aspect < 1 ? 78 : 62) : this.cam.aspect < 1 ? 55 : 42; this.cam.updateProjectionMatrix(); }
  show(on) { this.active = on; if (on) { if (!this.r) this.init(); this.resize(); this.build(); if (this.mode === 'walk') this.enterWalk(true); else this.frame(); this.wake(); } else { this.keys.clear(); this.move = { x: 0, y: 0 }; } }
  wake() { this.dirty = true; if (!this.raf && this.active) this.raf = requestAnimationFrame(t => this.tick(t)); }
  tick(t) {
    this.raf = 0; if (!this.active) return; const dt = Math.min(.05, (t - (this.last || t)) / 1000 || .016); this.last = t;
    let again = false;
    if (this.mode === 'walk') again = this.step(dt); else again = this.orbit.update();
    for (const a of this.anims || []) { const d = a.to - a.o.rotation.y; if (Math.abs(d) > .005) { a.o.rotation.y += d * Math.min(1, dt * 7); again = true; } else a.o.rotation.y = a.to; }
    this.r.render(this.scene, this.cam); if (again) this.wake(); else this.last = 0;
  }
  setMode(m) { this.mode = m; this.orbit.enabled = m === 'model'; this.showLines = m === 'model'; this.build(); this.setFov(); if (m === 'walk') this.enterWalk(); else this.frame(); this.wake(); }

  dispose() { this.root.traverse(o => { if (o.userData.own) { o.geometry?.dispose(); if (o.material && o.userData.mat) o.material.dispose(); } }); this.root.clear(); }
  build() {
    this.dispose(); this.anims = []; this.roomMats = {}; this.lamps = [];
    const p = this.app.project, ai = p.floors.indexOf(this.app.floor), walk = this.mode === 'walk'; let base = 0, below = []; this.base = 0;
    p.floors.forEach((raw, i) => { const f = viewOf(p, raw, this.app.stand === 'alt' ? 'alt' : 'neu'); // „Alles“ zeigt in 3D den Stand nach dem Umbau
      if (i === ai) this.base = base;
      if (walk ? i === ai : i <= ai) { const g = new THREE.Group(); g.position.y = base / 100; this.root.add(g); this.buildFloor(f, g, i === ai, below, i < p.floors.length - 1 ? wells(f) : []); }
      below = wells(f);
      base += floorHeight(f) + SLAB;
    });
    this.ground.position.y = walk ? this.base / 100 - .32 - (ai > 0 ? this.base / 100 : 0) : -.32;
    this.light();
  }
  own(geo, mat, g, o = {}) { const m = new THREE.Mesh(geo, mat); m.castShadow = o.cast ?? true; m.receiveShadow = true; m.userData = { own: true, mat: o.mat, ...o.data }; g.add(m); return m; }
  /** below: Treppenlöcher im Boden, above: in der Decke. */
  buildFloor(f, g, active, below = [], above = []) {
    const walk = this.mode === 'walk', holes = wallHoles(f), H = floorHeight(f), trim = new Quads(), rev = new Quads(), base = new Quads();
    for (const r of f.rooms) {
      const Q = new Quads(), fl = new Quads(), ce = new Quads();
      r.pts.forEach((_, i) => {
        const e = edge(r.pts, i);
        for (const c of cutWall(e.len, r.height, holes[`${r.id}:${i}`] || [])) {
          shadedWall(Q, e, c, r.height);
          if (c.z0 === 0 && c.z1 > 8) { wallQuad(trim, e, { ...c, z1: 6 }, 1.2); const a = onEdge(e, c.x0), b = onEdge(e, c.x1), A = onEdge(e, c.x0, 1.2), B = onEdge(e, c.x1, 1.2); trim.add([V(a.x, 6, a.y), V(b.x, 6, b.y), V(B.x, 6, B.y), V(A.x, 6, A.y)], new THREE.Vector3(0, 1, 0)); }
        }
      });
      for (const a of without(r.pts, below)) fl.poly(a.outer, a.holes, 0, true); for (const a of without(r.pts, above)) ce.poly(a.outer, a.holes, r.height, false);
      const mats = (this.roomMats[r.id] = { wall: new THREE.MeshStandardMaterial({ color: r.color, vertexColors: true, roughness: .92 }), floor: floorMat(r.floor), ceil: new THREE.MeshStandardMaterial({ color: '#FBFAF6', roughness: 1 }) });
      this.own(Q.geo(), mats.wall, g, { mat: 1 }); this.own(fl.geo(), mats.floor, g, { mat: 1 });
      if (walk) this.own(ce.geo(), mats.ceil, g, { mat: 1 });
    }
    if (!walk) { const cap = new Quads(); wallArea(f.rooms, OUTER, f.openings.filter(o => o.type === 'wand').map(o => this.gap(f, o))).forEach(a => cap.poly(a.outer, a.holes, H, true)); if (cap.i.length) this.own(cap.geo(), this.capMat ??= new THREE.MeshStandardMaterial({ color: '#33474F', roughness: .8 }), g, { cast: false }); }
    // Bodenplatte unter den Wänden, damit Türschwellen und Außenkanten sauber schließen
    outerRings(f.rooms, OUTER).forEach(r => { for (const a of without(r, below)) base.poly(a.outer, a.holes, -1, true); r.forEach((_, i) => { const e = edge(r, i); wallQuad(base, e, { x0: 0, x1: e.len, z0: -SLAB, z1: -1 }, 0, { x: -e.n.x, y: -e.n.y }); }); });
    for (const w of below) w.forEach((_, i) => { const e = edge(w, i); wallQuad(base, e, { x0: 0, x1: e.len, z0: -SLAB, z1: 0 }); }); // Rand des Treppenlochs
    if (base.i.length) this.own(base.geo(), this.baseMat ??= new THREE.MeshStandardMaterial({ color: '#8C8A82', roughness: .8 }), g);
    if (walk) { // Dach nur als Schattenwerfer, sonst scheint die Sonne durch die Fugen
      const roof = new Quads(); outerRings(f.rooms, OUTER).forEach(r => { roof.poly(r, [], H + 1.5, true); roof.poly(r, [], H + 1.5, false); });
      if (roof.i.length) this.own(roof.geo(), this.capMat ??= new THREE.MeshStandardMaterial({ color: '#33474F', roughness: .8 }), g);
      this.shell(f, g, H);
    }
    for (const o of f.openings) this.opening(f, o, g, rev, active);
    this.trimMat ??= new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: .45 });
    this.revMat ??= new THREE.MeshStandardMaterial({ color: '#F3F1EA', roughness: .85, side: THREE.DoubleSide });
    if (trim.i.length) this.own(trim.geo(), this.trimMat, g, { cast: false }); if (rev.i.length) this.own(rev.geo(), this.revMat, g);
    const L = this.app.layers;
    for (const d of f.devices) {
      const t = DEV[d.type]; if (L[t.cat] === false) continue;
      const glow = active && this.app.glow?.has(d.id), lm = t.light ? this.lampOff.clone() : null, o = buildDevice(d, lm), p = devPos(f, d), rm = byId(f.rooms, d.room), h = rm?.height ?? H;
      o.position.copy(V(p.x, t.mount === 'ceiling' ? h : t.riser ? (d.z > 0 ? h - .8 : 0) : t.mount === 'floor' ? 0 : d.z, p.y)); o.rotation.y = -p.rot; o.userData.pick = { kind: 'devices', id: d.id }; g.add(o);
      if (t.light) this.lamps.push({ glow, room: d.room, floor: active, mat: lm, at: V(p.x + (t.mount === 'wall' ? p.n.x * 25 : 0), (t.mount === 'ceiling' ? h - (d.type === 'pendel' ? 95 : 25) : d.z) + (g.position.y * 100), p.y + (t.mount === 'wall' ? p.n.y * 25 : 0)) });
      if (glow) this.mark(o, g, GLOW); else if (active && this.app.sel?.id === d.id) this.mark(o, g);
    }
    if (L.lines !== false) { this.surface(f, g); if (this.showLines) { if (L.schlitze !== false) this.slits(f, g); this.lines(f, g); } }
    if (active) this.colliders(f);
  }
  mark(o, g, c = '#FF6A1A') { o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o); b.expandByScalar(.02); const h = new THREE.Box3Helper(b, c); h.material.depthTest = false; h.renderOrder = 9; this.root.add(h); void g; }
  shell(f, g, H) { // Außenfassade mit Fensterlöchern
    const Q = new Quads();
    for (const ring of outerRings(f.rooms, OUTER)) ring.forEach((_, i) => {
      const e = edge(ring, i), hs = [];
      for (const o of f.openings) { const r = byId(f.rooms, o.room), w = edge(r.pts, o.edge); if (w.n.x * e.n.x + w.n.y * e.n.y < .99 || neighbor(f, o)) continue; const q = project(onEdge(w, o.off), e); if (q.dn > OUTER - 3 && q.dn < outerDepth(f.rooms, w, o.off, OUTER) + 3 && q.off > 0 && q.off < e.len) hs.push({ x0: q.off - o.w / 2, x1: q.off + o.w / 2, z0: o.sill, z1: o.type === 'wand' ? H : o.sill + o.h }); }
      for (const c of cutWall(e.len, H, hs)) wallQuad(Q, e, c, 0, { x: -e.n.x, y: -e.n.y });
    });
    if (Q.i.length) this.own(Q.geo(), this.shellMat ??= new THREE.MeshStandardMaterial({ color: '#E8E2D4', roughness: .95 }), g);
  }
  /** Grundfläche eines fehlenden Wandstücks. */
  gap(f, o) { const r = byId(f.rooms, o.room), e = edge(r.pts, o.edge % r.pts.length), D = Math.max(neighbor(f, o)?.gap ?? outerDepth(f.rooms, e, o.off, OUTER), 1), a = o.off - o.w / 2, b = o.off + o.w / 2; return [onEdge(e, a), onEdge(e, b), onEdge(e, b, -D), onEdge(e, a, -D)]; }
  opening(f, o, g, rev) {
    if (o.type === 'wand') { // Boden und Decke laufen durch, an den Enden bleibt die Stirnseite der Wand
      const r = byId(f.rooms, o.room), q = this.gap(f, o), m = this.roomMats[r.id], fl = new Quads(), ce = new Quads(), e = edge(r.pts, o.edge % r.pts.length), up = z => p => V(p.x, z, p.y), n = new THREE.Vector3(e.d.x, 0, e.d.y); fl.poly(q, [], 0, true); this.own(fl.geo(), m.floor, g);
      for (const [a, b, s] of [[q[0], q[3], 1], [q[1], q[2], -1]]) rev.add([up(0)(a), up(0)(b), up(r.height)(b), up(r.height)(a)], n.clone().multiplyScalar(s)); if (this.mode === 'walk') { ce.poly(q, [], r.height, false); this.own(ce.geo(), m.ceil, g); } return; }
    const r = byId(f.rooms, o.room), e = edge(r.pts, o.edge), nb = neighbor(f, o), D = Math.max(nb ? nb.gap : outerDepth(f.rooms, e, o.off, OUTER), 1), T = OPEN[o.type], a = o.off - o.w / 2, b = o.off + o.w / 2, z0 = o.sill, z1 = o.sill + o.h;
    const at = (off, dn, z) => { const p = onEdge(e, off, dn); return V(p.x, z, p.y); }, d3 = new THREE.Vector3(e.d.x, 0, e.d.y), up = new THREE.Vector3(0, 1, 0);
    rev.add([at(a, 0, z0), at(a, -D, z0), at(a, -D, z1), at(a, 0, z1)], d3); rev.add([at(b, 0, z0), at(b, -D, z0), at(b, -D, z1), at(b, 0, z1)], d3.clone().negate());
    rev.add([at(a, 0, z1), at(b, 0, z1), at(b, -D, z1), at(a, -D, z1)], up.clone().negate()); if (z0 > 0) rev.add([at(a, 0, z0), at(b, 0, z0), at(b, -D, z0), at(a, -D, z0)], up);
    const G = new THREE.Group(), c = onEdge(e, o.off); G.position.copy(V(c.x, z0, c.y)); G.rotation.y = -Math.atan2(e.d.y, e.d.x); G.scale.setScalar(.01); G.userData.pick = { kind: 'openings', id: o.id }; g.add(G);
    const w = o.w, h = o.h;
    if (T.kind === 'window') {
      const z = -D * .6, n = o.type === 'fenster' || o.type === 'balkon' ? 1 : 2, F = o.type === 'balkon' ? 9 : 6;
      G.add(box(w, F, 7, MAT.white, 0, F / 2, z), box(w, F, 7, MAT.white, 0, h - F / 2, z), box(F, h, 7, MAT.white, -w / 2 + F / 2, h / 2, z), box(F, h, 7, MAT.white, w / 2 - F / 2, h / 2, z));
      if (n === 2) G.add(box(F * 1.4, h, 7, MAT.white, 0, h / 2, z));
      const gl = box(w - F * 2, h - F * 2, .6, MAT.glass, 0, h / 2, z); gl.castShadow = false; G.add(gl, box(2, 12, 2, MAT.chrome, n === 2 ? 0 : (o.hinge ? -1 : 1) * (w / 2 - F / 2), Math.min(h / 2, 105), z + 5));
      if (o.type === 'balkon') G.add(box(w - F, 14, 6, MAT.white, 0, 9, z)); // Sockel des Flügels
      if (z0 > 20) G.add(box(w + 8, 2.5, D * .5 + 8, MAT.white, 0, -.6, -D * .25 + 4));
      return;
    }
    const F = 5; // Zarge
    G.add(box(F, h + F, D + 2.4, MAT.white, -w / 2 - F / 2 + 1, (h + F) / 2, -D / 2), box(F, h + F, D + 2.4, MAT.white, w / 2 + F / 2 - 1, (h + F) / 2, -D / 2), box(w, F, D + 2.4, MAT.white, 0, h + F / 2 - 1, -D / 2), box(w, .8, D, MAT.wood, 0, 0, -D / 2));
    if (o.type === 'durchgang') return;
    const mat = o.type === 'haustuer' ? MAT.front : MAT.door, out = !nb, isOpen = out ? this.open.has(o.id) : !this.closed.has(o.id);
    if (o.type === 'schiebe') { const L = box(w + 4, h, 3.5, mat, isOpen ? (o.hinge ? -1 : 1) * w * .92 : 0, h / 2, 4); G.add(L, box(w * 2, 5, 3, MAT.steel, (o.hinge ? -1 : 1) * w * .5, h + 6, 4)); return; }
    const side = o.side ? -1 : 1, zf = o.side ? -D + 2 : -2;
    const leaf = (hx, dir, L) => { const q = new THREE.Group(); q.position.set(hx, 0, zf); q.add(box(L - .6, h - 1, 4, mat, (dir * L) / 2, h / 2, 0), box(12, 2, 1.6, MAT.chrome, dir * (L - 12), 105, 5), box(12, 2, 1.6, MAT.chrome, dir * (L - 12), 105, -5), box(2, 2, 11, MAT.chrome, dir * (L - 7), 105, 0));
      if (o.type !== 'haustuer') q.add(box(L - 26, h - 34, 4.3, MAT.off, (dir * L) / 2, h / 2 + 2, 0)); const ang = -dir * side * 1.45; q.rotation.y = isOpen ? ang : 0; G.add(q); this.anims.push({ id: o.id, o: q, ang, to: q.rotation.y }); };
    if (o.type === 'tuer2') { leaf(-w / 2, 1, w / 2); leaf(w / 2, -1, w / 2); } else o.hinge ? leaf(w / 2, -1, w) : leaf(-w / 2, 1, w);
  }
  /** Was man später wirklich sieht: Kanäle, Rohre und Kabel auf der Wand. Im Modell halb durchsichtig, damit die Leitung darin erkennbar bleibt, dort auch Rohre in der Wand. */
  surface(f, g) {
    const by = { kanal: [], rohr: [], kabel: [] }, see = this.showLines, L = this.app.layers;
    for (const l of f.lines) { const ap = lageOf(l) !== 'up', pipe = inhaltOf(l) !== 'kabel', k = lageOf(l) === 'kanal' ? 'kanal' : pipe ? 'rohr' : 'kabel'; if (L[LINES[l.type].cat] === false || (!ap && !(see && pipe)) || (see && k === 'kabel')) continue;
      const p = linePath3(f, l).map(q => V(q.x, q.z, q.y)), s = k === 'kanal' ? .04 : k === 'rohr' ? pipeOf(l) / 1000 : .011;
      for (let i = 1; i < p.length; i++) { const v = p[i].clone().sub(p[i - 1]), n = v.length(); if (n < .001) continue; const m = p[i].clone().add(p[i - 1]).multiplyScalar(.5), geo = k === 'kanal' ? new THREE.BoxGeometry(s, s, n + s) : new THREE.CylinderGeometry(s / 2, s / 2, n + s * .4, 10).rotateX(Math.PI / 2); by[k].push(geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), v.normalize())).translate(m.x, m.y, m.z)); } }
    for (const [k, gs] of Object.entries(by)) { if (!gs.length) continue; const geo = mergeGeometries(gs); gs.forEach(x => x.dispose()); const o = this.own(geo, new THREE.MeshStandardMaterial({ color: k === 'kanal' ? '#F7F7F4' : k === 'rohr' ? '#8E989C' : '#B9BDBD', roughness: .55, ...(see ? { transparent: true, opacity: .55, depthWrite: false } : {}) }), g, { mat: 1, cast: !see }); o.renderOrder = see ? 7 : 0; o.raycast = () => {}; }
  }
  /** Kabelschlitze als rote Bahnen auf der Wand. */
  slits(f, g) {
    const Q = new Quads(); for (const q of slits({ ...f, lines: f.lines.filter(l => this.app.layers[LINES[l.type].cat] !== false) })) wallQuad(Q, edge(q.r.pts, q.i), q.up ? { x0: q.c0, x1: q.c1, z0: q.a, z1: q.b } : { x0: q.a, x1: q.b, z0: q.c0, z1: q.c1 }, .35);
    if (Q.i.length) { const o = this.own(Q.geo(), new THREE.MeshStandardMaterial({ color: SLIT, roughness: .9, transparent: true, opacity: .45, depthWrite: false }), g, { mat: 1, cast: false }); o.renderOrder = 4; o.raycast = () => {}; }
  }
  lines(f, g) {
    const by = {}, glow = this.app.glow;
    for (const l of f.lines) { if (this.app.layers[LINES[l.type].cat] === false) continue; const kind = glow?.has(l.id) ? '*' : l.type, p = linePath3(f, l).map(q => V(q.x, q.z, q.y)), rad = Math.max(LINES[l.type].r, .9) / 100 * (kind === '*' ? 1.8 : this.app.sel?.id === l.id ? 2 : 1);
      for (let i = 0; i < p.length; i++) { (by[kind] ??= []).push(new THREE.SphereGeometry(rad * 1.25, 8, 6).translate(p[i].x, p[i].y, p[i].z)); if (!i) continue; const v = p[i].clone().sub(p[i - 1]), L = v.length(); if (L < .001) continue; by[kind].push(new THREE.CylinderGeometry(rad, rad, L, 8).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize())).translate((p[i].x + p[i - 1].x) / 2, (p[i].y + p[i - 1].y) / 2, (p[i].z + p[i - 1].z) / 2)); } }
    // Was offen vor einem liegt, kräftig; was hinter Wänden anderer Räume läuft, nur schwach
    for (const [t, gs] of Object.entries(by)) { const c = t === '*' ? GLOW : LINES[t].color, geo = mergeGeometries(gs); gs.forEach(x => x.dispose());
      for (const [depthTest, opacity, order] of glow && t !== '*' ? [[true, .15, 6]] : [[false, t === '*' ? .5 : .16, 5], [true, 1, 6]]) { const o = this.own(geo, new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: .35, roughness: .5, depthTest, depthWrite: depthTest, transparent: true, opacity }), g, { mat: 1, cast: false }); o.renderOrder = order; o.raycast = () => {}; } }
  }
  colliders(f) {
    const S = (this.segs = []), holes = wallHoles(f);
    const pass = h => OPEN[h.o.type].kind !== 'window' && h.z0 < 15 && neighbor(f, h.o);
    for (const r of f.rooms) r.pts.forEach((_, i) => { const e = edge(r.pts, i); for (const c of cutWall(e.len, 100, (holes[`${r.id}:${i}`] || []).filter(pass).map(h => ({ ...h, z0: 0, z1: 100 })))) S.push([onEdge(e, c.x0), onEdge(e, c.x1)]); });
    for (const o of f.openings) { const nb = OPEN[o.type].kind !== 'window' && neighbor(f, o); if (!nb) continue; const e = edge(byId(f.rooms, o.room).pts, o.edge); for (const s of [-1, 1]) S.push([onEdge(e, o.off + s * o.w / 2, 0), onEdge(e, o.off + s * o.w / 2, -nb.gap)]); }
  }
  // ---- Licht ----
  isLit(id) { return this.lit ? this.lit.has(id) : this.night; }
  toggleRoom(id) { this.lit ??= new Set(this.night ? this.app.floor.rooms.map(r => r.id) : []); this.lit.has(id) ? this.lit.delete(id) : this.lit.add(id); this.light(); this.wake(); return this.lit.has(id); }
  setNight(n) { this.night = n; this.lit = null; this.light(); this.wake(); }
  light() {
    const walk = this.mode === 'walk', n = this.night, pts = this.app.floor.rooms.flatMap(r => r.pts), b = pts.length ? bbox(pts) : { x0: 0, y0: 0, w: 500, h: 500 }, c = V(b.x0 + b.w / 2, this.base, b.y0 + b.h / 2), R = Math.max(b.w, b.h, 400) / 100;
    this.sun.position.copy(c).add(new THREE.Vector3(-.75, walk ? .8 : 1.35, .85).multiplyScalar(R * 1.6)); this.sun.target.position.copy(c);
    const sc = this.sun.shadow.camera; Object.assign(sc, { left: -R * .95, right: R * .95, top: R * .95, bottom: -R * .95, near: .1, far: R * 6 }); sc.updateProjectionMatrix();
    this.sun.color.set(n ? '#9DB8E8' : '#FFF1DC'); this.sun.intensity = n ? .25 : walk ? 4 : 2.6; this.hemi.intensity = n ? .1 : walk ? 1.35 : .8; this.scene.environmentIntensity = n ? .1 : walk ? .6 : .55; this.r.toneMappingExposure = n ? 1.15 : 1;
    const sky = n ? (walk ? '#101A2C' : '#1A2630') : walk ? '#BFDDF0' : '#EEF3F1'; this.scene.background = new THREE.Color(sky); this.groundMat.color.set(n ? '#1B2830' : walk ? '#9DB38C' : '#EEF3F1'); this.scene.fog = new THREE.Fog(sky, walk ? 25 : R * 5, walk ? 85 : R * 14);
    for (const [id, m] of Object.entries(this.roomMats)) { const on = this.isLit(id) && this.lamps.some(l => l.room === id); for (const k of ['wall', 'floor', 'ceil']) { m[k].emissive.set(on ? '#FFC98A' : '#000'); m[k].emissiveIntensity = on ? (n ? (k === 'floor' ? .1 : .2) : .04) : 0; } }
    const lit = this.lamps.filter(l => { const on = l.glow || this.isLit(l.room); const s = on ? this.lampOn : this.lampOff; l.mat.color.copy(s.color); l.mat.emissive.copy(s.emissive); l.mat.emissiveIntensity = on ? s.emissiveIntensity : 0; return on && l.floor; });
    const here = walk && this.curRoom?.id, pick = here ? lit.filter(l => l.room === here) : lit.filter((l, i) => lit.findIndex(m => m.room === l.room) === i);
    this.pool.forEach((p, i) => { const l = pick[i]; p.intensity = l ? (n ? 7 : 2.5) / Math.max(1, here ? Math.min(pick.length, 4) * .7 : 1) : 0; if (l) p.position.copy(l.at); });
    this.r.shadowMap.needsUpdate = true;
  }
  // ---- Kamera ----
  frame() {
    const pts = this.app.floor.rooms.flatMap(r => r.pts); if (!pts.length) return; this.setFov();
    const b = bbox(pts), H = floorHeight(this.app.floor), c = V(b.x0 + b.w / 2, this.base + H * .3, b.y0 + b.h / 2), dir = new THREE.Vector3(this.cam.aspect < 1 ? .2 : .42, 1.25, .95).normalize();
    const cs = [b.x0 - 30, b.x1 + 30].flatMap(x => [b.y0 - 30, b.y1 + 30].flatMap(y => [0, H].map(z => V(x, this.base + z, y))));
    this.orbit.target.copy(c); let lo = 1, hi = 80;
    for (let i = 0; i < 18; i++) { const d = (lo + hi) / 2; this.cam.position.copy(c).addScaledVector(dir, d); this.cam.lookAt(c); this.cam.updateMatrixWorld(); const fits = cs.every(p => { const q = p.clone().project(this.cam); return Math.abs(q.x) < .95 && Math.abs(q.y) < .8 && q.z < 1; }); fits ? (hi = d) : (lo = d); }
    this.cam.position.copy(c).addScaledVector(dir, hi); this.orbit.update();
  }
  enterWalk(keep) {
    const f = this.app.floor, ok = keep && f.rooms.some(r => inside(this.pos, r.pts));
    if (!ok && f.rooms.length) {
      const sel = this.app.sel?.kind === 'rooms' && byId(f.rooms, this.app.sel.id), r = sel || f.rooms.reduce((a, q) => (area(q.pts) > area(a.pts) ? q : a)), b = bbox(r.pts);
      // Startpunkt mit der längsten freien Sicht: aus den Raumecken quer durch den Raum schauen
      const c = labelPoint(r.pts), cs = [[.16, .2], [.84, .2], [.16, .8], [.84, .8]].map(([u, v]) => ({ x: b.x0 + b.w * u, y: b.y0 + b.h * v })).filter(p => inside(p, r.pts) && Math.min(...r.pts.map((q, i) => segDist(p, q, r.pts[(i + 1) % r.pts.length]))) > 32);
      this.pos = cs.reduce((m, p) => (Math.hypot(p.x - c.x, p.y - c.y) > Math.hypot(m.x - c.x, m.y - c.y) ? p : m), cs[0] ?? c); this.pos = { ...this.pos };
      const dx = c.x - this.pos.x, dy = c.y - this.pos.y; this.yaw = dx || dy ? Math.atan2(-dx, -dy) : 0; this.pitch = -.12;
    }
    this.curRoom = null; this.place();
  }
  place() { this.cam.position.set(this.pos.x / 100, this.base / 100 + 1.65, this.pos.y / 100); this.cam.rotation.set(this.pitch, this.yaw, 0); const r = this.app.floor.rooms.find(r => inside(this.pos, r.pts)); if (r && r !== this.curRoom) { this.curRoom = r; this.light(); this.app.onRoom?.(r); } }
  step(dt) {
    const k = this.keys, mx = this.move.x + (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0), my = this.move.y + (k.has('s') || k.has('arrowdown') ? 1 : 0) - (k.has('w') || k.has('arrowup') ? 1 : 0), l = Math.hypot(mx, my);
    if (l > .05) { const v = (Math.min(1, l) * 170 * dt) / l, c = Math.cos(this.yaw), s = Math.sin(this.yaw); this.walkBy((mx * c + my * s) * v, (-mx * s + my * c) * v); }
    this.place(); return l > .05;
  }
  walkBy(dx, dy) {
    const p = this.pos, R = 22; p.x += dx; p.y += dy;
    for (let it = 0; it < 3; it++) for (const [a, b] of this.segs || []) { const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1e-6, t = clamp(((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2, 0, 1), qx = p.x - a.x - t * (b.x - a.x), qy = p.y - a.y - t * (b.y - a.y), d = Math.hypot(qx, qy); if (d < R && d > 1e-6) { p.x += (qx / d) * (R - d); p.y += (qy / d) * (R - d); } }
  }
  bind() {
    const el = this.r.domElement; let q = null;
    el.addEventListener('pointerdown', e => { q ??= { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), far: false }; try { el.setPointerCapture(e.pointerId); } catch { /* egal */ } });
    el.addEventListener('pointermove', e => { if (!q || e.pointerId !== q.id) return; if (Math.hypot(e.clientX - q.x0, e.clientY - q.y0) > 8) q.far = true; if (this.mode === 'walk' && q.far) { this.yaw += (e.clientX - q.x) * .0052; this.pitch = clamp(this.pitch + (e.clientY - q.y) * .0045, -1.35, 1.35); this.wake(); } q.x = e.clientX; q.y = e.clientY; });
    const up = e => { if (!q || e.pointerId !== q.id) return; const g = q; q = null; if (e.type === 'pointerup' && !g.far && performance.now() - g.t < 500) this.tap(e); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    addEventListener('keydown', e => { if (this.active && this.mode === 'walk' && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) { this.keys.add(e.key.toLowerCase()); this.wake(); } }); addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase())); addEventListener('blur', () => this.keys.clear());
  }
  tap(e) {
    const b = this.r.domElement.getBoundingClientRect(), rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), this.cam);
    const h = rc.intersectObject(this.root, true).find(x => x.object.isMesh); let o = h?.object; while (o && !o.userData.pick) o = o.parent;
    const pk = o?.userData.pick; if (!pk) return this.app.select(null);
    const f = this.app.floor;
    if (pk.kind === 'openings') { const a = this.anims.filter(x => x.id === pk.id), op = byId(f.openings, pk.id); if (a.length) { const open = a[0].to === 0; a.forEach(x => (x.to = open ? x.ang : 0)); const set = neighbor(f, op) ? this.closed : this.open; (neighbor(f, op) ? !open : open) ? set.add(pk.id) : set.delete(pk.id); return this.wake(); } return; }
    const d = byId(f.devices, pk.id), t = d && DEV[d.type]; if (!t) return;
    if (t.sw && this.mode === 'walk') { const on = this.toggleRoom(d.room); this.app.toast(this.lamps.some(l => l.room === d.room) ? (on ? 'Licht an' : 'Licht aus') : 'In diesem Raum ist noch keine Lampe eingezeichnet'); return; }
    if (d.type === 'treppe' && this.mode === 'walk') return this.app.nextFloor();
    this.app.select({ kind: 'devices', id: d.id });
  }
}
