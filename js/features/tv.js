// Salondaki TV: birlikte izleme.
//   • Link: YouTube ya da video dosyası → ikinizde aynı saniyede oynar; durdurma/sarma eşlenir.
//     Kayma 1 saniyeyi geçerse kendiliğinden düzeltilir; birinin videosu takılırsa diğeri bekler.
//   • Web sitesi: herhangi bir sayfayı TV'de açar (site izin veriyorsa). Oynatmayı otomatik eşleyemeyiz;
//     "3-2-1 birlikte başlat" geri sayımı var.
//   • Paylaşım: bilgisayarda ekran yansıtma; telefonda galeriden video ya da arka kamera (canlı akış, doğal olarak senkron).
// Sinema modu: kamera odadaki TV'ye yakınlaşır (oda görünmeye devam eder). "Sadece film" tüm ekranı kaplar.
// Sinema salonu (isteğe bağlı, varsayılan açık): açılır pencere yok; solda izlenen şey büyük, sağ üstte ikinizin
//   kamerası, sağ altta oda sohbeti. Seçim cihazda hatırlanır (lr.tvTheater).
// Siteler: bilinen video siteleri (Vimeo, Twitch, Dailymotion, Drive, TikTok…) kendi oynatıcı adresine çevrilir;
//   gömülmeye hiç izin vermeyen siteler (Netflix, Disney+…) boş ekran yerine ne yapılacağını anlatan bir kartla açılır.
//
// live/{rid}/tv    = { kind: 'yt'|'file'|'web', src, title, playing, pos (sn), at (sunucu zamanı), by, wait?, count? }
// live/{rid}/tvPos = { uid: { pos, at } }   iki tarafın gerçek konumu (fark göstergesi)
import { h, icon, openSheet, closeSheet, toast } from '../ui.js';
import { serverTimestamp, set, now } from '../fb.js';
import { DECOR, W, H } from '../scenes.js';
import { t } from '../i18n.js';
import { liveOverlay } from '../screenshare.js';
import { applyOrient, flipOrient } from '../orient.js';
import { createRemote } from './remote.js';
import { bodyOf } from '../art.js';

const TV_RECT = [73, 13, 46, 26]; // salondaki ekran (sahne pikseli)
const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

export function parseLink(raw) {
  const s = raw.trim();
  if (!s) return null;
  let u;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) return null;
  const host = u.hostname.replace(/^www\.|^m\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host.endsWith('youtube.com') || host === 'youtube-nocookie.com') {
    id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{6,})/) || [])[1];
  }
  if (id) {
    const t = u.searchParams.get('t') || u.searchParams.get('start');
    const start = t ? (+t || (+(t.match(/(\d+)h/) || [0, 0])[1] * 3600 + +(t.match(/(\d+)m/) || [0, 0])[1] * 60 + +(t.match(/(\d+)s/) || [0, 0])[1])) : 0;
    return { kind: 'yt', src: id, start };
  }
  if (/\.(mp4|webm|ogv|ogg|mov|m4v)(\?|$)/i.test(u.pathname) || host.includes('dropbox.com')) {
    if (host.includes('dropbox.com')) { u.searchParams.set('raw', '1'); u.searchParams.delete('dl'); }
    return { kind: 'file', src: u.href, start: 0 };
  }
  const emb = embedFor(u, host);
  if (emb) return { kind: 'web', src: emb, page: u.href, start: 0, host, embed: true };
  return { kind: 'web', src: u.href, page: u.href, start: 0, host, blocked: hostIn(host, BLOCKED), drm: hostIn(host, DRM) };
}

// Kendi oynatıcısı olan siteler: sayfa adresi yerine gömülebilen oynatıcı adresi açılır
function embedFor(u, host) {
  const seg = u.pathname.split('/').filter(Boolean);
  const m = (re) => (u.pathname.match(re) || [])[1];
  if (host === 'vimeo.com' && /^\d+$/.test(seg.at(-1) || '')) return `https://player.vimeo.com/video/${seg.at(-1)}`;
  if (host === 'player.vimeo.com' || host === 'player.twitch.tv' || host === 'player.kick.com') return u.href;
  if (host === 'dailymotion.com' && m(/^\/video\/([a-z0-9]+)/i)) return `https://www.dailymotion.com/embed/video/${m(/^\/video\/([a-z0-9]+)/i)}`;
  if (host === 'dai.ly' && seg[0]) return `https://www.dailymotion.com/embed/video/${seg[0]}`;
  if (host === 'twitch.tv' && seg[0]) {
    const parent = location.hostname || 'getloveroom.com';
    return seg[0] === 'videos' && seg[1] ? `https://player.twitch.tv/?video=${seg[1]}&parent=${parent}` : `https://player.twitch.tv/?channel=${seg[0]}&parent=${parent}`;
  }
  if (host === 'kick.com' && seg[0]) return `https://player.kick.com/${seg[0]}`;
  if (host === 'drive.google.com' && m(/\/file\/d\/([\w-]+)/)) return `https://drive.google.com/file/d/${m(/\/file\/d\/([\w-]+)/)}/preview`;
  if (host === 'streamable.com' && seg[0] && seg[0] !== 'e') return `https://streamable.com/e/${seg[0]}`;
  if (host === 'tiktok.com' && m(/\/video\/(\d+)/)) return `https://www.tiktok.com/embed/v2/${m(/\/video\/(\d+)/)}`;
  if (host === 'archive.org' && seg[0] === 'details' && seg[1]) return `https://archive.org/embed/${seg[1]}`;
  if (host === 'instagram.com' && /^(p|reel|tv)$/.test(seg[0] || '') && seg[1]) return `https://www.instagram.com/${seg[0]}/${seg[1]}/embed`;
  if ((host === 'facebook.com' && /\/videos?\/|\/watch|\/reel\//.test(u.pathname + u.search)) || host === 'fb.watch') return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(u.href)}&show_text=false`;
  if ((host === 'x.com' || host === 'twitter.com') && m(/\/status\/(\d+)/)) return `https://platform.twitter.com/embed/Tweet.html?id=${m(/\/status\/(\d+)/)}`;
  if (host === 'open.spotify.com' && seg.length >= 2 && seg[0] !== 'embed') return `https://open.spotify.com/embed/${seg.slice(-2).join('/')}`;
  if (host === 'soundcloud.com' && seg.length >= 2) return `https://w.soundcloud.com/player/?url=${encodeURIComponent(u.href)}&auto_play=true`;
  if (host === 'bilibili.com' && m(/\/video\/(BV\w+)/)) return `https://player.bilibili.com/player.html?bvid=${m(/\/video\/(BV\w+)/)}&autoplay=0`;
  if (host === 'ok.ru' && m(/\/video\/(\d+)/)) return `https://ok.ru/videoembed/${m(/\/video\/(\d+)/)}`;
  if (host === 'rutube.ru' && m(/\/video\/([a-f0-9]+)/)) return `https://rutube.ru/play/embed/${m(/\/video\/([a-f0-9]+)/)}`;
  return null;
}
// Kendi sitesinin dışında gösterilmeye hiç izin vermeyen siteler: boş kare yerine yol gösteren kart.
// DRM: şifreli video kullanan platformlar; Android uygulamasının kendi tarayıcısında da çoğunlukla oynamaz.
const DRM = ['netflix.com', 'disneyplus.com', 'primevideo.com', 'amazon.com', 'amazon.com.tr', 'hbomax.com', 'max.com', 'blutv.com', 'exxen.com', 'gain.tv', 'tabii.com', 'mubi.com', 'tv.apple.com', 'hulu.com', 'crunchyroll.com', 'tod.tv', 'todtv.com.tr', 'beinconnect.com.tr'];
const BLOCKED = [...DRM, 'puhutv.com', 'google.com', 'google.com.tr', 'instagram.com', 'facebook.com', 'x.com', 'twitter.com', 'tiktok.com', 'twitch.tv', 'reddit.com', 'whatsapp.com', 'spotify.com', 'music.youtube.com'];
const hostIn = (host, list) => list.some((b) => host === b || host.endsWith('.' + b));

let ytApi = null;
export function loadYT() {
  ytApi ??= new Promise((res) => {
    if (window.YT?.Player) return res(window.YT);
    window.onYouTubeIframeAPIReady = () => res(window.YT);
    document.head.append(h('script', { src: 'https://www.youtube.com/iframe_api' }));
  });
  return ytApi;
}

export function createTV(ctx) {
  const { live, uid, game } = ctx;
  let state, cinema = false, full = false, theater = false, screenStream = null, applyingUntil = 0;
  let yt = null, ytReady = false, ytId = null, ytReadyP = null;
  let bufSince = 0, readySince = 0, positions = {}, localShare = null;

  // ---------- DOM ----------
  const ytHost = h('div', { class: 'yt' }, h('div', { id: 'ytPlayer' }));
  const file = h('video', { class: 'file', playsInline: true, controls: true, preload: 'auto' });
  const web = h('iframe', { class: 'web', allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture', referrerPolicy: 'no-referrer', allowFullscreen: true });
  const screen = h('video', { class: 'screen', playsInline: true, autoplay: true, muted: true });
  const join = h('button', { class: 'tvjoin', hidden: true, html: `${icon('play')} İzlemeye katıl` });
  const count = h('div', { class: 'tvcount', hidden: true });
  const tapZone = h('div', { class: 'tvtap', onclick: () => setCinema(true) });
  // Site gömülemiyorsa: boş kare yerine ne yapılacağını anlatan kart; bilinmeyen sitede ince bir yardım şeridi
  const webCard = h('div', { class: 'webcard', hidden: true });
  const webHint = h('div', { class: 'webhint', hidden: true });
  // Android uygulaması: site sayfanın içinde değil, TV alanının üstüne oturan ayrı bir tarayıcıda açılır (gömme engeli yok)
  const app = window.LoveRoomApp;
  const hasNative = () => !!app?.siteOpen;
  const NBAR = 34;
  let nativeOn = false, nativeLoaded = '', nativeKey = '', nativeNav = '', tryDrm = false;
  const nbHost = h('b'), nbCount = h('span', { class: 'nbcount' });
  const nbShare = h('button', { class: 'link', hidden: true, onclick: () => shareNav() }, 'Bu sayfayı ortak yap');
  // Ekran yayını izni verilmediyse yeniden denemek için
  const nbCast = h('button', { class: 'link', hidden: true, onclick: () => startCast() }, 'Partnerime yayınla');
  const nativeBar = h('div', { class: 'nativebar', hidden: true }, nbHost, nbCount, nbCast, nbShare,
    h('button', { class: 'link', onclick: () => set(live.ref('tv/count'), now() + 3500) }, '3-2-1'));
  // Gezinme kendiliğinden ortak olur: biri başka sayfaya geçince partneri de aynı sayfaya gelir (açılıştaki yönlendirmeler sayılmaz)
  let navQuiet = 0, navT = 0;
  window.__lrSiteNav = (url) => {
    nativeNav = String(url || '');
    const same = !nativeNav || nativeNav === (state?.page || state?.src);
    nbShare.hidden = same;
    clearTimeout(navT);
    if (!same && nativeOn && Date.now() > navQuiet) navT = setTimeout(() => { if (nativeOn && nativeNav !== (state?.page || state?.src)) shareNav(true); }, 1500);
  };
  // Sitedeki video: oynat/durdur/sar ikinizde aynı anda
  let svApplied = 0;
  window.__lrSiteVideo = (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!nativeOn) return;
    if (m.t === 'noaud') { toast(t('Bu sitenin sesi yayınlanamıyor, partnerin yalnızca görüntüyü görür.')); return; }
    if (m.t === 'ready') { if (svLast) sendSv(svLast); return; }
    if (Date.now() < svApplied) return; // bizim gönderdiğimiz komutun yankısı
    set(live.ref('tvSv'), { p: +m.p || 0, s: m.s ? 1 : 0, at: serverTimestamp(), by: uid });
  };
  let svLast = null;
  // Yayın: uygulama film alanının karelerini (JPEG) ve sesini (PCM 48 kHz) verir; tuval + ses akışı TV kanalından partnere gider
  let castAsked = false, castCv = null, castCx = null, castAc = null, castDest = null, castT = 0, castStream = null, castEnd = 0;
  window.__lrCast = {
    f(b) {
      if (!castStream) { if (Date.now() - castEnd < 1500) return; castBegin(); } // yayın bittikten sonra yolda kalan kare onu yeniden başlatmasın
      const im = new Image();
      im.onload = () => { if (castCv.width !== im.width || castCv.height !== im.height) { castCv.width = im.width; castCv.height = im.height; } castCx.drawImage(im, 0, 0); };
      im.src = 'data:image/jpeg;base64,' + b;
    },
    a(b) {
      if (!castAc) return;
      if (castAc.state === 'suspended') castAc.resume().catch(() => {});
      let str; try { str = atob(b); } catch { return; }
      const n = str.length >> 1, buf = castAc.createBuffer(1, n, 48000), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) { let v = str.charCodeAt(2 * i) | (str.charCodeAt(2 * i + 1) << 8); if (v > 32767) v -= 65536; d[i] = v / 32768; }
      const src = castAc.createBufferSource(); src.buffer = buf; src.connect(castDest);
      if (castT < castAc.currentTime || castT - castAc.currentTime > 0.5) castT = castAc.currentTime + 0.15; // pay kısa olursa geç gelen parça çıtırtı yapar
      src.start(castT); castT += buf.duration;
    },
    end() { castFinish(); },
  };
  function castBegin() {
    castCv = document.createElement('canvas'); castCv.width = 640; castCv.height = 360; castCx = castCv.getContext('2d');
    castAc = new AudioContext({ sampleRate: 48000, latencyHint: 'playback' }); castDest = castAc.createMediaStreamDestination(); castT = 0;
    castStream = new MediaStream([castCv.captureStream(30).getVideoTracks()[0], castDest.stream.getAudioTracks()[0]]);
    ctx.shareMedia(castStream);
    nbCast.hidden = true;
    if (state?.cast) set(live.ref('tv/cast'), uid);
  }
  function startCast() {
    castAsked = true; nbCast.hidden = true;
    if (!cinema) setCinema(true);
    if (state?.cast === 'no') set(live.ref('tv/cast'), 'wait');
    app.castStart?.();
  }
  function castFinish() {
    castEnd = Date.now();
    // İzin verilmedi ya da yayın bildirimden durduruldu: partner boş ekrana bakmasın
    if (nativeOn && state?.cast && state.by === uid) { nbCast.hidden = false; set(live.ref('tv/cast'), 'no'); }
    if (!castStream) return;
    const s = castStream; castStream = null;
    s.getTracks().forEach((t) => t.stop());
    castAc?.close().catch(() => {}); castAc = null;
    ctx.shareMedia(null);
  }
  function sendSv(v) {
    const p = (+v.p || 0) + (v.s && typeof v.at === 'number' ? Math.max(0, (now() - v.at) / 1000) : 0);
    svApplied = Date.now() + 1200;
    app?.siteVideo?.(JSON.stringify({ p, s: v.s ? 1 : 0 }));
  }
  /** Sitedeki videoyu kumandadan oynat/durdur/sar: yayını yapan uygular, izleyen komutu ona yollar */
  const siteCtl = () => state?.kind === 'web' && !state.embed && !!svLast && (nativeOn || watchCast(state));
  const svPos = () => (+svLast.p || 0) + (svLast.s && typeof svLast.at === 'number' ? Math.max(0, (now() - svLast.at) / 1000) : 0);
  function siteCmd(p, s) {
    svLast = { p: Math.max(0, p), s: s ? 1 : 0, at: now(), by: uid };
    set(live.ref('tvSv'), { ...svLast, at: serverTimestamp() });
    if (nativeOn) sendSv(svLast);
    updateBar();
  }
  live.on('tvSv', (v) => { svLast = v || null; if (v && v.by !== uid && nativeOn) sendSv(v); updateBar(); });
  // Odadaki küçük TV'de site gösterilmez (ayrı tarayıcı sinema modunda açılır): ne yapılacağını söyleyen kart
  const nativeHint = h('div', { class: 'tvnative', hidden: true }, h('b', {}, 'Site sinema modunda açılır'), h('span', {}, 'Dokun'));
  // Partner siteyi açtı, yayını henüz gelmedi (ya da izin vermedi)
  const castT1 = h('b'), castT2 = h('span');
  const castCard = h('div', { class: 'tvnative castcard', hidden: true }, castT1, castT2);
  const box = h('div', { class: 'tvbox', hidden: true }, castCard, ytHost, file, web, screen, webCard, webHint, nativeBar, nativeHint, join, count, tapZone);
  document.getElementById('tvLayer').append(box);
  // Ekran paylaşımında Discord'daki gibi yayın çubuğu: kim yayında, çözünürlük/fps, ses, kalite, tam ekran
  const liveBar = liveOverlay(box, () => screen, {
    info: () => (screenStream ? { isMe: screenStream === ctx.call.screenStream, name: localShare ? t(localShare.name) : t('{name} yayında', { name: ctx.partnerName() }) } : null),
    onStop: () => { stopLocal(); ctx.shareMedia(null); },
    onRetune: (o) => ctx.call.setScreenQuality(o),
    onFull: () => { if (!cinema) setCinema(true); setFull(!full); },
  });

  // Sinema kontrolleri (alt çubuğun yerine geçer; telefonda üst üste binmez)
  const cTitle = h('span', { class: 'ctitle' });
  const cSync = h('span', { class: 'csync' });
  const cPlay = h('button', { title: 'Oynat / durdur', onclick: () => togglePlay() });
  const thBtn = h('button', { class: 'thbtn', title: 'Sinema salonu: yanda kameralar ve sohbet', html: icon('chat'), onclick: () => setTheater(!theater) });
  const cMic = h('button', { title: 'Mikrofon', html: icon('mic'), onclick: () => ctx.toggleMic() });
  let flipped = false; // ekran sinemada elle döndürüldü: çıkınca eski ayarına döner
  const cbar = h('div', { class: 'cinebar', hidden: true },
    h('div', { class: 'cinfo' }, cTitle, cSync),
    h('div', { class: 'cbtns' },
      cPlay,
      h('button', { title: 'TV kumandası', html: icon('remote'), onclick: () => remote.toggle() }),
      h('button', { title: 'Kalp', class: 'love', html: icon('heart'), onclick: () => ctx.react('heart') }),
      cMic,
      thBtn,
      h('button', { title: 'Sadece film (tam ekran)', html: icon('full'), onclick: () => setFull(!full) }),
      h('button', { class: 'xclose', title: 'Sinemadan çık', html: icon('close'), onclick: () => setCinema(false) }),
    ));
  document.body.append(cbar);

  // ---------- Kumanda ----------
  // Ses: yalnızca bu cihaz (lr.tvVol). Site ve iframe'lerin sesine erişilemez: orada ses tuşları kapalıdır.
  let userVol = (() => { const v = localStorage.getItem('lr.tvVol'); return v == null ? 100 : Math.max(0, Math.min(100, +v || 0)); })(), muted = false;
  const sharingMe = () => !!ctx.call.screenStream && !castStream;
  const remote = createRemote({
    info: () => ({ on: !!(state || screenStream), title: cTitle.textContent, playing: localShare?.v ? !localShare.v.paused : siteCtl() ? !!svLast.s : !!state?.playing,
      canSeek: !!localShare?.v || siteCtl() || (!screenStream && !!syncable()), canSync: !screenStream && !!syncable(),
      canVol: (screenStream && screenStream !== ctx.call.screenStream) || (!screenStream && !!syncable()), vol: userVol, muted, theater, full,
      boy: bodyOf(ctx.myLook()) === 'm', mic: ctx.call.micOn, headset: ctx.call.headset, sharing: sharingMe(), canScreen: ctx.call.canShareScreen }),
    power: () => { if (sharingMe()) endShare(); if (state) set(live.ref('tv'), null); else if (cinema) setCinema(false); },
    play: () => togglePlay(), seek: (d) => seekBy(d), sync: () => { applyState(true); toast('Eşitlendi'); },
    volume: (d) => { muted = false; userVol = Math.max(0, Math.min(100, userVol + d)); localStorage.setItem('lr.tvVol', userVol); },
    mute: () => { muted = !muted; }, theater: () => setTheater(!theater),
    full: () => { if (!cinema) setCinema(true); setFull(!full); },
    mic: () => ctx.toggleMic(),
    headset: async () => { const on = !ctx.call.headset; await ctx.call.setHeadset(on); toast(t(on ? 'Kulaklık modu açık: mikrofon açıkken de ses boğulmaz' : 'Kulaklık modu kapalı'), 4000); },
    heart: () => ctx.react('heart'), link: () => open(),
    share: () => { if (sharingMe()) return endShare(); return ctx.call.canShareScreen ? void ctx.toggleScreen() : void shareFile(); },
    count: () => set(live.ref('tv/count'), now() + 3500),
    // Telefonda dikey/yatay: dikeyde film üstte, kameralar ve sohbet altta
    rotate: app?.setOrientation ? () => { flipped = cinema; flipOrient(); } : null,
  });
  function endShare() { stopLocal(); ctx.shareMedia(null); }
  function seekBy(d) {
    const v = localShare?.v;
    if (v) { v.currentTime = Math.max(0, Math.min(v.duration || 1e9, v.currentTime + d)); return; }
    if (siteCtl()) return siteCmd(svPos() + d, svLast.s);
    if (!syncable()) return;
    publish({ pos: Math.max(0, current() + d), playing: !!state.playing, wait: null });
    applyState(true);
  }

  // ---------- Sinema salonu: solda film, sağ üstte kameralar, sağ altta sohbet ----------
  const camMe = h('video', { autoplay: true, playsInline: true, muted: true });
  const camPa = h('video', { autoplay: true, playsInline: true, muted: true });
  const nameMe = h('b'), namePa = h('b');
  const tileMe = h('div', { class: 'thcam me off' }, camMe, nameMe);
  const tilePa = h('div', { class: 'thcam partner off' }, camPa, namePa);
  const camOn = h('button', { class: 'thcamon', html: `${icon('cam')} ${t('Kameramı aç')}`, onclick: () => ctx.toggleCam?.() });
  const thChat = h('div', { class: 'thchat' });
  const thSide = h('aside', { class: 'thside', hidden: true }, h('div', { class: 'thcams' }, tilePa, tileMe), camOn, thChat);
  // Yan panel yokken (odada izle, sadece film) kameralar filmin sağ üst köşesinde yüzer; dokununca büyür
  const camFloat = h('div', { class: 'camfloat', hidden: true, onclick: (e) => { if (e.target.closest('.thcam')) camFloat.classList.toggle('big'); } });
  function placeCams() {
    const fl = cinema && (!theater || full);
    camFloat.hidden = !fl;
    document.body.classList.toggle('camsfloat', fl);
    if (fl) camFloat.append(tilePa, tileMe, camOn);
    else { thSide.querySelector('.thcams').append(tilePa, tileMe); thChat.before(camOn); }
    if (cinema) syncCams();
  }
  const thBack = h('div', { class: 'thback', hidden: true });
  // Arka perde TV katmanının içinde: #world sabit konumlu olduğundan kendi katman sırası var
  document.getElementById('tvLayer').prepend(thBack);
  document.body.append(thSide, camFloat);
  const wantTheater = () => localStorage.getItem('lr.tvTheater') !== '0';
  function syncCams() {
    const s = ctx.camStreams?.() || {};
    if (camMe.srcObject !== (s.me || null)) { camMe.srcObject = s.me || null; s.me && camMe.play().catch(() => {}); }
    if (camPa.srcObject !== (s.partner || null)) { camPa.srcObject = s.partner || null; s.partner && camPa.play().catch(() => {}); }
    tileMe.classList.toggle('off', !s.me); tilePa.classList.toggle('off', !s.partner);
    nameMe.textContent = ctx.myName(); namePa.textContent = ctx.partnerOnline() ? ctx.partnerName() : t('{name} evde değil', { name: ctx.partnerName() });
    camOn.hidden = !!s.me;
    for (const v of [camMe, camPa]) if (v.srcObject && v.paused) v.play().catch(() => {}); // taşınan video durur
  }
  function setTheater(on, remember = true) {
    if (on && !state && !screenStream) on = false;
    if (remember) localStorage.setItem('lr.tvTheater', on ? '1' : '0');
    if (on === theater) return;
    theater = on;
    if (on && !cinema) setCinema(true);
    document.body.classList.toggle('theater', on);
    box.classList.toggle('theater', on);
    thSide.hidden = thBack.hidden = !on;
    thBtn.classList.toggle('on', on);
    const cp = document.getElementById('chatPanel');
    if (cp) { if (on) { thChat.append(cp); ctx.chat?.toggle(true); } else { document.body.append(cp); ctx.chat?.toggle(false); } }
    placeCams();
  }

  join.onclick = () => { join.hidden = true; applyState(true); if (state?.kind === 'yt') yt?.playVideo(); else if (state?.kind === 'file') file.play().catch(() => {}); };

  function setCinema(on) {
    if (on && !state && !screenStream) on = false;
    cinema = on;
    if (!on) { setFull(false); setTheater(false, false); if (flipped) { flipped = false; applyOrient(); } }
    game.setCinema(on);
    document.body.classList.toggle('cinema', on);
    cbar.hidden = !on;
    if (!on) remote.close();
    if (on && game.me.scene !== 'salon') { game.goto('salon', 96, 92); setTimeout(() => game.sit('sofa'), 300); }
    else if (on && game.me.seat < 0) { game.goto('salon', 96, 92); setTimeout(() => game.sit('sofa'), 100); }
    if (on && (wantTheater() || nativeOn)) setTheater(true, false);
    placeCams();
    updateBar();
  }
  function setFull(on) {
    full = on;
    box.classList.toggle('full', on);
    document.body.classList.toggle('tvfull', on);
    placeCams();
    if (on) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  let micWas = null;
  function micIcon() { const on = ctx.call.micOn; if (on !== micWas) { micWas = on; cMic.innerHTML = icon(on ? 'mic' : 'micOff'); } }
  function updateBar() {
    cTitle.textContent = screenStream ? (localShare ? t('Sen paylaşıyorsun · {name}', { name: t(localShare.name) }) : (castStream || watchCast(state)) && state?.title || t('Paylaşım')) : state?.title || '';
    const playing = localShare?.v ? !localShare.v.paused : siteCtl() ? svLast.s : state?.playing;
    cPlay.innerHTML = icon(playing ? 'pause' : 'play');
    cPlay.hidden = !!screenStream && !localShare?.v && !siteCtl();
  }

  // ---------- Oynatıcılar ----------
  const current = () => (state?.kind === 'yt' ? (ytReady ? yt.getCurrentTime() : 0) : file.currentTime || 0);
  const isPlaying = () => (state?.kind === 'yt' ? ytReady && yt.getPlayerState() === 1 : !file.paused);
  const expected = (s) => (s.pos || 0) + (s.playing ? Math.max(0, (now() - (s.at || now())) / 1000) : 0);
  const syncable = () => state && (state.kind === 'yt' || state.kind === 'file');

  async function ensureYT(id, start) {
    const YT = await loadYT();
    // Oynatıcı tek sefer kurulur; aynı anda gelen çağrılar hazır olmasını bekler
    if (ytReadyP) {
      await ytReadyP;
      if (ytId !== id) { ytId = id; yt.loadVideoById({ videoId: id, startSeconds: start }); }
      return;
    }
    ytId = id;
    await (ytReadyP = new Promise((res) => {
      yt = new YT.Player('ytPlayer', {
        videoId: id,
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1, start: Math.floor(start), autoplay: 1 },
        events: {
          onReady: () => { ytReady = true; res(); },
          onError: (e) => toast([101, 150].includes(e.data) ? 'Bu videonun sahibi başka sitelerde oynatılmasına izin vermiyor. Başka bir video dene.' : 'Video açılamadı.', 5000),
          onStateChange: (e) => {
            bufState(e.data === 3);
            onLocal(e.data === 1 ? 'play' : e.data === 2 ? 'pause' : e.data === 0 ? 'end' : null);
          },
        },
      });
    }));
  }
  function bufState(b) { if (b) { bufSince ||= Date.now(); readySince = 0; } else { bufSince = 0; readySince ||= Date.now(); } }

  function publish(patch) {
    if (!state) return;
    state = { ...state, ...patch, by: uid };
    set(live.ref('tv'), { ...state, at: serverTimestamp() });
    state.at = now();
    updateBar();
  }
  function onLocal(kind) {
    if (!kind || !syncable() || Date.now() < applyingUntil) return;
    if (kind === 'play' && !state.playing) publish({ playing: true, pos: current(), wait: null });
    else if (kind === 'play' && Math.abs(current() - expected(state)) > 2) publish({ playing: true, pos: current() }); // ileri/geri sarma
    else if (kind === 'pause' && state.playing) publish({ playing: false, pos: current() });
    else if (kind === 'end') publish({ playing: false, pos: current() });
  }
  file.onplay = () => onLocal('play');
  file.onpause = () => !file.ended && onLocal('pause');
  file.onseeked = () => { if (Date.now() >= applyingUntil && state) publish({ pos: file.currentTime, playing: !file.paused }); };
  file.onended = () => onLocal('end');
  file.onwaiting = () => bufState(true);
  file.onplaying = file.oncanplay = () => bufState(false);

  async function applyState(force = false) {
    const s = state;
    DECOR.tvOn = !!(s || screenStream);
    box.hidden = !(s || screenStream);
    box.classList.toggle('has-screen', !!screenStream);
    box.dataset.kind = s?.kind || '';
    updateBar();
    // Siteyi açanın uygulaması yayın yapamıyorsa (eski sürüm) ama bizimki yapabiliyorsa yayını biz üstleniriz:
    // ikimizde ayrı ayrı tarayıcı açılmaz, herkes aynı görüntüyü izler
    if (s?.kind === 'web' && !s.embed && !s.cast && s.by !== uid && app?.castStart && useNative(s)) { publish({ cast: 'wait' }); return applyState(); }
    const waiting = watchCast(s) && !screenStream;
    castCard.hidden = !waiting;
    if (waiting) {
      castT1.textContent = t(s.cast === 'no' ? '{name} ekran yayınına izin vermedi' : '{name} yayını başlatıyor…', { name: ctx.partnerName() });
      castT2.textContent = t(s.cast === 'no' ? 'Telefonundaki "Partnerime yayınla" düğmesine basması yeterli.' : 'Birazdan ikiniz de aynı görüntüyü izleyeceksiniz.');
    }
    if (!s || s.kind !== 'web' || !useNative(s)) closeNative();
    if (!s) {
      yt?.stopVideo?.(); file.pause(); file.removeAttribute('src'); web.removeAttribute('src');
      if (!screenStream) setCinema(false);
      return;
    }
    showWebHelp(s);
    if (s.kind === 'web') {
      yt?.pauseVideo?.(); file.pause();
      if (watchCast(s)) { closeNative(); web.removeAttribute('src'); return; }
      if (useNative(s)) { web.removeAttribute('src'); openNative(s.page || s.src); if (s.cast && s.by === uid && !castStream && !castAsked) startCast(); return; }
      if (s.blocked) { web.removeAttribute('src'); return; }
      web.referrerPolicy = s.embed ? 'strict-origin-when-cross-origin' : 'no-referrer';
      web.style.background = s.embed ? '#000' : '#fff';
      if (web.getAttribute('src') !== s.src) web.src = s.src;
      return;
    }
    web.removeAttribute('src');
    applyingUntil = Date.now() + 1200;
    const target = expected(s);
    if (s.kind === 'yt') {
      file.pause();
      await ensureYT(s.src, target);
      if (!ytReady || state !== s) return;
      if (force || Math.abs(yt.getCurrentTime() - target) > 1) yt.seekTo(target, true);
      if (s.playing) yt.playVideo(); else yt.pauseVideo();
    } else {
      yt?.pauseVideo?.();
      if (file.getAttribute('src') !== s.src) file.src = s.src;
      if (force || Math.abs(file.currentTime - target) > 1) { try { file.currentTime = target; } catch { /* henüz yüklenmedi */ } }
      if (s.playing) file.play().catch(() => (join.hidden = false)); else file.pause();
    }
    // Tarayıcı sesli otomatik oynatmayı engellediyse "İzlemeye katıl" düğmesi
    setTimeout(() => { join.hidden = !(state === s && s.playing && !isPlaying() && !bufSince); }, 1800);
  }

  /** Partner siteyi kendi telefonunda açıp yayınlıyor: burada site açılmaz, yayın gösterilir */
  const watchCast = (s) => s?.kind === 'web' && !s.embed && !!s.cast && s.by !== uid;
  function useNative(s) {
    if (!hasNative() || s?.kind !== 'web' || s.embed || watchCast(s)) return false;
    const p = parseLink(s.page || s.src);
    return !p?.drm || tryDrm;
  }
  function openNative(url) {
    nativeOn = true; nativeBar.hidden = false; box.classList.add('native');
    // Ayrı tarayıcı düz bir dikdörtgene oturur: odaya yakınlaşan sinema yerine hep sinema salonu düzeni
    if (cinema && !theater) setTheater(true, false);
    nbHost.textContent = (parseLink(url)?.host || '') + ' · ' + t('uygulamanın tarayıcısında');
    nbShare.hidden = true;
    if (url !== nativeLoaded) { nativeLoaded = url; nativeNav = url; nativeKey = ''; navQuiet = Date.now() + 4000; svLast = null; app.siteOpen(url); }
  }
  function closeNative() {
    if (!nativeOn) return;
    nativeOn = false; nativeLoaded = nativeNav = nativeKey = ''; nativeBar.hidden = true; box.classList.remove('native'); nativeHint.hidden = true; tryDrm = false;
    app?.castStop?.(); castFinish(); castAsked = false; nbCast.hidden = true;
    app?.siteClose?.();
  }
  /** İkinci tarayıcıda gezinip bulduğun sayfayı partnerine de aç */
  function shareNav(auto) {
    const p = parseLink(nativeNav);
    if (!p || !state) return;
    nativeLoaded = nativeNav; // kendi tarafın zaten bu sayfada
    publish({ kind: 'web', src: p.src, page: p.page || p.src, title: p.host, embed: !!p.embed, blocked: !!p.blocked, playing: false, pos: 0 });
    nbShare.hidden = true;
    set(live.ref('tvSv'), null);
    if (!auto) toast(t('Bu sayfa {name} için de açıldı', { name: ctx.partnerName() }));
  }
  function placeNative() {
    if (!nativeOn) return;
    nativeHint.hidden = cinema || full;
    const vis = !box.hidden && (cinema || full) && !box.classList.contains('away') && !document.querySelector('.modal:not([hidden])') && document.visibilityState === 'visible';
    const r = box.getBoundingClientRect();
    const key = vis ? [r.left, r.top + NBAR, r.width, r.height - NBAR].map(Math.round).join(',') : 'off';
    if (key === nativeKey) return;
    nativeKey = key;
    app.siteMove(r.left, r.top + NBAR, r.width, Math.max(1, r.height - NBAR), vis);
  }

  function showWebHelp(s) {
    const isWeb = s?.kind === 'web';
    const native = isWeb && (useNative(s) || watchCast(s));
    webCard.hidden = !(isWeb && s.blocked && !native);
    webHint.hidden = !(isWeb && !s.blocked && !s.embed && !native);
    if (!isWeb || native) return;
    const page = s.page || s.src;
    const tab = () => window.open(page, '_blank', 'noopener');
    const go = () => { set(live.ref('tv/count'), now() + 3500); };
    const shareBtn = ctx.call.canShareScreen ? h('button', { class: 'primary', html: `${icon('screen')} ${t('Ekranımı paylaş')}`, onclick: () => { tab(); setTimeout(() => ctx.toggleScreen(), 400); } }) : null;
    if (s.blocked) {
      webCard.innerHTML = '';
      webCard.append(h('div', {},
        h('h3', {}, s.title || s.host || ''),
        h('p', {}, 'Bu site kendi sayfası dışında gösterilmeye izin vermiyor, o yüzden TV\'de doğrudan açılamıyor.'),
        h('p', { class: 'small' }, ctx.call.canShareScreen
          ? 'En kolayı: siteyi bir sekmede aç, sonra o sekmeyi paylaş ve "Sekme sesini paylaş"ı işaretle. İkiniz de aynı görüntüyü görürsünüz.'
          : 'İkiniz de siteyi kendi uygulamanızda ya da sekmenizde açın, sonra "3-2-1" ile aynı anda başlatın.'),
        h('div', { class: 'row wrap center' }, shareBtn,
          hasNative() ? h('button', { class: 'primary', onclick: () => { tryDrm = true; applyState(); } }, 'Uygulamada yine de dene') : null,
          h('button', { onclick: tab }, 'Yeni sekmede aç'),
          h('button', { onclick: go }, '3-2-1 birlikte başlat'))));
    } else {
      webHint.innerHTML = '';
      webHint.append(h('span', {}, 'Boş görünüyorsa site gömülmeye izin vermiyordur.'),
        h('button', { class: 'link', onclick: tab }, 'Yeni sekmede aç'),
        shareBtn ? h('button', { class: 'link', onclick: shareBtn.onclick }, 'Ekranımı paylaş') : null,
        h('button', { class: 'link', onclick: () => (webHint.hidden = true), title: 'Kapat', html: icon('close') }));
    }
  }

  live.on('tv', (v) => {
    const prev = state;
    state = v;
    if (v && prev !== undefined && prev?.src !== v.src && v.by !== uid) toast(t(useNative(v) && !cinema ? '{name} TV\'de bir site açtı. Sinema modunda izleyebilirsin' : '{name} TV\'de bir şey açtı', { name: ctx.partnerName() }));
    if (v?.wait && v.wait !== uid && prev?.wait !== v.wait) toast(t('{name} tarafında video yükleniyor, birlikte bekliyorsunuz…', { name: ctx.partnerName() }), 3500);
    if (v?.count && v.count !== prev?.count) countdown(v.count);
    applyState();
  });
  live.on('tvPos', (v) => (positions = v || {}));

  // ---------- Senkron bekçisi ----------
  // Her saniye: (1) takılan taraf herkesi bekletir, hazır olunca devam ettirir; (2) kayma 1 sn'yi geçerse düzeltir;
  // (3) kendi konumunu yazar ki iki taraf arasındaki fark görünsün.
  let tick = 0;
  setInterval(() => {
    if (!syncable()) { cSync.textContent = ''; return; }
    tick++;
    const nowMs = Date.now();
    if (state.playing && bufSince && nowMs - bufSince > 2500 && !state.wait) {
      publish({ playing: false, pos: current(), wait: uid });
      toast('Bağlantın yavaş: video yüklenene kadar ikiniz de bekliyorsunuz', 3000);
    } else if (state.wait === uid && !state.playing && !bufSince && readySince && nowMs - readySince > 1500) {
      publish({ playing: true, pos: current(), wait: null });
      applyState(true);
    } else if (state.playing && !bufSince && nowMs > applyingUntil && Math.abs(current() - expected(state)) > 1) {
      applyState();
    }
    if (tick % 3 === 0) set(live.ref(`tvPos/${uid}`), { pos: +current().toFixed(2), at: now() });
    const pu = ctx.partnerUid(), pp = pu && positions[pu];
    if (state.wait) cSync.textContent = t('Bekleniyor…');
    else if (pp && state.playing && now() - pp.at < 10_000) {
      const theirs = pp.pos + (now() - pp.at) / 1000, diff = Math.abs(theirs - current());
      cSync.textContent = diff < 1 ? t('● Senkron') : t('↻ {n} sn fark, düzeltiliyor', { n: diff.toFixed(1) });
      cSync.className = 'csync ' + (diff < 1 ? 'ok' : 'warn');
    } else { cSync.textContent = state.playing ? '' : t('Durduruldu'); cSync.className = 'csync'; }
  }, 1000);

  function togglePlay() {
    if (localShare?.v) { localShare.v.paused ? localShare.v.play() : localShare.v.pause(); updateBar(); return; }
    if (siteCtl()) return siteCmd(svPos(), !svLast.s);
    if (!syncable()) return;
    publish({ playing: !state.playing, pos: current(), wait: null });
    applyState(true);
  }

  // Web sitesi modu için birlikte başlatma geri sayımı
  function countdown(at) {
    count.hidden = false;
    const step = () => {
      const left = Math.ceil((at - now()) / 1000);
      count.textContent = left > 0 ? left : t('Şimdi ▶ oynat!');
      nbCount.textContent = left > -2 ? count.textContent : '';
      if (left > -2) setTimeout(step, 200); else count.hidden = true;
    };
    step();
  }

  // ---------- Konum: salondaki TV'nin üstüne oturur ----------
  let camTick = 0;
  function place() {
    placeNative();
    if (box.hidden) return;
    const inSalon = game.me.scene === 'salon';
    const vol = Math.round((inSalon || cinema ? 1 : 0.25) * (muted ? 0 : userVol));
    micIcon();
    if (ytReady && yt.getVolume?.() !== vol) yt.setVolume(vol);
    file.volume = vol / 100;
    ctx.screenAudio.volume = (vol / 100) * liveBar.volume();
    box.classList.toggle('away', !inSalon && !full);
    box.classList.toggle('incinema', cinema);
    if (cinema && !(++camTick % 30)) syncCams();
    if (theater) return;
    if (full || !inSalon) return;
    const r = game.canvas.getBoundingClientRect();
    const [x, y, w, hh] = TV_RECT;
    Object.assign(box.style, { left: r.left + (x / W) * r.width + 'px', top: r.top + (y / H) * r.height + 'px', width: (w / W) * r.width + 'px', height: (hh / H) * r.height + 'px' });
  }

  // ---------- Telefondan / cihazdan paylaşım ----------
  async function shareFile() {
    const f = await new Promise((res) => { const i = h('input', { type: 'file', accept: 'video/*' }); i.onchange = () => res(i.files[0] || null); i.click(); });
    if (!f) return;
    stopLocal();
    const v = h('video', { class: 'sharesrc', playsInline: true, src: URL.createObjectURL(f) });
    document.body.append(v);
    try { await v.play(); } catch { toast('Video oynatılamadı.'); v.remove(); return; }
    let stream = v.captureStream?.() || v.mozCaptureStream?.();
    if (!stream?.getVideoTracks().length) {
      // iPhone: görüntü tuvalden, ses Web Audio'dan alınır
      const c = h('canvas', { width: 1280, height: 720 });
      const g = c.getContext('2d');
      const draw = () => { if (!localShare || localShare.v !== v) return; if (v.videoWidth) { c.width = v.videoWidth > 1280 ? 1280 : v.videoWidth; c.height = Math.round(c.width * v.videoHeight / v.videoWidth); g.drawImage(v, 0, 0, c.width, c.height); } setTimeout(draw, 33); };
      stream = c.captureStream(30);
      try {
        const ac = new AudioContext(), src = ac.createMediaElementSource(v), dest = ac.createMediaStreamDestination();
        src.connect(dest); src.connect(ac.destination);
        stream.addTrack(dest.stream.getAudioTracks()[0]);
      } catch { /* ses olmadan devam */ }
      localShare = { v, name: f.name.slice(0, 40) };
      draw();
    } else localShare = { v, name: f.name.slice(0, 40) };
    v.onended = () => toast('Video bitti');
    v.onplay = v.onpause = updateBar;
    await ctx.shareMedia(stream);
    setCinema(true);
  }
  async function shareCamera() {
    stopLocal();
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      localShare = { name: 'Kamera' };
      await ctx.shareMedia(s);
      setCinema(true);
    } catch { toast('Kamera açılamadı.'); }
  }
  function stopLocal() {
    if (!localShare) return;
    localShare.v?.pause(); localShare.v?.remove();
    localShare = null;
  }

  // ---------- Pencere ----------
  async function start(raw) {
    const p = parseLink(raw);
    if (!p) return toast('Link anlaşılamadı.');
    let title = p.kind === 'yt' ? t('YouTube videosu') : p.kind === 'web' ? p.host : decodeURIComponent(p.src.split('/').pop().split('?')[0]).slice(0, 40);
    if (p.kind === 'yt') {
      try { const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://youtu.be/' + p.src)}`); if (r.ok) title = (await r.json()).title || title; } catch { /* başlık olmasa da olur */ }
    }
    state = { kind: p.kind, src: p.src, title, playing: p.kind !== 'web', pos: p.start, by: uid };
    if (p.kind === 'web') Object.assign(state, { page: p.page, embed: !!p.embed, blocked: !!p.blocked });
    // Telefondaki uygulamada site yalnızca açanda açılır; partner onun yayınını izler
    if (p.kind === 'web' && !p.embed && hasNative() && app.castStart) state.cast = 'wait';
    svLast = null; set(live.ref('tvSv'), null); // önceki sitenin konumu yeni siteye uygulanmasın
    await set(live.ref('tv'), { ...state, at: serverTimestamp() });
    live.stat('movies');
    const rec = JSON.parse(localStorage.getItem('lr.tvRecent') || '[]').filter((x) => x.url !== raw.trim());
    localStorage.setItem('lr.tvRecent', JSON.stringify([{ url: raw.trim(), title }, ...rec].slice(0, 6)));
    closeSheet();
    setCinema(true);
    if (wantTheater()) setTheater(true, false);
    join.hidden = true;
    if (p.kind === 'yt') { await ensureYT(p.src, p.start); yt.playVideo(); } else applyState(true);
  }

  function open() {
    const body = openSheet({ title: 'TV · birlikte izle', iconName: 'tv' });
    const input = h('input', { placeholder: 'YouTube, video ya da site linki yapıştır', autocomplete: 'off', inputMode: 'url' });
    input.onkeydown = (e) => e.key === 'Enter' && start(input.value);
    const sharing = !!ctx.call.screenStream;
    body.append(
      state ? h('div', { class: 'nowplaying' },
        h('div', {}, h('small', {}, 'Şu an'), h('b', {}, state.title || '')),
        h('div', { class: 'row wrap' },
          h('button', { class: 'primary', onclick: () => { closeSheet(); setCinema(true); setTheater(true); } }, 'Sinema salonu'),
          h('button', { onclick: () => { closeSheet(); setCinema(true); setTheater(false); } }, 'Odada izle'),
          state.kind === 'web'
            ? h('button', { onclick: () => { set(live.ref('tv/count'), now() + 3500); closeSheet(); setCinema(true); } }, '3-2-1 birlikte başlat')
            : h('button', { onclick: () => { togglePlay(); closeSheet(); } }, state.playing ? 'Durdur' : 'Oynat'),
          h('button', { onclick: () => { set(live.ref('tv'), null); closeSheet(); } }, 'TV\'yi kapat'),
        )) : null,
      h('div', { class: 'row grow' }, input, h('button', { class: 'primary', onclick: () => start(input.value) }, 'Aç')),
      h('p', { class: 'small' }, 'YouTube ve video linkleri ikinizde aynı saniyede oynar; biri durdurunca, sarınca diğerinde de olur, kayarsa kendiliğinden düzelir. Vimeo, Twitch, Dailymotion, Google Drive, TikTok gibi sitelerin kendi oynatıcısı açılır; oynatmayı "3-2-1 birlikte başlat" ile aynı anda başlatın.'),
    );
    const rec = JSON.parse(localStorage.getItem('lr.tvRecent') || '[]');
    if (rec.length) body.append(h('div', { class: 'list' }, h('small', {}, 'Son açılanlar'), ...rec.map((r) => h('button', { class: 'item', onclick: () => start(r.url) }, r.title))));
    body.append(h('small', {}, isMobile ? 'Telefondan paylaş' : 'Paylaş'));
    if (sharing) body.append(h('button', { class: 'primary', onclick: () => { closeSheet(); stopLocal(); ctx.shareMedia(null); } }, 'Paylaşımı bitir'));
    else {
      body.append(h('div', { class: 'row wrap' },
        ctx.call.canShareScreen ? h('button', { html: `${icon('screen')} Ekranımı paylaş`, onclick: () => { closeSheet(); ctx.toggleScreen(); } }) : null,
        h('button', { html: `${icon('upload')} Galeriden video`, onclick: () => { closeSheet(); shareFile(); } }),
        h('button', { html: `${icon('cam')} Kamerayı TV'ye ver`, onclick: () => { closeSheet(); shareCamera(); } }),
      ));
      body.append(h('p', { class: 'small' }, ctx.call.canShareScreen
        ? 'Netflix, Disney+ gibi siteler için: "Ekranımı paylaş"ta sekmeyi seçip "Sekme sesini paylaş"ı işaretle.'
        : 'Telefon tarayıcıları tüm ekranı paylaştırmıyor; onun yerine telefondaki bir videoyu ya da kamerayı TV\'ye canlı gönderebilirsin.'));
    }
  }

  return {
    open,
    place,
    get active() { return !!state; },
    get playing() { return !!(state?.playing || screenStream || nativeOn); },
    remote: (on) => (on ? remote.open() : remote.toggle()),
    setScreen(stream) {
      screenStream = stream && stream.getVideoTracks().length ? stream : null;
      if (!screenStream) stopLocal();
      screen.srcObject = screenStream;
      if (screenStream) screen.play().catch(() => {});
      applyState();
    },
    cinema: setCinema,
    theater: setTheater,
  };
}
