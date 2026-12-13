// Yılbaşı gece yarısı hesabı: kimin gece yarısı, geri sayımın neresi, o an gökyüzünde hangi fişekler var.
// DOM'a ve saate dokunmaz: zaman (ms) dışarıdan gelir, testler (tests/midnight.test.mjs) bunu kullanır.
// Fişeklerin sırası gece yarısının kendisinden türetilir: iki ekranda aynı gösteri olur, veritabanına bir şey yazılmaz.

const MIN = 60_000;
export const COUNT = 10; // geri sayım (sn)
export const SHOW = 60; // ilk gösteri (sn)
export const MINI = 10; // geç gelenler için her dakika başındaki küçük gösteri (sn)
const LAST = 10; // son küçük gösteri 00:10'da
export const NOTICE = 10 * 60; // başka odadakine haber: 23:50'den itibaren

/** Dilimin o andaki UTC farkı (ms). Bilinmeyen dilimde null. */
function offsetAt(ms, zone) {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(ms)).map((x) => [x.type, +x.value]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
  } catch { return null; }
}
/** Verilen ana en yakın yılbaşı gece yarısının (o dilimde 1 Ocak 00:00:00) anı. */
export function newYearAt(ms, zone) {
  if (!zone) return null;
  const off = offsetAt(ms, zone);
  if (off === null) return null;
  const year = new Date(ms + off + 180 * 864e5).getUTCFullYear(), wall = Date.UTC(year, 0, 1);
  const first = offsetAt(wall - off, zone);
  return wall - offsetAt(wall - first, zone);
}
/** Kutlanacak gece yarıları: [{ side, at }]. Saatler aynıysa ya da partnerin dilimi bilinmiyorsa bütün gökyüzü ('all'); farklıysa sol yarı senin, sağ yarı partnerin. */
export function midnights(ms, myZone, partnerZone) {
  const mine = newYearAt(ms, myZone), theirs = newYearAt(ms, partnerZone);
  if (mine === null) return [];
  if (theirs === null || theirs === mine) return [{ side: 'all', at: mine }];
  return [{ side: 'me', at: mine }, { side: 'partner', at: theirs }];
}
/** Gece yarısına göre saniye d iken ne olur: { phase: 'count'|'show'|'mini', left|s } ya da null. */
export function phaseAt(d) {
  if (d < -COUNT || d >= LAST * 60 + MINI) return null;
  if (d < 0) return { phase: 'count', left: Math.ceil(-d) };
  if (d < SHOW) return { phase: 'show', s: d };
  return d % 60 < MINI ? { phase: 'mini', s: d % 60 } : null;
}
/** O an balkonda gösterilecekler: [{ side, at, d, phase, left|s }]. */
export function showsAt(ms, mids) {
  return mids.map((m) => { const d = (ms - m.at) / 1000, p = phaseAt(d); return p && { ...m, d, ...p }; }).filter(Boolean);
}

// ---------- Fişekler ----------
export const RISE = 0.8, BURST = 1.7; // sn: yükseliş ve patlama. Aralık 1 sn olduğundan gökyüzünde en fazla iki patlama vardır.
const GAP = 1, MINI_GAP = 1.5, KINDS = ['ring', 'willow', 'heart', 'double', 'star'], COLORS = 5;
const rnd = (seed, i, k) => { let n = Math.imul((seed ^ (i * 374761393)) + k * 668265263, 1274126177); n = Math.imul(n ^ (n >>> 15), 2246822519); return ((n ^ (n >>> 13)) >>> 0) / 4294967296; };
/**
 * O an havadaki fişekler. x ve y gökyüzü parçasının içinde 0-1: hangi yarıda olduğu iki ekranda farklıdır, gösteri aynıdır.
 * age < 0 yükseliyor (-RISE..0), 0..BURST patlıyor. i: sıra numarası (ses bir kez çalsın diye).
 */
export function rockets(show) {
  const t = show.phase === 'count' ? show.d : show.s; // ilk fişek sayım biterken yükselir, tam 00:00:00'da patlar
  const gap = show.phase === 'mini' ? MINI_GAP : GAP, end = (show.phase === 'mini' ? MINI : SHOW) - BURST;
  const minute = Math.max(0, Math.floor(show.d / 60)), seed = (Math.floor(show.at / MIN) + minute * 7919) | 0, out = [];
  for (let i = Math.max(0, Math.floor((t - BURST) / gap)); i * gap - RISE <= t; i++) {
    if (i * gap > end) break;
    const age = t - i * gap;
    if (age >= BURST) continue;
    const lane = (i * 0.382 + rnd(seed, 0, 9)) % 1; // art arda gelenler birbirinden uzak
    out.push({ i: minute * 100 + i, age, x: 0.14 + lane * 0.72, y: 0.3 + rnd(seed, i, 2) * 0.24, kind: KINDS[Math.floor(rnd(seed, i, 3) * KINDS.length)], color: Math.floor(rnd(seed, i, 4) * COLORS), seed: Math.floor(rnd(seed, i, 5) * 1000) });
  }
  return out;
}
