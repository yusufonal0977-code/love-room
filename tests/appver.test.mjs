// "Google Play'den güncelle" hatırlatıcısı: sürüm karşılaştırma ve 5 günde bir, 3 tur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { older, updateId, appVersion } from '../js/features/appver.js';

test('sürüm karşılaştırma', () => {
  assert.equal(older('2.2.5', '2.3.0'), true);
  assert.equal(older('2.3.0', '2.3.0'), false);
  assert.equal(older('2.10.0', '2.3.0'), false);
  assert.equal(older('2.3', '2.3.1'), true);
});

test('hatırlatıcı turları', () => {
  const L = { v: '2.3.0', live: '2026-12-30' };
  const d = (s) => new Date(`${s}T12:00:00`);
  assert.equal(updateId('2.2.5', d('2026-12-29'), L), null); // yayından önce yok
  assert.equal(updateId('2.2.5', d('2026-12-30'), L), 'guncelle-2.3.0-0');
  assert.equal(updateId('2.2.5', d('2027-01-04'), L), 'guncelle-2.3.0-1');
  assert.equal(updateId('2.2.5', d('2027-01-09'), L), 'guncelle-2.3.0-2');
  assert.equal(updateId('2.2.5', d('2027-01-14'), L), null); // 3 turdan sonra susar
  assert.equal(updateId('2.3.0', d('2026-12-30'), L), null); // güncel
  assert.equal(updateId(null, d('2026-12-30'), L), null); // tarayıcı
  assert.equal(updateId('2.2.5', d('2026-12-30'), { v: '2.3.0', live: null }), null); // onay beklerken kapalı
});

test('uygulama sürümü', () => {
  assert.equal(appVersion({ version: () => '2.2.5' }), '2.2.5');
  assert.equal(appVersion(undefined), null);
});
