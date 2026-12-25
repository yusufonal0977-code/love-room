// Yenilikler rehberi: güncellemeden sonra eve ilk girişte, görmediği yenilikleri "Önce / Şimdi" diye kart kart anlatır.
// Her kart kendi odasından canlı çizilmiş bir resim taşır; "Hemen dene" özelliği yerinde açar.
// Görülenler profile.news = { id: true } içinde durur (cihaz değişse de tekrar çıkmaz). Menüdeki "Yenilikler" hepsini yeniden açar.
//
// YENİ SÜRÜMDE: kullanıcının fark etmesi gereken bir şey geldiyse NEWS'in BAŞINA bir kayıt ekle (küçük düzeltmeler için ekleme),
// çevirilerini tools/i18n/extraN.tsv'ye yaz. Yalnızca herkeste çalışan özellikler; Play'de onay bekleyen sürüme bağlı olanlar konmaz.
import { h } from '../ui.js';
import { t, locale } from '../i18n.js';
import { orientKnown } from '../orient.js';
import { DECOR, DEFAULT_STATE, SCENES, layout } from '../scenes.js';
import { R, OUT, PANTS, SHIRT, bodyOf, characterSprites } from '../art.js';
import { PARQUETS } from '../salon-pix.js';
import { XMAS_PROPS } from '../xmas.js';
import { track } from './metrics.js';
import { PLAY_MARKET } from './app.js';
import { appVersion, updateId } from './appver.js';

// ---------- Planlı etkinlikler ----------
// Her etkinlik iki kart üretir: başlamadan 2 hafta önce "geliyor" (tarihleriyle), başlayınca "başladı". Kimlikte yıl olduğundan her yıl yeniden çıkar.
// Yeni etkinlik: EVENTS'e from/to [ay, gün] (ikisi de dahil) ile kayıt ekle; tarihler etkinliğin kendi kodundakiyle aynı olmalı (yılbaşı: xmas.js).
const DAY = 864e5, SOON = 14;
const EVENTS = [
  { id: 'yilbasi', from: [12, 25], to: [1, 7],
    soon: { title: 'Yılbaşı süsleri geliyor', now: 'Odalara süsler ve hediye kutuları gelecek, balkon karla kaplanacak. 31 Aralık gecesi balkonda birlikte geri sayım ve havai fişek var. Kutudan çıkan şapka ve Noel Baba kostümü hep sende kalır.', pic: (g, s, l) => { room(g, 'salon', s, [0, 0], null, XMAS_PROPS.salon); couple(g, l); } },
    live: { title: 'Eviniz yılbaşına hazır', now: 'Balkon karla kaplandı. 31 Aralık gecesi balkonda buluşun: birlikte geri sayıp havai fişekleri izleyin. Hediye kutusundaki şapka ve Noel Baba kostümü yalnızca bu günlerde alınır, hep sende kalır.',
      late: 'Balkon karla kaplandı, Noel Baba gökyüzünden geçiyor. Hediye kutusundaki yılbaşı şapkası ve Noel Baba kostümü yalnızca bu günlerde alınır, hep sende kalır.', cta: 'Hediyeye git', pic: (g, s, l) => { room(g, 'salon', s, [0, 0]); couple(g, l); }, run: (c) => c.game.goto('salon', 44, 88) } },
];
const fmtDay = (d) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(d);
/** O gün gösterilecek etkinlik kartları. */
export function eventCards(today = new Date()) {
  const d0 = new Date(today.getFullYear(), today.getMonth(), today.getDate()), out = [];
  for (const e of EVENTS) for (const y of [d0.getFullYear() - 1, d0.getFullYear()]) {
    const start = new Date(y, e.from[0] - 1, e.from[1]), wraps = e.to[0] < e.from[0];
    const end = new Date(y + (wraps ? 1 : 0), e.to[0] - 1, e.to[1]);
    const left = Math.round((start - d0) / DAY), dates = `${fmtDay(start)} - ${fmtDay(end)}`;
    if (left > 0 && left <= SOON) out.push({ ...e.soon, id: `${e.id}${y}s`, head: left === 1 ? t('Yarın başlıyor') : t('{n} gün sonra', { n: left }), dates });
    else if (d0 >= start && d0 <= end) out.push({ ...e.live, ...(e.live.late && d0.getFullYear() > y && { now: e.live.late }), id: `${e.id}${y}`, dates }); // late: gece yarısı geçtikten sonraki metin
  }
  return out;
}

const PW = 168, PH = 92, MAX = 5; // resim boyu (oyun pikseli) ve bir açılışta gösterilen en çok kart

/** Odayı ortak dekoruyla çizer; patch ile boya değiştirilebilir (parke denemesi). Yalnızca resim için, ışıksız. */
function room(g, id, time, [cx, cy], patch, extra = []) {
  const sc = SCENES[id], info = { st: DEFAULT_STATE, hour: id === 'salon' ? 20 : 14, partnerHour: null, t: time, night: 0 };
  g.save(); g.translate(-cx, -cy);
  if (patch) sc.draw(g, { ...sc.colors, ...DECOR.paint[id], ...patch }); else g.drawImage(sc.bg, 0, 0);
  sc.dyn?.(g, info);
  const lay = layout(sc);
  lay.items.forEach((it) => (it.c.wall || it.c.flat) && it.c.draw(g, it.x, it.y, info));
  const ents = [...lay.props, ...(DECOR.xmas ? [] : extra.map((p) => ({ ...p, sortY: p.y, dx: 0, dy: 0 })))].map((p) => ({ y: p.sortY, d: () => { g.save(); g.translate(p.dx, p.dy); p.draw(g, info); g.restore(); } }));
  lay.items.forEach((it) => !(it.c.wall || it.c.flat) && ents.push({ y: it.y, d: () => it.c.draw(g, it.x, it.y, info) }));
  ents.sort((a, b) => a.y - b.y).forEach((e) => e.d());
  g.restore();
}
/** Halının üstünde yan yana duran şapkalı çift (yılbaşı kartı). */
function couple(g, looks) {
  looks.forEach((l, i) => { const im = characterSprites({ ...l, hat: 'santa', outfit: i ? l.outfit : 'santa' }).down, x = 72 + i * 26 - 6, y = 90 - im.height; R(g, x + (im.width >> 1) - 5, 89, 10, 2, 'rgba(30,15,5,0.3)'); g.drawImage(im, x, y); });
}
/** Sinema salonu düzeni: solda film, sağ üstte iki kamera, altında sohbet. */
function theater(g, time, looks) {
  R(g, 0, 0, PW, PH, '#0d0b07');
  R(g, 5, 5, 110, 70, OUT); R(g, 6, 6, 108, 68, '#2a2350'); R(g, 6, 44, 108, 30, '#1c5a52'); R(g, 6, 52, 108, 22, '#174a44');
  R(g, 84, 13, 12, 12, '#fff1c8'); R(g, 82, 15, 16, 8, '#fff1c8');
  [[14, 12], [30, 20], [52, 10], [66, 24], [44, 30], [104, 34]].forEach(([x, y], i) => ((time * 2 + i) | 0) % 4 && R(g, x, y, 1, 1, '#ffffff'));
  looks.forEach((l, i) => g.drawImage(characterSprites(l).up, 40 + i * 18, 34));
  for (let i = 0; i < 5; i++) R(g, 38 + i * 10, 80, 7, 7, i === 2 ? '#fcdf4b' : '#2c2516');
  looks.forEach((l, i) => {
    const x = 120 + i * 23, sp = characterSprites(l).down;
    R(g, x, 5, 21, 24, '#5a4a20'); R(g, x + 1, 6, 19, 22, i ? '#38517a' : '#7a4a5a');
    g.save(); g.beginPath(); g.rect(x + 1, 6, 19, 22); g.clip(); g.drawImage(sp, Math.round(x + 10.5 - sp.width / 2), 9); g.restore();
  });
  R(g, 120, 33, 44, 54, '#2c2516'); R(g, 121, 34, 42, 52, '#171309');
  const n = Math.min(4, 1 + ((time * 1.1) | 0) % 6);
  [[0, 22], [1, 16], [0, 28], [1, 20]].slice(0, n).forEach(([me, w], i) => R(g, me ? 161 - w : 123, 38 + i * 9, w, 6, me ? '#fcdf4b' : '#4a4028'));
  R(g, 123, 78, 38, 6, '#2c2516');
}
/** Kombin: iki karakter aynı renklerle kabin perdesinin önünde. */
function match(g, time, looks) {
  for (let x = 0; x < PW; x += 8) { R(g, x, 0, 8, PH, '#b8322c'); R(g, x, 0, 2, PH, '#8f2420'); R(g, x + 5, 0, 1, PH, '#d8504a'); }
  R(g, 0, PH - 12, PW, 12, '#5a3a28'); R(g, 0, PH - 12, PW, 1, OUT);
  const [shirt, pants] = [[3, 1], [1, 0], [5, 2]][((time / 3) | 0) % 3], flash = (time % 3) < 0.12; // her flaşta yeni kombin
  looks.forEach((l, i) => {
    const sp = characterSprites({ ...l, outfit: 'basic', shirt, pants }).down, k = 2;
    g.drawImage(sp, Math.round(PW / 2 + (i ? 22 : -22) - sp.width * k / 2), PH - 6 - sp.height * k, sp.width * k, sp.height * k);
  });
  [[PW / 2 - 14, SHIRT[shirt]], [PW / 2 + 2, PANTS[pants]]].forEach(([x, c]) => { R(g, x, 6, 12, 12, OUT); R(g, x + 1, 7, 10, 10, '#fff0dc'); R(g, x + 2, 8, 8, 8, c); });
  if (flash) R(g, 0, 0, PW, PH, 'rgba(255,255,255,0.7)');
}

/** Salondaki TV'de oynayan film, önünde sırtı dönük çift. */
function together(g, time, looks) {
  room(g, 'salon', time, [12, 0]);
  const x = 59, y = 12, w = 50, h2 = 28, k = (time * 6) | 0;
  g.save(); g.beginPath(); g.rect(x, y, w, h2); g.clip();
  R(g, x, y, w, h2, '#7cc4f0'); R(g, x + 36, y + 4, 7, 7, '#fff1a8');
  for (let i = 0; i < 3; i++) R(g, x + ((i * 24 + (time * 3 | 0)) % 66) - 12, y + 4 + i * 3, 11, 3, '#ffffff');
  for (let i = -12; i < w; i += 12) { const q = x + i + (12 - k % 12); R(g, q, y + 19, 12, 9, '#4da35c'); R(g, q + 2, y + 17, 7, 2, '#5fb96d'); }
  const b = y + 16 - [0, 2, 3, 2, 0, 0][k % 6]; R(g, x + 18, b, 10, 6, '#fff6e8'); R(g, x + 25, b - 4, 6, 6, '#fff6e8'); R(g, x + 26, b - 9, 2, 5, '#fff6e8'); R(g, x + 29, b - 9, 2, 5, '#ffd1dc'); R(g, x + 29, b - 2, 1, 1, OUT); R(g, x + 19, b + 6, 3, 2, '#e6d8c0'); R(g, x + 25, b + 6, 3, 2, '#e6d8c0'); // koşan tavşan
  g.restore();
  R(g, x + 2, y + 2, 9, 4, '#e0473f'); R(g, x + 3, y + 3, 2, 2, time % 1 < 0.5 ? '#ffffff' : '#f0a09c'); // canlı ışığı
  looks.forEach((l, i) => { const im = characterSprites(l).up; g.drawImage(im, 71 + i * 26 - (im.width >> 1), 91 - im.height); });
}

/** Elde sallanan kedi kulaklı kumanda. */
function remotePic(g, time, boy) {
  const [rm, rd, re, rn] = boy ? ['#8fc4ff', '#4f87d6', '#d6e9ff', '#2f62b0'] : ['#ff9db5', '#d9688a', '#ffd1dc', '#c9436b'];
  const x = 124, y = 22 + Math.round(Math.sin(time * 2.5) * 2), on = ((time * 1.5) | 0) % 2;
  R(g, x + 2, y - 5, 5, 6, OUT); R(g, x + 21, y - 5, 5, 6, OUT); R(g, x + 3, y - 3, 3, 4, re); R(g, x + 22, y - 3, 3, 4, re);
  R(g, x - 1, y, 30, 62, OUT); R(g, x, y + 1, 28, 60, rm); R(g, x, y + 57, 28, 4, rd);
  R(g, x + 8, y + 5, 2, on ? 3 : 1, OUT); R(g, x + 18, y + 5, 2, on ? 3 : 1, OUT); R(g, x + 13, y + 8, 2, 1, rn);
  R(g, x + 3, y + 12, 22, 7, '#23352c'); for (let i = 0; i < 6; i++) R(g, x + 5 + i * 3, y + 14, 2, 3, i < 3 + on * 2 ? '#a8f0b8' : '#3c5a49');
  R(g, x + 10, y + 22, 8, 20, rd); R(g, x + 4, y + 28, 20, 8, rd); R(g, x + 11, y + 29, 6, 6, OUT);
  for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) R(g, x + 3 + i * 6, y + 45 + r * 6, 4, 4, r === 1 && i === on ? '#fcdf4b' : OUT);
}

/** Dikeyden yataya dönen telefon, ekranında salon. */
const mini = document.createElement('canvas'); mini.width = PW; mini.height = PH;
function phone(g, time) {
  const m = mini.getContext('2d'); m.setTransform(1, 0, 0, 1, 0, 0); m.clearRect(0, 0, PW, PH); room(m, 'salon', time, [0, 0]);
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#2a2140'; g.fillRect(0, 0, PW, PH);
  const wide = (time % 4) >= 2, [w, h] = wide ? [132, 72] : [46, 82], x = (PW - w) >> 1, y = (PH - h) >> 1;
  g.fillStyle = '#0d0b1a'; g.fillRect(x, y, w, h); g.fillStyle = '#fcdf4b'; g.fillRect(x - 1, y + 2, 1, h - 4); g.fillRect(x + w, y + 2, 1, h - 4); g.fillRect(x + 2, y - 1, w - 4, 1); g.fillRect(x + 2, y + h, w - 4, 1);
  if (wide) g.drawImage(mini, 20, 8, w - 12, h - 6, x + 6, y + 3, w - 12, h - 6); else g.drawImage(mini, 18, 8, w - 6, h - 12, x + 3, y + 6, w - 6, h - 12);
  g.restore();
}

/** En yeni en üstte. when: koşul sağlanıyorsa gösterilir. run(ctx): "Hemen dene". */
const NEWS = [
  { id: 'bildirim', when: () => typeof window.LoveRoomApp?.pushAsk === 'function', title: 'Telefonuna haber gelir', // Android 2.3.0 ve sonrası
    was: 'Uygulama kapalıyken partnerinin eve geldiğini bilemiyordun.', now: 'Partnerin eve geldiğinde, sana mektup bıraktığında ya da evde bir etkinlik başladığında telefonuna bildirim gelir. Günde en fazla bir tane, gece hiç.',
    cta: 'Bildirimleri aç', pic: (g, s) => phone(g, s), run: (c) => c.push?.open() },
  { id: 'yapboz', title: 'Yapbozu gerçekten birlikte yapın',
    was: 'Partnerinin elini yalnızca parça tutarken görüyordun.', now: 'Partnerinin eli masada hep görünür, taşıdığı parça elinde akar, yerleştirdiği parça sende de ışıkla oturur. Fotoğrafı ve parça sayısını birlikte seçersiniz.',
    cta: 'Yapboza git', pic: (g, s) => room(g, 'hobi', s, [10, 52]), run: (c) => c.puzzle?.open() },
  { id: 'ortak', when: () => !!window.LoveRoomApp?.castStart, title: 'Siteleri gerçekten birlikte izleyin', // Android 2.2.4 ve sonrası
    was: 'TV\'de açılan site ikinizde ayrı ayrı açılıyordu.', now: 'Biriniz siteyi açıp ekranı paylaşır, diğeriniz aynı görüntüyü ve sesi canlı izler. Durdurma ve sarma ikinizde de çalışır.',
    cta: 'TV\'yi aç', pic: (g, s, l) => together(g, s, l), run: (c) => c.tv.open() },
  { id: 'kumanda', title: 'TV\'nin kumandası geldi',
    was: 'Ses, sarma ve yansıtma ayrı ayrı yerlerdeydi.', now: 'Hepsi kedi kulaklı kumandada: sesi ayarla, 10 saniye sar, link aç, yansıt. Sinemada ve alttaki yansıtma düğmesinde.',
    cta: 'Kumandayı aç', run: (c) => { c.game.goto('salon', 96, 92); c.tv.remote(true); },
    pic: (g, s, l) => { room(g, 'salon', s, [12, 0]); remotePic(g, s, bodyOf(l[0]) === 'm'); } },
  { id: 'egim', when: () => orientKnown.ok, title: 'Ekran telefonuna uyuyor', // yalnızca uygulamada ve eğim okunabiliyorsa
    was: 'Uygulama hep yatay açılıyordu.', now: 'Telefonu nasıl tutuyorsan öyle açılır. Hep dikey ya da hep yatay istersen menüdeki "Ekran yönü"nden seç.',
    pic: (g, s) => phone(g, s) },
  { id: 'parke', title: 'Parkeyi değiştirebilirsin',
    was: 'Zeminde tek bir tahta deseni vardı.', now: 'Dört parke deseni var: klasik, geniş tahta, balıksırtı ve hasır. Oda oda seçilir.',
    cta: 'Parkeyi seç', run: (c) => c.decor.open('paint', 'salon'),
    pic: (g, s) => { const [id, name] = PARQUETS[((s / 1.6) | 0) % PARQUETS.length]; room(g, 'salon', s, [12, 50], { parquet: id }); return t(name); } },
  { id: 'sinema', title: 'TV\'de sinema salonu',
    was: 'Film izlerken birbirinizi ve sohbeti aynı anda göremiyordunuz.', now: 'Film solda büyük, sağda ikinizin kamerası ve sohbet. TV\'yi açınca "Sinema salonu"na dokun.',
    cta: 'TV\'yi aç', pic: (g, s, l) => theater(g, s, l), run: (c) => c.tv.open() },
  { id: 'kombin', title: 'Kabinde kombin yapın',
    was: 'Fotoğraf kabininde herkes istediği gibi giyiniyordu.', now: 'Kabin ikinize aynı renk kombinini seçer, siz de gerçekte öyle giyinip birlikte çekilirsiniz.',
    cta: 'Kabine git', pic: (g, s, l) => match(g, s, l), run: (c) => c.photos.openBooth() },
  { id: 'mutfak', title: 'Gerçekten birlikte pişirin',
    was: 'Yemek yalnızca oyunda yapılıyordu.', now: 'Uygulama basit bir tarif seçer, ikiniz kendi mutfağınızda aynı anda pişirirsiniz. Süreyi birlikte görürsünüz.',
    cta: 'Mutfağı aç', pic: (g, s) => room(g, 'mutfak', s, [24, 0]), run: (c) => c.kitchen.open() },
  { id: 'masa', title: 'Oyunlar artık masada',
    was: 'Oyunlar açılır pencerede oynanıyordu.', now: 'Satranç ve kendi fotoğrafınızdan yapboz hobi köşesinde, masanın üstünde oynanıyor.',
    cta: 'Hobi köşesine git', pic: (g, s) => room(g, 'hobi', s, [10, 52]), run: (c) => c.game.goto('hobi', 124, 124) },
];

/** Eski Android sürümündekilere "Google Play'den güncelle" kartı (ne zaman çıkacağı appver.js'de). Yeni sürümde metni o sürümün getirdiğine göre değiştir. */
export function updateCards(today = new Date()) {
  const id = updateId(appVersion(), today);
  return id ? [{ id, head: t('Güncelleme var'), title: 'Uygulamanın yeni sürümü çıktı',
    was: 'Telefonundaki Love Room uygulaması eski sürümde.', now: 'Google Play\'den güncellersen partnerin eve geldiğinde ya da sana mektup bıraktığında telefonuna bildirim gelir. Güncelleme bir dakika sürer, evin ve eşyaların olduğu gibi kalır.',
    cta: 'Google Play\'de güncelle', pic: (g, s) => phone(g, s), run: () => { track('app_update'); location.href = PLAY_MARKET; } }] : [];
}

export function createNews(ctx, { profile, save }) {
  const active = () => [...updateCards(), ...eventCards(), ...NEWS.filter((n) => !n.when || n.when())];
  const mark = (ids) => {
    const add = ids.filter((id) => !profile.news?.[id]);
    if (!add.length) return;
    profile.news = { ...profile.news, ...Object.fromEntries(add.map((id) => [id, true])) };
    save(profile.news);
  };

  function show(list, onDone) {
    if (document.querySelector('.tour')) return onDone?.();
    let i = 0, raf = 0, last = 0;
    const looks = [{ ...ctx.myLook(), hat: null }, { ...(ctx.partnerProfile()?.look || { hair: 'long', hairColor: 2 }), hat: null }]; // şapka resimlerin yerleşimini kaydırmasın
    const cv = h('canvas', { width: PW, height: PH }), g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    const tag = h('span', { class: 'newstag' });
    const title = h('b'), was = h('span'), nowT = h('span'), dots = h('div', { class: 'tourdots' });
    const head = h('small', { class: 'newshead' }), wasTag = h('i'), nowTag = h('i');
    const wasRow = h('div', { class: 'newsrow' }, wasTag, was), nowRow = h('div', { class: 'newsrow' }, nowTag, nowT);
    const tryBtn = h('button', { onclick: () => { const n = list[i]; mark([n.id]); track('news_try'); close(); n.run(ctx); } });
    const next = h('button', { class: 'primary', onclick: () => go(i + 1) });
    const wrap = h('div', { class: 'tour news' }, h('div', { class: 'newsdim' }),
      h('div', { class: 'tourcard center newscard', role: 'dialog', 'aria-label': t('Yenilikler') },
        h('div', { class: 'newspic' }, cv, tag),
        h('div', { class: 'newsbody' },
          head, title,
          wasRow, nowRow,
          dots, h('div', { class: 'row' }, h('button', { class: 'link', onclick: () => { mark(list.map((n) => n.id)); finish(); } }, t('Kapat')), tryBtn, next))));
    document.body.append(wrap);
    track('news_open');

    function draw(ms) {
      raf = requestAnimationFrame(draw);
      if (ms - last < 110) return;
      last = ms;
      g.clearRect(0, 0, PW, PH);
      const label = list[i].pic(g, ms / 1000, looks);
      tag.hidden = !label; if (label && tag.textContent !== label) tag.textContent = label;
    }
    function render() {
      const n = list[i];
      mark([n.id]);
      title.textContent = t(n.title); nowT.textContent = t(n.now);
      // Yenilik: Önce / Şimdi. Planlı etkinlik: Tarih / Ne var
      head.textContent = n.head || t('Evinizde yeni');
      wasTag.textContent = t(n.dates ? 'Tarih' : 'Önce'); nowTag.textContent = t(n.dates ? 'Ne var?' : 'Şimdi');
      was.textContent = n.dates || t(n.was); wasRow.classList.toggle('was', !n.dates);
      tryBtn.hidden = !n.run; tryBtn.textContent = n.cta ? t(n.cta) : ''; next.textContent = t(i === list.length - 1 ? 'Tamam' : 'İleri');
      dots.hidden = list.length < 2;
      dots.replaceChildren(...list.map((_, k) => h('i', { class: k === i ? 'on' : '' })));
      last = 0;
    }
    function go(k) { if (k >= list.length) return finish(); i = k; render(); }
    function close() { cancelAnimationFrame(raf); wrap.remove(); }
    function finish() { close(); onDone?.(); }
    render(); raf = requestAnimationFrame(draw);
  }

  return {
    /** Görülmemiş yenilik varsa gösterir; yoksa (ya da kapanınca) onDone. "Hemen dene" seçilirse onDone çağrılmaz. */
    maybe(onDone) {
      const list = active().filter((n) => !profile.news?.[n.id]).slice(0, MAX);
      if (list.length) show(list, onDone); else onDone?.();
    },
    /** Yeni gelen için her şey zaten yeni: bugünküler görülmüş sayılır; etkinlik duyuruları yine çıkar. */
    skipAll() { mark(NEWS.map((n) => n.id)); },
    open() { show(active()); },
  };
}
