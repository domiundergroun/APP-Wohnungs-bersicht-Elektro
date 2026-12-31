import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
// Gibt ein so gesetzter Handler false zurück, verwirft der Browser den Tipp: Bis 2.2.0 ließ sich deshalb kein Feld in einem Dialog antippen.
test('Handler für Berührungen geben nichts zurück', () => {
  const dir = new URL('../src/', import.meta.url), bad = [];
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) for (const m of fs.readFileSync(new URL(f, dir), 'utf8').matchAll(/\.on(pointer|mouse|touch)\w+ *= *(async )?(\([^)]*\)|\w+) *=>(?! *\{)[^;]{0,60}/g)) bad.push(`${f}: ${m[0]}`);
  assert.deepEqual(bad, []);
});
