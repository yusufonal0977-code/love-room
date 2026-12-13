// Yılbaşı gece yarısı hesabı ve fişek sırası (js/midnight.js). Çalıştır: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newYearAt, midnights, phaseAt, showsAt, rockets, BURST } from '../js/midnight.js';

const U = (s) => Date.parse(s + 'Z');
const IST = 'Europe/Istanbul', NY = 'America/New_York', BER = 'Europe/Berlin';

test('aynı saat dilimi: tek gece yarısı, bütün gökyüzü', () => {
  const m = midnights(U('2026-12-31T20:50:00'), IST, IST);
  assert.deepEqual(m, [{ side: 'all', at: U('2026-12-31T21:00:00') }]);
});
test('adı farklı ama saati aynı dilimler de tek kutlamadır', () => {
  assert.deepEqual(midnights(U('2026-12-31T20:50:00'), IST, 'Europe/Moscow').map((x) => x.side), ['all']);
});
test('farklı saat dilimi: her gece yarısı ayrı, sol yarı senin, sağ yarı partnerin', () => {
  const m = midnights(U('2026-12-31T20:50:00'), IST, BER);
  assert.deepEqual(m, [{ side: 'me', at: U('2026-12-31T21:00:00') }, { side: 'partner', at: U('2026-12-31T23:00:00') }]);
  assert.deepEqual(showsAt(U('2026-12-31T20:59:55'), m).map((s) => [s.side, s.phase, s.left]), [['me', 'count', 5]]);
  assert.deepEqual(showsAt(U('2026-12-31T22:59:51'), m).map((s) => [s.side, s.phase, s.left]), [['partner', 'count', 9]]);
  // Partnerin ekranında aynı anlar, yarılar yer değiştirmiş
  const p = midnights(U('2026-12-31T20:50:00'), BER, IST);
  assert.deepEqual(showsAt(U('2026-12-31T21:00:05'), p).map((s) => [s.side, s.phase]), [['partner', 'show']]);
});
test('partnerin gece yarısı ertesi gün de olsa doğru yılbaşı bulunur', () => {
  assert.equal(newYearAt(U('2026-12-31T21:30:00'), NY), U('2027-01-01T05:00:00'));
  assert.equal(newYearAt(U('2027-01-01T05:05:00'), IST), U('2026-12-31T21:00:00'));
  assert.equal(newYearAt(U('2026-12-31T09:00:00'), 'Pacific/Kiritimati'), U('2026-12-31T10:00:00')); // UTC+14
  assert.equal(newYearAt(U('2026-12-31T17:00:00'), 'Asia/Kathmandu'), U('2026-12-31T18:15:00')); // UTC+5:45
});
test('partnerin saat dilimi bilinmiyorsa kendi gece yarın bütün gökyüzünde', () => {
  for (const z of [undefined, null, '', 'Boyle/Yer-Yok']) assert.deepEqual(midnights(U('2026-12-31T20:50:00'), IST, z), [{ side: 'all', at: U('2026-12-31T21:00:00') }]);
});
test('evreler: 10-1 sayım, 60 sn gösteri, 00:10 dahil her dakika başı 10 sn, sonra hiçbir şey', () => {
  assert.equal(phaseAt(-10.01), null);
  assert.deepEqual(phaseAt(-10), { phase: 'count', left: 10 });
  assert.deepEqual(phaseAt(-0.01), { phase: 'count', left: 1 });
  assert.equal(phaseAt(0).phase, 'show'); assert.equal(phaseAt(59.9).phase, 'show');
  assert.equal(phaseAt(60).phase, 'mini'); assert.equal(phaseAt(71), null);
  assert.equal(phaseAt(600).phase, 'mini'); assert.equal(phaseAt(610), null); assert.equal(phaseAt(660), null);
});
test('fişekler: iki ekranda aynı, aynı anda en fazla iki patlama, ilki tam gece yarısında', () => {
  const at = U('2026-12-31T21:00:00'), show = (side, d) => ({ side, at, d, ...phaseAt(d) });
  let n = 0;
  for (let d = -1; d < 620; d += 0.05) {
    if (!phaseAt(d)) continue;
    const a = rockets(show('me', d)), b = rockets(show('partner', d));
    assert.deepEqual(a, b);
    const open = a.filter((r) => r.age >= 0);
    assert.ok(open.length <= 2, `${d}: ${open.length}`);
    a.forEach((r) => assert.ok(r.age < BURST && r.x >= 0 && r.x <= 1 && r.y >= 0 && r.y <= 1));
    n = Math.max(n, open.length);
  }
  assert.equal(n, 2);
  assert.equal(rockets(show('all', 0)).filter((r) => r.age >= 0).length, 1);
  assert.equal(rockets(show('all', 59.99)).length, 0); // yarıda kesilen patlama yok
});
