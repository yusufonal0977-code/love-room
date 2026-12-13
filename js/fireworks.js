// Balkondaki geri sayım rakamları ve havai fişeklerin çizimi (zamanı ve sırası: midnight.js).
// Parçacıklar saklanmaz, her karede saatten hesaplanır. Ekran parlaması yoktur; ışık yalnızca patlamanın çevresinde.
import { R, OUT } from './art.js';
import { P } from './pix.js';
import { rockets, BURST, RISE } from './midnight.js';

const W = 192, SKY = 50; // fişeklerin gezdiği gökyüzü yüksekliği
const TONES = [['#fff6d8', '#ffd75a', '#e0912c', '255,215,110'], ['#ffe1ea', '#ff7aa3', '#c93f70', '255,130,170'], ['#e2f6ff', '#7fd0ff', '#3f86d8', '140,205,255'], ['#e9ffe6', '#8ff0a0', '#3aa860', '150,240,165'], ['#f4e8ff', '#c9a0ff', '#8258d0', '200,165,255']];
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Gökyüzünün o kişiye ait parçası: [sol, genişlik]. */
export const skyPart = (side) => (side === 'me' ? [0, W / 2] : side === 'partner' ? [W / 2, W / 2] : [0, W]);

const HEART = Array.from({ length: 22 }, (_, i) => { const a = (i / 22) * Math.PI * 2; return [Math.sin(a) ** 3, -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16]; });
const ring = (n, r = 1, off = 0) => Array.from({ length: n }, (_, i) => { const a = ((i + off) / n) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r]; });
const star = Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * Math.PI * 2 - Math.PI / 2, r = [1, 0.72, 0.5, 0.72][i % 4]; return [Math.cos(a) * r, Math.sin(a) * r]; });
const SHAPES = { ring: ring(18), double: [...ring(16), ...ring(9, 0.5, 0.5)], willow: [...ring(14, 1, 0.5), ...ring(8, 0.55)], heart: HEART, star };

/** u (0-1): patlamanın neresinde. Renkli 2 piksellik uçlar, arkalarında kısalan iz; sona doğru tek tek söner. Beyaz yalnızca ilk anda (karla karışmasın). */
function burst(g, x, y, k, r, u) {
  const [hi, mid, low] = TONES[k.color], grav = k.kind === 'willow' ? 14 : 5;
  const at = (dx, dy, q) => { const o = (1 - (1 - q) ** 3) * r; return [Math.round(x + dx * o), Math.round(y + dy * o + grav * q * q)]; };
  SHAPES[k.kind].forEach(([dx, dy], i) => {
    if (u > 0.62 && ((i * 7 + k.seed) % 10) / 10 < (u - 0.62) / 0.36) return;
    if (u < 0.85) [[0.22, low], [0.14, low], [0.07, mid]].forEach(([b, c]) => u > b && P(g, ...at(dx, dy, u - b), c));
    const [px, py] = at(dx, dy, u);
    if (u < 0.8) { R(g, px, py, 2, 2, u < 0.16 ? hi : mid); if (u >= 0.16 && u < 0.5) P(g, px, py, hi); } else P(g, px, py, mid);
  });
  if (u < 0.14) R(g, Math.round(x) - 1, Math.round(y) - 1, 3, 3, hi);
}
const radius = (w) => (w < W ? 16 : 20);
/** Hareketi azalt: patlamalar yerinde durur, yükselme ve dağılma yok. */
const STILL = [{ x: 0.22, y: 0.34, kind: 'ring', color: 0, seed: 3 }, { x: 0.52, y: 0.22, kind: 'heart', color: 1, seed: 5 }, { x: 0.8, y: 0.38, kind: 'star', color: 2, seed: 7 }];

/** Şehrin arkasında, gökyüzünün önünde. */
export function drawFireworks(g, shows) {
  for (const s of shows) {
    const [x0, w] = skyPart(s.side), r = radius(w);
    g.save(); g.beginPath(); g.rect(x0, 0, w, 58); g.clip();
    if (calm()) s.phase !== 'count' && STILL.forEach((k) => burst(g, x0 + k.x * w, k.y * SKY, k, r - 3, 0.45));
    else for (const k of rockets(s)) {
      const x = x0 + k.x * w, y = k.y * SKY;
      if (k.age >= 0) { burst(g, x, y, k, r, k.age / BURST); continue; }
      const u = 1 + k.age / RISE, yy = Math.round(54 - (54 - y) * (1 - (1 - u) ** 2)), [hi, mid, low] = TONES[k.color];
      P(g, Math.round(x), yy, hi); P(g, Math.round(x), yy + 1, mid); P(g, Math.round(x), yy + 3, low); // kuyruklu ışık
    }
    g.restore();
  }
}

const DIGITS = ['01110 10001 10011 10101 11001 10001 01110', '00100 01100 00100 00100 00100 00100 01110', '01110 10001 00001 00110 01000 10000 11111', '11110 00001 00001 01110 00001 00001 11110', '00010 00110 01010 10010 11111 00010 00010', '11111 10000 11110 00001 00001 10001 01110', '00110 01000 10000 11110 10001 10001 01110', '11111 00001 00010 00100 01000 01000 01000', '01110 10001 10001 01110 10001 10001 01110', '01110 10001 10001 01111 00001 00010 01100'].map((d) => d.split(' '));
/** Rakamın orta noktası: kişinin gökyüzünün ortası; telefonda kadrajın dışında kalıyorsa içeri çekilir. view: [sol, sağ] görünen dünya. */
function countX(side, view) {
  const [x0, w] = skyPart(side), mid = x0 + w / 2;
  return Math.round(view ? Math.max(view[0] + 22, Math.min(view[1] - 22, mid)) : mid);
}
/** Geri sayım rakamı: ışık zincirinin altında, dış hatlı büyük piksel rakam. */
export function drawCountdown(g, shows, view) {
  for (const s of shows) {
    if (s.phase !== 'count') continue;
    const txt = String(s.left), k = 3, w = txt.length * 6 * k - k, x = countX(s.side, view) - (w >> 1), pop = !calm() && -s.d % 1 > 0.88 ? 1 : 0, y = 20 - pop;
    const cells = [];
    [...txt].forEach((c, n) => DIGITS[+c].forEach((row, j) => [...row].forEach((v, i) => v === '1' && cells.push([x + (n * 6 + i) * k, y + j * k, j]))));
    cells.forEach(([cx, cy]) => R(g, cx - 1, cy - 1, k + 2, k + 3, OUT));
    cells.forEach(([cx, cy, j]) => { R(g, cx, cy, k, k, j < 3 ? '#ffe08a' : '#ffc93c'); if (j === 0) R(g, cx, cy, k, 1, '#fffbe0'); if (j === 6) R(g, cx, cy + k - 1, k, 1, '#d8901c'); });
  }
}
/** Gece karanlığı patlamaları ve rakamları söndürmesin: küçük, yumuşak ışıklar. */
export function fireLights(shows, view) {
  const out = [];
  for (const s of shows || []) {
    const [x0, w] = skyPart(s.side);
    if (s.phase === 'count') out.push({ x: countX(s.side, view), y: 31, r: 34, a: 0.95, color: '255,210,120', glow: 0.5 });
    else if (calm()) STILL.forEach((k) => out.push({ x: x0 + k.x * w, y: k.y * SKY, r: 32, a: 0.95, color: TONES[k.color][3], glow: 0.5 }));
    else for (const k of rockets(s)) if (k.age >= 0) { const u = k.age / BURST; out.push({ x: x0 + k.x * w, y: k.y * SKY + 4 * u, r: 36, a: Math.min(1, (1 - u) * 3), color: TONES[k.color][3], glow: 0.9 * (1 - u) }); }
  }
  return out;
}
