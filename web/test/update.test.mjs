import { test } from 'node:test'; import assert from 'node:assert/strict'; globalThis.__VERSION__ = '2.0'; const { newer, pick } = await import('../src/update.js');
const R = 'x/y', asset = (n, o = {}) => ({ name: n, size: 5, browser_download_url: `https://github.com/x/y/releases/download/t/${n}`, digest: 'sha256:' + 'a'.repeat(64), ...o });
test('Versionsvergleich', () => { assert.ok(newer('2.10', '2.9')); assert.ok(newer('2.0.1', '2.0')); assert.ok(!newer('2.0', '2.0.0')); assert.ok(!newer('1.9', '2.0')); });
test('Neueste passende Veröffentlichung', () => {
  const l = [{ assets: [asset('server.tar')] }, { prerelease: true, assets: [asset('Raumader-9.0.apk')] }, { assets: [asset('Raumader-2.1.apk')], body: 'Neu' }, { assets: [asset('Raumader-2.10.apk')] }, { assets: [asset('Raumader-3.0.apk', { browser_download_url: 'https://boese.example/a.apk' })] }];
  const u = pick(l, R); assert.equal(u.version, '2.10'); assert.equal(u.sha256, 'a'.repeat(64)); assert.equal(pick([], R), null); assert.equal(pick({ message: 'x' }, R), null);
});
