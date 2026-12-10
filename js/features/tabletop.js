// Masa başı modu (satranç, yapboz; sonra diğer oyunlar): kişi masadaki sandalyeye oturur, kamera masaya yaklaşır,
// ardından masanın üstü ekranı kaplar. Açılır pencere yok: oyun odanın içinde, masanın üstünde oynanır.
// Alt çubuk sinemadakiyle aynı dilde: durum yazısı, oyunun düğmeleri, kalp, mikrofon, sohbet ve "Kalk".
// Onay isteyen düğmeler (pes et gibi) ikinci dokunuşta çalışır; tarayıcının onay kutusu hiç kullanılmaz.
import { h, icon } from '../ui.js';
import { t } from '../i18n.js';

export function createTabletop(ctx) {
  const { game } = ctx;
  let cur = null, watch = null, hideTimer = null, actsKey = '';

  const stage = h('div', { class: 'tstage' });
  const layer = h('div', { id: 'tableLayer', hidden: true }, stage);
  const status = h('div', { class: 'tstatus' });
  const acts = h('div', { class: 'tacts' });
  const micBtn = h('button', { title: 'Mikrofon', onclick: () => { ctx.toggleMic(); setTimeout(syncMic, 300); } });
  const syncMic = () => { micBtn.innerHTML = icon(ctx.call?.micOn ? 'mic' : 'micOff'); };
  const bar = h('div', { class: 'tablebar', hidden: true },
    h('div', { class: 'tinfo' }, status, acts),
    h('div', { class: 'cbtns' },
      h('button', { title: 'Kalp', class: 'love', html: icon('heart'), onclick: () => ctx.react('heart') }),
      micBtn,
      h('button', { title: 'Sohbet', html: icon('chat'), onclick: () => ctx.chat?.toggle() }),
      h('button', { class: 'tleave', onclick: () => leave() }, h('span', { class: 'icw', html: icon('logout') }), 'Kalk'),
    ));
  document.body.append(layer, bar);
  // Alt çubuğun yüksekliği değişince (düğmeler, iki satırlık durum) oyun alanı ona göre küçülür
  new ResizeObserver(() => { layer.style.setProperty('--tbar', bar.offsetHeight + 'px'); cur?.api?.resize?.(); }).observe(bar);
  addEventListener('resize', () => cur?.api?.resize?.());
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && cur && !document.querySelector('.modal:not([hidden])')) leave(); });

  /** Durum yazısı; tone: 'turn' (sıra sende), 'warn', 'ok'. */
  function setStatus(text, tone = '') {
    if (status.textContent !== text) status.textContent = text;
    status.className = 'tstatus' + (tone ? ' ' + tone : '');
  }
  /** Oyunun düğmeleri: { label, onClick, primary, disabled, confirm: 'Emin misin? …' }. Aynı liste tekrar gelirse dokunulmaz
   *  (yarım kalmış "emin misin" durumu sıfırlanmasın). */
  function setActions(list = []) {
    list = list.filter(Boolean);
    const key = list.map((a) => `${a.label}|${a.primary ? 1 : 0}|${a.disabled ? 1 : 0}`).join('·');
    if (key === actsKey) { [...acts.children].forEach((b, i) => (b._a = list[i])); return; }
    actsKey = key;
    acts.replaceChildren(...list.map((a) => {
      const b = h('button', { class: 'tpill' + (a.primary ? ' primary' : ''), disabled: !!a.disabled }, a.label);
      b._a = a;
      let armed = 0, timer = null;
      b.onclick = () => {
        const x = b._a;
        if (x.confirm && Date.now() - armed > 3000) {
          armed = Date.now(); b.textContent = t(x.confirm); b.classList.add('armed');
          clearTimeout(timer); timer = setTimeout(() => { b.textContent = t(x.label); b.classList.remove('armed'); }, 3000);
          return;
        }
        armed = 0; clearTimeout(timer); b.classList.remove('armed'); b.textContent = t(x.label);
        x.onClick();
      };
      return b;
    }));
  }

  /** id: oyun; o: { scene, group (sandalye grubu; ayakta oynanan masalarda null), focus [x,y,w,h], at {x,y} (masanın yanı),
   *  mount(stage, api) → { destroy, resize } } */
  function enter(id, o) {
    if (cur?.id === id) return;
    if (cur) leave(true);
    if (game.cinema) ctx.tv?.cinema(false);
    const far = Math.hypot(game.me.x - o.at.x, game.me.y - o.at.y) > 14;
    if (game.me.scene !== o.scene || (!o.group && far)) game.goto(o.scene, o.at.x, o.at.y);
    if (o.group && game.seatGroup() !== o.group) game.sit(o.group);
    clearTimeout(hideTimer);
    cur = { id, o, seated: !o.group || game.seatGroup() === o.group, api: null };
    game.setFocus(o.focus);
    document.body.classList.add('tabletop');
    stage.replaceChildren();
    stage.className = 'tstage ' + id;
    layer.hidden = false; bar.hidden = false;
    requestAnimationFrame(() => requestAnimationFrame(() => layer.classList.add('on')));
    actsKey = ''; setStatus(''); setActions([]); syncMic();
    layer.style.setProperty('--tbar', bar.offsetHeight + 'px');
    cur.api = o.mount(stage, { status: setStatus, actions: setActions, leave }) || {};
    watch = setInterval(() => {
      if (!cur) return;
      syncMic();
      // Kişi başka yoldan kalktıysa (odadan çıktı, başka etkinlik) masa da kapanır
      if (!cur.o.group) { // ayakta: odadan çıktıysa, bir yere oturduysa ya da masadan uzaklaştıysa
        if (game.me.scene !== cur.o.scene || game.seatGroup() || Math.hypot(game.me.x - cur.o.at.x, game.me.y - cur.o.at.y) > 30) leave(true);
        return;
      }
      if (game.seatGroup() === cur.o.group) cur.seated = true;
      else if (cur.seated || game.me.scene !== cur.o.scene) leave(true);
    }, 400);
  }

  function leave(quiet = false) {
    if (!cur) return;
    const c = cur;
    cur = null;
    clearInterval(watch); watch = null;
    try { c.api?.destroy?.(); } catch (e) { console.error(e); }
    layer.classList.remove('on');
    bar.hidden = true;
    document.body.classList.remove('tabletop');
    game.setFocus(null);
    if (!quiet && c.o.group && game.seatGroup() === c.o.group) game.stand();
    hideTimer = setTimeout(() => { layer.hidden = true; stage.replaceChildren(); }, 500);
  }

  return { enter, leave, get active() { return cur?.id || null; } };
}
