// Yılbaşı hediyesi: odalardaki kutular açılınca yılbaşı şapkası ve Noel Baba kostümü kişinin envanterine geçer, etkinlikten sonra da kalır.
// users/{uid}/inv/{santaHat|santaSuit} = alındığı an (sunucu saati). Bir kez yazılır; veritabanı kuralı yalnızca etkinlik günlerinde izin verir.
import { h, openSheet, closeSheet, toast } from '../ui.js';
import { now, serverTimestamp } from '../fb.js';
import { saveProfile } from '../net.js';
import { characterSprites, DEFAULT_LOOK, R, OUT } from '../art.js';
import { DECOR } from '../scenes.js';
import { isXmas } from '../xmas.js';
import { t } from '../i18n.js';
import { track } from './metrics.js';
import { sfx } from './juice.js';

/** Envanterdeki sınırlı eşyalar: on = üstünde mi, put = tak/çıkar (look'u değiştirir). */
export const ITEMS = [
  { id: 'santaHat', name: 'Yılbaşı şapkası', on: (l) => l.hat === 'santa', put: (l, v) => { l.hat = v ? 'santa' : null; } },
  { id: 'santaSuit', name: 'Noel Baba kostümü', on: (l) => l.outfit === 'santa', put: (l, v, prev) => { l.outfit = v ? 'santa' : prev && prev !== 'santa' ? prev : 'basic'; } },
];
/** Hangi yılın etkinliğinden: aralıkta alınan da ocakta alınan da aynı yılbaşına sayılır. */
export const edition = (at) => new Date((typeof at === 'number' ? at : now()) + 20 * 864e5).getFullYear();

export function createGift(ctx) {
  let prevOutfit = null;
  const save = async (look) => { await ctx.wear(look); };
  async function claim() {
    if (!isXmas(new Date(now())) && location.hostname !== 'localhost') throw new Error('etkinlik dışı');
    const inv = ctx.inv(), patch = {};
    for (const it of ITEMS) if (!inv[it.id]) patch[`inv/${it.id}`] = serverTimestamp();
    await saveProfile(ctx.uid, patch);
    ITEMS.forEach((it) => { inv[it.id] ||= now(); });
    track('gift');
  }
  function open() {
    if (!DECOR.xmas) return;
    const b = openSheet({ title: 'Yılbaşı hediyesi', iconName: 'heart', onClose: () => { alive = false; } });
    let alive = true, look = { ...DEFAULT_LOOK, ...ctx.myLook() }, opened = ITEMS.every((it) => ctx.inv()[it.id]) ? 1 : 0;
    const c = h('canvas', { width: 96, height: 64, class: 'giftpic' }), g = c.getContext('2d');
    const t0 = performance.now(); let tOpen = 0;
    const box = (lid, shake) => {
      const x = 33 + shake, y = 34;
      R(g, x, y, 30, 24, OUT); R(g, x + 1, y + 1, 28, 22, '#d8403a'); R(g, x + 1, y + 1, 4, 22, '#e8756f'); R(g, x + 25, y + 1, 4, 22, '#ab322e'); R(g, x + 13, y + 1, 4, 22, '#ffc93c');
      if (lid > 26) return;
      const ly = y - 6 - lid;
      R(g, x - 2, ly, 34, 8, OUT); R(g, x - 1, ly + 1, 32, 6, '#d8403a'); R(g, x - 1, ly + 1, 32, 1, '#ee9c98'); R(g, x + 13, ly + 1, 4, 6, '#ffc93c');
      R(g, x + 6, ly - 6, 8, 7, OUT); R(g, x + 16, ly - 6, 8, 7, OUT); R(g, x + 8, ly - 4, 4, 3, '#ffc93c'); R(g, x + 18, ly - 4, 4, 3, '#ffc93c'); R(g, x + 13, ly - 3, 4, 4, '#ffe08a');
    };
    (function frame(ms) {
      if (!alive) return;
      const s = (ms - t0) / 1000, k = tOpen ? (ms - tOpen) / 1000 : 9;
      g.clearRect(0, 0, 96, 64); R(g, 0, 0, 96, 64, '#2a2350'); R(g, 0, 56, 96, 8, '#8a5230'); R(g, 0, 56, 96, 1, OUT);
      for (let i = 0; i < 18; i++) R(g, (i * 37 + Math.sin(s + i) * 3) % 96, (i * 23 + s * (6 + i % 5)) % 56, 1, 1, i % 3 ? '#ffffff' : '#b9c8e8');
      if (opened && k > 0.6) {
        const im = characterSprites(look).down;
        R(g, 43, 58, 10, 2, 'rgba(30,15,5,.4)'); g.drawImage(im, 48 - (im.width >> 1), 60 - im.height);
      } else box(opened ? k * 60 : 0, !opened && s % 2 < 0.4 ? Math.round(Math.sin(s * 40)) : 0);
      if (opened && k < 1.6) for (let i = 0; i < 22; i++) { const a = i * 2.4, r = k * 34; R(g, 48 + Math.cos(a) * r, 40 + Math.sin(a) * r * 0.8 + k * k * 10, 2, 2, ['#ffc93c', '#ff7aa3', '#8ff0a0', '#fff6e8'][i % 4]); }
      requestAnimationFrame(frame);
    })(t0);
    const note = h('p', { class: 'small' }), row = h('div', { class: 'row giftrow' });
    function render() {
      row.innerHTML = '';
      if (!opened) {
        note.textContent = t('İçinde yılbaşı şapkası ve Noel Baba kostümü var. Yalnızca 25 Aralık - 7 Ocak arasında alınabilir; aldığında hep senin olur.');
        const go = h('button', { class: 'primary' }, 'Hediyeyi aç');
        go.onclick = async () => {
          go.disabled = true;
          try { await claim(); opened = 1; tOpen = performance.now(); sfx.arrive(); look = { ...look, hat: 'santa' }; await save(look); render(); } catch (e) { console.warn('hediye', e); toast(t('Hediye açılamadı. İnternet bağlantını kontrol edip yeniden dene.'), 4000); go.disabled = false; }
        };
        return row.append(go);
      }
      note.textContent = t('{year} yılbaşı eşyaları envanterinde. Etkinlik bitince de Karakterim ekranından takıp çıkarabilirsin.', { year: edition(ctx.inv().santaHat) });
      ITEMS.forEach((it) => {
        const b2 = h('button', { class: it.on(look) ? 'sel' : '', 'aria-pressed': String(it.on(look)) }, t(it.name));
        b2.onclick = async () => {
          const next = { ...look }; if (next.outfit !== 'santa') prevOutfit = next.outfit;
          it.put(next, !it.on(look), prevOutfit); look = next; sfx.pop(); render();
          await save(look).catch(() => toast(t('Kaydedilemedi. İnternet bağlantını kontrol et.')));
        };
        row.append(b2);
      });
      row.append(h('button', { class: 'primary', onclick: closeSheet }, 'Tamam'));
    }
    b.append(c, note, row); render();
  }
  return { open };
}
