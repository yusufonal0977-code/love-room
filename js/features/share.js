// Paylaşım kartları: evde yaptıklarınızı hazır şablonlarla görsele çevirip Instagram/TikTok/WhatsApp'ta paylaşın.
// Hikâye (1080×1920) ya da kare (1080×1080); sekiz şablon (POV, Şimdi çalıyor, Polaroid, Y2K, Retro oyun...);
// oda kartında pikapta çalan şarkı; partneri olmayan için "Sevgili başvuru formu". Altta getloveroom.com ve #GetLoveRoom.
import { h, icon, openSheet, toast, loadImg, saveImage } from '../ui.js';
import { t, lang } from '../i18n.js';
import { petSprites, drawPetAcc } from '../art.js';
import { APP_URL } from '../config.js';
import { SCENES, DECOR } from '../scenes.js';

const TEMPLATES = {
  night: { name: 'Gece', bg: ['#0d0b1a', '#2a1f4d'], ink: '#fff6d8', accent: '#fcdf4b', soft: 'rgba(255,246,216,.6)', deco: 'stars' },
  pov: { name: 'POV', style: 'pov', bg: ['#101014', '#26202e'], ink: '#ffffff', accent: '#ff3d71', soft: 'rgba(255,255,255,.65)', deco: 'none' },
  player: { name: 'Şimdi çalıyor', style: 'player', bg: ['#1d2b24', '#0b0f0d'], ink: '#f2fff6', accent: '#3ee07a', soft: 'rgba(242,255,246,.62)', deco: 'none' },
  polaroid: { name: 'Polaroid', style: 'polaroid', bg: ['#f3ece0', '#e6dccb'], ink: '#2b2118', accent: '#e0473f', soft: 'rgba(43,33,24,.6)', deco: 'paper' },
  y2k: { name: 'Y2K', style: 'y2k', bg: ['#ff9be7', '#7ad7ff'], ink: '#1b0b3a', accent: '#ffffff', soft: 'rgba(27,11,58,.7)', deco: 'sparkle' },
  gameboy: { name: 'Retro oyun', style: 'gameboy', bg: ['#9bbc0f', '#8bac0f'], ink: '#0f380f', accent: '#306230', soft: 'rgba(15,56,15,.75)', deco: 'grid' },
  pastel: { name: 'Pastel', bg: ['#ffd6e5', '#fff1c9'], ink: '#3a2418', accent: '#ff4f7b', soft: 'rgba(58,36,24,.6)', deco: 'hearts' },
  sunset: { name: 'Gün batımı', bg: ['#ff8a4c', '#5b3a8a'], ink: '#fff6e6', accent: '#ffe08a', soft: 'rgba(255,246,230,.75)', deco: 'sun' },
};
const FORMATS = { story: [1080, 1920], square: [1080, 1080] };
// #MyLoveRoom akımı: her kartta ve açıklamada akım etiketi + Eclip'in Instagram hesapları (Türkçe kullanıcıya TR hesabı).
export const TREND = '#MyLoveRoom';
export const IG = lang === 'tr' ? '@eclipdevtr' : '@eclipdev';
export const IG_ALL = '@eclipdevtr @eclipdev';
const FONT = "'Pixelify Sans', 'Tajawal', system-ui, sans-serif";

export function createShare(ctx) {
  const { game } = ctx;
  let kind = null, tpl = 'night', fmt = 'story', framesOn = true;
  // Admin odası ve meyhane çift evi değil: orada kartta "ben & partnerim" yerine odadaki adminler yazar

  const single = () => !ctx.partnerUid?.();
  /** Pikapta şu an çalan: Spotify ya da YouTube listesi. */
  const nowPlaying = () => {
    const sp = ctx.spotify?.now;
    if (sp?.title) return sp;
    const yt = DECOR.ytMusic && ctx.homeRadio?.title;
    return yt ? { title: yt, artist: 'YouTube' } : null;
  };
  const names = () => {
    if (single()) return ctx.myName();
    const meMoon = ctx.mySide() === 'moon';
    const a = `${meMoon ? ctx.partnerName() : ctx.myName()}`, b = `${meMoon ? ctx.myName() : ctx.partnerName()}`;
    return `${a}  &  ${b}`;
  };

  /** Her paylaşım türü: başlık, alt yazı, ana görsel çizimi ve hazır açıklama. */
  const KINDS = {
    room: { label: 'Evimiz', async make() {
      const src = roomShot(), music = nowPlaying();
      const tail = music ? ' · ' + t('Pikapta: {song}', { song: music.title }) : '';
      if (single()) return { title: t('Evim hazır, bir anahtar fazlası var'), sub: names(), image: src, music, stamp: t('BEKAR'),
        pov: t('POV: bekarsın ama evin çoktan hazır'), caption: t('Evim hazır, yalnızca bir kişilik yer var') + tail };
      return { title: t('Bizim küçük evimiz'), sub: names(), image: src, music, pov: t('POV: aramızda kilometreler var ama aynı odadayız'), caption: t('Kilometreler arada, aynı odadayız') + tail };
    } },
    single: { label: 'Sevgili başvurusu', onlySingle: true, async make() {
      const music = nowPlaying(), pet = ctx.care?.petNow?.();
      return { title: t('Sevgili başvuru formu'), sub: names(), music, pov: t('POV: bekarsın ama evin çoktan hazır'),
        form: [
          [true, t('Kendi evim var (piksel ama sıcak)')],
          [true, music ? t('Pikabımda çalıyor: {song}', { song: music.title }) : t('Pikap hazır, şarkıyı sen seç')],
          [!!pet?.name, pet?.name ? t('{name} ile tanışmaya hazır ol', { name: pet.name }) : t('Evcil dost: birlikte seçeriz')],
          [true, t('Uzak mesafe sorun değil')],
          [false, t('Sevgilim var')],
        ],
        caption: t('Başvurular açık. Evim hazır, bir anahtar fazlası var') + (music ? ' · ' + t('Pikapta: {song}', { song: music.title }) : '') };
    } },
    days: { label: 'Gün sayacı', couple: true, async make() {
      const s = ctx.life.since();
      if (!s) return { error: t('Önce İlişki saatinden sevgili olduğunuz günü girin.') };
      return { title: t('Birlikte'), big: String(s.total), sub: t('gündür sevgiliyiz'), sub2: names(), pov: t('POV: {n} gündür uzaktan sevgiliyiz', { n: s.total }), caption: t('Birlikte {n}. günümüz', { n: s.total }) };
    } },
    jar: { label: 'Kavanoz cevabı', couple: true, async make() {
      const j = ctx.life.jarNow();
      if (!j) return { error: t('Önce ikiniz de kavanozdaki bir soruyu cevaplayın.') };
      return { title: t('Soru kavanozu'), quote: t(j.q), answers: [[ctx.myName(), j.mine], [ctx.partnerName(), j.theirs]], caption: t('Birbirimize sorduk') };
    } },
    pet: { label: 'Evcil dostumuz', async make() {
      const p = ctx.care.petNow();
      const sp = petSprites(p.species, p.color);
      const c = document.createElement('canvas');
      c.width = 40; c.height = 26;
      const g = c.getContext('2d');
      const img = sp.right[0], x0 = Math.round(20 - img.width / 2), y0 = 24 - img.height;
      g.drawImage(img, x0, y0);
      if (p.acc !== 'none') drawPetAcc(g, p.acc, x0 + sp.head[0][0], y0 + sp.head[0][1], sp.neck[0]);
      return { title: t('Evcil dostumuz'), image: c, pixel: true, transparent: true, sub: p.name, sub2: names(), caption: t('Ailemizin minik üyesi: {name}', { name: p.name }) };
    } },
    badges: { label: 'Rozetlerimiz', async make() {
      const list = ctx.care.unlockedBadges();
      if (!list.length) return { error: t('Henüz rozetiniz yok. Birlikte vakit geçirdikçe açılır.') };
      return { title: t('Rozetlerimiz'), badges: list.slice(0, 9), sub2: names(), caption: t('{n} rozet topladık', { n: list.length }) };
    } },
    photo: { label: 'Son fotoğrafımız', async make() {
      const it = await ctx.photos.latest();
      if (!it) return { error: t('Albüm boş. Önce kabinde bir şerit çekin.') };
      return { title: it.title || t('Bir anımız'), image: await loadImg(it.img), sub2: names(), caption: t('Uzaktan ama birlikte') };
    } },
    drawing: { label: 'Çizimimiz', async make() {
      const d = ctx.draw.snapshot();
      if (!d) return { error: t('Şövale boş. Önce birlikte bir şey çizin.') };
      return { title: t('Birlikte çizdik'), image: await loadImg(d), framed: true, sub2: names(), caption: t('İki kişilik bir resim') };
    } },
  };

  /** Pikapta çalan şarkı her kart türüne eklenir (yalnızca "Evimiz" değil). */
  async function makeData(k) {
    const d = await KINDS[k].make();
    if (d.error || 'music' in d) return d;
    d.music = nowPlaying();
    if (d.music) d.caption += ' · ' + t('Pikapta: {song}', { song: d.music.title });
    return d;
  }

  /** Oda görüntüsü: piksel oyun ekranı büyütülür; istenirse duvardaki fotoğraflar (ve her zaman tabelalar) üstüne gerçek çözünürlükte konur. */
  function roomShot() {
    const S = 6, src = game.canvas, c = document.createElement('canvas');
    c.width = src.width * S; c.height = src.height * S;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false; g.drawImage(src, 0, 0, c.width, c.height);
    g.imageSmoothingEnabled = true;
    for (const p of game.pictureList?.() || []) {
      const photo = p.key.startsWith('frame:') || p.key.startsWith('meyphoto');
      if ((photo && !framesOn) || !p.el.complete || !p.el.naturalWidth) continue;
      const [x, y, w, hh] = p.rect.map((v) => v * S), iw = p.el.naturalWidth, ih = p.el.naturalHeight;
      const s = Math.max(w / iw, hh / ih), sw = w / s, sh = hh / s; // çerçeveyi doldur (kenarlar kırpılır)
      g.drawImage(p.el, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, hh);
    }
    return c;
  }

  // ---------- Çizim ----------
  function wrap(g, text, x, y, maxW, lh, maxLines = 6) {
    const words = String(text).split(/\s+/);
    let line = '', lines = [];
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (g.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test;
    }
    if (line) lines.push(line);
    lines = lines.slice(0, maxLines);
    lines.forEach((l, i) => g.fillText(l, x, y + i * lh));
    return lines.length * lh;
  }
  function lines(g, text, maxW, maxLines = 6) {
    const words = String(text).split(/\s+/);
    let line = '', out = [];
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (g.measureText(test).width > maxW && line) { out.push(line); line = w; } else line = test;
    }
    if (line) out.push(line);
    return out.slice(0, maxLines);
  }
  function rrect(g, x, y, w, hh, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, hh, r); else g.rect(x, y, w, hh); }
  function sparkle(g, x, y, r) { // Y2K dört köşeli yıldız
    g.beginPath(); g.moveTo(x, y - r); g.quadraticCurveTo(x, y, x + r, y); g.quadraticCurveTo(x, y, x, y + r); g.quadraticCurveTo(x, y, x - r, y); g.quadraticCurveTo(x, y, x, y - r); g.fill();
  }
  function deco(g, T, W, H) {
    if (T.deco === 'none') return;
    g.save();
    if (T.deco === 'grid') { g.fillStyle = T.accent; g.globalAlpha = 0.18; for (let y = 0; y < H; y += 24) for (let x = (y / 24) % 2 ? 12 : 0; x < W; x += 24) g.fillRect(x, y, 6, 6); g.restore(); return; }
    if (T.deco === 'paper') { g.fillStyle = '#000'; for (let i = 0; i < 900; i++) { g.globalAlpha = 0.025 + (i % 3) * 0.01; g.fillRect((i * 137) % W, (i * 251) % H, 3, 3); } g.restore(); return; }
    for (let i = 0; i < 70; i++) {
      const x = (i * 197) % W, y = (i * 331) % H, s = 3 + (i % 4) * 2;
      g.globalAlpha = 0.18 + (i % 5) * 0.06;
      g.fillStyle = T.accent;
      if (T.deco === 'stars') { g.fillRect(x, y, s, s); }
      else if (T.deco === 'hearts') { g.fillRect(x, y, s, s); g.fillRect(x + s + 2, y, s, s); g.fillRect(x - 1, y + s, s * 2 + 4, s); g.fillRect(x + s / 2, y + s * 2, s + 2, s); }
      else if (T.deco === 'sparkle') { if (i % 2) { g.globalAlpha = 0.55 + (i % 3) * 0.15; sparkle(g, x, y, 10 + (i % 4) * 7); } }
      else { g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.fill(); }
    }
    g.restore();
  }
  async function svgImg(name, color) {
    const svg = icon(name).replace('currentColor', color).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" ');
    return loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
  }
  /** Pikap rozeti: plak + "Pikapta çalıyor" + şarkı. "Şimdi çalıyor" şablonunda müzik çalar görünümü. */
  function drawMusic(g, T, m, W, y, story, player) {
    const x = 90, w = W - 180;
    if (player) {
      g.textAlign = 'left'; g.fillStyle = T.ink; g.font = `700 ${story ? 50 : 40}px ${FONT}`;
      g.fillText(lines(g, m ? m.title : t('İkimizin şarkısı'), w, 1)[0], x, y + 40);
      g.fillStyle = T.soft; g.font = `600 ${story ? 34 : 28}px ${FONT}`;
      g.fillText(m?.artist || t('Pikapta çalıyor'), x, y + (story ? 88 : 76));
      const by = y + (story ? 128 : 108);
      g.fillStyle = 'rgba(255,255,255,.18)'; rrect(g, x, by, w, 10, 5); g.fill();
      g.fillStyle = T.accent; rrect(g, x, by, w * 0.42, 10, 5); g.fill();
      g.beginPath(); g.arc(x + w * 0.42, by + 5, 14, 0, Math.PI * 2); g.fill();
      g.fillStyle = T.soft; g.font = `600 26px ${FONT}`;
      g.fillText('1:24', x, by + 48); g.textAlign = 'right'; g.fillText('3:21', x + w, by + 48);
      const cy = by + (story ? 120 : 100), cx = W / 2;
      g.fillStyle = T.ink;
      for (const d of [-1, 1]) { // önceki / sonraki
        const ax = cx + d * 170;
        g.beginPath(); g.moveTo(ax - d * 22, cy - 22); g.lineTo(ax + d * 12, cy); g.lineTo(ax - d * 22, cy + 22); g.fill();
        g.fillRect(ax + d * 14 - 4, cy - 22, 8, 44);
      }
      g.beginPath(); g.arc(cx, cy, 52, 0, Math.PI * 2); g.fill();
      g.fillStyle = T.bg[1]; g.fillRect(cx - 18, cy - 22, 12, 44); g.fillRect(cx + 6, cy - 22, 12, 44);
      g.textAlign = 'center';
      return;
    }
    if (!m) return;
    const hh = story ? 104 : 88;
    g.save(); g.fillStyle = 'rgba(0,0,0,.28)'; rrect(g, x, y, w, hh, hh / 2); g.fill(); g.restore();
    const vx = x + hh / 2, vy = y + hh / 2, r = hh / 2 - 12; // plak
    g.fillStyle = '#141014'; g.beginPath(); g.arc(vx, vy, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 2; g.beginPath(); g.arc(vx, vy, r * 0.7, 0, Math.PI * 2); g.stroke();
    g.fillStyle = T.accent; g.beginPath(); g.arc(vx, vy, r * 0.32, 0, Math.PI * 2); g.fill();
    g.textAlign = 'left'; const tx = x + hh + 8, tw = w - hh - 36;
    g.fillStyle = T.accent; g.font = `600 ${story ? 28 : 24}px ${FONT}`; g.fillText(t('Pikapta çalıyor'), tx, y + hh * 0.42);
    g.fillStyle = '#fff6e6'; g.font = `700 ${story ? 38 : 32}px ${FONT}`;
    g.fillText(lines(g, m.title + (m.artist && m.artist !== 'YouTube' ? ' · ' + m.artist : ''), tw, 1)[0], tx, y + hh * 0.8);
    g.textAlign = 'center';
  }

  async function render(data) {
    const T = TEMPLATES[tpl], [W, H] = FORMATS[fmt], st = T.style || '';
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, W * 0.3, H);
    grd.addColorStop(0, T.bg[0]); grd.addColorStop(1, T.bg[1]);
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    deco(g, T, W, H);
    await document.fonts?.ready;
    const story = fmt === 'story';
    if (st === 'gameboy') { g.fillStyle = T.ink; g.fillRect(24, 24, W - 48, 12); g.fillRect(24, H - 36, W - 48, 12); g.fillRect(24, 24, 12, H - 48); g.fillRect(W - 36, 24, 12, H - 48); }
    g.textAlign = 'center'; g.fillStyle = T.soft;
    g.font = `600 ${story ? 40 : 34}px ${FONT}`;
    g.fillText(st === 'gameboy' ? 'GET LOVE ROOM · 1P & 2P' : 'Get Love Room', W / 2, story ? 130 : 80);
    let y = story ? 260 : 165;
    const title = st === 'pov' ? (data.pov || 'POV: ' + data.title) : data.title;
    g.font = `700 ${st === 'pov' ? (story ? 66 : 54) : (story ? 84 : 66)}px ${FONT}`;
    const tl = lines(g, title, W - 200, st === 'pov' ? 3 : 2), lh = st === 'pov' ? (story ? 92 : 74) : (story ? 96 : 76);
    tl.forEach((l, i) => {
      const ly = y + i * lh;
      if (st === 'pov') { const w = g.measureText(l).width + 44; g.fillStyle = '#ffffff'; rrect(g, (W - w) / 2, ly - lh * 0.72, w, lh * 0.94, 14); g.fill(); g.fillStyle = '#111111'; }
      else if (st === 'y2k') { g.lineJoin = 'round'; g.lineWidth = 14; g.strokeStyle = '#ffffff'; g.strokeText(l, W / 2, ly); g.fillStyle = T.ink; }
      else g.fillStyle = T.ink;
      g.fillText(l, W / 2, ly);
    });
    y += tl.length * lh;
    const musicH = st === 'player' ? (story ? 330 : 270) : (data.music ? (story ? 134 : 112) : 0);
    const box = { x: 90, y: y + 10, w: W - 180, h: (story ? H - 330 : H - 150) - (y + 10) - (data.sub || data.sub2 ? 130 : 20) - musicH };

    if (data.image) {
      const img = data.image, iw = img.width || img.naturalWidth, ih = img.height || img.naturalHeight;
      const pol = st === 'polaroid' && !data.transparent;
      const s = Math.min((box.w - (pol ? 70 : 0)) / iw, (box.h - (pol ? 150 : 0)) / ih);
      const dw = iw * s, dh = ih * s, dx = (W - dw) / 2, dy = box.y + (box.h - dh) / 2 - (pol ? 40 : 0);
      g.save();
      if (pol) { g.translate(W / 2, dy + dh / 2); g.rotate(-0.035); g.translate(-W / 2, -(dy + dh / 2)); }
      g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 40;
      if (pol) { g.fillStyle = '#fffdf8'; g.fillRect(dx - 30, dy - 30, dw + 60, dh + 150); }
      else if (data.framed) { g.fillStyle = '#fffaf0'; g.fillRect(dx - 24, dy - 24, dw + 48, dh + 48); }
      g.imageSmoothingEnabled = !data.pixel;
      g.fillStyle = st === 'gameboy' ? T.ink : '#000';
      if (st === 'gameboy' && !data.transparent) g.fillRect(dx - 18, dy - 18, dw + 36, dh + 36);
      else if (!data.framed && !data.transparent && !pol) g.fillRect(dx - 8, dy - 8, dw + 16, dh + 16);
      g.shadowBlur = 0;
      g.drawImage(img, dx, dy, dw, dh);
      if (pol) {
        g.fillStyle = T.soft; g.font = `600 ${story ? 44 : 36}px ${FONT}`;
        g.fillText(data.sub2 || data.sub || '', W / 2, dy + dh + 90);
        g.fillStyle = 'rgba(255,230,160,.75)'; // bant
        g.save(); g.translate(dx + 30, dy - 26); g.rotate(-0.5); g.fillRect(-70, -18, 140, 40); g.restore();
        g.save(); g.translate(dx + dw - 30, dy - 26); g.rotate(0.5); g.fillRect(-70, -18, 140, 40); g.restore();
      }
      g.restore();
      if (data.stamp) { // BEKAR damgası
        g.save(); g.translate(dx + dw - 90, dy + 60); g.rotate(0.22);
        g.font = `700 ${story ? 64 : 52}px ${FONT}`; const sw = g.measureText(data.stamp).width + 50;
        rrect(g, -sw / 2, -50, sw, 84, 12); g.fillStyle = 'rgba(255,255,255,.85)'; g.fill();
        g.strokeStyle = '#ff3d71'; g.lineWidth = 8; g.stroke();
        g.fillStyle = '#ff3d71'; g.fillText(data.stamp, 0, 14); g.restore();
      }
    } else if (data.form) {
      const fx = 120, fw = W - 240, rh = story ? 124 : 92, bs = story ? 56 : 46;
      let fy = box.y + Math.max(40, (box.h - data.form.length * rh) / 2);
      const dark = ['pov', 'player'].includes(st) || T.ink === '#fff6d8' || T.ink === '#fff6e6';
      g.save(); g.fillStyle = dark ? 'rgba(255,255,255,.08)' : 'rgba(255,255,255,.55)';
      rrect(g, fx - 40, fy - 40, fw + 80, data.form.length * rh + 40, 28); g.fill(); g.restore();
      g.textAlign = 'left';
      for (const [on, text] of data.form) {
        g.strokeStyle = T.ink; g.lineWidth = 6; g.strokeRect(fx, fy, bs, bs);
        if (on) { g.strokeStyle = '#ff3d71'; g.lineWidth = 10; g.lineCap = 'round'; g.beginPath(); g.moveTo(fx + 8, fy + bs * 0.5); g.lineTo(fx + bs * 0.4, fy + bs - 8); g.lineTo(fx + bs + 10, fy - 12); g.stroke(); }
        g.fillStyle = T.ink; g.font = `600 ${story ? 40 : 32}px ${FONT}`;
        lines(g, text, fw - bs - 30, 2).forEach((l, i) => g.fillText(l, fx + bs + 28, fy + bs * 0.72 + i * (story ? 44 : 36)));
        fy += rh;
      }
      g.textAlign = 'center';
    } else if (data.big) {
      g.fillStyle = st === 'pov' || st === 'y2k' ? T.ink : T.accent;
      g.font = `700 ${story ? 300 : 240}px ${FONT}`;
      if (st === 'y2k') { g.lineWidth = 18; g.strokeStyle = '#fff'; g.strokeText(data.big, W / 2, box.y + box.h / 2 + (story ? 100 : 80)); }
      g.fillText(data.big, W / 2, box.y + box.h / 2 + (story ? 100 : 80));
    } else if (data.quote) {
      g.font = `600 ${story ? 58 : 46}px ${FONT}`; g.fillStyle = st === 'y2k' || st === 'gameboy' ? T.ink : T.accent;
      let qy = box.y + 60;
      qy += wrap(g, '“' + data.quote + '”', W / 2, qy, W - 200, story ? 70 : 56, 5) + 40;
      for (const [who, ans] of data.answers) {
        g.font = `700 ${story ? 44 : 36}px ${FONT}`; g.fillStyle = T.ink;
        g.fillText(who, W / 2, qy); qy += story ? 60 : 48;
        g.font = `${story ? 44 : 34}px system-ui, sans-serif`; g.fillStyle = T.soft;
        qy += wrap(g, ans, W / 2, qy, W - 220, story ? 56 : 44, story ? 4 : 2) + (story ? 40 : 24);
      }
    } else if (data.badges) {
      const cols = 3, size = Math.min(220, box.w / cols - 30);
      const rows = Math.ceil(data.badges.length / cols);
      let by = box.y + (box.h - rows * (size + 80)) / 2;
      for (let i = 0; i < data.badges.length; i++) {
        const b = data.badges[i], col = i % cols, row = (i / cols) | 0;
        const n = Math.min(cols, data.badges.length - row * cols);
        const cx = W / 2 + (col - (n - 1) / 2) * (size + 50), cy = by + row * (size + 80) + size / 2;
        g.fillStyle = b.col; g.beginPath(); g.arc(cx, cy, size / 2, 0, Math.PI * 2); g.fill();
        const ic = await svgImg(b.icon, '#1a1608');
        g.drawImage(ic, cx - size * 0.28, cy - size * 0.28, size * 0.56, size * 0.56);
        g.fillStyle = T.ink; g.font = `600 ${story ? 34 : 28}px ${FONT}`;
        g.fillText(t(b.name), cx, cy + size / 2 + 44);
      }
    }
    if (musicH) drawMusic(g, T, data.music, W, box.y + box.h + 24, story, st === 'player');
    g.fillStyle = T.ink;
    let sy = box.y + box.h + musicH + 70;
    const polSub = st === 'polaroid' && data.image && !data.transparent; // polaroidin altına yazıldı
    if (data.sub && !(polSub && !data.sub2)) { g.font = `700 ${story ? 64 : 50}px ${FONT}`; g.fillText(data.sub, W / 2, sy); sy += story ? 80 : 62; }
    if (data.sub2 && !polSub) { g.font = `600 ${story ? 46 : 38}px ${FONT}`; g.fillStyle = T.soft; g.fillText(data.sub2, W / 2, sy); }
    g.fillStyle = st === 'y2k' ? T.ink : T.accent; g.font = `700 ${story ? 46 : 36}px ${FONT}`;
    g.fillText(st === 'gameboy' ? t('PRESS START: {url}', { url: 'getloveroom.com' }) : t('Kendi evinizi kurun: {url}', { url: 'getloveroom.com' }), W / 2, H - (story ? 150 : 70)); // K20: karttan gelen davet
    g.fillStyle = T.soft; g.font = `600 ${story ? 36 : 28}px ${FONT}`;
    g.fillText(`${TREND} · ${IG}`, W / 2, H - (story ? 95 : 30));
    return c;
  }

  // ---------- Pencere ----------
  // Solda önizleme, sağda üç adım (ne / şablon / boyut), tek büyük Paylaş düğmesi ve "bizi etiketle" kutusu.
  // Seçim değişince pencere yeniden açılmaz, yalnızca önizleme yenilenir.
  async function open(preset) {
    if (preset) kind = preset;
    const kinds = Object.fromEntries(Object.entries(KINDS).filter(([, v]) => (single() ? !v.couple : !v.onlySingle)));
    if (!kinds[kind]) kind = single() ? 'single' : 'room';
    const body = openSheet({ title: 'Paylaş', iconName: 'share', wide: true });
    let url = '', caption = '', token = 0;

    const prev = h('img', { class: 'sharepreview', alt: '' });
    const status = h('p', { class: 'small center' }, t('Hazırlanıyor…'));
    const capText = h('p', { class: 'small sharecap' });
    const chips = (items, cur, set, label) => h('div', { class: 'tabs' }, ...Object.entries(items).map(([k, v]) => h('button', {
      class: k === cur ? 'sel' : '',
      onclick: (e) => { set(k); e.currentTarget.parentNode.querySelectorAll('button').forEach((b) => b.classList.toggle('sel', b === e.currentTarget)); update(); },
    }, ...label(k, v))));
    const step = (n, title, ...kids) => h('div', { class: 'sharestep' }, h('div', { class: 'lab' }, h('b', {}, String(n)), t(title)), ...kids);
    const framesBtn = h('button', { class: framesOn ? 'sel' : '', onclick: () => { framesOn = !framesOn; framesBtn.classList.toggle('sel', framesOn); update(); } }, t('Tablolardaki fotoğraflar'));
    const framesRow = h('div', { class: 'tabs' }, framesBtn);

    const shareBtn = h('button', { class: 'primary big', html: `${icon('share')} ${t('Paylaş')}`, onclick: async () => {
      if (!url) return;
      // Instagram paylaşımda açıklamayı almaz: önce panoya kopyala, gönderide/hikâyede yapıştırılsın (etiketler dahil)
      navigator.clipboard?.writeText(caption).then(() => toast(t("Açıklama kopyalandı: Instagram'da yapıştır, {ig} etiketi hazır", { ig: IG }), 4000)).catch(() => {});
      if (window.LoveRoomApp?.shareImage) { window.LoveRoomApp.shareImage(url, caption, `getloveroom-${kind}.png`); ctx.live.stat('shares'); return; }
      try {
        const blob = await (await fetch(url)).blob();
        const file = new File([blob], `getloveroom-${kind}.png`, { type: 'image/png' });
        if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text: caption }); ctx.live.stat('shares'); return; }
      } catch (e) { if (e?.name === 'AbortError') return; }
      saveImage(url, `getloveroom-${kind}.png`);
      toast(t('Görsel indirildi, açıklama kopyalandı'));
    } });
    const saveBtn = h('button', { html: `${icon('download')} ${t('Kaydet')}`, onclick: () => url && saveImage(url, `getloveroom-${kind}.png`) });

    body.append(h('div', { class: 'sharewrap' },
      h('div', { class: 'shareprev' }, status, prev,
        h('div', { class: 'sharecta' },
          h('b', {}, t('Bizi etiketle, seni de paylaşalım')),
          h('span', {}, t('Paylaşırken {ig} hesabını etiketle ve {tag} yaz. Beğendiğimiz evleri kendi hesabımızda paylaşıyoruz.', { ig: IG, tag: TREND })),
          h('small', {}, t('Açıklama Paylaş\'a basınca kopyalanır; Instagram\'da yapıştırman yeterli.')))),
      h('div', { class: 'sharectl' },
        step(1, 'Ne paylaşalım?', chips(kinds, kind, (k) => (kind = k), (k, v) => [t(v.label)])),
        step(2, 'Şablon', chips(TEMPLATES, tpl, (k) => (tpl = k), (k, v) => [h('span', { class: 'sw', style: `background:linear-gradient(135deg,${v.bg[0]},${v.bg[1]})` }), t(v.name)])),
        step(3, 'Boyut', chips({ story: 'Hikâye 9:16', square: 'Kare 1:1' }, fmt, (k) => (fmt = k), (k, v) => [t(v)]), framesRow),
        h('div', { class: 'shareact' }, shareBtn, saveBtn),
        h('details', { class: 'sharedet' }, h('summary', {}, t('Hazır açıklama')), capText,
          h('button', { class: 'link', onclick: async () => { await navigator.clipboard?.writeText(caption); toast(t('Açıklama kopyalandı')); } }, t('Kopyala'))),
        ctx.shareApp ? h('button', { class: 'link small', onclick: () => ctx.shareApp() }, t('Kart yerine yalnızca uygulamayı öner')) : null,
      )));

    async function update() {
      const my = ++token;
      framesRow.hidden = kind !== 'room';
      status.textContent = t('Hazırlanıyor…'); status.hidden = false; prev.style.opacity = '.4';
      shareBtn.disabled = saveBtn.disabled = true;
      const data = await makeData(kind);
      if (my !== token) return;
      if (data.error) { status.textContent = data.error; prev.removeAttribute('src'); prev.style.opacity = ''; url = ''; return; }
      const canvas = await render(data);
      if (my !== token) return;
      url = canvas.toDataURL('image/png');
      caption = `${data.caption} ${TREND} #GetLoveRoom ${IG_ALL} ${t('Siz de kendi evinizi kurun:')} ${APP_URL.startsWith('http://localhost') ? 'https://getloveroom.com' : APP_URL}`;
      prev.src = url; prev.style.opacity = ''; status.hidden = true;
      capText.textContent = caption;
      shareBtn.disabled = saveBtn.disabled = false;
    }
    update();
  }

  /** Kartı pencere açmadan üretir (önizleme ve testler için). */
  async function card(k, tp, f) { kind = k; tpl = tp; fmt = f; const d = await makeData(k); return d.error ? null : render(d); }

  return { open, card };
}
