// Yılbaşında balkonun kar örtüsü: zemin, korkuluk, çiçek saksıları ve eşyaların üstü. Yağan kar ve tarih xmas.js'te.
// Her şey bir kez küçük bir canvas'a çizilip saklanır; karede yalnızca drawImage çalışır. Hareket yoktur.
// Örtünün boş pikselleri saydamdır: kullanıcının seçtiği zemin rengi kenarlarda kendiliğinden görünür.
import { R } from './art.js';
import { P, rng } from './pix.js';
import { bench, balconyDoor } from './rooms-pix.js';

const W = 192, H = 144, TOP = 70; // TOP: korkuluğun altı, zeminin başladığı satır
export const SNOW = '#d6e0f8'; // eşyaların gölgesi de bu zemine göre koyulaşır
const SHADE = '#c6d2f1', LIGHT = '#e4ebfb', SPARK = '#ffffff';
// Zemin tonları: gece ışığı griye çektiği için gecenin karı daha mavidir
const DAY = { deep: '#b3c1e6', shade: SHADE, base: SNOW, light: LIGHT }, NIGHT = { deep: '#8ea9f2', shade: '#a6bcfa', base: '#b9ccff', light: '#c8d8ff' };

const baked = (draw, w = W, h = H) => { let c = null; return () => { if (!c) { c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); } return c; }; };

// ---------- Yumuşak gürültü (hep aynı desen) ----------
const hash = (x, y) => { const n = Math.imul(x * 374761393 + y * 668265263, 1274126177); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), s = (k) => k * k * (3 - 2 * k), u = s(x - xi), v = s(y - yi);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Birikintinin yüksekliği: yatay uzanan geniş tümsekler ve üstünde küçük dalgalar. */
const drift = (x, y) => noise(x / 26, y / 9) * 2.1 + noise(x / 11 + 40, y / 5 + 9) * 0.7;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bayer = (x, y) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;

const near = (x, y, [bx, by, bw, bh]) => Math.hypot(Math.max(bx - x, 0, x - bx - bw + 1), Math.max(by - y, 0, y - by - bh + 1));
const MAT = [5, 91, 13, 12];
/** Karın kalınlığı 0-1: yan ve ön kenarlarda, kapının ve paspasın çevresinde incelir. */
function cover(x, y) {
  const wob = noise(x / 7, y / 6 + 70) * 7;
  const edge = Math.min(x + 1, W - x, (H - 1 - y) * 1.3, near(x, y, MAT) * 1.6 + 1);
  return (edge - wob + 4) / 5;
}

// Her pikselin tonu bir kez hesaplanır, gündüz ve gece aynı haritayı boyar: 0 boş, 1 koyu, 2 gölge, 3 ana, 4 açık, 5 parıltı
let map = null;
function floorMap() {
  const m = new Uint8Array(W * H), rows = [];
  for (let y = TOP - 1; y <= H; y++) rows.push(Float32Array.from({ length: W }, (_, x) => drift(x, y)));
  const thick = new Float32Array(W * H);
  for (let y = TOP; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, c = (thick[i] = cover(x, y)), b = bayer(x, y);
    if (c < 1 && c < b) continue;
    const k = rows[y - TOP + 2][x] - rows[y - TOP][x] + (b - 0.5) * 0.16; // öne bakan yamaç gölgede, sırta düşen ışık açık
    m[i] = c < 0.8 || y === TOP ? 2 : k < -0.42 ? 1 : k < -0.2 ? 2 : k > 0.36 ? 4 : 3;
  }
  const r = rng(91); // seyrek parıltı
  for (let n = 0; n < 46; n++) { const i = (TOP + 3 + ((r() * (H - TOP - 6)) | 0)) * W + ((r() * W) | 0); if (thick[i] > 1.2) m[i] = 5; }
  return m;
}
function floor(g, c4) {
  map ||= floorMap();
  const cols = [null, c4.deep, c4.shade, c4.base, c4.light, SPARK];
  for (let y = TOP; y < H; y++) for (let x = 0, n; x < W; x += n) {
    const v = map[y * W + x];
    for (n = 1; x + n < W && map[y * W + x + n] === v;) n++;
    if (v) R(g, x, y, n, 1, cols[v]);
  }
}

/** Üstü dalgalı ince kar şeridi: y alttaki satır, kalınlık lo-hi piksel. */
function strip(g, x, y, w, lo, hi, seed) {
  for (let i = 0; i < w; i++) {
    const end = Math.min(i, w - 1 - i), n = Math.min(lo + Math.round(noise(i / 5 + seed * 13, seed) * (hi - lo)), end + 1);
    R(g, x + i, y - n + 1, 1, n, SNOW); P(g, x + i, y - n + 1, n > 1 ? SPARK : LIGHT);
    if (n > 1) P(g, x + i, y, SHADE);
  }
}

const scene = (tones) => baked((g) => {
  // Tırabzan: üstte 2-3 piksel kar, alttan yer yer sarkan damlalar
  for (let x = 0; x < W; x++) {
    const n = noise(x / 6, 3), top = n > 0.55 ? 56 : 57, low = noise(x / 4, 21) > 0.62 ? 59 : 58;
    R(g, x, top, 1, low - top + 1, SNOW); P(g, x, top, '#f4f7ff'); P(g, x, low, SHADE);
  }
  // Saksılar tırabzanın önünde durur: üst kenarlarında ince kar, arkalarındaki kar silinir
  for (const x of [19, 143]) { g.clearRect(x, 54, 30, 6); strip(g, x, 53, 30, 2, 3, x); }
  floor(g, tones);
  // Bank, kapı ve paspas karın üstüne yeniden çizilir: hepsi temiz kalır
  g.save(); g.beginPath(); g.rect(0, TOP, W, H - TOP); g.clip();
  bench(g, tones.base); balconyDoor(g);
  g.restore();
});
const day = scene(DAY), night = scene(NIGHT);
/** Balkonun sabit kar örtüsü (gökyüzü ve korkuluktan sonra, eşyalardan önce çizilir). dark: gece karanlığı 0-0.53; gündüz ve gece tonu arasında yumuşak geçer. */
export function drawBalconySnow(g, dark = 0) {
  const k = Math.min(1, dark / 0.45);
  if (k < 1) g.drawImage(day(), 0, 0);
  if (k > 0) { g.save(); g.globalAlpha = k; g.drawImage(night(), 0, 0); g.restore(); }
}

// ---------- Eşyaların üstündeki kar (eşyayla birlikte taşınır) ----------
const cap = (follow, y, draw) => { const c = baked(draw); return { id: 'xcap', follow, y: y + 0.01, draw: (g) => g.drawImage(c(), 0, 0) }; };
export const SNOW_CAPS = [
  cap('candle', 112, (g) => { strip(g, 139, 98, 6, 2, 3, 1); strip(g, 150, 98, 9, 2, 3, 2); }), // mumun çevresi açık
  cap('foos', 132, (g) => { strip(g, 13, 112, 46, 1, 3, 3); strip(g, 13, 127, 9, 1, 2, 4); strip(g, 46, 127, 13, 1, 2, 5); }),
  cap('pool', 132, (g) => { strip(g, 71, 111, 8, 2, 3, 6); strip(g, 109, 111, 14, 2, 3, 7); strip(g, 71, 127, 17, 1, 2, 8); strip(g, 103, 127, 20, 1, 2, 9); }),
  cap('flower', 126, (g) => { strip(g, 162, 115, 6, 2, 3, 10); strip(g, 172, 115, 6, 2, 3, 11); }), // ortadaki sap açık
];

/** Eşyanın kendi çiziminden kar: her sütunun en üst pikseli ve bir üstü beyazlar (saksı, kitap, oyuncak). */
const tops = new Map();
export function snowTop(key, draw) {
  if (tops.has(key)) return tops.get(key);
  const S = 64, c = document.createElement('canvas'), o = document.createElement('canvas');
  c.width = c.height = o.width = o.height = S;
  const g = c.getContext('2d', { willReadFrequently: true }), q = o.getContext('2d');
  draw(g, S / 2, S - 8);
  const d = g.getImageData(0, 0, S, S).data;
  for (let x = 0; x < S; x++) for (let y = 1; y < S - 10; y++) if (d[(y * S + x) * 4 + 3] > 200) { P(q, x, y, SNOW); if ((x + y) % 3) P(q, x, y - 1, SPARK); break; }
  const at = { c: o, dx: -S / 2, dy: -(S - 8) };
  tops.set(key, at);
  return at;
}
