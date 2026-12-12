// Yılbaşı süsleri: yılbaşından 1 hafta önce (25 Aralık) kendiliğinden gelir, 1 hafta sonra (7 Ocak gecesi) kendiliğinden kalkar.
// Salonda ağaç ve hediyeler, her odada ışıklı çam dalı, salon kapısında çelenk, şöminede çoraplar, her odada hediyeler, balkonda kar ve gökyüzünden geçen kızak.
// Veritabanına bir şey yazılmaz (yalnızca taşınan ağacın yeri); oda yerleşimine scenes.js → layout ekler.
import { R, OUT } from './art.js';
import { P, ramp, dith, floorShadow } from './pix.js';

/** Cihazın yerel tarihine göre: 25 Aralık 00:00 - 7 Ocak 23:59 (her yıl). */
export function isXmas(d = new Date()) {
  const m = d.getMonth(), day = d.getDate();
  return (m === 11 && day >= 25) || (m === 0 && day <= 7);
}

const GREEN = ramp('#2f8a4c'), RED = ramp('#d8403a'), GOLD = '#ffc93c', GOLD_D = '#c8901c', SNOW = '#fff6e8';
const BULBS = ['#ff5d5d', '#ffd75a', '#6fc8ff', '#ff8fc0', '#8ff0a0'];
/** Ampul: sırayla yanıp sönen 1 piksel. */
const bulb = (g, x, y, i, t) => P(g, x, y, ((t * 1.6 + i * 0.37) % 1) < 0.72 ? BULBS[i % 5] : '#7a5a3a');

// ---------- Ağaç (x orta, y zemin) ----------
// Her satırın yarı genişliği: üç kat, aşağı doğru genişler, kat altlarında tırtıklı etek
const ROWS = [];
for (const [from, to, n] of [[0, 6, 11], [3, 10, 12], [6, 13, 13]]) for (let i = 0; i < n; i++) ROWS.push(Math.round(from + ((to - from) * i) / (n - 1)));
const TREE_H = ROWS.length;
function tree(g, x, y, t) {
  floorShadow(g, x - 12, y, 24, 2, '#c98a55');
  const top = y - 7 - TREE_H;
  // Saksı ve gövde
  R(g, x - 2, y - 9, 5, 4, OUT); R(g, x - 1, y - 9, 3, 4, '#7a4426');
  R(g, x - 6, y - 6, 13, 7, OUT); R(g, x - 5, y - 5, 11, 5, RED.m); R(g, x - 5, y - 5, 11, 1, RED.h); R(g, x + 3, y - 4, 3, 4, RED.d); R(g, x - 1, y - 5, 2, 5, GOLD);
  // Dallar: önce dış hat, sonra tonlar (ışık sol üstten)
  ROWS.forEach((w, i) => R(g, x - w - 1, top + i, w * 2 + 3, 1, OUT));
  R(g, x - 13, top + TREE_H, 27, 1, OUT);
  ROWS.forEach((w, i) => {
    const yy = top + i, next = ROWS[i + 1];
    R(g, x - w, yy, w * 2 + 1, 1, GREEN.m);
    R(g, x + Math.ceil(w * 0.35), yy, w - Math.ceil(w * 0.35) + 1, 1, GREEN.d);
    if (w > 2) { R(g, x - w + 1, yy, Math.max(1, w >> 1), 1, i % 3 ? GREEN.m : GREEN.l); if (i % 3 === 0) P(g, x - w + 2, yy, GREEN.h); }
    if (next !== undefined && next < w) { R(g, x - w, yy, w * 2 + 1, 1, GREEN.d2); dith(g, x - w, yy - 1, w * 2 + 1, 1, GREEN.d, 1); } // katın alt gölgesi
  });
  // Altın zincir: her katta sola eğik sarkan dizi
  [[9, 4], [20, 7], [31, 10]].forEach(([r, w]) => { for (let i = -w; i <= w; i++) { const yy = top + r - Math.round((i / w) * 2) + (Math.abs(i) < w * 0.5 ? 1 : 0); P(g, x + i, yy, i & 1 ? GOLD : GOLD_D); } });
  // Toplar (2x2, parlaması olan)
  [[-2, 6, '#e0473f'], [3, 14, '#5b8def'], [-5, 17, '#ffc93c'], [0, 22, '#ff7aa3'], [6, 25, '#e0473f'], [-8, 28, '#5b8def'], [-2, 33, '#e0473f'], [8, 34, '#ffc93c'], [3, 29, '#c9a0ff']].forEach(([dx, dy, c]) => {
    R(g, x + dx, top + dy, 3, 3, GREEN.d2); R(g, x + dx, top + dy, 2, 2, c); P(g, x + dx, top + dy, '#ffffff');
  });
  [[1, 3], [-3, 10], [4, 8], [-1, 15], [6, 20], [-6, 23], [2, 18], [-10, 34], [4, 34], [9, 30], [-4, 27]].forEach(([dx, dy], i) => bulb(g, x + dx, top + dy, i, t));
  // Yıldız
  const sy = top - 5, star = ['...#...', '...#...', '#######', '.#####.', '.##.##.', '#.....#'];
  star.forEach((row, j) => [...row].forEach((c, i) => c === '#' && R(g, x - 4 + i, sy - 2 + j, 3, 3, OUT)));
  star.forEach((row, j) => [...row].forEach((c, i) => c === '#' && P(g, x - 3 + i, sy - 1 + j, GOLD)));
  P(g, x - 1, sy + 1, '#fff1a8'); P(g, x, sy + 1, '#fffbe0'); if ((t * 1.2 | 0) % 2) { P(g, x, sy, '#ffffff'); P(g, x + 1, sy + 2, '#fff1a8'); }
}
function gift(g, x, y, w, h, c, rib) {
  const k = ramp(c), m = x + (w >> 1);
  R(g, x, y, w, h, OUT); R(g, x + 1, y + 1, w - 2, h - 2, k.m); R(g, x + 1, y + 1, w - 2, 1, k.h); R(g, x + w - 2, y + 2, 1, h - 3, k.d);
  R(g, m, y + 1, 1, h - 2, rib); P(g, m - 1, y, rib); P(g, m + 1, y, rib);
}

// ---------- Duvar süsleri ----------
/** Sarkan çam dalı ve ampuller: x0'dan x1'e, her yay `span` piksel. */
function garland(g, x0, x1, y, span, sag, t) {
  let n = 0;
  for (let x = x0; x < x1; x++) {
    const p = ((x - x0) % span) / span, yy = y + Math.round(Math.sin(p * Math.PI) * sag);
    P(g, x, yy - 1, GREEN.o); R(g, x, yy, 1, 2, x % 3 ? GREEN.m : GREEN.l); P(g, x, yy + 2, x & 1 ? GREEN.d2 : GREEN.o);
  }
  for (let x = x0 + 3; x < x1 - 1; x += 6) { const p = ((x - x0) % span) / span; bulb(g, x, y + 2 + Math.round(Math.sin(p * Math.PI) * sag), n++, t); }
  for (let x = x0 + span; x < x1 - 3; x += span) bow(g, x, y);
}
function bow(g, x, y) {
  R(g, x - 4, y - 1, 9, 4, OUT); R(g, x - 3, y, 3, 2, RED.m); R(g, x + 1, y, 3, 2, RED.m); P(g, x - 3, y, RED.h); P(g, x + 1, y, RED.h); R(g, x, y, 1, 2, GOLD);
  R(g, x - 3, y + 3, 2, 2, RED.d); R(g, x + 2, y + 3, 2, 2, RED.d);
}
function wreath(g, x, y, t) {
  for (let a = 0; a < 20; a++) { const r = (a / 20) * Math.PI * 2; R(g, Math.round(x + Math.cos(r) * 5) - 1, Math.round(y + Math.sin(r) * 5) - 1, 3, 3, OUT); }
  for (let a = 0; a < 24; a++) { const r = (a / 24) * Math.PI * 2; R(g, Math.round(x + Math.cos(r) * 5), Math.round(y + Math.sin(r) * 5), 2, 1, a % 3 ? GREEN.m : GREEN.l); }
  [0.6, 2.1, 3.5, 5.2].forEach((r, i) => bulb(g, Math.round(x + Math.cos(r) * 5), Math.round(y + Math.sin(r) * 5), i, t));
  bow(g, x, y + 5);
}
function stocking(g, x, y, c) {
  const k = ramp(c);
  R(g, x - 1, y, 6, 8, OUT); R(g, x - 1, y + 6, 9, 5, OUT);
  R(g, x, y + 3, 4, 5, k.m); R(g, x, y + 7, 7, 3, k.m); R(g, x, y + 3, 1, 6, k.l); R(g, x + 5, y + 8, 2, 2, SNOW); R(g, x, y + 9, 5, 1, k.d);
  R(g, x - 1, y + 1, 6, 2, SNOW); P(g, x + 4, y + 2, '#d8c8b0');
}
function snow(g, t) {
  for (let i = 0; i < 46; i++) {
    const sp = 7 + (i * 7) % 9, y = (i * 37 + t * sp) % 72, x = (i * 53 + Math.sin(t * 0.7 + i) * 3 + 192) % 192;
    R(g, Math.round(x), Math.round(y), i % 4 ? 1 : 2, i % 4 ? 1 : 2, i % 3 ? '#ffffff' : '#d4e4f4');
  }
}

// ---------- Hediye yığını (x sol, y zemin) ----------
const WRAPS = [['#d8403a', GOLD, '#3f8f5a', SNOW, '#8f6ad8', GOLD], ['#5b8def', SNOW, '#ff7aa3', GOLD, '#3f8f5a', '#ff5d5d'], ['#3f8f5a', GOLD, '#5b8def', SNOW, '#d8403a', SNOW]];
function pile(g, x, y, v) {
  const [a, ar, b, br, d, dr] = WRAPS[v % 3];
  R(g, x + 1, y, 21, 2, 'rgba(30,15,5,0.3)');
  gift(g, x + 1, y - 11, 13, 11, a, ar); // büyük kutu ve fiyongu
  R(g, x + 4, y - 14, 3, 3, OUT); R(g, x + 8, y - 14, 3, 3, OUT); P(g, x + 5, y - 13, ar); P(g, x + 9, y - 13, ar); P(g, x + 7, y - 12, ar);
  gift(g, x + 13, y - 8, 9, 8, b, br);
  gift(g, x + 8, y - 5, 8, 6, d, dr);
}
/** Odaya hediye yığını: taşınabilir, yolu kapatmaz. */
const gifts = (x, y, v) => ({ id: 'xgift', movable: true, y, hit: [x, y - 14, 22, 15], draw: (g) => pile(g, x, y, v) });

// ---------- Noel Baba'nın kızağı (balkon gökyüzü) ----------
const DEER = ['.......a.a.', '........aa.', '.......dddn', '.......dd..', '.ddddddde..', 'wdddddde...'];
const LEGS = [['.d.d..d.d..', 'd..d..d..d.'], ['..dd...dd..', '..d.d..d.d.']]; // dörtnala iki kare
const SLEIGH = [
  '........rrr.........', '.......rrrrr........', '..bb..w.wwwww.......', '.bbbb..ssks.........', 'bbBbbb.wwwws........', 'bbbbbbrwwwwr........', 'bbbbbbrrwwrrs.......',
  'GbbbbbrrrrrrrG....G.', 'RGbbbbkkkkkkGR....GR', 'RRGGGGGGGGGGRRRRRRRR', 'RRRRRRRRRRRRRRRRRRR.', '.RRRRRRRRRRRRRRRRR..', '..G..G.....G..G...G.', 'GGGGGGGGGGGGGGGGGGG.'];
const S_COL = { a: '#f0dcb4', d: '#b0703f', e: '#8a5230', n: '#ff4a3d', w: '#fff6e8', r: '#e0473f', s: '#f2c09a', k: '#26160f', b: '#9a6a3c', B: '#c08a52', G: '#ffc93c', R: '#b8302c' };
let sleds = null;
function sled(f) {
  if (!sleds) sleds = LEGS.map((_, k) => {
    const px = new Map(), put = (rows, x, y) => rows.forEach((row, j) => [...row].forEach((c, i) => c !== '.' && px.set(`${x + i},${y + j}`, S_COL[c])));
    for (let i = 20; i < 62; i++) px.set(`${i},${11 - Math.round((i - 20) / 20)}`, '#ffc93c'); // dizgin
    put(SLEIGH, 1, 5);
    for (let i = 0; i < 3; i++) { const rows = [...DEER, ...LEGS[(k + i) % 2]]; put(i < 2 ? rows.map((q) => q.replace('n', 'e')) : rows, 25 + i * 14, 6 - i - ((k + i) % 2)); } // öndekinin burnu kırmızı
    const c = document.createElement('canvas'); c.width = 66; c.height = 20;
    const g = c.getContext('2d');
    for (const q of px.keys()) { const [x, y] = q.split(',').map(Number); R(g, x - 1, y, 3, 1, OUT); R(g, x, y - 1, 1, 3, OUT); }
    px.forEach((col, q) => { const [x, y] = q.split(',').map(Number); P(g, x, y, col); });
    return c;
  });
  return sleds[f];
}
const EVERY = 40, CROSS = 15; // saniye: geçiş sıklığı ve süresi
/** Kızağın gökyüzündeki yeri; gökyüzünde değilse null. Saate bağlıdır: ikisi de aynı anda görür. */
function sledAt(sec) {
  const q = (sec % EVERY) / CROSS;
  return q < 1 ? { x: Math.round(-70 + q * 270), y: Math.round(28 - Math.sin(q * Math.PI) * 13 + Math.sin(sec * 2.4)) } : null;
}
export function drawSled(g, x, y, t) {
  for (let i = 0; i < 16; i++) { const k = (t * 0.9 + i / 16) % 1; R(g, Math.round(x - k * 34), Math.round(y + 14 + Math.sin(i * 2.7) * 4 + k * 5), k < 0.35 ? 2 : 1, k < 0.35 ? 2 : 1, i % 3 ? '#ffe9a0' : '#ffffff'); } // yıldız tozu
  g.drawImage(sled((t * 5 | 0) % 2), x, y);
}

// ---------- Karakter şapkası ----------
const hats = new WeakMap(); // karakter karesi → şapka (her kare bir kez ölçülür)
/** Karakter karesinin başına oturan kırmızı şapka: başın genişliği resimden ölçülür, ucu flop yönüne (1 sağ, -1 sol) düşer. */
function hatOf(img, flop) {
  let o = hats.get(img);
  if (o?.[flop]) return o[flop];
  const iw = img.width, d = img.getContext('2d').getImageData(0, 0, iw, 9).data, on = (x, y) => d[(y * iw + x) * 4 + 3] > 0;
  let top = 0, x0 = 0, x1 = iw - 1;
  while (top < 4 && ![...Array(iw).keys()].some((x) => on(x, top))) top++;
  while (x0 < x1 && !on(x0, top + 3)) x0++;
  while (x1 > x0 && !on(x1, top + 3)) x1--;
  const w = x1 - x0 + 1, half = (w >> 1) - 1, cx = 5 + (w >> 1), N = 9, H = N + 5;
  const c = document.createElement('canvas'); c.width = w + 11; c.height = H;
  const g = c.getContext('2d'), k = RED, cone = [];
  for (let i = 0; i < N; i++) { const q = i / (N - 1), hw = Math.max(1, Math.round(half * (1 - q ** 1.15))); cone.push([cx - hw + Math.round(flop * q * q * (half - 1)), H - 5 - i, hw * 2]); }
  const tip = cone[N - 1], tx = tip[0] + (flop > 0 ? 2 : -3), ty = tip[1];
  cone.forEach(([x, y, n]) => R(g, x - 1, y - 1, n + 2, 3, OUT)); // dış hat
  R(g, tx - 1, ty, 5, 3, OUT); R(g, tx, ty - 1, 3, 5, OUT);
  cone.forEach(([x, y, n]) => { R(g, x, y, n, 1, k.m); R(g, x, y, Math.max(1, n >> 2), 1, k.h); R(g, x + n - Math.max(1, n >> 2), y, Math.max(1, n >> 2), 1, k.d); });
  R(g, tx, ty, 3, 3, SNOW); R(g, tx + 2, ty + 2, 1, 1, '#d8c8b0'); // ponpon
  R(g, 5, H - 4, w, 4, OUT); R(g, 4, H - 3, w + 2, 2, OUT); R(g, 5, H - 3, w, 2, SNOW); R(g, 6, H - 2, w - 2, 1, '#ead9c0'); R(g, 6, H - 3, w >> 1, 1, '#ffffff'); // kürk
  hats.set(img, o = { ...o, [flop]: { c, dx: x0 - 5, dy: top + 4 - H, up: H - 4 - top } });
  return o[flop];
}
/** Karakteri (x, y) konumuna çizilen karenin üstüne şapka koyar; şapkanın başın üstünde kapladığı yüksekliği döndürür. */
export function drawHat(g, img, x, y, flop = 1) { const o = hatOf(img, flop); g.drawImage(o.c, x + o.dx, y + o.dy); return o.up; }

/** Şapkanın başın üstünde kapladığı yükseklik (etiket ve balonlar bunun üstüne konur). */
export const hatUp = (img) => hatOf(img, 1).up;

const wall = (draw) => ({ id: 'xwall', y: -2000, draw: (g, { t }) => draw(g, t) });
/** Oda → yılbaşında eklenen eşyalar (scenes.js'teki props biçiminde). */
export const XMAS_PROPS = {
  salon: [
    wall((g, t) => { garland(g, 0, 192, 2, 32, 4, t); wreath(g, 171, 26, t); }),
    { id: 'xtree', movable: true, y: 78, hit: [2, 26, 32, 54], block: [8, 70, 20, 8], draw(g, { t }) { tree(g, 18, 78, t); gift(g, 2, 71, 8, 8, '#ff7aa3', GOLD); gift(g, 8, 74, 10, 7, '#5b8def', '#fff6e8'); } },
    gifts(38, 60, 0),
  ],
  somine: [wall((g, t) => { garland(g, 0, 192, 2, 32, 4, t); stocking(g, 74, 29, '#d8403a'); stocking(g, 110, 29, '#3f8f5a'); }), gifts(123, 68, 1)],
  hobi: [wall((g, t) => garland(g, 0, 192, 2, 32, 4, t)), gifts(38, 68, 2)],
  yatak: [wall((g, t) => garland(g, 0, 192, 2, 32, 4, t)), gifts(38, 82, 1)],
  mutfak: [wall((g, t) => garland(g, 0, 192, 2, 32, 4, t)), gifts(8, 72, 0)],
  balkon: [wall((g, t) => { const s = sledAt(Date.now() / 1000); if (s) drawSled(g, s.x, s.y, t); snow(g, t); }), gifts(40, 86, 2)],
};
export const XMAS_LIGHTS = { salon: ({ t }) => ({ x: 18, y: 54, r: 34 + Math.sin(t * 2), a: 0.7, color: '255,210,130', prop: 'xtree' }),
  balkon: () => { const s = sledAt(Date.now() / 1000); return s && { x: s.x + 34, y: s.y + 9, r: 40, a: 0.85, color: '255,220,150' }; }, // kızak gece de görünsün
};
