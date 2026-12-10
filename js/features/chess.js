// Satranç: hobi köşesindeki masada ikiniz. Açılır pencere yok: masaya oturunca kamera yaklaşır, tahta ekranı kaplar
// (tabletop.js). Kendi rengin hep altta; dokun ya da sürükle, kurallı kareler noktayla görünür. Bot yok, ikiniz oynarsınız.
//
// live/{rid}/games/chess = {
//   w, b: uid (beyaz / siyah; her yeni oyunda renkler yer değiştirir), moves: ['e2e4', …] (UCI), round,
//   over: { kind: mate|stalemate|repetition|fifty|material|resign|agreed, winner: 'w'|'b'|null, by, at } | null,
//   offer: { kind: 'draw'|'undo', by, n } | null, score: { uid: puan } (galibiyet 1, beraberlik 0,5), at, by,
//   sel: { uid: kare } (seçili taş: partner hangi taşı düşündüğünü görür)
// }
// Hamle işlemle (transaction) eklenir: sırası olmayan, eski konuma göre ya da kuralsız hamle yazılamaz.
// Partner masada değilken de oynanır; hamle kaydedilir, partner gelince görür (oyun içi bildirim, masada altın ışık).
import { h, toast } from '../ui.js';
import { runTransaction, set, now } from '../fb.js';
import { t, lang, locale } from '../i18n.js';
import { R as rect, sprite } from '../art.js';
import { grain } from '../pix.js';
import { DECOR } from '../scenes.js';
import { sfx, confetti } from './juice.js';
import * as C from './chess-rules.js';

const FOCUS = [136, 72, 32, 68]; // kameranın yaklaştığı dünya dikdörtgeni: masa ve iki sandalye
const SQ = 16, FR = 8, BS = SQ * 8 + FR * 2; // tahta: 16 piksellik kareler + 8 piksel çerçeve = 144
const LIFT = 9; // dokunarak sürüklerken taş parmağın biraz üstünde durur

// ---------- Piksel taşlar (12×14, otomatik dış hat ile 14×16) ----------
// a ışık, b ana, c gölge, d taban, e ayrıntı (göz, taç taşı)
const ROWS = {
  P: ['............', '............', '............', '............', '.....ab.....', '....abbc....', '....abbc....', '.....bc.....', '....abbc....', '.....bc.....', '....abbc....', '...abbbbc...', '..abbbbbbc..', '..dddddddd..'],
  R: ['............', '............', '..ab.bb.bc..', '..abbbbbbc..', '..abbbbbbc..', '...abbbbc...', '...abbebc...', '...abbbbc...', '...abbbbc...', '...abbbbc...', '...abbbbc...', '..abbbbbbc..', '.abbbbbbbbc.', '.dddddddddd.'],
  N: ['............', '.....a.a....', '....abbbb...', '...abbbbbc..', '..abbebbbbc.', '.abbbbbbbbc.', 'abbbbbabbbc.', 'abbc.abbbbc.', '.cc.abbbbc..', '...abbbbbc..', '...abbbbbc..', '..abbbbbbc..', '.abbbbbbbbc.', '.dddddddddd.'],
  B: ['............', '.....ab.....', '.....bc.....', '....abbc....', '...abbebc...', '...abebbc...', '...abbbbc...', '....abbc....', '.....bc.....', '....abbc....', '.....bc.....', '...abbbbc...', '..abbbbbbc..', '..dddddddd..'],
  Q: ['.a...ab...c.', '.ab.abbc.bc.', '.abbbbbbbbc.', '..abbbbbbc..', '..abbebbbc..', '...abbbbc...', '....abbc....', '....abbc....', '...abbbbc...', '....abbc....', '....abbc....', '...abbbbc...', '..abbbbbbc..', '.dddddddddd.'],
  K: ['.....ab.....', '....abbc....', '.....bc.....', '...abbbbc...', '..abbbbbbc..', '..abbebbbc..', '...abbbbc...', '....abbc....', '....abbc....', '...abbbbc...', '....abbc....', '...abbbbc...', '..abbbbbbc..', '.dddddddddd.'],
};
const PAL = {
  w: [{ a: '#fffdf6', b: '#f0e3c6', c: '#c9a87c', d: '#a8865c', e: '#5a3c24' }, '#3b2416'],
  b: [{ a: '#9a7a60', b: '#54392a', c: '#3a271c', d: '#24170f', e: '#f0d6a8' }, '#0d0806'],
};
let SPR = null;
const sprites = () => (SPR ??= Object.fromEntries(Object.keys(ROWS).flatMap((k) => [[k, sprite(ROWS[k], ...PAL.w)], [k.toLowerCase(), sprite(ROWS[k], ...PAL.b)]])));

// Çerçevedeki koordinatlar için 3×5 piksel yazı
const GLYPH = {
  a: ['...', '.##', '#.#', '#.#', '.##'], b: ['#..', '##.', '#.#', '#.#', '##.'], c: ['...', '.##', '#..', '#..', '.##'], d: ['..#', '.##', '#.#', '#.#', '.##'],
  e: ['...', '.#.', '###', '#..', '.##'], f: ['.##', '#..', '##.', '#..', '#..'], g: ['...', '.##', '#.#', '.##', '##.'], h: ['#..', '##.', '#.#', '#.#', '#.#'],
  1: ['.#.', '##.', '.#.', '.#.', '###'], 2: ['##.', '..#', '.#.', '#..', '###'], 3: ['##.', '..#', '.#.', '..#', '##.'], 4: ['#.#', '#.#', '###', '..#', '..#'],
  5: ['###', '#..', '##.', '..#', '##.'], 6: ['.##', '#..', '##.', '#.#', '.#.'], 7: ['###', '..#', '.#.', '.#.', '.#.'], 8: ['.#.', '#.#', '.#.', '#.#', '.#.'],
};
const glyph = (g, ch, x, y, col) => GLYPH[ch]?.forEach((row, j) => [...row].forEach((c, i) => c === '#' && rect(g, x + i, y + j, 1, 1, col)));

// Hamle gösteriminde taş harfleri (dile göre)
const LETTERS = {
  tr: { K: 'Ş', Q: 'V', R: 'K', B: 'F', N: 'A' }, de: { K: 'K', Q: 'D', R: 'T', B: 'L', N: 'S' }, fr: { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' },
  es: { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' }, pt: { K: 'R', Q: 'D', R: 'T', B: 'B', N: 'C' },
};
const letters = () => LETTERS[lang] || { K: 'K', Q: 'Q', R: 'R', B: 'B', N: 'N' };
const arr = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : v && typeof v === 'object' ? Object.keys(v).sort((a, b) => a - b).map((k) => v[k]) : []);
const opp = (c) => (c === 'w' ? 'b' : 'w');

export function createChess(ctx, table) {
  const { live, uid } = ctx;
  const ref = () => live.ref('games/chess');
  let data = null, pos = C.replay([]), myColor = null, loaded = false;
  let view = null, myLast = null, seenOffer = '', selfCancel = false, bgCache = {};

  const pName = () => ctx.partnerName() || t('Partnerin');
  const ours = (d) => !!d && !!ctx.partnerUid() && [d.w, d.b].includes(uid) && [d.w, d.b].includes(ctx.partnerUid());
  const over = () => data?.over || null;
  const myTurn = () => !!data && !over() && !!myColor && pos.s.turn === myColor && !!ctx.partnerUid();

  live.on('games/chess', (v) => {
    const prevN = pos.played.length, prevOver = !!data?.over, prevOffer = data?.offer || null;
    data = v || null;
    pos = C.replay(arr(data?.moves));
    myColor = ours(data) ? (data.w === uid ? 'w' : 'b') : null;
    const n = pos.played.length;
    const fresh = loaded && n === prevN + 1;
    const mover = fresh ? C.colorOf(pos.last.piece) : null;
    DECOR.chess = { board: pos.s.b, myTurn: myTurn() };
    // Partnerin hamlesi geldi: masadaysan taş kayar ve ses çıkar; değilsen küçük bir haber
    if (fresh && mover && mover !== myColor && myColor) {
      if (view) view.arrive(pos.last);
      else if (document.visibilityState === 'visible') {
        toast(over() ? t('{name} satrançta son hamleyi yaptı. Sonuca bak: hobi köşesi.', { name: pName() }) : t('{name} satrançta oynadı: {move}. Sıra sende.', { name: pName(), move: lastSan() }), 4200);
        sfx.pop();
      }
    } else if (fresh && view && C.uci(pos.last) !== myLast) view.arrive(pos.last); // başka cihazdan kendi hamlen
    if (fresh) myLast = null;
    if (loaded && !prevOver && over()) ended();
    // Partnerden teklif (beraberlik, geri alma): masada değilsen haber ver
    const o = data?.offer;
    const ok = o ? `${o.kind}:${o.by}:${o.n}` : '';
    if (loaded && o && o.by !== uid && ok !== seenOffer && !view && document.visibilityState === 'visible') {
      toast(o.kind === 'draw' ? t('{name} satrançta beraberlik teklif ediyor.', { name: pName() }) : t('{name} satrançta son hamlesini geri almak istiyor.', { name: pName() }), 4200);
    }
    if (loaded && prevOffer?.by === uid && !o && !over() && n === prevN && view && !selfCancel) toast(t('{name} teklifini kabul etmedi.', { name: pName() }));
    if (!o) selfCancel = false;
    seenOffer = ok;
    loaded = true;
    view?.sync();
  });

  function lastSan() {
    const l = pos.last;
    return l ? C.san(l.before, l, letters()) : '';
  }
  function ended() {
    const o = over();
    if (!o || !view) return;
    if (o.winner && o.winner === myColor) { confetti(); sfx.badge(); }
    else if (!o.winner) sfx.done();
    else sfx.arrive();
  }

  // ---------- Yazma (hepsi işlemle) ----------
  function finish(cur, o) {
    cur.over = { ...o, at: now() };
    const sc = cur.score || {};
    if (o.winner) { const wu = cur[o.winner]; sc[wu] = (sc[wu] || 0) + 1; }
    else for (const u of [cur.w, cur.b]) sc[u] = (sc[u] || 0) + 0.5;
    cur.score = sc;
    cur.offer = null;
  }
  function newGame() {
    const p = ctx.partnerUid();
    if (!p) return;
    runTransaction(ref(), (cur) => {
      const mine = cur && [cur.w, cur.b].includes(uid) && [cur.w, cur.b].includes(p);
      if (mine && !cur.over) return; // süren (ya da yeni kurulmuş) oyun bozulmaz
      const swap = mine && cur.over; // her yeni oyunda renkler yer değiştirir
      return { w: swap ? cur.b : uid, b: swap ? cur.w : p, round: (mine ? cur.round || 0 : 0) + 1, score: mine ? cur.score || null : null, at: now(), by: uid };
    }).catch((e) => console.warn('satranç', e));
  }
  function play(m) {
    const n = pos.played.length, u = C.uci(m);
    myLast = u;
    runTransaction(ref(), (cur) => {
      if (!cur) return cur;
      const list = arr(cur.moves);
      if (list.length !== n || cur.over) return;
      const r0 = C.replay(list);
      if (cur[r0.s.turn] !== uid || !C.fromUci(r0.s, u, r0.moves)) return;
      const next = [...list, u], r1 = C.replay(next);
      cur.moves = next; cur.offer = null; cur.at = now(); cur.by = uid;
      if (r1.over) finish(cur, r1.over);
      return cur;
    }).then((r) => { if (!r.committed) { myLast = null; toast(t('Hamle kaydedilemedi; tahta yenilendi.')); view?.sync(); } })
      .catch(() => { myLast = null; toast(t('Bağlantı yok; hamle kaydedilemedi.')); view?.sync(); });
  }
  function resign() {
    runTransaction(ref(), (cur) => {
      if (!cur || cur.over) return;
      const mine = cur.w === uid ? 'w' : cur.b === uid ? 'b' : null;
      if (!mine) return;
      finish(cur, { kind: 'resign', winner: opp(mine), by: uid });
      return cur;
    });
  }
  function offer(kind) { if (data && !over()) set(live.ref('games/chess/offer'), { kind, by: uid, n: pos.played.length }); }
  function answer(yes) {
    if (!yes) { selfCancel = data?.offer?.by === uid; return set(live.ref('games/chess/offer'), null); }
    runTransaction(ref(), (cur) => {
      const o = cur?.offer;
      if (!o || o.by === uid || cur.over) return;
      const list = arr(cur.moves);
      if (o.n !== list.length) { cur.offer = null; return cur; } // arada hamle yapıldı: teklif düştü
      if (o.kind === 'draw') finish(cur, { kind: 'agreed', winner: null, by: uid });
      else {
        // Geri alma: isteyenin son hamlesine kadar geri gidilir (ardından cevap verildiyse o da geri alınır)
        const reqColor = cur.w === o.by ? 'w' : 'b', lastColor = (list.length - 1) % 2 === 0 ? 'w' : 'b';
        cur.moves = list.slice(0, Math.max(0, list.length - (lastColor === reqColor ? 1 : 2)));
        cur.offer = null;
      }
      return cur;
    });
  }

  // ---------- Masa başı görünümü ----------
  function open() {
    table.enter('chess', { scene: 'hobi', group: 'chess', focus: FOCUS, at: { x: 132, y: 114 }, mount });
  }

  function mount(stage, api) {
    const cv = h('canvas', { class: 'cboard', width: BS, height: BS });
    const g = cv.getContext('2d');
    const mkRow = () => {
      const r = { dot: h('span', { class: 'cdot' }), name: h('b'), note: h('span', { class: 'cnote' }), cap: h('canvas', { class: 'ccap', width: 2, height: 32 }), adv: h('span', { class: 'cadv' }), score: h('span', { class: 'cscore' }) };
      r.el = h('div', { class: 'crow' }, r.dot, r.name, r.note, r.cap, r.adv, r.score);
      return r;
    };
    const top = mkRow(), bot = mkRow();
    const wrap = h('div', { class: 'cwrap' }, top.el, cv, bot.el);
    stage.append(wrap);
    let k = 1, flip = false, sel = -1, targets = [], drag = null, promo = null, anim = null, raf = 0, sentSel = null;

    const disp = (sq) => (flip ? 63 - sq : sq);
    const sqXY = (sq) => { const d = disp(sq); return [FR + (d & 7) * SQ, FR + (d >> 3) * SQ]; };
    const sqAt = (ax, ay) => {
      const c = Math.floor((ax - FR) / SQ), r = Math.floor((ay - FR) / SQ);
      if (c < 0 || c > 7 || r < 0 || r > 7) return -1;
      return flip ? 63 - (r * 8 + c) : r * 8 + c;
    };
    const toArt = (e) => { const b = cv.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * BS, ((e.clientY - b.top) / b.height) * BS]; };

    function boardBg() {
      if (bgCache[flip]) return bgCache[flip];
      const c = h('canvas', { width: BS, height: BS }), q = c.getContext('2d');
      rect(q, 0, 0, BS, BS, '#24130a');
      rect(q, 1, 1, BS - 2, BS - 2, '#5a3420');
      grain(q, 1, 1, BS - 2, BS - 2, '#4c2b19', 5, 3);
      rect(q, 1, 1, BS - 2, 1, '#7c4c2e'); rect(q, 1, 1, 1, BS - 2, '#7c4c2e');
      rect(q, 1, BS - 2, BS - 2, 1, '#3a2112'); rect(q, BS - 2, 1, 1, BS - 2, '#3a2112');
      rect(q, FR - 1, FR - 1, SQ * 8 + 2, SQ * 8 + 2, '#21110a');
      for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
        const light = (r + f) % 2 === 0, x = FR + f * SQ, y = FR + r * SQ;
        rect(q, x, y, SQ, SQ, light ? '#efd4a2' : '#a96d40');
        grain(q, x, y, SQ, SQ, light ? '#e5c690' : '#9c6138', 11 + r * 8 + f, 3);
      }
      for (let i = 0; i < 8; i++) {
        glyph(q, 'abcdefgh'[flip ? 7 - i : i], FR + i * SQ + 7, FR + SQ * 8 + 2, '#d9b07a');
        glyph(q, String(flip ? i + 1 : 8 - i), 3, FR + i * SQ + 6, '#d9b07a');
      }
      return (bgCache[flip] = c);
    }

    function piece(p, x, y) { // (x, y): karenin sol üstü
      rect(g, x + 3, y + 14, 10, 1, 'rgba(24,12,4,0.3)'); rect(g, x + 4, y + 15, 8, 1, 'rgba(24,12,4,0.16)');
      g.drawImage(sprites()[p], x + 1, y - 1);
    }
    function mark(sq, col) { const [x, y] = sqXY(sq); rect(g, x, y, SQ, SQ, col); }
    function frameSq(sq, col) { const [x, y] = sqXY(sq); rect(g, x, y, SQ, 1, col); rect(g, x, y + SQ - 1, SQ, 1, col); rect(g, x, y + 1, 1, SQ - 2, col); rect(g, x + SQ - 1, y + 1, 1, SQ - 2, col); }

    function draw(ts = performance.now()) {
      g.setTransform(k, 0, 0, k, 0, 0);
      g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, BS, BS);
      g.drawImage(boardBg(), 0, 0);
      const b = pos.s.b, l = pos.last;
      if (l) { mark(l.from, 'rgba(255,206,72,0.36)'); mark(l.to, 'rgba(255,206,72,0.42)'); }
      if (pos.check || (over()?.kind === 'mate')) {
        const kq = C.kingSq(pos.s, pos.s.turn);
        if (kq >= 0) { mark(kq, 'rgba(255,72,48,0.42)'); const [x, y] = sqXY(kq); rect(g, x + 3, y + 3, SQ - 6, SQ - 6, 'rgba(255,120,80,0.35)'); }
      }
      const pSel = data?.sel?.[ctx.partnerUid()];
      if (Number.isInteger(pSel) && pSel >= 0 && pSel < 64 && b[pSel]) frameSq(pSel, ctx.partnerProfile()?.side === 'sun' ? '#ffd447' : '#9fd8ff');
      if (sel >= 0) { mark(sel, 'rgba(255,240,150,0.32)'); frameSq(sel, '#fcdf4b'); }
      // Taşlar (kayan ve sürüklenen taş yerinde çizilmez)
      const moving = new Set(anim ? anim.items.map((a) => a.to) : []);
      if (drag?.moved) moving.add(drag.from);
      for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
        const sq = flip ? 63 - (r * 8 + f) : r * 8 + f;
        if (b[sq] && !moving.has(sq)) piece(b[sq], FR + f * SQ, FR + r * SQ);
      }
      // Kurallı kareler: boşsa nokta, taş alınacaksa köşe üçgenleri
      const mine = myTurn();
      const dotCol = mine ? 'rgba(46,24,10,0.4)' : 'rgba(46,24,10,0.2)';
      for (const m of targets) {
        const [x, y] = sqXY(m.to);
        if (b[m.to] || m.ep) for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + SQ - 1, y, -1, 1], [x, y + SQ - 1, 1, -1], [x + SQ - 1, y + SQ - 1, -1, -1]]) {
          rect(g, Math.min(cx, cx + dx * 3), cy, 4, 1, dotCol); rect(g, Math.min(cx, cx + dx * 2), cy + dy, 3, 1, dotCol); rect(g, Math.min(cx, cx + dx), cy + dy * 2, 2, 1, dotCol);
        }
        else { rect(g, x + 6, y + 7, 4, 2, dotCol); rect(g, x + 7, y + 6, 2, 4, dotCol); }
      }
      // Kayan taşlar
      if (anim) {
        const e = Math.min(1, (ts - anim.t0) / anim.dur), q = 1 - (1 - e) ** 3;
        if (anim.cap && e < 0.6) { g.globalAlpha = 1 - e / 0.6; piece(anim.cap.p, ...anim.cap.at); g.globalAlpha = 1; }
        for (const a of anim.items) piece(a.p, a.fx + (a.tx - a.fx) * q, a.fy + (a.ty - a.fy) * q - Math.sin(q * Math.PI) * 3);
        if (e >= 1) anim = null;
      }
      // Sürüklenen taş: biraz büyüyen gölge, parmağın üstünde
      if (drag?.moved) {
        const lift = drag.touch ? LIFT : 2, cx = drag.x, cy = drag.y - lift;
        const hov = sqAt(cx, cy + 4);
        if (hov >= 0 && targets.some((m) => m.to === hov)) frameSq(hov, 'rgba(255,255,255,0.75)');
        rect(g, cx - 6, drag.y + 3, 12, 2, 'rgba(20,10,4,0.3)');
        g.drawImage(sprites()[b[drag.from]], cx - 7, cy - 12);
      }
      if (over()) rect(g, FR, FR, SQ * 8, SQ * 8, 'rgba(12,7,3,0.22)');
      // Terfi: hedef sütunda dört taş, tahtanın üstünde
      if (promo) {
        rect(g, 0, 0, BS, BS, 'rgba(10,6,3,0.5)');
        promo.rects = [];
        const [x, y0] = sqXY(promo.to), dir = y0 < BS / 2 ? 1 : -1;
        'QRBN'.split('').forEach((kind, i) => {
          const y = y0 + dir * i * SQ;
          rect(g, x - 1, y - 1, SQ + 2, SQ + 2, '#24130a'); rect(g, x, y, SQ, SQ, i % 2 ? '#fff0d0' : '#ffe7b8');
          piece(myColor === 'w' ? kind : kind.toLowerCase(), x, y);
          promo.rects.push([x, y, kind]);
        });
      }
    }
    const loop = () => { if (!raf) raf = requestAnimationFrame((ts) => { raf = 0; draw(ts); if (anim || drag) loop(); }); };

    function setSel(sq) {
      sel = sq;
      if (sq < 0) targets = [];
      else if (myTurn()) targets = pos.moves.filter((m) => m.from === sq);
      else if (myColor && !over()) targets = C.legal({ ...pos.s, turn: myColor, ep: -1 }).filter((m) => m.from === sq); // sıra sende değilken de düşünebilirsin
      else targets = [];
      if (data && ctx.partnerUid() && sentSel !== sq) { sentSel = sq; set(live.ref(`games/chess/sel/${uid}`), sq).catch(() => {}); }
      draw();
    }
    function tryMove(from, to, dropped) {
      if (!myTurn()) { api.status(t('Hamle sırası {name} tarafında.', { name: pName() }), 'warn'); setTimeout(syncStatus, 1800); return false; }
      const ms = pos.moves.filter((m) => m.from === from && m.to === to);
      if (!ms.length) return false;
      if (ms.length > 1) { promo = { from, to, ms, dropped }; draw(); return true; }
      commit(ms[0], dropped);
      return true;
    }
    function commit(m, dropped) {
      promo = null;
      if (!dropped) startAnim(m);
      (m.cap ? sfx.take : sfx.wood)();
      if (C.inCheck(C.make(pos.s, m))) setTimeout(() => sfx.check(), 130);
      setSel(-1);
      play(m);
    }
    function startAnim(m) {
      const [fx, fy] = sqXY(m.from), [tx, ty] = sqXY(m.to);
      const items = [{ p: m.promo || m.piece, fx, fy, tx, ty, to: m.to }];
      if (m.castle) {
        const rf = m.castle === 'K' ? m.to + 1 : m.to - 2, rt = m.castle === 'K' ? m.to - 1 : m.to + 1;
        const [a, b] = sqXY(rf), [c, d] = sqXY(rt);
        items.push({ p: m.piece === 'K' ? 'R' : 'r', fx: a, fy: b, tx: c, ty: d, to: rt });
      }
      const capSq = m.ep ? m.to + (C.colorOf(m.piece) === 'w' ? 8 : -8) : m.to;
      anim = { items, t0: performance.now(), dur: 230, cap: m.cap ? { p: m.cap, at: sqXY(capSq) } : null };
      loop();
    }

    cv.onpointerdown = (e) => {
      e.preventDefault();
      const [ax, ay] = toArt(e);
      if (promo) {
        const hit = promo.rects?.find(([x, y]) => ax >= x && ax < x + SQ && ay >= y && ay < y + SQ);
        if (hit) commit(promo.ms.find((m) => m.promo.toUpperCase() === hit[2]), promo.dropped);
        else { promo = null; draw(); }
        return;
      }
      const sq = sqAt(ax, ay);
      if (sq < 0) return setSel(-1);
      if (sel >= 0 && targets.some((m) => m.to === sq) && !(pos.s.b[sq] && C.colorOf(pos.s.b[sq]) === myColor)) { tryMove(sel, sq, false); return; }
      const p = pos.s.b[sq];
      if (p && myColor && C.colorOf(p) === myColor && !over()) {
        if (sel !== sq) { setSel(sq); sfx.lift(); }
        drag = { from: sq, x: ax, y: ay, sx: ax, sy: ay, moved: false, id: e.pointerId, touch: e.pointerType !== 'mouse' };
        try { cv.setPointerCapture(e.pointerId); } catch { /* sentetik olay */ }
        return;
      }
      setSel(-1);
    };
    cv.onpointermove = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const [ax, ay] = toArt(e);
      drag.x = ax; drag.y = ay;
      if (!drag.moved && Math.hypot(ax - drag.sx, ay - drag.sy) > 3) drag.moved = true;
      if (drag.moved) loop();
    };
    const up = (e, cancel) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag;
      drag = null;
      if (d.moved && !cancel) {
        const to = sqAt(d.x, d.y - (d.touch ? LIFT : 2) + 4);
        if (to >= 0 && to !== d.from && targets.some((m) => m.to === to)) { if (!tryMove(d.from, to, true)) draw(); return; }
        if (to !== d.from) setSel(-1);
      }
      draw();
    };
    cv.onpointerup = (e) => up(e, false);
    cv.onpointercancel = (e) => up(e, true);

    // ---------- Satırlar ve alt çubuk ----------
    function syncRows() {
      const p = ctx.partnerUid(), cap = C.captured(pos.s);
      const paint = (r, color, who) => {
        r.dot.className = 'cdot ' + (color || 'w');
        r.name.textContent = who === 'me' ? t('Sen') : pName();
        r.el.classList.toggle('turn', !!color && !over() && pos.s.turn === color && !!p);
        if (who === 'partner') {
          const at = ctx.partnerOnline() && ctx.game.seatGroup('partner') === 'chess';
          r.note.textContent = !p ? '' : at ? t('masada') : ctx.partnerOnline() ? t('evde') : t('çevrimdışı');
          r.note.className = 'cnote' + (at ? ' live' : '');
        } else r.note.textContent = '';
        // Bu kişinin aldığı taşlar (rakibin eksikleri) ve taş üstünlüğü
        const lost = color ? cap.lost[opp(color)] : [];
        const w = Math.max(1, lost.length ? 14 + (lost.length - 1) * 6 : 1), q = r.cap.getContext('2d');
        r.cap.width = w * 2; r.cap.height = 32; r.cap.style.width = (w * 18) / 16 + 'px';
        q.setTransform(2, 0, 0, 2, 0, 0); q.imageSmoothingEnabled = false;
        lost.forEach((kind, i) => q.drawImage(sprites()[color === 'w' ? kind.toLowerCase() : kind], i * 6, 0));
        r.cap.hidden = !lost.length;
        const adv = color ? (color === 'w' ? cap.score : -cap.score) : 0;
        r.adv.textContent = adv > 0 ? '+' + adv : '';
        const sc = data?.score?.[who === 'me' ? uid : p];
        r.score.textContent = sc ? t('{n} puan', { n: sc.toLocaleString(locale) }) : '';
      };
      paint(top, myColor ? opp(myColor) : 'b', 'partner');
      paint(bot, myColor || 'w', 'me');
    }
    function resultText(o) {
      const won = o.winner && o.winner === myColor, name = pName();
      switch (o.kind) {
        case 'mate': return won ? t('Şah mat! Kazandın.') : t('Şah mat. {name} kazandı.', { name });
        case 'resign': return o.by === uid ? t('Pes ettin. {name} kazandı.', { name }) : t('{name} pes etti. Kazandın!', { name });
        case 'agreed': return t('Beraberlikte anlaştınız.');
        case 'stalemate': return t('Pat: oynayacak hamle kalmadı, berabere.');
        case 'repetition': return t('Aynı konum üç kez oluştu: berabere.');
        case 'fifty': return t('50 hamledir taş alınmadı, piyon oynanmadı: berabere.');
        case 'material': return t('Mat edecek taş kalmadı: berabere.');
        default: return t('Oyun bitti.');
      }
    }
    function syncStatus() {
      const p = ctx.partnerUid(), o = over(), off = data?.offer, name = pName();
      if (!p) { api.status(t('Partnerin eve katılınca birlikte satranç oynayabilirsiniz.')); api.actions([]); return; }
      if (!myColor) { api.status(t('Masa hazırlanıyor…')); api.actions([]); return; }
      if (o) { api.status(resultText(o), 'ok'); api.actions([{ label: 'Yeni oyun', primary: true, onClick: newGame }]); return; }
      if (off && off.by !== uid && off.n === pos.played.length) {
        if (off.kind === 'draw') { api.status(t('{name} beraberlik teklif ediyor.', { name }), 'warn'); api.actions([{ label: 'Kabul et', primary: true, onClick: () => answer(true) }, { label: 'Reddet', onClick: () => answer(false) }]); }
        else { api.status(t('{name} son hamlesini geri almak istiyor.', { name }), 'warn'); api.actions([{ label: 'İzin ver', primary: true, onClick: () => answer(true) }, { label: 'Hayır', onClick: () => answer(false) }]); }
        return;
      }
      const mineMoved = pos.played.some((m) => C.colorOf(m.piece) === myColor);
      const pending = off && off.by === uid && off.n === pos.played.length;
      const acts = pending ? [{ label: 'Vazgeç', onClick: () => answer(false) }] : [
        mineMoved && { label: 'Geri al', onClick: () => offer('undo') },
        pos.played.length >= 2 && { label: 'Berabere', onClick: () => offer('draw') },
        { label: 'Pes et', confirm: 'Emin misin? Pes et', onClick: resign },
      ];
      api.actions(acts);
      if (pending) { api.status(t('Teklifin {name} tarafına iletildi.', { name })); return; }
      if (myTurn()) {
        const l = pos.last && C.colorOf(pos.last.piece) !== myColor ? t('{name}: {move}. ', { name, move: lastSan() }) : '';
        api.status(l + (pos.check ? t('Şah! Sıra sende.') : t('Sıra sende.')), 'turn');
      } else {
        const at = ctx.partnerOnline() && ctx.game.seatGroup('partner') === 'chess';
        api.status(at ? t('{name} düşünüyor…', { name }) : t('Hamle sırası {name} tarafında. Masaya gelince oynayacak; sen kalkabilirsin.', { name }));
      }
    }

    function resize() {
      const r = stage.getBoundingClientRect();
      const size = Math.max(180, Math.floor(Math.min(r.width - 4, r.height - 2 * 26 - 2 * 6 - 6, 760)));
      cv.style.width = cv.style.height = size + 'px';
      wrap.style.width = size + 'px';
      const nk = Math.max(1, Math.round((size * (devicePixelRatio || 1)) / BS));
      if (nk !== k || cv.width !== BS * nk) { k = nk; cv.width = cv.height = BS * k; }
      draw();
    }

    view = {
      sync() {
        flip = myColor === 'b';
        promo = promo && pos.s.b[promo.from] && myTurn() ? promo : null;
        if (drag && !(pos.s.b[drag.from] && C.colorOf(pos.s.b[drag.from]) === myColor)) drag = null;
        if (sel >= 0 && !(pos.s.b[sel] && C.colorOf(pos.s.b[sel]) === myColor)) setSel(-1);
        else if (sel >= 0) setSel(sel);
        syncRows(); syncStatus(); draw();
      },
      arrive(m) { // partnerin (ya da başka cihazdaki kendi) hamlen: taş kayar, ses çıkar
        startAnim(m);
        (m.cap ? sfx.take : sfx.wood)();
        if (pos.check) setTimeout(() => sfx.check(), 130);
      },
    };
    const tick = setInterval(() => { syncRows(); syncStatus(); }, 1500);
    if (ctx.partnerUid() && !ours(data)) newGame();
    resize();
    view.sync();

    return {
      resize,
      destroy() {
        clearInterval(tick); cancelAnimationFrame(raf);
        if (sentSel !== null && sentSel !== -1 && data) set(live.ref(`games/chess/sel/${uid}`), -1).catch(() => {});
        view = null;
      },
    };
  }

  return { open };
}
