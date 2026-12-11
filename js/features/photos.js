// Fotoğraflar: duvardaki tablolar, ortak albüm ve fotoğraf kabini.
//
// live/{rid}/frames/{çerçeve} = { img, by, at }        (tablodaki foto; sahnede piksel haliyle görünür)
// live/{rid}/album/{id}       = { img, title, by, at }  (kabin şeritleri ve eklenen anılar)
// live/{rid}/booth           = { mode, slots: {uid: img}, shot: {at, by}, combo }  (combo: KOMBINLER sırası, 'Kombin' modunda)
import { storeImage } from './media.js';
import { h, icon, openSheet, closeSheet, toast, pickImage, pickImages, compressImage, loadImg, saveImage, fmtDate } from '../ui.js';
import { get, limitToLast, push, query, remove, serverTimestamp, set, now } from '../fb.js';
import { DECOR, SCENES, bump } from '../scenes.js';
import { t } from '../i18n.js';

const FRAMES = Object.values(SCENES).flatMap((s) => (s.frames || []).map((f) => ({ ...f, scene: s.name, sceneId: s.id })));

export function createPhotos(ctx) {
  const { live, uid } = ctx;
  let frames = {}, booth = {}, boothBody = null, camStream = null, ownCam = false, shotTimer = null;

  live.on('frames', (v) => {
    frames = v || {};
    for (const f of FRAMES) {
      const img = frames[f.id]?.img;
      if (img) DECOR.frames[f.id] = true; else delete DECOR.frames[f.id];
      ctx.game.setPicture('frame:' + f.id, f.sceneId, [f.x, f.y, f.w, f.h], img || null);
    }
    bump();
  });

  async function addToAlbum(img, title) {
    await push(live.ref('album'), { img: await storeImage(img), title: title || '', by: uid, at: serverTimestamp() });
    live.stat('photos');
  }

  // ---------- Tablolar ----------
  /** Fotoğraf açılamaz ya da kaydedilemezse sessiz kalmasın. */
  function photoError(e) {
    if (e?.message === 'heic') return t('Bu fotoğraf HEIC biçiminde, açılamadı. Kamera ayarlarından JPEG seç ya da başka bir fotoğraf dene.');
    if (e?.message === 'decode') return t('Bu fotoğraf açılamadı. Başka bir fotoğraf dene.');
    return t('Fotoğraf kaydedilemedi, internetini kontrol edip tekrar dene.');
  }

  function openFrame(id) {
    const f = FRAMES.find((x) => x.id === id);
    const cur = frames[id];
    const body = openSheet({ title: 'Tablo', iconName: 'album' });
    if (cur?.img) body.append(h('img', { class: 'bigphoto', src: cur.img, alt: '' }), h('small', {}, `${fmtDate(cur.at || now())} · ${cur.by === uid ? t('sen astın') : t('{name} astı', { name: ctx.partnerName() })}`));
    else body.append(h('p', {}, 'Bu çerçeve boş. Bir fotoğrafınızı koyun, evde piksel tablo olarak dursun.'));
    body.append(h('div', { class: 'row wrap' },
      h('button', { class: 'primary', html: `${icon('upload')} Fotoğraf koy`, onclick: async () => {
        const file = await pickImage();
        if (!file) return;
        toast(t('Fotoğraf hazırlanıyor…'));
        let img;
        try {
          img = await storeImage(await compressImage(file, 720));
          await set(live.ref(`frames/${id}`), { img, by: uid, at: serverTimestamp() });
        } catch (e) { console.warn('tablo', e); return toast(photoError(e)); }
        if (confirm(t('Albüme de eklensin mi?'))) addToAlbum(img, t(f.scene));
        closeSheet(); toast('Tabloya asıldı');
      } }),
      h('button', { onclick: () => openAlbum((img) => set(live.ref(`frames/${id}`), { img, by: uid, at: serverTimestamp() }).then(() => toast('Tabloya asıldı'))) }, 'Albümden seç'),
      h('button', { html: `${icon('album')} Kolaj yap`, onclick: async () => {
        const files = (await pickImages()).slice(0, 6);
        if (files.length < 2) return toast(t('Kolaj için en az 2 fotoğraf seç (en çok 6).'));
        toast(t('Kolaj hazırlanıyor…'));
        let img;
        try {
          img = await collage(files, f.w / f.h);
          await set(live.ref(`frames/${id}`), { img, by: uid, at: serverTimestamp(), parts: files.length });
        } catch (e) { console.warn('kolaj', e); return toast(photoError(e)); }
        if (confirm(t('Albüme de eklensin mi?'))) addToAlbum(img, t('Kolaj'));
        closeSheet(); toast('Tabloya asıldı');
      } }),
      cur ? h('button', { class: 'link', onclick: () => { remove(live.ref(`frames/${id}`)); closeSheet(); } }, 'Çerçeveyi boşalt') : null,
    ));
  }

  /** Kolaj: fotoğrafları çerçevenin en-boy oranında tek bir resimde birleştirir (tabloda tek fotoğraf gibi durur).
   *  Düzen: 2 → yan yana, 3 → solda büyük + sağda iki, 4 → 2×2, 5-6 → 3×2. Aralarında ince krem çizgi. */
  async function collage(files, ratio) {
    const imgs = await Promise.all(files.map((f) => loadImg(URL.createObjectURL(f))));
    const Wc = 720, Hc = Math.round(Wc / ratio), gap = 6;
    const c = h('canvas', { width: Wc, height: Hc }), g = c.getContext('2d');
    g.fillStyle = '#fff6e6'; g.fillRect(0, 0, Wc, Hc);
    const n = imgs.length, cells = [];
    if (n === 2) cells.push([0, 0, 0.5, 1], [0.5, 0, 0.5, 1]);
    else if (n === 3) cells.push([0, 0, 0.6, 1], [0.6, 0, 0.4, 0.5], [0.6, 0.5, 0.4, 0.5]);
    else if (n === 4) cells.push([0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]);
    else for (let i = 0; i < 6; i++) cells.push([(i % 3) / 3, Math.floor(i / 3) / 2, 1 / 3, 0.5]);
    imgs.forEach((img, i) => {
      const [cx, cy, cw, ch] = cells[i] || cells[cells.length - 1];
      const x = cx * Wc + gap / 2, y = cy * Hc + gap / 2, w = cw * Wc - gap, hh = ch * Hc - gap;
      const s = Math.max(w / img.width, hh / img.height), sw = w / s, sh = hh / s; // ortadan kırp
      g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, hh);
    });
    return c.toDataURL('image/jpeg', 0.82);
  }

  // ---------- Albüm ----------
  async function openAlbum(pickCb) {
    const body = openSheet({ title: pickCb ? 'Albümden seç' : 'Albümümüz', iconName: 'album', wide: true });
    const grid = h('div', { class: 'album' }, h('p', { class: 'small' }, 'Yükleniyor…'));
    body.append(
      pickCb ? null : h('div', { class: 'row' }, h('button', { html: `${icon('upload')} Anı ekle`, onclick: async () => {
        const file = await pickImage();
        if (!file) return;
        const title = prompt(t('Bu anıya bir başlık? (boş bırakabilirsin)')) || '';
        await addToAlbum(await compressImage(file, 900, 0.8), title);
        openAlbum();
      } }), h('button', { onclick: openBooth, html: `${icon('booth')} Fotoğraf kabini` })),
      grid,
    );
    const snap = await get(query(live.ref('album'), limitToLast(80)));
    const items = [];
    snap.forEach((c) => { items.unshift({ key: c.key, ...c.val() }); });
    grid.innerHTML = '';
    if (!items.length) grid.append(h('p', { class: 'small' }, 'Henüz fotoğraf yok. Kabinde bir şerit çekin ya da bir anı ekleyin.'));
    items.forEach((it) => grid.append(h('figure', { onclick: () => (pickCb ? (pickCb(it.img), closeSheet()) : viewPhoto(it)) }, h('img', { src: it.img, alt: '', loading: 'lazy' }), it.title ? h('figcaption', {}, it.title) : null)));
  }
  function viewPhoto(it) {
    const body = openSheet({ title: it.title || fmtDate(it.at || now()), iconName: 'album', wide: true });
    body.append(h('img', { class: 'bigphoto', src: it.img, alt: '' }), h('small', {}, fmtDate(it.at || now())),
      h('div', { class: 'row wrap' },
        h('button', { class: 'primary', html: `${icon('download')} Galeriye kaydet`, onclick: () => saveImage(it.img, `love-room-${it.key}.jpg`) }),
        ...FRAMES.map((f) => h('button', { onclick: async () => { await set(live.ref(`frames/${f.id}`), { img: await compressImage(it.img, 720), by: uid, at: serverTimestamp() }); toast(t('{room} tablosuna asıldı', { room: t(f.scene) })); } }, t('{room} tablosuna as', { room: t(f.scene) }))),
        h('button', { class: 'link', onclick: () => { if (confirm(t('Bu fotoğraf albümden silinsin mi?'))) { remove(live.ref(`album/${it.key}`)); openAlbum(); } } }, 'Sil'),
        h('button', { class: 'link', onclick: () => openAlbum() }, 'Albüme dön'),
      ));
  }

  // ---------- Fotoğraf kabini ----------
  // Kombin modu: kabin ikinize aynı renk kombinasyonunu seçer, ikiniz de gerçekte öyle giyinip birlikte çekersiniz.
  const KOMBINLER = [
    { ad: 'Üst siyah, alt beyaz', ust: '#1f1d1b', alt: '#f4f1ea' },
    { ad: 'Üst beyaz, alt kot', ust: '#f4f1ea', alt: '#3d5a80' },
    { ad: 'Baştan aşağı siyah', ust: '#1f1d1b', alt: '#1f1d1b' },
    { ad: 'Baştan aşağı beyaz', ust: '#f4f1ea', alt: '#f4f1ea' },
    { ad: 'Üst kırmızı, alt siyah', ust: '#c8243a', alt: '#1f1d1b' },
    { ad: 'Üst pembe, alt kot', ust: '#f2a0b8', alt: '#3d5a80' },
    { ad: 'Üst gri, alt siyah', ust: '#9a9a9e', alt: '#1f1d1b' },
    { ad: 'Üst krem, alt kahverengi', ust: '#efe3c8', alt: '#6b4a32' },
    { ad: 'Üst lacivert, alt beyaz', ust: '#24345c', alt: '#f4f1ea' },
    { ad: 'Üst yeşil, alt kot', ust: '#4f7d5a', alt: '#3d5a80' },
    { ad: 'Üst sarı, alt beyaz', ust: '#f3c845', alt: '#f4f1ea' },
    { ad: 'Çizgili üst, alt kot', ust: 'cizgi', alt: '#3d5a80' },
  ];
  const kombin = () => KOMBINLER[(booth.combo ?? 0) % KOMBINLER.length];
  const yeniKombin = () => { let i; do i = Math.floor(Math.random() * KOMBINLER.length); while (KOMBINLER.length > 1 && i === (booth.combo ?? 0)); return set(live.ref('booth/combo'), i); };
  /** Kombinin küçük resmi: üst ve alt rengi iki kat (çizgili üst için şeritler). */
  function kombinKart(k, boy = 34) {
    const c = document.createElement('canvas'); c.width = boy; c.height = boy; c.className = 'kombin-swatch';
    // Açık çerçeve: siyah ya da beyaz kombin her zeminde seçilsin
    const g = c.getContext('2d'), p = 3, w = boy - p * 2, y = p + Math.round(w * 0.55);
    g.fillStyle = '#d9cfb4'; g.fillRect(0, 0, boy, boy);
    if (k.ust === 'cizgi') { for (let i = p; i < y; i += 4) { g.fillStyle = ((i - p) / 4) % 2 ? '#f4f1ea' : '#24345c'; g.fillRect(p, i, w, Math.min(4, y - i)); } }
    else { g.fillStyle = k.ust; g.fillRect(p, p, w, y - p); }
    g.fillStyle = k.alt; g.fillRect(p, y, w, boy - p - y);
    g.fillStyle = '#d9cfb4'; g.fillRect(p, y - 1, w, 2);
    return c;
  }
  live.on('booth', (v) => {
    const prevShot = booth.shot?.at;
    booth = v || {};
    if (booth.shot?.at && booth.shot.at !== prevShot) scheduleShot(booth.shot.at);
    renderBooth();
  });

  async function startCam(video) {
    if (!camStream) {
      if (ctx.call.camStream) camStream = ctx.call.camStream;
      else { camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } } }); ownCam = true; }
    }
    video.srcObject = camStream;
    video.play().catch(() => {});
  }
  function stopCam() {
    if (ownCam) camStream?.getTracks().forEach((t) => t.stop());
    camStream = null; ownCam = false;
  }
  async function snap() {
    const v = boothBody?.querySelector('video.live');
    if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas');
    const s = Math.min(v.videoWidth, v.videoHeight);
    c.width = c.height = 480;
    const g = c.getContext('2d');
    g.translate(480, 0); g.scale(-1, 1); // ayna
    g.drawImage(v, (v.videoWidth - s) / 2, (v.videoHeight - s) / 2, s, s, 0, 0, 480, 480);
    await set(live.ref(`booth/slots/${uid}`), c.toDataURL('image/jpeg', 0.8));
  }
  function scheduleShot(at) {
    clearTimeout(shotTimer);
    const ms = at - now();
    if (ms < -1500 || !boothBody) return;
    const tick = () => {
      const cd = boothBody?.querySelector('.countdown');
      const left = Math.ceil((at - now()) / 1000);
      if (cd) cd.textContent = left > 0 ? left : '';
      if (left > 0) shotTimer = setTimeout(tick, 200);
      else { snap(); setTimeout(() => { const c2 = boothBody?.querySelector('.countdown'); if (c2) c2.textContent = ''; }, 600); }
    };
    tick();
  }

  function renderBooth() {
    if (!boothBody || !document.body.contains(boothBody)) return;
    const b = boothBody;
    const mode = booth.mode || 'now';
    const cam = mode === 'now' || mode === 'match';
    const slots = booth.slots || {};
    const pu = ctx.partnerUid();
    b.innerHTML = '';
    b.append(h('div', { class: 'tabs' },
      h('button', { class: mode === 'now' ? 'sel' : '', onclick: () => set(live.ref('booth/mode'), 'now') }, 'Şimdi'),
      h('button', { class: mode === 'kid' ? 'sel' : '', onclick: () => set(live.ref('booth/mode'), 'kid') }, 'Çocukluğumuz'),
      h('button', { class: mode === 'then' ? 'sel' : '', onclick: () => set(live.ref('booth/mode'), 'then') }, 'Bir anı'),
      h('button', { class: mode === 'match' ? 'sel' : '', onclick: () => { set(live.ref('booth/mode'), 'match'); if (booth.combo == null) yeniKombin(); } }, 'Kombin'),
    ));
    b.append(h('p', { class: 'small' }, mode === 'now' ? 'İkiniz de kameranı aç, "Birlikte çek" deyin: aynı anda geri sayım başlar, iki kare yan yana şerit olur.' : mode === 'kid' ? 'Küçüklük fotoğraflarınızı yükleyin: yan yana "Biz küçükken" şeridi olsun.' : mode === 'match' ? 'Kabin ikinize aynı kombini seçti. İkiniz de gerçekte böyle giyinin, sonra birlikte çekin.' : 'Aynı ana ait iki fotoğraf: ilk buluşma, ilk mesaj, aynı şehirde çekilmiş iki kare…'));
    const slot = (who) => {
      const mine = who === uid;
      const img = slots[who];
      const box = h('div', { class: 'slot' });
      if (img) box.append(h('img', { src: img, alt: '' }));
      else if (mine && cam) { const v = h('video', { class: 'live', playsInline: true, muted: true, autoplay: true }); box.append(v); startCam(v).catch(() => box.append(h('p', { class: 'small' }, 'Kamera açılamadı'))); }
      else box.append(h('div', { class: 'empty' }, mine ? 'Senin fotoğrafın' : t('{name} bekleniyor…', { name: ctx.partnerName() })));
      box.append(h('b', {}, mine ? ctx.myName() : ctx.partnerName()));
      if (mine) box.append(h('div', { class: 'row' },
        cam && !img ? h('button', { onclick: snap }, 'Çek') : null,
        h('button', { onclick: async () => { const f = await pickImage(); if (f) set(live.ref(`booth/slots/${uid}`), await compressImage(f, 480, 0.8)); } }, 'Yükle'),
        img ? h('button', { class: 'link', onclick: () => remove(live.ref(`booth/slots/${uid}`)) }, 'Yeniden') : null,
      ));
      return box;
    };
    if (mode === 'match') {
      const k = kombin();
      b.append(h('div', { class: 'kombin' },
        kombinKart(k, 40),
        h('div', {}, h('span', { class: 'small' }, 'Bugünün kombini'), h('b', {}, t(k.ad))),
        h('button', { onclick: () => { remove(live.ref('booth/slots')); yeniKombin(); } }, 'Başka kombin'),
      ));
    }
    b.append(h('div', { class: 'booth' }, slot(uid), h('div', { class: 'countdown' }), slot(pu || 'yok')));
    const both = slots[uid] && pu && slots[pu];
    b.append(h('div', { class: 'row wrap' },
      cam ? h('button', { class: 'primary', onclick: async () => { await remove(live.ref('booth/slots')); set(live.ref('booth/shot'), { at: now() + 3500, by: uid }); } }, 'Birlikte çek (3-2-1)') : null,
      both ? h('button', { class: 'primary', onclick: saveStrip }, 'Şeridi albüme kaydet') : null,
      both ? h('button', { html: `${icon('download')} Galeriye kaydet`, onclick: async () => saveImage(await composeStrip(), `love-room-kabin-${Date.now()}.jpg`) }) : null,
      slots[uid] ? h('button', { class: 'link', onclick: () => saveImage(slots[uid], `love-room-ben-${Date.now()}.jpg`) }, 'Kendi kareni kaydet') : null,
      Object.keys(slots).length ? h('button', { class: 'link', onclick: () => remove(live.ref('booth/slots')) }, 'Temizle') : null,
    ));
    if (both) composeStrip().then((url) => b.querySelector('.strip-prev')?.setAttribute('src', url));
    if (both) b.append(h('img', { class: 'strip-prev', alt: '' }));
  }

  async function composeStrip() {
    const slots = booth.slots || {};
    const pu = ctx.partnerUid();
    const [a, bb] = await Promise.all([loadImg(slots[uid]), loadImg(slots[pu])]);
    // Güneş hep solda, ay sağda: iki tarafta da aynı şerit çıksın
    const sunFirst = ctx.mySide() !== 'moon';
    const left = sunFirst ? a : bb, right = sunFirst ? bb : a;
    const lName = sunFirst ? ctx.myName() : ctx.partnerName(), rName = sunFirst ? ctx.partnerName() : ctx.myName();
    const c = document.createElement('canvas');
    c.width = 760; c.height = 520;
    const g = c.getContext('2d');
    g.fillStyle = '#fff6e6'; g.fillRect(0, 0, 760, 520);
    g.fillStyle = '#ffd27a'; for (let x = 0; x < 760; x += 24) { g.fillRect(x, 0, 12, 10); g.fillRect(x + 12, 510, 12, 10); }
    const mode = booth.mode || 'now';
    const filt = mode === 'kid' ? 'sepia(0.55) contrast(1.05)' : 'none';
    const put = (img, x, rot) => {
      g.save(); g.translate(x + 165, 250); g.rotate(rot);
      g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,0.25)'; g.shadowBlur = 12; g.fillRect(-165, -175, 330, 370); g.shadowBlur = 0;
      g.filter = filt;
      const s = Math.max(310 / img.width, 310 / img.height), sw = 310 / s, sh = 310 / s;
      g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, -155, -165, 310, 310);
      g.restore();
    };
    put(left, 40, -0.035); put(right, 390, 0.035);
    g.fillStyle = '#3a2418'; g.textAlign = 'center';
    g.font = '600 30px "Pixelify Sans", monospace';
    g.fillText(`${lName}`, 205, 470); g.fillText(`${rName}`, 555, 470);
    g.font = '700 26px "Pixelify Sans", monospace'; g.fillStyle = '#ff4f7b';
    g.fillText(mode === 'kid' ? t('Biz küçükken') : mode === 'then' ? t('Aynı anı, iki kalp') : mode === 'match' ? t(kombin().ad) : fmtDate(now()), 380, 46);
    if (mode === 'match') { const sw = kombinKart(kombin(), 26); const w = g.measureText(t(kombin().ad)).width; g.drawImage(sw, 380 - w / 2 - 38, 25); g.drawImage(sw, 380 + w / 2 + 12, 25); }
    g.font = '18px "Pixelify Sans", monospace'; g.fillStyle = '#b8ad8c';
    g.fillText('Get Love Room', 380, 506);
    return c.toDataURL('image/jpeg', 0.85);
  }
  async function saveStrip() {
    const img = await composeStrip();
    const mode = booth.mode || 'now';
    await addToAlbum(img, mode === 'kid' ? t('Biz küçükken') : mode === 'then' ? t('Aynı anı') : mode === 'match' ? t('Kombin') + ' · ' + t(kombin().ad) : t('Kabin') + ' · ' + fmtDate(now()));
    toast('Şerit albüme kaydedildi');
    ctx.onAward?.();
  }

  function openBooth() {
    boothBody = openSheet({ title: 'Fotoğraf kabini', iconName: 'booth', wide: true, onClose: () => { boothBody = null; stopCam(); } });
    renderBooth();
  }

  /** Albümdeki en son fotoğraf (paylaşım kartı için). */
  async function latest() {
    const snap = await get(query(live.ref('album'), limitToLast(1)));
    let it = null;
    snap.forEach((c) => { it = c.val(); });
    return it;
  }

  return { openFrame, openAlbum, openBooth, addToAlbum, latest, frameImages: () => Object.fromEntries(Object.entries(frames).filter(([, v]) => v?.img).map(([k, v]) => [k, v.img])) };
}
