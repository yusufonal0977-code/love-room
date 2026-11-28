// Dekor dolabı eşyaları, piksel sanat sürümü. Odalarla aynı dil: koyu dış hat, sol üstten ışık, 3-4 ton, noktalama.
// Her çizim (x, y) ayak noktasına (alt orta) göredir; ölçüler eski eşyalarla aynı kalır.
import { R, shade } from './art.js';
import { P, OUT, ramp, dith, block, grain } from './pix.js';

const SH = 'rgba(20,10,6,0.22)';
/** Zemine düşen yumuşak olmayan gölge (her zemin renginde çalışsın diye yarı saydam tek ton). */
function shadow(g, x, y, w) { R(g, x - (w >> 1) + 1, y - 1, w - 2, 2, SH); R(g, x - (w >> 1), y - 1, w, 1, SH); }

/** Yuvarlak gövde: halfs her satırın yarı genişliği. Dış hat, sol üst ışık, sağ ve alt gölge. */
function blob(g, cx, top, halfs, c, { line = true, lit = true } = {}) {
  const k = ramp(c), n = halfs.length;
  if (line) halfs.forEach((hw, j) => { R(g, cx - hw - 1, top + j, hw * 2 + 3, 1, OUT); R(g, cx - hw, top + j - 1, hw * 2 + 1, 3, OUT); });
  halfs.forEach((hw, j) => {
    const y = top + j, x0 = cx - hw, w = hw * 2 + 1;
    R(g, x0, y, w, 1, k.m);
    if (!lit) return;
    if (j >= n - 2) R(g, x0, y, w, 1, k.d);
    else if (j === 0) R(g, x0, y, w, 1, k.l);
    else { P(g, x0, y, k.l); if (w > 4) R(g, x0 + w - 2, y, 2, 1, k.d); }
  });
  if (lit && n > 3) { P(g, cx - (halfs[1] >> 1), top + 1, k.h); }
  return k;
}

/** Küçük piksel kalp (7x6), dış hatlı. */
const HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];
function heart(g, x, y, c) {
  const k = ramp(c);
  HEART.forEach((row, j) => [...row].forEach((ch, i) => ch === '#' && R(g, x + i - 1, y + j - 1, 3, 3, OUT)));
  HEART.forEach((row, j) => [...row].forEach((ch, i) => ch === '#' && P(g, x + i, y + j, j >= 3 || i >= 5 ? k.d : k.m)));
  P(g, x + 1, y + 1, k.h); P(g, x + 2, y + 1, k.l); P(g, x + 1, y + 2, k.l);
}

function pot(g, x, y, w, h, c) {
  const k = ramp(c);
  R(g, x - (w >> 1) - 1, y - h - 1, w + 2, 3, OUT); R(g, x - (w >> 1), y - h, w, 1, k.l); // ağız
  R(g, x - (w >> 1), y - h + 1, w, h, OUT); R(g, x - (w >> 1) + 1, y - h + 2, w - 2, h - 3, k.m);
  R(g, x - (w >> 1) + 1, y - h + 2, 1, h - 3, k.l); R(g, x + (w >> 1) - 3, y - h + 2, 2, h - 3, k.d);
  dith(g, x - (w >> 1) + 2, y - 3, w - 4, 1, k.d);
}

// ---------- Bitkiler ----------
export function bigPlant(g, x, y) {
  shadow(g, x, y, 16);
  const leafy = (lx, ly, len, dir, c) => {
    const k = ramp(c);
    for (let i = 0; i < len; i++) {
      const t = i / len, wdt = Math.max(1, Math.round(Math.sin(t * Math.PI) * 3));
      const cx = lx + Math.round(dir * i * 0.8), cy = ly - Math.round(i * (Math.abs(dir) >= 1 ? 0.75 : 1));
      R(g, cx - wdt - 1, cy, wdt * 2 + 3, 1, OUT); R(g, cx - wdt, cy, wdt * 2 + 1, 1, i < len * 0.5 ? k.d : k.m);
      if (wdt > 1) P(g, cx - wdt + 1, cy, k.l);
    }
  };
  leafy(x - 2, y - 10, 12, -1, '#2e8a4e'); leafy(x + 2, y - 10, 12, 1, '#2e8a4e');
  leafy(x - 1, y - 11, 19, -0.4, '#3fae5a'); leafy(x + 1, y - 11, 20, 0.35, '#3fae5a');
  leafy(x, y - 11, 15, 0, '#4fbf6a'); leafy(x - 1, y - 11, 8, -1, '#5fcf7a'); leafy(x + 1, y - 11, 8, 1, '#5fcf7a');
  pot(g, x, y, 12, 10, '#e0794a');
}

export function smallPlant(g, x, y) {
  shadow(g, x, y, 10);
  for (const [dx, len, dir, c] of [[-1, 8, -1, '#2e8a4e'], [1, 8, 1, '#3fae5a'], [0, 11, 0, '#4fbf6a']]) {
    const k = ramp(c);
    for (let i = 0; i < len; i++) {
      const wdt = Math.max(1, Math.round(Math.sin((i / len) * Math.PI) * 2.4));
      const cx = x + dx + Math.round(dir * i * 0.8), cy = y - 7 - Math.round(i * (dir ? 0.7 : 1));
      R(g, cx - wdt - 1, cy, wdt * 2 + 3, 1, OUT); R(g, cx - wdt, cy, wdt * 2 + 1, 1, i < len / 2 ? k.d : k.m);
    }
  }
  pot(g, x, y, 9, 7, '#e0794a');
}

export function cactus(g, x, y) {
  shadow(g, x, y, 10);
  const k = ramp('#3fae5a');
  // dış hat: gövde + iki kol
  R(g, x - 3, y - 20, 6, 14, OUT); R(g, x - 6, y - 13, 5, 4, OUT); R(g, x - 6, y - 17, 4, 6, OUT); R(g, x + 1, y - 15, 5, 4, OUT); R(g, x + 2, y - 18, 4, 6, OUT);
  const fill = (fx, fy, w, h) => { R(g, fx, fy, w, h, k.m); R(g, fx, fy, 1, h, k.l); if (w > 2) R(g, fx + w - 1, fy, 1, h, k.d); };
  fill(x - 5, y - 16, 2, 5); fill(x - 5, y - 12, 3, 2); fill(x + 3, y - 17, 2, 4); fill(x + 2, y - 14, 3, 2);
  fill(x - 2, y - 19, 4, 13); P(g, x - 2, y - 19, k.h);
  for (const [dx, dy] of [[-1, -16], [1, -13], [-1, -10], [-4, -14], [3, -15]]) P(g, x + dx, y + dy, k.h); // dikenler
  R(g, x - 2, y - 23, 4, 4, OUT); R(g, x - 1, y - 22, 2, 2, '#ff5d8f'); P(g, x - 1, y - 22, '#ffb3c8'); // çiçek
  pot(g, x, y, 10, 7, '#e0794a');
}

export function flowerPot(g, x, y) {
  shadow(g, x, y, 12);
  const cols = ['#ff5d8f', '#ffc93c', '#fff3dc', '#ff7a59', '#c78bff'];
  for (let i = 0; i < 5; i++) {
    const fx = x - 6 + i * 3, fy = y - 15 - (i % 2) * 3;
    R(g, fx, fy + 3, 3, y - 8 - fy - 3, OUT); P(g, fx + 1, fy + 3, '#2e8a4e'); R(g, fx + 1, fy + 3, 1, y - 8 - fy - 3, '#3fae5a');
  }
  for (let i = 0; i < 5; i++) {
    const fx = x - 6 + i * 3, fy = y - 15 - (i % 2) * 3, k = ramp(cols[i]);
    R(g, fx - 1, fy - 1, 5, 5, OUT); R(g, fx, fy, 3, 3, k.m); P(g, fx, fy, k.h); P(g, fx + 2, fy + 2, k.d); P(g, fx + 1, fy + 1, '#ffd27a');
  }
  R(g, x - 4, y - 10, 3, 2, OUT); R(g, x - 3, y - 10, 2, 1, '#4fbf6a'); R(g, x + 2, y - 11, 3, 2, OUT); R(g, x + 2, y - 11, 2, 1, '#4fbf6a'); // yaprak
  pot(g, x, y, 12, 8, '#5b8def');
}

// ---------- Oturma ve ışık ----------
export function beanbag(g, x, y) {
  shadow(g, x, y, 22);
  const k = blob(g, x, y - 13, [4, 6, 7, 8, 9, 9, 10, 10, 10, 10, 10, 9, 8], '#ff5d8f');
  R(g, x - 6, y - 10, 9, 1, k.d); P(g, x - 7, y - 9, k.d); P(g, x + 3, y - 9, k.d); // oturma çukuru
  dith(g, x - 5, y - 12, 6, 2, k.l, 1); R(g, x - 3, y - 12, 3, 1, k.h);
  R(g, x - 1, y - 6, 1, 4, k.d2); // dikiş
}

export function floorLamp(g, x, y, info) {
  const on = (info?.night ?? 0) > 0.1;
  shadow(g, x, y, 12);
  R(g, x - 6, y - 4, 12, 4, OUT); R(g, x - 5, y - 3, 10, 2, '#4a4340'); R(g, x - 4, y - 3, 8, 1, '#7d746c');
  R(g, x - 2, y - 32, 4, 29, OUT); R(g, x - 1, y - 32, 1, 29, '#7d746c'); R(g, x, y - 32, 1, 29, '#3a3330');
  const k = ramp(on ? '#ffe08a' : '#e8cf98');
  for (let j = 0; j < 10; j++) {
    const half = 4 + Math.round(j * 0.25);
    R(g, x - half - 1, y - 41 + j, half * 2 + 2, 1, OUT);
    R(g, x - half, y - 41 + j, half * 2, 1, j < 2 ? k.l : k.m);
    P(g, x + half - 1, y - 41 + j, k.d); if (j % 2) P(g, x + half - 2, y - 41 + j, k.d);
  }
  R(g, x - 6, y - 41, 12, 1, OUT); R(g, x - 6, y - 31, 12, 1, OUT);
  for (let lx = x - 3; lx < x + 4; lx += 3) R(g, lx, y - 38, 1, 5, k.d);
  if (on) { P(g, x - 3, y - 40, k.h); P(g, x - 2, y - 40, k.h); dith(g, x - 4, y - 32, 8, 1, '#fff6c8'); }
}

export function candles(g, x, y, info) {
  const f = (info?.t ?? 0) * 8;
  shadow(g, x, y, 14);
  [[-4, 6], [0, 9], [4, 5]].forEach(([dx, hh], i) => {
    const cx = x + dx;
    R(g, cx - 2, y - hh - 1, 5, hh + 1, OUT); R(g, cx - 1, y - hh, 3, hh, '#fff3dc'); R(g, cx + 1, y - hh, 1, hh, '#e8d2b0'); P(g, cx - 1, y - hh, '#ffffff');
    P(g, cx - 1, y - hh + 2, '#f1dfbf'); // damla
    const up = Math.sin(f + i) > 0 ? 1 : 0;
    R(g, cx, y - hh - 2, 1, 1, OUT); R(g, cx - 1, y - hh - 5 - up, 3, 3 + up, OUT);
    R(g, cx, y - hh - 4 - up, 1, 2 + up, '#ffb347'); P(g, cx, y - hh - 4 - up, '#fff1a8');
  });
}

// ---------- Zemin ve oyuncak ----------
export function rug(g, x, y) {
  const ell = (rx, ry) => Array.from({ length: ry * 2 }, (_, j) => Math.round(rx * Math.sqrt(Math.max(0, 1 - ((j - ry + 0.5) / ry) ** 2))));
  const outer = ell(19, 7);
  outer.forEach((hw, j) => R(g, x - hw - 1, y - 14 + j, hw * 2 + 2, 1, OUT));
  R(g, x - outer[0], y - 15, outer[0] * 2, 1, OUT); R(g, x - outer[0], y, outer[0] * 2, 1, OUT);
  const pur = ramp('#c78bff');
  outer.forEach((hw, j) => { R(g, x - hw, y - 14 + j, hw * 2, 1, j > 10 ? pur.d : pur.m); });
  ell(19, 7).forEach((hw, j) => { if (j % 2 === 0 && hw > 2) { P(g, x - hw + 1, y - 14 + j, pur.l); P(g, x + hw - 2, y - 14 + j, pur.l); } });
  const yel = ramp('#ffd27a'), inner = ell(13, 5);
  inner.forEach((hw, j) => R(g, x - hw, y - 12 + j, hw * 2, 1, j > 7 ? yel.d : yel.m));
  dith(g, x - 10, y - 12, 20, 1, pur.m);
  const org = ramp('#ff7a59'), core = ell(7, 3);
  core.forEach((hw, j) => R(g, x - hw, y - 10 + j, hw * 2, 1, j > 4 ? org.d : org.m));
  R(g, x - 3, y - 10, 4, 1, org.l);
  for (let i = -16; i <= 16; i += 4) P(g, x + i, y - 7, pur.h); // kenar deseni
}

export function teddy(g, x, y) {
  const b = '#c8874f';
  shadow(g, x, y, 12);
  blob(g, x, y - 8, [3, 4, 5, 5, 5, 5, 5, 4], b);
  blob(g, x - 4, y - 16, [1, 2, 1], b); blob(g, x + 4, y - 16, [1, 2, 1], b);
  P(g, x - 4, y - 15, '#f1c09a'); P(g, x + 4, y - 15, '#f1c09a');
  blob(g, x, y - 14, [3, 4, 4, 4, 4, 4, 3], b);
  R(g, x - 1, y - 10, 3, 2, '#f1c09a'); P(g, x, y - 10, OUT); // burun
  P(g, x - 2, y - 12, OUT); P(g, x + 2, y - 12, OUT);
  R(g, x - 3, y - 7, 7, 2, OUT); R(g, x - 2, y - 7, 2, 1, '#ff5d8f'); R(g, x + 1, y - 7, 2, 1, '#ff5d8f'); P(g, x, y - 7, '#d9406e'); // fiyonk
  R(g, x - 3, y - 3, 2, 2, '#f1c09a'); R(g, x + 2, y - 3, 2, 2, '#f1c09a'); // pati
}

export function guitar(g, x, y) {
  shadow(g, x, y, 10);
  R(g, x - 2, y - 28, 4, 15, OUT); R(g, x - 1, y - 26, 2, 13, '#7a4426'); P(g, x - 1, y - 26, '#a8683c');
  R(g, x - 3, y - 30, 6, 4, OUT); R(g, x - 2, y - 29, 4, 2, '#3a2418'); P(g, x - 2, y - 29, '#6b4a3a');
  const k = blob(g, x, y - 15, [2, 3, 3, 3, 2], '#e0873a');
  blob(g, x, y - 10, [3, 4, 4, 4, 4, 4, 3, 2], '#e0873a');
  R(g, x - 3, y - 11, 1, 1, k.l);
  R(g, x - 1, y - 9, 2, 3, '#3a2418'); P(g, x - 1, y - 9, '#2a160c'); // ses deliği
  R(g, x - 2, y - 4, 5, 1, '#3a2418');
  R(g, x, y - 26, 1, 16, 'rgba(255,240,200,0.5)'); // teller
}

export function aquarium(g, x, y, info) {
  shadow(g, x, y, 26);
  const wk = block(g, x - 12, y - 8, 24, 8, '#7a4426'); grain(g, x - 11, y - 7, 22, 6, wk.d, 11, 2);
  inset(g, x - 9, y - 6, 8, 4, '#7a4426'); inset(g, x + 1, y - 6, 8, 4, '#7a4426');
  R(g, x - 13, y - 25, 26, 18, OUT);
  const wa = ramp('#5fc4f0');
  R(g, x - 12, y - 24, 24, 16, wa.m); R(g, x - 12, y - 24, 24, 3, wa.l); dith(g, x - 12, y - 21, 24, 1, wa.l);
  R(g, x - 12, y - 14, 24, 4, wa.d); dith(g, x - 12, y - 15, 24, 1, wa.d, 1);
  R(g, x - 12, y - 10, 24, 2, '#e8d29a'); dith(g, x - 12, y - 10, 24, 1, '#c8ac70');
  R(g, x - 12, y - 25, 24, 1, '#c8f0ff'); R(g, x - 13, y - 26, 26, 1, OUT);
  for (const [px, ph] of [[-9, 6], [-7, 4], [8, 7], [6, 4]]) { R(g, x + px, y - 10 - ph, 1, ph, '#2e8a4e'); if (ph > 4) P(g, x + px + 1, y - 10 - ph + 2, '#4fbf6a'); }
  const t = info?.t ?? 0;
  const fish = (fx, fy, c, dir) => { const k = ramp(c); R(g, fx - 1, fy - 1, 6, 4, OUT); R(g, fx, fy, 4, 2, k.m); P(g, fx, fy, k.l); R(g, dir > 0 ? fx - 2 : fx + 4, fy - 1, 2, 4, k.d); P(g, dir > 0 ? fx + 3 : fx, fy, OUT); };
  fish(x - 7 + Math.round(Math.sin(t) * 6), y - 20, '#ff7a59', Math.cos(t) > 0 ? 1 : -1);
  fish(x + 1 + Math.round(Math.cos(t * 0.8) * 5), y - 15, '#ffc93c', -Math.sin(t * 0.8) > 0 ? 1 : -1);
  const bub = Math.floor(t * 3) % 8; P(g, x + 4, y - 12 - bub, '#e8faff'); P(g, x + 5, y - 16 - ((bub + 4) % 8), '#e8faff');
  R(g, x - 11, y - 23, 1, 10, '#e8faff'); R(g, x - 10, y - 23, 1, 3, '#e8faff'); // cam parlaması
}

function inset(g, x, y, w, h, c) { const k = ramp(c); R(g, x, y, w, h, k.d); R(g, x, y, w, 1, k.d2); R(g, x, y + h - 1, w, 1, k.l); P(g, x + (w >> 1), y + 1, '#ffc93c'); }

export function books(g, x, y) {
  shadow(g, x, y, 14);
  const book = (bx, by, w, h, c) => { const k = block(g, bx, by, w, h, c, { cut: 0 }); R(g, bx + w - 3, by + 1, 2, h - 2, '#fff3dc'); P(g, bx + w - 3, by + 1, '#e8d2b0'); R(g, bx + 2, by + 1, 1, h - 2, k.d); };
  book(x - 6, y - 5, 13, 5, '#5b8def');
  book(x - 5, y - 9, 11, 5, '#ff7a59');
  book(x - 7, y - 13, 12, 5, '#ffc93c');
}

export function balloons(g, x, y, info) {
  const b = Math.round(Math.sin((info?.t ?? 0) * 2));
  const list = [[-6, '#ff5d8f', 0], [3, '#ff7a59', 3], [-2, '#ffc93c', 6]];
  for (const [dx, , i] of list) { const by = y - 31 + i + b; for (let sy = by + 6; sy < y - 2; sy++) P(g, x + dx + 3 + Math.round(Math.sin(sy * 0.4) * 0.6) - (dx > 0 ? 1 : 0), sy, '#d8c39b'); }
  for (const [dx, c, i] of list) heart(g, x + dx, y - 31 + i + b, c);
  R(g, x - 3, y - 3, 6, 3, OUT); R(g, x - 2, y - 2, 4, 1, '#7d746c'); // ağırlık
}

// ---------- Duvar ----------
export function poster(g, x, y) {
  R(g, x - 9, y - 24, 18, 24, OUT);
  R(g, x - 8, y - 23, 16, 22, '#fff3dc');
  R(g, x - 7, y - 22, 14, 13, '#ff9e7a'); R(g, x - 7, y - 22, 14, 4, '#ffb999'); dith(g, x - 7, y - 18, 14, 1, '#ffb999');
  R(g, x - 3, y - 18, 6, 6, OUT); R(g, x - 2, y - 17, 4, 4, '#fff1a8'); R(g, x - 3, y - 17, 6, 4, OUT); R(g, x - 2, y - 17, 4, 4, '#fff1a8'); P(g, x - 2, y - 17, '#ffffff');
  R(g, x - 7, y - 11, 14, 3, '#5b3a8a'); P(g, x - 4, y - 12, '#5b3a8a'); R(g, x - 3, y - 13, 3, 2, '#5b3a8a'); R(g, x + 3, y - 12, 3, 1, '#5b3a8a');
  R(g, x - 7, y - 9, 14, 1, '#3e2766');
  R(g, x - 6, y - 7, 5, 1, '#3a2418'); R(g, x - 6, y - 5, 9, 1, '#8a7a60'); R(g, x - 6, y - 3, 7, 1, '#8a7a60');
  P(g, x - 8, y - 23, '#ffffff'); R(g, x + 7, y - 22, 1, 21, '#e8d2b0');
}

export function fairyLights(g, x, y, info) {
  const t = info?.t ?? 0, pts = [];
  for (let i = 0; i < 8; i++) pts.push([x - 20 + i * 5, y - 6 + Math.round(Math.sin((i / 7) * Math.PI) * 3)]);
  for (let i = 0; i < 7; i++) { const [ax, ay] = pts[i], [bx, by] = pts[i + 1]; for (let s = 0; s <= 5; s++) P(g, ax + s, Math.round(ay + ((by - ay) * s) / 5) - 1, '#3a3330'); }
  pts.forEach(([lx, ly], i) => {
    const on = Math.sin(t * 3 + i) > -0.3, c = on ? ['#ffd27a', '#ff7aa3', '#8fd0ff'][i % 3] : '#8a7a60', k = ramp(c);
    R(g, lx - 1, ly - 1, 4, 4, OUT); R(g, lx, ly, 2, 2, k.m); P(g, lx, ly, on ? '#ffffff' : k.l); P(g, lx + 1, ly + 1, k.d);
  });
}

export function discoBall(g, x, y, info) {
  R(g, x, y - 19, 1, 7, '#3a3330');
  const k = Math.floor((info?.t ?? 0) * 4) % 2;
  const halfs = [2, 3, 4, 4, 4, 4, 4, 3, 2];
  halfs.forEach((hw, j) => { R(g, x - hw - 1, y - 13 + j, hw * 2 + 3, 1, OUT); R(g, x - hw, y - 14 + j, hw * 2 + 1, 3, OUT); });
  halfs.forEach((hw, j) => {
    for (let i = -hw; i <= hw; i++) {
      const cell = ((Math.floor((i + 4) / 2) + Math.floor(j / 2) + k) & 1);
      const lit = i + j < 4;
      P(g, x + i, y - 13 + j, cell ? (lit ? '#ffffff' : '#c8d0e0') : (i > 1 || j > 6 ? '#6f7a94' : '#9aa6c0'));
    }
  });
  P(g, x - 2, y - 11, '#ffffff'); P(g, x - 3, y - 11 + k, '#fff1a8');
  if (k) { P(g, x + 5, y - 14, '#ffffff'); P(g, x + 6, y - 14, '#fff1a8'); P(g, x + 5, y - 15, '#fff1a8'); }
}

export function painting(g, x, y) {
  const k = block(g, x - 8, y - 14, 16, 14, '#a8683c', { cut: 0 });
  R(g, x - 6, y - 12, 12, 10, OUT);
  R(g, x - 5, y - 11, 10, 5, '#bfe8ff'); R(g, x - 5, y - 11, 10, 1, '#9fd4f8');
  R(g, x - 5, y - 6, 10, 3, '#4fbf6a'); R(g, x - 5, y - 7, 4, 1, '#4fbf6a'); R(g, x - 4, y - 8, 2, 1, '#4fbf6a'); dith(g, x - 5, y - 4, 10, 1, '#2e8a4e');
  R(g, x + 1, y - 10, 3, 2, '#fff1a8'); P(g, x + 2, y - 11, '#fff1a8'); P(g, x + 2, y - 8, '#fff1a8');
  P(g, x - 2, y - 9, '#ffffff'); P(g, x - 1, y - 9, '#ffffff');
  R(g, x - 7, y - 13, 1, 12, k.h);
}
