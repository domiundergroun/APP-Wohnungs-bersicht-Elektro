import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { DEV } from './catalog.js';
import { isFlush } from './verteiler.js';
const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .5, ...o });
export const MAT = {
  white: M('#F7F7F4', { roughness: .35 }), off: M('#E3E4E0'), dark: M('#23282C', { roughness: .4 }), black: M('#0D0F11', { roughness: .15, metalness: .3 }),
  chrome: M('#D5DADD', { metalness: .95, roughness: .18 }), steel: M('#A9B0B4', { metalness: .8, roughness: .35 }), ceramic: M('#FFFFFF', { roughness: .08 }),
  glass: new THREE.MeshStandardMaterial({ color: '#CFE6EE', transparent: true, opacity: .22, roughness: .05, metalness: .1, depthWrite: false, side: THREE.DoubleSide }),
  wood: M('#A9774B', { roughness: .6 }), door: M('#F1EFE9', { roughness: .4 }), front: M('#3A6A74', { roughness: .4 }), counter: M('#54483D', { roughness: .35 }),
  led: M('#39D98A', { emissive: '#1FBF6B', emissiveIntensity: 1.2 }), screen: M('#0B1015', { roughness: .08, metalness: .4 }), red: M('#C53A2F'),
  heat: new THREE.MeshStandardMaterial({ color: '#D33A3A', transparent: true, opacity: .5, roughness: .6 }), copper: M('#B87345', { metalness: .8, roughness: .3 })
};
const geo = {}, G = (k, f) => (geo[k] ??= f());
const mesh = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
export const box = (w, h, d, m, x = 0, y = 0, z = 0) => mesh(G(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)), m, x, y, z);
export const rbox = (w, h, d, r, m, x = 0, y = 0, z = 0) => mesh(G(`r${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, 3, r)), m, x, y, z);
export const cyl = (r, h, m, x = 0, y = 0, z = 0, ax = 'y', r2 = r) => { const o = mesh(G(`c${r},${r2},${h}`, () => new THREE.CylinderGeometry(r2, r, h, 28)), m, x, y, z); if (ax === 'z') o.rotation.x = Math.PI / 2; if (ax === 'x') o.rotation.z = Math.PI / 2; return o; };
export const sph = (r, m, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => { const o = mesh(G('s' + r, () => new THREE.SphereGeometry(r, 28, 18)), m, x, y, z); o.scale.set(sx, sy, sz); return o; };
export const ringZ = (r, t, m, x, y, z) => mesh(G(`t${r},${t}`, () => new THREE.TorusGeometry(r, t, 10, 32)), m, x, y, z);
export const frame = (n = 1) => { const w = 8 + (n - 1) * 7.1; return rbox(w, 8, .9, .4, MAT.white, 0, 0, .45); };
const tinted = {}; const tint = c => (tinted[c] ??= M(c, { roughness: .3, metalness: .2 }));

// Ursprung: Wandpunkt, x entlang Wand, y hoch, z in den Raum; Einheit cm. y=0 ist Montagehöhe (Dosen: Mitte, Objekte: Unterkante).
// w,h,d = tatsächliche Größe. lampMat wird für Leuchtmittel verwendet.
export const K = {
  socket(g, o) { const n = o.t.n; g.add(frame(n)); for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 7.1; g.add(rbox(5.8, 5.8, .5, .3, MAT.white, x, 0, .9), cyl(2.1, .12, MAT.off, x, 0, 1.13, 'z')); for (const s of [-1, 1]) g.add(cyl(.28, .1, MAT.dark, x + s * .95, 0, 1.18, 'z'), box(.35, .5, .1, MAT.steel, x, s * 1.85, 1.2)); } },
  socketfr(g) { g.add(rbox(8, 8, 5, .8, MAT.off, 0, 0, 2.5), rbox(6.4, 5.6, .8, .3, MAT.white, 0, -.3, 5.2), box(5, .5, .5, MAT.dark, 0, 2.9, 5.2)); },
  switch(g, o) { const n = o.t.n; g.add(frame()); const w = 5.9 / n; for (let i = 0; i < n; i++) { const r = rbox(w - .15, 5.9, .7, .25, MAT.white, (i - (n - 1) / 2) * w, 0, 1.05); r.rotation.x = .06; g.add(r); } },
  dimmer(g) { g.add(frame(), cyl(2, 1.4, MAT.white, 0, 0, 1.6, 'z')); g.add(box(.3, 1, .1, MAT.dark, 0, 1.2, 2.35)); },
  plate(g, o) { g.add(rbox(o.w, o.h, Math.max(o.d, 1), .4, MAT.white, 0, 0, Math.max(o.d, 1) / 2)); if (o.w > 9) g.add(cyl(1.1, .2, MAT.led, 0, o.h * .28, o.d + .05, 'z')); },
  cee(g, o) { const { w, h, d } = o, r = w * .42, c = new THREE.Group(); g.add(rbox(w, h, d * .55, .8, MAT.steel, 0, 0, d * .275)); // rote Dose mit Klappdeckel, schräg nach unten wie am echten Gehäuse
    c.add(cyl(r, d * .5, MAT.red, 0, 0, d * .25, 'z'), cyl(r + .5, .9, MAT.red, 0, 0, d * .48, 'z'), cyl(r + .5, .8, MAT.red, 0, .3, d * .56, 'z'), box(r, .9, 1.2, MAT.red, 0, r + .6, d * .5)); c.position.set(0, -h * .1, d * .5); c.rotation.x = .28; g.add(c); },
  wallbox(g, o) { const { w, h, d } = o; g.add(rbox(w, h, d * .8, 2.5, MAT.white, 0, 0, d * .4), rbox(w - 5, h * .5, .8, .4, MAT.black, 0, h * .17, d * .8), ringZ(4, .35, MAT.led, 0, h * .2, d * .84), cyl(3, 3.5, MAT.dark, 0, -h * .27, d * .85, 'z'), cyl(1.9, 8, MAT.dark, 0, -h * .27, d + 2, 'z'));
    const k = new THREE.CatmullRomCurve3([[0, -h * .27, d + 5], [1, -h * .6, d + 4], [w * .6, -h * .95, d * .8], [w * .95, -h * .2, d * .5], [w * .8, h * .35, d * .5], [w * .55, h * .1, d * .4]].map(p => new THREE.Vector3(...p))); g.add(mesh(G(`evk${w},${h},${d}`, () => new THREE.TubeGeometry(k, 48, .8, 8)), MAT.dark, 0, 0, 0)); },
  data(g, o) { const n = o.t.n; g.add(frame(), rbox(5.8, 5.8, .5, .3, MAT.white, 0, 0, .9)); for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 2.6; g.add(o.t.round ? cyl(.7, .4, MAT.steel, x, 0, 1.3, 'z') : box(1.5, 1.2, .2, MAT.dark, x, -.5, 1.12)); } },
  floorbox(g) { g.add(rbox(14, .8, 14, .3, MAT.steel, 0, .4, 0), box(9, .1, 9, MAT.dark, 0, .82, 0)); },
  pir(g) { g.add(rbox(8, 8, 3, .8, MAT.white, 0, 0, 1.5), sph(3, MAT.off, 0, -1, 3.5)); },
  panel(g, o) {
    if (o.flush) return void g.add(rbox(o.w + 3, o.h + 3, .9, .4, MAT.off, 0, o.h / 2, .45), rbox(o.w - 2, o.h - 2, .8, .35, MAT.white, 0, o.h / 2, 1), box(1, 6, .6, MAT.dark, o.w / 2 - 4, o.h / 2, 1.6)); // nur Rahmen und Tür vor der Wand
    g.add(rbox(o.w, o.h, o.d, .8, MAT.off, 0, o.h / 2, o.d / 2), rbox(o.w - 4, o.h - 4, 1, .4, MAT.white, 0, o.h / 2, o.d + .3), box(1, 6, 1, MAT.dark, o.w / 2 - 5, o.h / 2, o.d + 1.2)); },
  smoke(g, o) { g.add(cyl(o.w / 2, 2.6, MAT.white, 0, -1.3, 0), cyl(o.w / 2 - 1, 1.2, MAT.white, 0, -3.1, 0, 'y', o.w / 2 - .4), cyl(.35, .2, MAT.led, o.w * .2, -3.75, 0)); },
  thermostat(g) { g.add(rbox(8, 8, 2, .5, MAT.white, 0, 0, 1), box(5, 3, .1, MAT.black, 0, .8, 2.05)); },
  intercom(g) { g.add(rbox(13, 20, 2.5, .8, MAT.white, 0, 0, 1.25), box(10, 7, .1, MAT.black, 0, 4, 2.55), cyl(1, .4, MAT.led, 0, -5, 2.6, 'z')); },
  ceilinglamp(g, o, L) { g.add(cyl(o.w / 2, 2, MAT.white, 0, -1, 0), cyl(o.w / 2 - 1, 7, L, 0, -5.4, 0, 'y', o.w / 2 - .5)); },
  pendant(g, o, L) { g.add(cyl(5, 2.5, MAT.dark, 0, -1.2, 0), cyl(.25, o.h - 22, MAT.dark, 0, -(o.h - 22) / 2, 0)); const s = mesh(G('pend' + o.w, () => new THREE.CylinderGeometry(3, o.w / 2, 20, 36, 1, true)), new THREE.MeshStandardMaterial({ color: '#2F4A52', roughness: .4, side: THREE.DoubleSide }), 0, -(o.h - 12), 0); s.castShadow = false; g.add(s, sph(5, L, 0, -(o.h - 6), 0)); },
  bulb(g, o, L) { if (o.t.mount === 'wall') g.add(cyl(2, 3, MAT.dark, 0, 0, 1.5, 'z'), sph(3, L, 0, 0, 5.5)); else g.add(cyl(.2, 12, MAT.dark, 0, -6, 0), cyl(2, 4, MAT.dark, 0, -13, 0), sph(3.2, L, 0, -17, 0)); },
  spot(g, o, L) { g.add(cyl(4.5, .5, MAT.chrome, 0, -.25, 0), cyl(3.4, .3, L, 0, -.5, 0)); },
  walllamp(g, o, L) { g.add(rbox(8, 12, 2, .6, MAT.dark, 0, 0, 1), cyl(5, 18, L, 0, 0, 7)); },
  tube(g, o, L) { g.add(box(o.w, 4, 8, MAT.white, 0, -2, 0), rbox(o.w - 2, 3, 6, 1.2, L, 0, -5, 0)); },
  router(g) { g.add(rbox(25, 16, 4, 1.4, MAT.white, 0, 0, 2.4)); for (let i = 0; i < 4; i++) g.add(cyl(.35, .2, MAT.led, -6 + i * 4, -5, 4.45, 'z')); },
  rack(g, o) { g.add(box(o.w, o.h, o.d, MAT.dark, 0, o.h / 2, o.d / 2), box(o.w - 6, o.h - 6, .6, MAT.black, 0, o.h / 2, o.d + .2)); for (let i = 0; i < 6; i++) g.add(cyl(.5, .2, MAT.led, -o.w / 2 + 9 + i * 4, o.h * .7, o.d + .6, 'z')); },
  valve(g, o) { g.add(cyl(2.6, 1, MAT.chrome, 0, 0, .5, 'z'), cyl(1.1, 6, MAT.chrome, 0, 0, 3, 'z'), cyl(1, 4, MAT.chrome, 0, -2, 6), cyl(1.7, 2, tint(o.t.tint), 0, 1.4, 6)); },
  drain(g) { g.add(cyl(3.6, .8, MAT.chrome, 0, 0, .4, 'z'), cyl(2.5, 6, MAT.off, 0, 0, 3, 'z')); },
  floordrain(g) { g.add(box(15, .5, 15, MAT.chrome, 0, .25, 0)); for (let i = -2; i <= 2; i++) g.add(box(11, .1, .9, MAT.dark, 0, .52, i * 2.4)); },
  meter(g) { g.add(cyl(1.6, 30, MAT.copper, 0, 0, 6, 'x'), cyl(5, 6, MAT.steel, 0, 1, 7, 'z'), cyl(4.3, .3, MAT.ceramic, 0, 1, 10.1, 'z'), box(6, 1.4, 2, MAT.red, -11, 3, 6)); },
  basin(g, o) { const { w, h, d } = o; g.add(rbox(w, h, d, 4, MAT.ceramic, 0, h / 2, d / 2), sph(10, MAT.off, 0, h + .1, d * .56, w / 27, .06, d / 30), cyl(1.3, .3, MAT.chrome, 0, h + .6, d * .56), cyl(1.4, 11, MAT.chrome, 0, h + 5, 6), cyl(1, 12, MAT.chrome, 0, h + 10, 11, 'z'), rbox(w * .85, 60, 2, .8, MAT.chrome, 0, h + 62, 1), cyl(2.4, h + 40, MAT.chrome, 0, -20, d * .35)); },
  wc(g, o) { g.add(box(o.w + 14, 112, 8, MAT.white, 0, 56, 4), rbox(24, 16, 1, .4, MAT.chrome, 0, 98, 8.4), sph(10, MAT.ceramic, 0, 27, 34, 1.85, 1.5, 2.5), cyl(18, 3, MAT.ceramic, 0, 41, 34), rbox(37, 2.4, 47, 1.1, MAT.white, 0, 43, 33), cyl(9, 26, MAT.ceramic, 0, 18, 16)); },
  shower(g, o) { const { w, d } = o; g.add(rbox(w, 4, d, 1, MAT.ceramic, 0, 2, d / 2), cyl(4.5, .4, MAT.chrome, 0, 4.2, d / 2), cyl(1, 110, MAT.chrome, 0, 155, 4), cyl(1, 32, MAT.chrome, 0, 208, 18, 'z'), cyl(11, 1.6, MAT.chrome, 0, 205, 34), rbox(26, 5, 5, 1.5, MAT.chrome, 0, 105, 4)); const gl = box(w, 195, .8, MAT.glass, 0, 101, d - .5); gl.castShadow = false; g.add(gl); },
  tub(g, o) { const { w, h, d } = o; g.add(box(w, h - 6, d, MAT.white, 0, (h - 6) / 2, d / 2)); for (const s of [-1, 1]) g.add(rbox(w, 6, 7, 2, MAT.ceramic, 0, h - 3, d / 2 + s * (d / 2 - 3.5)), rbox(7, 6, d, 2, MAT.ceramic, s * (w / 2 - 3.5), h - 3, d / 2)); g.add(box(w - 12, 1, d - 12, tint('#DDEBF0'), 0, h - 5, d / 2), rbox(18, 5, 6, 1.5, MAT.chrome, 0, h + 14, 3), cyl(1.3, 12, MAT.chrome, 0, h + 13, 9, 'z')); },
  sink(g, o) { cab(g, o); const { w, h, d } = o; g.add(rbox(w * .5, 1, d * .62, .4, MAT.chrome, -w * .18, h + .2, d * .55), rbox(w * .42, .8, d * .52, .3, MAT.dark, -w * .18, h + .5, d * .55), cyl(1.4, 26, MAT.chrome, -w * .18, h + 13, 8), cyl(1.1, 20, MAT.chrome, -w * .18, h + 26, 17, 'z')); for (let i = 0; i < 5; i++) g.add(box(.6, .3, d * .5, MAT.steel, w * .18 + i * 4, h + .3, d * .55)); },
  boiler(g, o) { g.add(rbox(o.w, o.h, o.d, 3, MAT.white, 0, o.h / 2, o.d / 2), box(o.w * .4, 5, .3, MAT.black, 0, o.h * .3, o.d + .1)); for (const [x, m] of [[-.25, MAT.copper], [0, MAT.copper], [.25, MAT.copper]]) g.add(cyl(1, 18, m, o.w * x, -9, o.d / 2)); },
  radiator(g, o) { const { w, h, d } = o; g.add(rbox(w, h, 1.2, .5, MAT.white, 0, h / 2, d - .6), rbox(w, h, 1.2, .5, MAT.white, 0, h / 2, 3), box(w - 2, 1, d - 3, MAT.off, 0, h - .5, d / 2 + 1)); const n = Math.floor(w / 5); for (let i = 1; i < n; i++) g.add(box(.7, h - 5, .4, MAT.off, -w / 2 + (i * w) / n, h / 2, d + .1)); g.add(cyl(2.2, 7, MAT.white, w / 2 + 4, h - 8, d / 2, 'x'), cyl(.8, 12, MAT.chrome, w / 2 - 5, -6, d / 2), cyl(.8, 12, MAT.chrome, w / 2 - 10, -6, d / 2)); },
  towel(g, o) { const { w, h, d } = o; for (const s of [-1, 1]) g.add(cyl(1.5, h, MAT.white, s * (w / 2 - 1.5), h / 2, d - 2)); const n = Math.floor(h / 7); for (let i = 0; i < n; i++) if (i % 6 !== 5) g.add(cyl(1, w - 3, MAT.white, 0, 4 + i * 7, d - 2, 'x')); },
  fbh(g, o) { const { w, d } = o, r = 1, st = 15, n = Math.max(2, Math.floor(d / st)); for (let i = 0; i < n; i++) { const z = -d / 2 + (i + .5) * (d / n); const t = cyl(r, w - 8, MAT.heat, 0, 1.2, z, 'x'); t.castShadow = false; g.add(t); if (i < n - 1) { const u = cyl(r, d / n, MAT.heat, (i % 2 ? -1 : 1) * (w / 2 - 4), 1.2, z + d / n / 2, 'z'); u.castShadow = false; g.add(u); } } },
  ac(g, o) { const z = o.t.mount === 'wall' ? o.d / 2 : 0; g.add(rbox(o.w, o.h, o.d, 2.5, MAT.white, 0, o.h / 2, z)); if (o.t.mount === 'floor') { g.add(cyl(o.h * .38, 1, MAT.dark, -o.w * .16, o.h / 2, z + o.d / 2 + .3, 'z')); for (let r = 1; r < 5; r++) g.add(ringZ(o.h * .08 * r, .5, MAT.steel, -o.w * .16, o.h / 2, z + o.d / 2 + 1)); } else g.add(box(o.w - 8, 3, 1, MAT.dark, 0, 4, o.d)); },
  stove(g, o) { cab(g, o, 1); const { w, h, d } = o; g.add(box(w - 2, .8, d - 6, MAT.black, 0, h + .3, d / 2)); for (const [x, z, r] of [[-.22, .3, 9], [.22, .3, 7], [-.22, .7, 7], [.22, .7, 9]]) { const c = ringZ(r, .25, MAT.steel, x * w, h + .8, z * d); c.rotation.x = Math.PI / 2; g.add(c); } g.add(box(w - 4, 44, 1, MAT.black, 0, h * .45, d + .2), cyl(.8, w - 14, MAT.chrome, 0, h * .45 + 26, d + 3, 'x')); for (let i = -2; i <= 2; i++) g.add(cyl(1.8, 2, MAT.chrome, i * 9, h - 9, d + 1, 'z')); },
  whitebox(g, o) { g.add(rbox(o.w - .6, o.h, o.d, .8, MAT.steel, 0, o.h / 2, o.d / 2), box(o.w - 6, 5, .4, MAT.black, 0, o.h - 6, o.d + .1), cyl(.8, o.w - 16, MAT.chrome, 0, o.h - 15, o.d + 3, 'x')); },
  washer(g, o) { g.add(rbox(o.w - .6, o.h, o.d, 1, MAT.white, 0, o.h / 2, o.d / 2), cyl(17, 1.5, MAT.black, 0, o.h * .46, o.d + .5, 'z'), ringZ(18, 2, MAT.chrome, 0, o.h * .46, o.d + 1), box(18, 6, .3, MAT.black, 12, o.h - 8, o.d + .1), cyl(3, 1.6, MAT.chrome, -6, o.h - 8, o.d + .8, 'z')); },
  fridge(g, o) { const { w, h, d } = o; g.add(rbox(w - .6, h, d, 1.4, MAT.steel, 0, h / 2, d / 2), box(w - .4, .6, 1, MAT.dark, 0, h * .36, d - .1), box(1.4, 40, 2.5, MAT.chrome, -w / 2 + 5, h * .62, d + 1.2), box(1.4, 24, 2.5, MAT.chrome, -w / 2 + 5, h * .24, d + 1.2)); },
  tv(g, o) { g.add(rbox(o.w, o.h, 3, .8, MAT.dark, 0, o.h / 2, 4), box(o.w - 2, o.h - 2, .2, MAT.screen, 0, o.h / 2, 5.6)); },
  stairs(g, o) { const n = 15, st = o.h / n, tr = o.d / n; for (let i = 0; i < n; i++) g.add(box(o.w, 4, tr + 2.5, MAT.wood, 0, (i + 1) * st - 2, o.d / 2 - (i + .5) * tr), box(o.w - 2, st - 4, 2, MAT.white, 0, (i + .5) * st - 2, o.d / 2 - i * tr - 1.5)); }
};
function cab(g, { w, h, d }, plain) { g.add(box(w - .4, h - 14, d - 3, MAT.front, 0, (h - 4) / 2 + 5, (d - 3) / 2), box(w - .4, 10, d - 8, MAT.dark, 0, 5, (d - 8) / 2), box(w, 4, d, MAT.counter, 0, h - 2, d / 2)); if (!plain) g.add(cyl(.6, w * .3, MAT.chrome, 0, h - 14, d - .5, 'x')); }

export function buildDevice(d, lampMat) {
  const t = DEV[d.type], g = new THREE.Group();
  const o = { t, w: d.w ?? t.w, d: d.d ?? t.d, h: d.h ?? t.h, flush: isFlush(d), dev: d };
  (K[t.mesh] || K.plate)(g, o, lampMat);
  if (d.type === 'fbh') g.traverse(m => (m.receiveShadow = false));
  g.scale.setScalar(.01); return g;
}
