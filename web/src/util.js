export const $ = (s, r = document) => r.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const fmt = (v, d = 0) => v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
export const m2 = v => fmt(v / 100, 2);
export function parseNum(s) {
  s = String(s).trim().replace(/\s|m²|cm|m/gi, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const v = parseFloat(s); return Number.isFinite(v) ? v : null;
}
// Eingabe in Metern; „425“ wird als Zentimeter verstanden
export const parseMeters = s => { const v = parseNum(s); return v == null || v <= 0 ? null : v > 40 ? v : v * 100; };
