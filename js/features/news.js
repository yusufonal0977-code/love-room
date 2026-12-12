// Yenilikler rehberi: güncellemeden sonra eve ilk girişte, görmediği yenilikleri "Önce / Şimdi" diye kart kart anlatır.
// Her kart kendi odasından canlı çizilmiş bir resim taşır; "Hemen dene" özelliği yerinde açar.
// Görülenler profile.news = { id: true } içinde durur (cihaz değişse de tekrar çıkmaz). Menüdeki "Yenilikler" hepsini yeniden açar.
//
// YENİ SÜRÜMDE: kullanıcının fark etmesi gereken bir şey geldiyse NEWS'in BAŞINA bir kayıt ekle (küçük düzeltmeler için ekleme),
// çevirilerini tools/i18n/extraN.tsv'ye yaz. Yalnızca herkeste çalışan özellikler; Play'de onay bekleyen sürüme bağlı olanlar konmaz.
import { h } from '../ui.js';
import { t } from '../i18n.js';
import { DECOR, DEFAULT_STATE, SCENES, layout } from '../scenes.js';
import { R, OUT, PANTS, SHIRT, characterSprites } from '../art.js';
import { PARQUETS } from '../salon-pix.js';
import { isXmas } from '../xmas.js';
import { track } from './metrics.js';

const PW = 168, PH = 92, MAX = 5; // resim boyu (oyun pikseli) ve bir açılışta gösterilen en çok kart

/** Odayı ortak dekoruyla çizer; patch ile boya değiştirilebilir (parke denemesi). Yalnızca resim için, ışıksız. */
function room(g, id, time, [cx, cy], patch) {
  const sc = SCENES[id], info = { st: DEFAULT_STATE, hour: id === 'salon' ? 20 : 14, partnerHour: null, t: time, night: 0 };
  g.save(); g.translate(-cx, -cy);
  if (patch) sc.draw(g, { ...sc.colors, ...DECOR.paint[id], ...patch }); else g.drawImage(sc.bg, 0, 0);
  sc.dyn?.(g, info);
  const lay = layout(sc);
  lay.items.forEach((it) => (it.c.wall || it.c.flat) && it.c.draw(g, it.x, it.y, info));
  const ents = lay.props.map((p) => ({ y: p.sortY, d: () => { g.save(); g.translate(p.dx, p.dy); p.draw(g, info); g.restore(); } }));
  lay.items.forEach((it) => !(it.c.wall || it.c.flat) && ents.push({ y: it.y, d: () => it.c.draw(g, it.x, it.y, info) }));
  ents.sort((a, b) => a.y - b.y).forEach((e) => e.d());
  g.restore();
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

/** En yeni en üstte. when: yalnızca o dönemde gösterilir. run(ctx): "Hemen dene". */
const NEWS = [
  { id: 'yilbasi', when: () => isXmas(), title: 'Eviniz yılbaşına hazır',
    was: 'Ev yılın her günü aynıydı.', now: 'Salonda ışıklı bir ağaç, odalarda süsler, balkonda kar var. 7 Ocak\'a kadar duracak.',
    cta: 'Ağaca git', pic: (g, s) => room(g, 'salon', s, [0, 0]), run: (c) => c.game.goto('salon', 44, 88) },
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

export function createNews(ctx, { profile, save }) {
  const active = () => NEWS.filter((n) => !n.when || n.when());
  const mark = (ids) => {
    const add = ids.filter((id) => !profile.news?.[id]);
    if (!add.length) return;
    profile.news = { ...profile.news, ...Object.fromEntries(add.map((id) => [id, true])) };
    save(profile.news);
  };

  function show(list, onDone) {
    if (document.querySelector('.tour')) return onDone?.();
    let i = 0, raf = 0, last = 0;
    const looks = [ctx.myLook(), { ...(ctx.partnerProfile()?.look || { hair: 'long', hairColor: 2 }) }];
    const cv = h('canvas', { width: PW, height: PH }), g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    const tag = h('span', { class: 'newstag' });
    const title = h('b'), was = h('span'), nowT = h('span'), dots = h('div', { class: 'tourdots' });
    const tryBtn = h('button', { onclick: () => { const n = list[i]; mark([n.id]); track('news_try'); close(); n.run(ctx); } });
    const next = h('button', { class: 'primary', onclick: () => go(i + 1) });
    const wrap = h('div', { class: 'tour news' }, h('div', { class: 'newsdim' }),
      h('div', { class: 'tourcard center newscard', role: 'dialog', 'aria-label': t('Yenilikler') },
        h('div', { class: 'newspic' }, cv, tag),
        h('div', { class: 'newsbody' },
          h('small', { class: 'newshead' }, t('Evinizde yeni')), title,
          h('div', { class: 'newsrow was' }, h('i', {}, t('Önce')), was), h('div', { class: 'newsrow' }, h('i', {}, t('Şimdi')), nowT),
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
      title.textContent = t(n.title); was.textContent = t(n.was); nowT.textContent = t(n.now);
      tryBtn.textContent = t(n.cta); next.textContent = t(i === list.length - 1 ? 'Tamam' : 'İleri');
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
    /** Yeni gelen için her şey zaten yeni: bugünküler görülmüş sayılır, dönemlikler (yılbaşı) zamanı gelince çıkar. */
    skipAll() { mark(NEWS.filter((n) => !n.when).map((n) => n.id)); },
    open() { show(active()); },
  };
}
