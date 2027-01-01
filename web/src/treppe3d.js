// Treppe im 3D-Modell: Stufen, Setzstufen, Wangen, Geländer. Form und Maße kommen aus treppe.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { shape } from './treppe.js';
import { dist } from './geom.js';

const M = (color, o) => new THREE.MeshStandardMaterial({ color, roughness: .6, ...o }), two = { side: THREE.DoubleSide };
const wood = M('#A9774B'), white = M('#F4F3EF', { roughness: .4 }), stone = M('#8F9397', { roughness: .35 }), concrete = M('#BDBAB2', { roughness: .9 }), steel = M('#4A5157', { metalness: .6, roughness: .45 }), rail = M('#A9774B'), grip = M('#C9CED1', { metalness: .9, roughness: .25 });
const woodS = M('#A9774B', two), whiteS = M('#F4F3EF', { roughness: .4, ...two }), concreteS = M('#BDBAB2', { roughness: .9, ...two }), steelS = M('#4A5157', { metalness: .6, roughness: .45, ...two });
const LOOK = { holz: [wood, woodS, wood, rail], weiss: [wood, whiteS, white, rail], stein: [stone, concreteS, grip, grip], beton: [concrete, concreteS, steel, steel], stahl: [steel, steelS, steel, grip] }; // Stufe, Wange und Setzstufe, Stäbe, Handlauf
const slab = (pts, z, t) => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p.x, p.y))), { depth: t, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, z, 0);
const rod = (a, b, r, n = 8) => { const v = b.clone().sub(a), l = v.length(); return new THREE.CylinderGeometry(r, r, l, n).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); };
// Senkrechte Flächen entlang einer Linie; lo und hi: Höhen je Punkt
const wall = (pts, lo, hi) => { const p = []; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; if (dist(a, b) < .05) continue; const q = [[a.x, lo[i - 1], a.y], [b.x, lo[i], b.y], [b.x, hi[i], b.y], [a.x, hi[i - 1], a.y]]; for (const k of [0, 1, 2, 0, 2, 3]) p.push(...q[k]); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g; };

export function buildStair(g, d) {
  const q = shape(d), { s, steps, rise } = q, look = LOOK[s.mat], solid = s.mat === 'beton' || s.mat === 'stein', by = [[], [], [], []], V = (p, z) => new THREE.Vector3(p.x, z, p.y);
  const put = () => by.forEach((l, i) => { if (!l.length) return; const plain = l.map(x => { const y = x.index ? x.toNonIndexed() : x; for (const k of Object.keys(y.attributes)) if (k !== 'position' && k !== 'normal') y.deleteAttribute(k); return y; }), m = new THREE.Mesh(mergeGeometries(plain), look[i]); m.castShadow = m.receiveShadow = true; m.userData = { own: true }; g.add(m); });
  steps.forEach((t, i) => {
    const th = solid && !q.rund ? Math.min(t.z, rise + 12) : 4.5; by[0].push(slab(t.pts, t.z, s.mat === 'stein' ? 3 : th)); if (s.mat === 'stein' && !q.rund && t.z > 3.5) by[1].push(slab(t.pts, t.z - 3.1, Math.min(t.z - 3.1, rise + 9)));
    if (!s.offen && !(solid && !q.rund)) { const f = t.front, lo = f.map(() => t.z - rise), hi = f.map(() => t.z - th); by[1].push(wall(f, lo, hi)); }
  });
  if (!s.offen) { const e = q.exit; by[1].push(wall(e, e.map(() => s.h - rise), e.map(() => s.h))); }
  // Seiten: Höhe an jeder Vorderkante, auf Podesten und in Ecken waagerecht
  const side = k => { const L = []; steps.forEach(t => { t[k].slice(0, -1).forEach((p, j) => L.push({ p, z: t.z + (j && !q.rund ? 0 : j / t[k].length * rise) })); }); L.push({ p: steps.at(-1)[k].at(-1), z: s.h }); return L; };
  const wantL = s.rail === 'beide' || s.rail === 'links', wantR = s.rail === 'beide' || s.rail === 'rechts', outLeft = !q.flip;
  for (const k of ['out', 'inn']) {
    if (q.rund && k === 'inn') continue; const L = side(k), pts = L.map(x => x.p);
    if (!solid && !q.rund && s.art !== 'raumspar') by[1].push(wall(pts, L.map(x => Math.max(0, x.z - rise - 16)), L.map(x => x.z + 2)));
    if (!q.rund && s.art === 'raumspar') by[1].push(wall(pts, L.map(x => Math.max(0, x.z - rise - 8)), L.map(x => x.z + 2)));
    const left = (k === 'out') === outLeft; if (q.rund ? s.rail === 'ohne' : !(left ? wantL : wantR)) continue;
    for (let i = 1; i < L.length; i++) if (dist(L[i].p, L[i - 1].p) > .2) by[3].push(rod(V(L[i - 1].p, L[i - 1].z + 90), V(L[i].p, L[i].z + 90), 2.2, 10));
    for (const x of L) by[3].push(new THREE.SphereGeometry(2.2, 10, 8).translate(x.p.x, x.z + 90, x.p.y));
    for (const t of steps) { let run = 0; for (let j = 1; j < t[k].length; j++) { const a = t[k][j - 1], b = t[k][j], l = dist(a, b); for (; run < l; run += 13) { const f = run / l, p = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }; by[2].push(rod(V(p, t.z), V(p, t.z + 90 + (q.land >= 0 && t === steps[q.land] ? 0 : f * rise * .6)), .8, 6)); } run -= l; } }
  }
  if (q.rund) by[2].push(new THREE.CylinderGeometry(q.rund.r, q.rund.r, s.h + 95, 24).translate(0, (s.h + 95) / 2, 0));
  put();
}
