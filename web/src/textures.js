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
const DEF = {
  parkett: [planks(28, 42, 52), 1.2, .55], dielen: [planks(36, 34, 72), 1.5, .6], fliesen: [tiles(200, 8, 88, '#aeb6b8'), 1.2, .28],
  fliesen2: [tiles(205, 7, 42, '#2c3336'), 1.2, .32], teppich: [noise(258, 8, 62, 22, 2), 1, 1], beton: [noise(60, 3, 66, 7, 5), 2.5, .85]
};
export function floorMat(kind) {
  const [fn, m, rough] = DEF[kind] || DEF.parkett;
  cache[kind] ??= canvas(fn, m);
  return new THREE.MeshStandardMaterial({ map: cache[kind], roughness: rough });
}
