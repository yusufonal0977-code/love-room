// Oyun masaları (piksel sanat): şömine odasındaki satranç masası ve hobi köşesindeki yapboz masası.
// Masaların üstü canlıdır: satranç tahtasında süren oyunun taşları, yapboz tepsisinde yerleşen parçalar görünür.
// Oturma düzeni (scenes.js): satrançta biri masanın arkasında yüzü bize dönük, öteki önünde sırtı bize dönük oturur;
// yapbozda ikisi de alçak masanın arkasındaki puflarda yan yana.
import { R } from './art.js';
import { P, OUT, ramp, dith, floorShadow } from './pix.js';

const WOOD = '#a8683c', WOOD_D = '#7a4426';
const START = [...('rnbqkbnrpppppppp' + '.'.repeat(32) + 'PPPPPPPPRNBQKBNR')].map((c) => (c === '.' ? '' : c));

// ===================== Satranç (hobi köşesi) =====================
// Küçük bistro masası: tabla x 85..106, y 98..109; kakma tahta x 88..103, y 99..106 (kare 2×1). Ayak ortada, taban y 115..117.
// Çizimler x 96 etrafında; scenes.js sağ köşeye kaydırır.
const BX = 88, BY = 99;
/** st: { board (64 kare, chess-rules biçimi), myTurn } ya da boş (başlangıç dizilişi). */
export function chessTable(g, st) {
  floorShadow(g, 89, 118, 14, 2, '#8a4f2c');
  const w = ramp(WOOD), d = ramp(WOOD_D);
  // Taban ve ayak
  R(g, 90, 115, 12, 3, OUT); R(g, 91, 116, 10, 1, d.l);
  R(g, 94, 109, 4, 7, OUT); R(g, 95, 109, 2, 6, d.m); P(g, 95, 110, d.l);
  // Tabla: üst yüzey ve ön kalınlık
  R(g, 85, 98, 22, 12, OUT);
  R(g, 86, 99, 20, 8, w.m); R(g, 86, 99, 20, 1, w.h); R(g, 86, 99, 1, 8, w.l);
  R(g, 86, 107, 20, 2, w.d); dith(g, 86, 108, 20, 1, w.d2);
  // Kakma tahta
  R(g, BX - 1, BY, 18, 8, '#3a2418');
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) R(g, BX + f * 2, BY + r, 2, 1, (r + f) % 2 ? '#9a6438' : '#f0d6a8');
  // Taşlar: her kare için küçük bir dikme (tepesi bir piksel yukarı taşar); dizilişi uzaktan seçilir
  const b = st?.board || START;
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const p = b[r * 8 + f];
    if (!p) continue;
    const white = p === p.toUpperCase(), x = BX + f * 2 + (white ? 0 : 1);
    R(g, x, BY + r - 1, 1, 1, white ? '#fffaf0' : '#5a4434');
    R(g, x, BY + r, 1, 1, white ? '#d8c09a' : '#1a120d');
  }
  // Sıra sendeyse tablanın köşesinde küçük altın ışık yanar
  if (st?.myTurn) { P(g, 105, 100, '#fcdf4b'); P(g, 105, 101, '#fff6c8'); }
}
/** Kuzey sandalyesi: oturan yüzü bize dönük; arkalık başının arkasından görünür. */
export function chessChairN(g) {
  const d = ramp(WOOD_D);
  R(g, 90, 78, 12, 20, OUT); R(g, 89, 79, 14, 2, OUT);
  R(g, 90, 79, 12, 2, d.l); R(g, 90, 79, 12, 1, d.h); // üst kayıt
  R(g, 91, 81, 10, 16, d.m); R(g, 91, 81, 1, 16, d.l); R(g, 100, 81, 1, 16, d.d);
  R(g, 93, 84, 6, 1, d.d2); R(g, 93, 88, 6, 1, d.d2); R(g, 93, 92, 6, 1, d.d2); // arkalık çıtaları
}
/** Güney sandalyesi: oturanın sırtı bize dönük; arkalık belini örter. */
export function chessChairS(g) {
  floorShadow(g, 90, 139, 12, 2, '#8a4f2c');
  const d = ramp(WOOD_D);
  for (const lx of [90, 99]) { R(g, lx, 134, 3, 5, OUT); R(g, lx + 1, 134, 1, 4, d.d); }
  R(g, 90, 124, 12, 11, OUT);
  R(g, 91, 125, 10, 9, d.m); R(g, 91, 125, 10, 1, d.h); R(g, 91, 125, 1, 9, d.l); R(g, 100, 126, 1, 8, d.d2);
  R(g, 93, 128, 6, 1, d.d2); R(g, 93, 131, 6, 1, d.d2); // arkalık çıtaları
}

// ===================== Yapboz (hobi köşesi) =====================
// Alçak masa x 16..61, y 86..100; yeşil keçe, ortada tepsi (16×8, yerleşen parçalar), sağda kutu kapağı.
const TX = 28, TY = 89;
/** st: { canvas (16×8: yerleşen parçalar), thumb (kapak resmi), left (kalan parça) } ya da boş. */
export function puzzleTable(g, st) {
  floorShadow(g, 18, 102, 42, 2, '#e0b07a');
  const w = ramp(WOOD_D);
  for (const lx of [18, 56]) { R(g, lx, 98, 4, 5, OUT); R(g, lx + 1, 98, 2, 4, w.d); }
  R(g, 16, 86, 46, 15, OUT);
  R(g, 17, 87, 44, 11, w.m); R(g, 17, 87, 44, 1, w.h); R(g, 17, 87, 1, 11, w.l);
  R(g, 17, 98, 44, 2, w.d); dith(g, 17, 99, 44, 1, w.d2);
  // Keçe
  const f = ramp('#2f6b4f');
  R(g, 19, 88, 40, 9, f.m); dith(g, 19, 89, 40, 8, f.d, 1); R(g, 19, 88, 40, 1, f.l);
  // Tepsi: yerleşen parçalar resmin kendisiyle görünür
  R(g, TX - 1, TY - 1, 18, 10, OUT); R(g, TX, TY, 16, 8, '#d9c7a0'); dith(g, TX, TY, 16, 8, '#c9b48a');
  if (st?.canvas) g.drawImage(st.canvas, TX, TY);
  // Kutu kapağı (resmin küçüğü)
  R(g, 46, 89, 11, 8, OUT); R(g, 47, 90, 9, 6, '#fff3dc');
  if (st?.thumb) g.drawImage(st.thumb, 47, 90, 9, 6);
  else { R(g, 48, 91, 7, 3, '#8fc7ff'); R(g, 48, 93, 7, 1, '#4fbf6a'); P(g, 53, 91, '#fcdf4b'); }
  // Dağınık parçalar (kalan parça azaldıkça azalır)
  const left = st ? Math.min(6, st.left ?? 6) : 6;
  const specks = [[20, 90, '#ff7a59'], [23, 93, '#ffc93c'], [20, 94, '#8fc7ff'], [24, 89, '#ff5d8f'], [22, 95, '#fff3dc'], [25, 92, '#4fbf6a']];
  specks.slice(0, left).forEach(([x, y, c]) => { R(g, x, y, 2, 1, c); P(g, x, y + 1, OUT); });
}
/** İki puf: oturanların arkasında kalır, boşken masanın arkasından görünür. */
export function puzzleSeats(g) {
  for (const [x, c] of [[24, '#ff7a59'], [42, '#8fc7ff']]) {
    const k = ramp(c);
    R(g, x, 78, 12, 12, OUT); R(g, x + 1, 79, 10, 10, k.m); R(g, x + 1, 79, 10, 1, k.h); R(g, x + 1, 79, 1, 9, k.l);
    R(g, x + 1, 86, 10, 2, k.d); P(g, x + 6, 83, k.d2); P(g, x + 5, 82, k.d);
  }
}

// ===================== Oyun masası minderleri (hobi, halının üstü) =====================
/** XOX ve Hafıza için alçak oyun masasının arkasında iki yer minderi; oturanların arkasında kalır. */
export function gameCushions(g) {
  for (const [x, c] of [[81, '#9b6bff'], [97, '#3fb7a4']]) {
    const k = ramp(c);
    R(g, x, 88, 14, 9, OUT); R(g, x + 1, 89, 12, 7, k.m); R(g, x + 1, 89, 12, 1, k.h); R(g, x + 1, 89, 1, 6, k.l);
    R(g, x + 1, 94, 12, 2, k.d); P(g, x + 7, 92, k.d2);
  }
}
