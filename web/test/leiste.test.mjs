import { test } from 'node:test'; import assert from 'node:assert/strict'; import { DOCK } from '../src/leiste.js'; import { DEV, LINES, OPEN } from '../src/catalog.js';
test('Vier Bereiche, und jedes Bauteil, jede Leitung und Öffnung ist genau einmal zu finden', () => {
  assert.deepEqual(DOCK.map(d => d.name), ['Räume', 'Elektro', 'Wasser', 'Einrichtung']); const all = k => DOCK.flatMap(d => d.tabs.flatMap(t => t[k] || [])).sort();
  assert.deepEqual(all('dev'), Object.keys(DEV).sort()); assert.deepEqual(all('line'), Object.keys(LINES).sort()); assert.deepEqual(all('open'), Object.keys(OPEN).filter(k => OPEN[k].kind !== 'wall').sort());
});
