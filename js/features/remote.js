// TV kumandası: kedi kulaklı (kızda pembe, erkekte mavi), odanın üstünde duran küçük pencere. Sinemada ve alt çubuktaki yansıtma düğmesiyle açılır.
// Ses düzeyi yalnızca bu cihazı etkiler; oynat, sar ve kapat ikinizde birden olur. Komutları tv.js verir (api).
import { h, icon } from '../ui.js';
import { t } from '../i18n.js';
import { sfx } from './juice.js';

/** api: info() → { on, title, playing, canSeek, canVol, vol, muted, theater, full, mic, headset, sharing, cinema } ve komutlar. */
export function createRemote(api) {
  const btn = (name, cls, html, fn) => h('button', { class: cls, title: name, html, onclick: async () => { press(); await fn(); sync(); } });
  const face = h('div', { class: 'rmface' }, h('i', { class: 'eye' }), h('i', { class: 'nose' }), h('i', { class: 'eye' }));
  const lcdT = h('b'), lcdS = h('span');
  const bars = h('div', { class: 'rmbars' }, ...Array.from({ length: 10 }, () => h('i')));
  const power = btn('TV\'yi kapat', 'rmpower', icon('power'), api.power);
  const play = btn('Oynat / durdur', 'rmok', icon('play'), api.play);
  const up = btn('Sesi yükselt', 'rmup', '+', () => api.volume(10)), down = btn('Sesi kıs', 'rmdown', '−', () => api.volume(-10));
  const back = btn('10 saniye geri', 'rmback', '−10', () => api.seek(-10)), fwd = btn('10 saniye ileri', 'rmfwd', '+10', () => api.seek(10));
  const mute = btn('Sessiz', '', icon('sound'), api.mute), sync1 = btn('Eşitle', '', icon('link'), api.sync);
  const theater = btn('Sinema salonu', '', icon('chat'), api.theater), full = btn('Sadece film (tam ekran)', '', icon('full'), api.full);
  const mic = btn('Mikrofon', '', icon('mic'), api.mic), headset = btn('Kulaklıktayım: ses boğulmaz', '', icon('headset'), api.headset);
  const heart = btn('Kalp', 'love', icon('heart'), api.heart);
  const rotate = api.rotate ? btn('Ekranı döndür (dikey/yatay)', '', icon('rotate'), api.rotate) : btn('3-2-1 birlikte başlat', 'txt', '3-2-1', api.count);
  const share = btn('Yansıt', 'rmtxt', '', api.share);
  const el = h('div', { class: 'remote', hidden: true, role: 'group', 'aria-label': t('TV kumandası') },
    h('i', { class: 'ear l' }), h('i', { class: 'ear r' }),
    h('div', { class: 'rmhead' }, power, face, h('button', { class: 'xclose', title: 'Kapat', html: icon('close'), onclick: () => close() })),
    h('div', { class: 'rmlcd' }, lcdT, h('div', {}, lcdS, bars)),
    h('div', { class: 'rmpad' }, up, back, play, fwd, down),
    h('div', { class: 'rmkeys' }, mute, sync1, theater, full, mic, headset, heart, rotate),
    h('div', { class: 'rmfoot' }, btn('Link aç', 'rmtxt', `${icon('globe')}<span>${t('Link aç')}</span>`, api.link), share));
  document.body.append(el);
  let timer = null, blink = null;
  function press() {
    sfx.lift(); navigator.vibrate?.(8);
    el.classList.add('press'); clearTimeout(blink); blink = setTimeout(() => el.classList.remove('press'), 180);
  }
  const lit = (b, on) => b.classList.toggle('on', !!on);
  function sync() {
    if (el.hidden) return;
    const s = api.info();
    el.classList.toggle('off', !s.on);
    el.classList.toggle('boy', !!s.boy); // kız karakterde pembe, erkek karakterde mavi
    lcdT.textContent = s.on ? s.title || 'TV' : t('TV kapalı');
    lcdS.textContent = !s.on ? t('Link aç ya da yansıt') : !s.canVol ? '' : s.muted ? t('Sessiz') : t('Ses');
    bars.hidden = !s.on || !s.canVol;
    [...bars.children].forEach((b, i) => b.classList.toggle('f', !s.muted && i < Math.round(s.vol / 10)));
    play.innerHTML = icon(s.playing ? 'pause' : 'play');
    play.disabled = back.disabled = fwd.disabled = !s.canSeek; sync1.disabled = !s.canSync;
    up.disabled = down.disabled = mute.disabled = !s.canVol;
    power.disabled = theater.disabled = full.disabled = !s.on;
    mute.innerHTML = icon(s.muted ? 'soundOff' : 'sound'); lit(mute, s.muted);
    mic.innerHTML = icon(s.mic ? 'mic' : 'micOff'); lit(mic, s.mic); lit(headset, s.headset); lit(theater, s.theater); lit(full, s.full);
    share.innerHTML = `${icon(s.sharing ? 'close' : s.canScreen ? 'screen' : 'upload')}<span>${t(s.sharing ? 'Bitir' : s.canScreen ? 'Yansıt' : 'Galeri')}</span>`;
  }
  function open() { el.hidden = false; sync(); clearInterval(timer); timer = setInterval(sync, 500); }
  function close() { el.hidden = true; clearInterval(timer); }
  return { open, close, sync, toggle: () => (el.hidden ? open() : close()), get isOpen() { return !el.hidden; } };
}
