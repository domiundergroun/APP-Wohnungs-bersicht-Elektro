import { test } from 'node:test'; import assert from 'node:assert/strict'; globalThis.__VERSION__ = '2.0'; const { newer, pick, check, known, BASE } = await import('../src/update.js');
const SUM = 'a'.repeat(64), info = o => ({ version: '2.10', sha256: SUM, size: 5, notes: 'Neu', ...o });
test('Versionsvergleich', () => { assert.ok(newer('2.10', '2.9')); assert.ok(newer('2.0.1', '2.0')); assert.ok(!newer('2.0', '2.0.0')); assert.ok(!newer('1.9', '2.0')); });
test('Angaben zur neuen Version: Adresse ist fest, Prüfsumme ist Pflicht', () => {
  assert.deepEqual(pick(info({ url: 'https://boese.example/a.apk' })), { version: '2.10', url: BASE + 'Raumader-2.10.apk', sha256: SUM, size: 5, notes: 'Neu' });
  for (const o of [{ sha256: '' }, { sha256: undefined }, { sha256: SUM + '0' }, { version: '3' }, { version: '../3.0' }, { version: 3.1 }, { version: ['3.0'] }]) assert.equal(pick(info(o)), null, JSON.stringify(o)); for (const j of [null, [], 'x', { message: 'Not Found' }]) assert.equal(pick(j), null);
});
test('Suche: erst die Datei, nach einer Umbenennung über die Nummer des Repositorys', async () => {
  const mem = {}; globalThis.localStorage = mem; const seen = [], real = globalThis.fetch; let answer; globalThis.fetch = async u => { seen.push(new URL(u).host); return answer(u); };
  try {
    answer = () => new Response(JSON.stringify(info())); assert.equal((await check()).version, '2.10'); assert.deepEqual(seen.splice(0), ['raw.githubusercontent.com']); assert.equal(known().sha256, SUM);
    answer = u => (u.includes('api.github.com') ? new Response(JSON.stringify(info({ version: '2.11' }))) : new Response('', { status: 404 })); assert.equal((await check()).version, '2.11'); assert.equal(seen.splice(0).length, 2);
    answer = () => new Response(JSON.stringify(info({ version: '1.9' }))); assert.equal(await check(), null); answer = () => new Response('kaputt'); assert.equal(await check(), null); answer = () => new Response('', { status: 404 }); assert.equal(await check(), null);
    answer = () => new Response('', { status: 429 }); await assert.rejects(check(), /zu viele Anfragen/); answer = () => { throw new TypeError('x'); }; await assert.rejects(check(), /Keine Verbindung/);
  } finally { globalThis.fetch = real; delete globalThis.localStorage; }
});
