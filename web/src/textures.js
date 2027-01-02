import * as THREE from 'three';
const cache = {};
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function canvas(fn, metres, size = 512) {
  const c = document.createElement('canvas'); c.width = c.height = size; seed = 7; fn(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.repeat.set(1 / metres, 1 / metres); return t;
}
const hsl = (h, s, l) => `hsl(${h} ${s}% ${l}%)`;
function planks(h, s, l) {
  return (g, S) => {
    const rows = 8, H = S / rows;
    for (let r = 0; r < rows; r++) {
      const cut = Math.floor(rnd() * S);
      for (const [x0, w] of [[cut - S, S / 2], [cut - S / 2, S / 2], [cut, S / 2], [cut + S / 2, S / 2]]) {
        if (x0 > S || x0 + w < 0) continue;
        const id = ((x0 + 2 * S) % S) | 0; seed = 11 + id * 31 + r * 977;
        for (let k = 0; k < 4; k++) rnd();
        const L = l + (rnd() - .5) * 9; g.save(); g.beginPath(); g.rect(x0, r * H, w, H); g.clip();
        g.fillStyle = hsl(h + (rnd() - .5) * 5, s, L); g.fillRect(x0, r * H, w, H);
        for (let i = 0; i < 16; i++) { g.strokeStyle = hsl(h, s, L - 3 - rnd() * 7); g.globalAlpha = .35; g.lineWidth = .5 + rnd(); g.beginPath(); const y = r * H + rnd() * H; g.moveTo(x0, y); g.bezierCurveTo(x0 + w * .3, y + rnd() * 6 - 3, x0 + w * .6, y + rnd() * 6 - 3, x0 + w, y); g.stroke(); }
        g.restore(); g.strokeStyle = hsl(h, s, l - 24); g.lineWidth = 1.2; g.strokeRect(x0, r * H, w, H);
      }
    }
  };
}
const tiles = (h, s, l, gr) => (g, S) => {
  const n = 2, T = S / n; g.fillStyle = gr; g.fillRect(0, 0, S, S);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const L = l + (rnd() - .5) * 2.5; g.fillStyle = hsl(h, s, L); g.fillRect(i * T + 1.5, j * T + 1.5, T - 3, T - 3);
    for (let k = 0; k < 90; k++) { g.fillStyle = hsl(h, s, L + (rnd() - .5) * 6); g.globalAlpha = .25; g.beginPath(); g.ellipse(i * T + 12 + rnd() * (T - 24), j * T + 12 + rnd() * (T - 24), 2 + rnd() * 10, 2 + rnd() * 5, rnd() * 3, 0, 7); g.fill(); } g.globalAlpha = 1;
  }
};
const noise = (h, s, l, a, r) => (g, S) => { g.fillStyle = hsl(h, s, l); g.fillRect(0, 0, S, S); for (let i = 0; i < 9000; i++) { g.fillStyle = hsl(h, s, l + (rnd() - .5) * a); g.globalAlpha = .5; const q = rnd() * r + .6; g.fillRect(rnd() * S, rnd() * S, q, q); } };
// ---- Garten ----
const bricks = (nx, ny, h, s, l, gr, dl = 9, gap = 2) => (g, S) => { g.fillStyle = gr; g.fillRect(0, 0, S, S); const w = S / nx, t = S / ny; for (let r = 0; r < ny; r++) { const o = r % 2 ? -w / 2 : 0; for (let i = 0; i <= nx; i++) { seed = 3 + r * 131 + (i % nx) * 17; rnd(); rnd(); g.fillStyle = hsl(h + (rnd() - .5) * 8, s, l + (rnd() - .5) * dl); g.fillRect(i * w + o + gap / 2, r * t + gap / 2, w - gap, t - gap); } } grain(g, S, 2500, .12); };
const grain = (g, S, n, a) => { seed = 91; for (let i = 0; i < n; i++) { g.fillStyle = rnd() > .5 ? '#fff' : '#000'; g.globalAlpha = a * rnd(); g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 3, 1 + rnd() * 3); } g.globalAlpha = 1; };
/** Unregelmäßige Steine in einem verschobenen Raster, läuft an den Rändern nahtlos weiter. */
const stones = (n, h, s, l, gr, wire) => (g, S) => {
  g.fillStyle = gr; g.fillRect(0, 0, S, S); const T = S / n, J = []; for (let i = 0; i < n * n * 2; i++) J.push((rnd() - .5) * T * .55); const at = (i, j) => { const k = ((i + n) % n) * n + ((j + n) % n); return [i * T + J[k * 2], j * T + J[k * 2 + 1]]; };
  for (let i = -1; i <= n; i++) for (let j = -1; j <= n; j++) { const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], cx = q.reduce((a, p) => a + p[0], 0) / 4, cy = q.reduce((a, p) => a + p[1], 0) / 4, p = q.map(([x, y]) => [cx + (x - cx) * .9, cy + (y - cy) * .9]); seed = 5 + ((i + n) % n) * 71 + ((j + n) % n) * 313; rnd(); rnd();
    g.fillStyle = hsl(h + (rnd() - .5) * 14, s, l + (rnd() - .5) * 16); g.beginPath(); for (let k = 0; k < 4; k++) { const a = p[k], b = p[(k + 1) % 4], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; k ? g.quadraticCurveTo(a[0], a[1], m[0], m[1]) : g.moveTo((p[3][0] + a[0]) / 2, (p[3][1] + a[1]) / 2), k || g.quadraticCurveTo(a[0], a[1], m[0], m[1]); } g.closePath(); g.fill(); }
  grain(g, S, 5000, .1); if (wire) { g.strokeStyle = '#C9CFCE'; g.lineWidth = 2; for (let k = 0; k < 10; k++) { g.beginPath(); g.moveTo(k * S / 10, 0); g.lineTo(k * S / 10, S); g.moveTo(0, k * S / 10); g.lineTo(S, k * S / 10); g.stroke(); } }
};
const strokes = (h, s, l, n, len, w, dl) => (g, S) => { g.fillStyle = hsl(h, s, l - 6); g.fillRect(0, 0, S, S); g.lineCap = 'round'; for (let i = 0; i < n; i++) { const x = rnd() * S, y = rnd() * S, a = rnd() * 7, L = len * (.5 + rnd()); g.strokeStyle = hsl(h + (rnd() - .5) * 16, s + (rnd() - .5) * 12, l + (rnd() - .5) * dl); g.lineWidth = w * (.6 + rnd()); for (const [dx, dy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) { if (x + dx < -L || x + dx > S + L || y + dy < -L || y + dy > S + L) continue; g.beginPath(); g.moveTo(x + dx, y + dy); g.lineTo(x + dx + Math.cos(a) * L, y + dy + Math.sin(a) * L); g.stroke(); } } };
const DEF = {
  rasen: [strokes(92, 38, 36, 9000, 9, 1.5, 17), 1.6, 1], holz: [planks(30, 38, 52), 1.16, .75], wpc: [planks(210, 4, 50), 1.16, .8], platten: [tiles(60, 5, 74, '#8f918c'), 1.2, .8], stein: [stones(5, 40, 9, 64, '#77736a'), 1.6, .95], gabione: [stones(9, 45, 5, 60, '#3d3c38', 1), 1, .95],
  klinker: [bricks(4, 14, 13, 40, 42, '#b9b0a4', 14, 5), 1, .9], pflaster: [bricks(5, 10, 200, 3, 60, '#7d7c76', 10, 4), 1, .95], kies: [stones(22, 38, 14, 74, '#9b9485'), 1, 1], mulch: [strokes(22, 38, 30, 3200, 26, 7, 20), 1.2, 1], erde: [noise(26, 32, 24, 14, 6), 1, 1], putz: [noise(60, 3, 66, 8, 3), 1, .95], hell: [noise(44, 16, 83, 6, 3), 1, .95],
  rost: [noise(18, 48, 36, 16, 9), 1.2, .8], sand: [noise(42, 42, 74, 10, 2), 1, 1], mosaik: [tiles(190, 42, 72, '#d9eef2'), .5, .3],
  parkett: [planks(28, 42, 52), 1.2, .55], dielen: [planks(36, 34, 72), 1.5, .6], fliesen: [tiles(200, 8, 88, '#aeb6b8'), 1.2, .28],
  fliesen2: [tiles(205, 7, 42, '#2c3336'), 1.2, .32], teppich: [noise(258, 8, 62, 22, 2), 1, 1], beton: [noise(60, 3, 66, 7, 5), 2.5, .85]
};
export function floorMat(kind) {
  const [fn, m, rough] = DEF[kind] || DEF.parkett;
  cache[kind] ??= canvas(fn, m);
  return new THREE.MeshStandardMaterial({ map: cache[kind], roughness: rough });
}
