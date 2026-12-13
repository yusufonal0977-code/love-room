// Yılbaşı gecesi: balkonda geri sayım ve havai fişek, başka odadakine bir kez haber, kutlama yazısı ve sarılma önerisi.
// Zaman sunucu saatinden (now) ve profillerdeki saat dilimlerinden gelir; hesap midnight.js'te, çizim fireworks.js'te.
// Yerelde deneme: ?testsaat=2026-12-31T23:59:30 (bu cihazın saatiyle), isteğe bağlı &partnertz=America/New_York
import { h, icon } from '../ui.js';
import { now } from '../fb.js';
import { t } from '../i18n.js';
import { DECOR } from '../scenes.js';
import { midnights, showsAt, rockets, NOTICE, SHOW } from '../midnight.js';
import { skyPart } from '../fireworks.js';
import { sfx } from './juice.js';

const q = location.hostname === 'localhost' ? new URLSearchParams(location.search) : new URLSearchParams();
const test = q.get('testsaat'); // tarih ya da iki cihazı eşlemek için ms cinsinden kayma
const shift = test ? (/^-?\d+$/.test(test) ? +test : Date.parse(test) - Date.now()) : null;
const t0 = performance.now(), d0 = Date.now();
/** Ortak saat; yerel denemede test saati. */
export const clock = () => (shift === null ? now() : d0 + shift + performance.now() - t0);
export const testZone = q.get('partnertz');

const KEY = 'lr.yeniyil'; // haber verilen gece yarıları
const told = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };

export function createNewYear(ctx) {
  const myZone = ctx.tz;
  let mids = [], key = '', at = 0, shows = [], stamp = -1, card = null, cardAt = 0, pair = false;
  const heard = new Set(), greeted = new Set(), noticed = new Set(told());

  function refresh(ms) {
    const pz = testZone || ctx.partnerTz(), k = `${pz}`;
    if (k === key && Math.abs(ms - at) < 60_000) return;
    key = k; at = ms; mids = midnights(ms, myZone, pz);
  }
  /** O an balkonda gösterilecekler (her karede çağrılır). Etkinlik dışında boş. */
  function list() {
    if (!DECOR.xmas) return (shows = []);
    const f = performance.now();
    if (f - stamp < 8) return shows; // aynı karede bir kez
    stamp = f;
    const ms = clock(); refresh(ms);
    return (shows = showsAt(ms, mids));
  }
  /** Telefonda kadraj gösterinin olduğu yarıya doğru kayar (kişi yürümüyorken). */
  function focusX(x) {
    const s = shows[0];
    if (!s) return null;
    const [x0, w] = skyPart(s.side);
    return Math.max(x - 40, Math.min(x + 40, x0 + w / 2));
  }

  const onBalcony = () => ctx.game?.me.scene === 'balkon';
  const close = () => { card?.remove(); card = null; };
  const name = () => ctx.partnerName() || t('Partnerin');
  function open(id, cls, title, sub, ...btns) {
    close(); cardAt = id;
    card = h('div', { class: 'nycard ' + cls, role: 'status' },
      h('button', { class: 'xclose', title: t('Kapat'), 'aria-label': t('Kapat'), html: icon('close'), onclick: close }),
      h('div', { class: 'nytext' }, h('b', {}, title), sub && h('span', { class: 'small' }, sub)), h('div', { class: 'nybtns' }, ...btns));
    document.body.append(card);
  }
  function notice(m) {
    noticed.add(m.at);
    try { localStorage.setItem(KEY, JSON.stringify([...noticed].slice(-6))); } catch { /* gizli sekme */ }
    open(m.at, 'notice', t('Geri sayım balkonda'), m.side === 'partner' ? t('{name} birazdan yeni yıla giriyor.', { name: name() }) : t('Yeni yıl birazdan başlıyor.'),
      h('button', { class: 'primary', onclick: () => { close(); if (ctx.game.cinema) ctx.tv?.cinema(false); ctx.game.goto('balkon', 60, 104); } }, t('Balkona git')));
  }
  function greet(m) {
    greeted.add(m.at); pair = ctx.game.sameRoom();
    open(m.at, 'greet', t('Yeni yılınız kutlu olsun'), m.side === 'me' ? t('Senin tarafında yeni yıl başladı.') : m.side === 'partner' ? t('{name} tarafında yeni yıl başladı.', { name: name() }) : null,
      ...(pair ? [['hug', 'Sarıl'], ['kiss', 'Öp']].map(([k, label]) => h('button', { html: `${icon(k)} ${t(label)}`, onclick: () => { close(); ctx.touch(k); } })) : []));
  }

  function tick() {
    if (!DECOR.xmas || !ctx.game) return card && close();
    const ms = clock(); refresh(ms);
    const here = onBalcony(), busy = !!document.querySelector('.modal:not([hidden])');
    for (const m of mids) {
      const d = (ms - m.at) / 1000;
      if (d >= -NOTICE && d < 0 && !here && !busy && !card && !noticed.has(m.at)) notice(m);
      if (card && cardAt === m.at && (card.classList.contains('notice') ? here || d > SHOW : !here || d > 11 * 60)) close();
    }
    const live = list();
    for (const s of live) {
      if (s.phase !== 'count' && here && !greeted.has(s.at)) { greet(s); setTimeout(() => { if (card && cardAt === s.at) close(); }, SHOW * 1000); }
      if (!here || document.hidden) continue;
      const once = (id, fn) => { if (!heard.has(id)) { heard.add(id); fn(); } };
      if (s.phase === 'count') once(`${s.at}c${s.left}`, sfx.tick);
      else for (const r of rockets(s)) if (r.age >= 0 && r.age < 0.4) once(`${s.at}r${r.i}`, () => sfx.firework(r.seed / 1000));
    }
    // Partner balkona sonradan geldi ya da ayrıldı: öneri düğmeleri güncellensin
    if (card?.classList.contains('greet') && pair !== ctx.game.sameRoom()) { const m = live.find((x) => x.at === cardAt) || mids.find((x) => x.at === cardAt); if (m) greet(m); }
  }
  // Gece yarısına uzakken seyrek, yakınken sık bakılır
  let timer = 0;
  (function loop() {
    try { tick(); } catch (e) { console.error(e); }
    const ms = clock(), near = DECOR.xmas && mids.some((m) => { const d = (ms - m.at) / 1000; return d > -NOTICE - 10 && d < 11 * 60; });
    timer = setTimeout(loop, near ? 100 : 5000);
  })();
  return { list, focusX, stop: () => { clearTimeout(timer); close(); } };
}
