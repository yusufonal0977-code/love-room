// Dekor: ortak çizim parçaları, dekor dolabındaki yerleştirilebilir eşyalar ve oda boyası hazır temaları.
// Eşya konumu "ayak" noktasıdır (alt orta). Duvar eşyaları duvara asılır ve yürümeyi engellemez.
import { R } from './art.js';
import { bigPlant, smallPlant, cactus, flowerPot, beanbag, floorLamp, rug, teddy, guitar, aquarium, books, candles, balloons, poster, fairyLights, discoBall, painting } from './decor-pix.js';

export const C = {
  wood: '#a8683c', woodL: '#c98a55', woodD: '#7a4426', dark: '#3a2418',
  leaf: '#4fbf6a', leaf2: '#2e8a4e', pot: '#e0794a', pot2: '#b8552f',
  cream: '#fff3dc', cream2: '#f1dfbf', metal: '#3a3330', gold: '#ffc93c',
};

export function plant(g, x, y, big) { if (big) bigPlant(g, x, y); else smallPlant(g, x, y); }

/** Dekor dolabı. block: ayak noktasına göre çarpışma kutusu; seat: oturulabilir; light: gece ışığı. Çizimler decor-pix.js'te. */
export const CATALOG = {
  plant: { name: 'Büyük saksı', w: 20, h: 34, block: [-8, -6, 16, 6], draw: (g, x, y) => bigPlant(g, x, y) },
  cactus: { name: 'Kaktüs', w: 12, h: 20, block: [-5, -4, 10, 4], draw: cactus },
  flowers: { name: 'Çiçekli saksı', w: 14, h: 20, block: [-6, -4, 12, 4], draw: flowerPot },
  beanbag: { name: 'Puf', w: 20, h: 14, block: [-9, -6, 18, 6], seat: { dx: 0, dy: -2 }, draw: beanbag },
  floorlamp: { name: 'Ayaklı lamba', w: 12, h: 40, block: [-5, -3, 10, 3], draw: floorLamp, light: (x, y) => ({ x, y: y - 34, r: 56, a: 0.9, color: '255,190,110' }) },
  rug: { name: 'Yuvarlak halı', w: 40, h: 16, flat: true, draw: rug },
  teddy: { name: 'Oyuncak ayı', w: 12, h: 14, block: [-5, -3, 10, 3], draw: teddy },
  guitar: { name: 'Gitar', w: 10, h: 26, block: [-4, -3, 8, 3], draw: guitar },
  aquarium: { name: 'Akvaryum', w: 26, h: 26, block: [-12, -4, 24, 4], draw: aquarium, light: (x, y) => ({ x, y: y - 16, r: 24, a: 0.6, color: '120,200,255' }) },
  books: { name: 'Kitap yığını', w: 12, h: 12, block: [-5, -3, 10, 3], draw: books },
  candles: { name: 'Mumlar', w: 12, h: 10, flat: false, draw: candles, light: (x, y) => ({ x, y: y - 8, r: 30, a: 0.85, color: '255,170,80' }) },
  balloons: { name: 'Kalp balonlar', w: 16, h: 34, draw: balloons },
  poster: { name: 'Poster', w: 18, h: 24, wall: true, draw: poster },
  fairy: { name: 'Işık zinciri', w: 40, h: 8, wall: true, draw: fairyLights, light: (x, y) => ({ x, y: y - 4, r: 34, a: 0.6, color: '255,200,140' }) },
  disco: { name: 'Disko topu', w: 12, h: 18, wall: true, draw: discoBall, light: (x, y, info) => ({ x, y: y - 8, r: 60, a: 0.5, color: ['255,120,200', '120,200,255', '255,220,120'][Math.floor((info?.t ?? 0) * 2) % 3] }) },
  painting: { name: 'Küçük tablo', w: 16, h: 14, wall: true, draw: painting },
};

/** Oda boyası için hazır temalar (duvar, desen rengi, zemin). */
export const THEMES = [
  { name: 'Mercan', wall: '#ff9a76', accent: '#ffb999', floor: '#c98a55' },
  { name: 'Pembe şeker', wall: '#ff9ec4', accent: '#ffc4dc', floor: '#d9a07a' },
  { name: 'Gece mavisi', wall: '#2f3f8f', accent: '#4a5db0', floor: '#7a5238' },
  { name: 'Orman', wall: '#2e7d5b', accent: '#3f9a72', floor: '#8a5a36' },
  { name: 'Lavanta', wall: '#b39ddb', accent: '#cbb8ec', floor: '#c49a72' },
  { name: 'Gün batımı', wall: '#ff8a4c', accent: '#ffb07a', floor: '#a8683c' },
  { name: 'Nane', wall: '#8fe0c8', accent: '#b4ecdb', floor: '#e0b07a' },
  { name: 'Limon', wall: '#ffe066', accent: '#fff0a6', floor: '#c98a55' },
  { name: 'Turkuaz', wall: '#1f7a7a', accent: '#2f9a95', floor: '#8a4f2c' },
  { name: 'Krem', wall: '#f6e7cf', accent: '#fff6e6', floor: '#b07a4e' },
];
export const MOTIFS = [['diamond', 'Baklava'], ['dots', 'Puantiye'], ['stripes', 'Çizgili'], ['plain', 'Düz'], ['hearts', 'Kalpli']];
