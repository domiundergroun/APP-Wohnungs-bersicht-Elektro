// Maße aus DIN 18015-3:2016-09 (Installationszonen), DIN VDE 0100-701 (Bad) und dem Spannungsfall nach DIN 18015-1, in cm. Nur Zahlen und Regeln, keine Oberfläche.
export const NORM = {
  unten: [15, 45], oben: [15, 45], mitte: [100, 130], // waagerechte Zonen: über dem Boden, unter der Decke, über dem Boden in Räumen mit Arbeitsflächen
  rand: [10, 30], neben: 15, // senkrechte Zonen neben Türen, Fenstern und Ecken, übliches Maß
  schalter: 105, nass: 60, nassHoch: 225 // Schaltermitte höchstens, Abstand der Steckdosen zu Wanne und Dusche, Höhe des Bereichs
};
// Längster Weg bei 3 % Spannungsfall und 16 A, in m (ABB, Kabel- und Leitungsdimensionierung 10/2023); 5×6 mm² für 32 A, aus dem Wert für 5×2,5 umgerechnet
export const REACH = { nym315: 17, nym325: 28, nym515: 17, nym525: 56, nym56: 67, nyy315: 17, nyy325: 28, nyy525: 56 };
/** Auf welcher Seite eines Lochs die senkrechte Zone liegt: einflügelige Türen nur an der Schlossseite (1 = rechts, -1 = links), sonst beidseitig (0). */
export const lockDir = h => (h.o.type === 'tuer' || h.o.type === 'haustuer' ? (h.o.hinge ? -1 : 1) * (h.foreign ? -1 : 1) : 0);
/** Senkrechte Zonen einer Wand: [{a, b, at}] neben Ecken, Türen und Fenstern; at ist das übliche Maß für die Leitung. */
export function bands(len, holes = []) {
  const [n, w] = NORM.rand, out = [[0, 1], [len, -1]]; for (const h of holes) { const d = lockDir(h); if (d <= 0) out.push([h.x0, -1]); if (d >= 0) out.push([h.x1, 1]); }
  return out.map(([r, d]) => ({ a: Math.min(r + d * n, r + d * w), b: Math.max(r + d * n, r + d * w), at: r + d * NORM.neben })).filter(z => z.at > 3 && z.at < len - 3 && !holes.some(h => z.at > h.x0 - 3 && z.at < h.x1 + 3)).sort((a, b) => a.at - b.at);
}
export const risers = (len, holes) => bands(len, holes).map(z => z.at);
/** Räume mit Arbeitsflächen vor den Wänden haben zusätzlich die mittlere Zone. */
export const workRoom = (r, devices) => /küche|kueche|koch|hauswirt|werk|hobby/i.test(r?.name ?? '') || devices.some(d => d.room === r?.id && ['herd', 'spuele', 'kzeile', 'kunter', 'kinsel'].includes(d.type));
