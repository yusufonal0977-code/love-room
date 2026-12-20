// Ortak fotoğraf yapbozu: hobi köşesindeki alçak masada, kendi fotoğrafınızdan. Açılır pencere yok: puflara oturunca
// keçe kaplı masa ekranı kaplar, parçalar tepsinin çevresine dağılır; ikiniz aynı anda parça taşırsınız, partnerin eli
// ve tuttuğu parça masada canlı görünür. Fotoğraf seçimi de masanın üstünde olur: fotoğraf tepsiye konur, albümdekiler
// keçenin kenarında polaroid gibi durur, parça sayısı ahşap pullarla seçilir.
//
// live/{rid}/games/puzzle = {
//   img (dataURL ya da https), aspect (yükseklik/genişlik), cols, rows, seed (kesim şekli), m (masa kenar payı),
//   from (albümden seçildiyse albüm anahtarı), by, at, round, doneAt,
//   pieces: [{ x, y, d (yerinde), z, by (yerleştiren), lock (tutan uid), lockAt }]
// }
// live/{rid}/games/puzzleHand/{uid} = { x, y, i (tutulan parça), ox, oy, t }   (yalnızca parça taşınırken)
// Koordinatlar "tepsi birimi": tepsi x 0..1, y 0..aspect; masa her yönde m kadar taşar. Ekranlar farklı olsa da
// parçalar ikinizde de aynı yerde durur.
import { h, icon, toast, pickImage, compressImage, loadImg, saveImage } from '../ui.js';
import { get, limitToLast, onDisconnect, query, runTransaction, serverTimestamp, set, update, now } from '../fb.js';
import { t } from '../i18n.js';
import { sprite } from '../art.js';
import { rng } from '../pix.js';
import { DECOR } from '../scenes.js';
import { storeImage } from './media.js';
import { sfx, confetti } from './juice.js';
import { TREND, IG, IG_ALL } from './share.js';

const FOCUS = [13, 70, 56, 50]; // kameranın yaklaştığı dünya dikdörtgeni: alçak masa ve puflar
const COUNTS = [12, 24, 48, 96];
const SNAP = 0.32; // parça hedefine (kendi boyunun bu oranı kadar) yaklaşınca yerine oturur
const LOCK_MS = 8000; // tutulan parçanın kilidi bu süre tazelenmezse düşer (bağlantısı kopan kişi parçayı bırakmış sayılır)
const HAND_MS = 6000; // partnerin parça tutan eli bu süre güncellenmezse masadan kalkar
const IDLE_MS = 2500; // parça tutmayan el (yalnızca dokunuş/imleç) bu süre sonra solarak kalkar
const SEND_MS = 50; // el ve parça konumu en fazla bu sıklıkla gönderilir
const ASPECT = [0.56, 1.78]; // çok uzun panoramalar ortadan kırpılır

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r4 = (v) => Math.round(v * 10000) / 10000;
const GAP = 0.03; // tepsiyle kenardaki parçalar arasındaki boşluk (tepsi birimi)
/** Parça sayısına en yakın, parçaları kareye en yakın ızgara. */
function grid(n, A) {
  let best = null;
  for (let cols = 2; cols <= 16; cols++) {
    const rows = Math.max(2, Math.round(n / cols)), pa = (A * cols) / rows;
    const score = Math.abs(Math.log(pa)) + (3 * Math.abs(cols * rows - n)) / n;
    if (!best || score < best.score) best = { cols, rows, score };
  }
  return { cols: best.cols, rows: best.rows };
}
/** Tepsinin dört yanındaki park yerleri (parça boyunda, biraz üst üste binebilir). */
function slots(cols, rows, A, m) {
  const pw = 1 / cols, ph = A / rows, sx = pw * 0.96, sy = ph * 0.96, out = [];
  const band = (x0, x1, y0, y1) => {
    if (x1 < x0 - 1e-9 || y1 < y0 - 1e-9) return;
    const nx = Math.floor((x1 - x0) / sx + 1e-9) + 1, ny = Math.floor((y1 - y0) / sy + 1e-9) + 1;
    const fx = nx > 1 ? (x1 - x0) / (nx - 1) : 0, fy = ny > 1 ? (y1 - y0) / (ny - 1) : 0;
    const cx = nx > 1 ? 0 : (x1 - x0) / 2, cy = ny > 1 ? 0 : (y1 - y0) / 2;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out.push([x0 + cx + i * fx, y0 + cy + j * fy]);
  };
  band(-m, 1 + m - pw, -m, -GAP - ph); // üst
  band(-m, 1 + m - pw, A + GAP, A + m - ph); // alt
  band(-m, -GAP - pw, -GAP, A + GAP - ph); // sol
  band(1 + GAP, 1 + m - pw, -GAP, A + GAP - ph); // sağ
  return out;
}
const marginMemo = new Map();
/** Bütün parçaların tepsinin çevresine sığdığı en dar masa kenarı. */
function margin(cols, rows, A) {
  const key = `${cols}|${rows}|${A}`;
  if (marginMemo.has(key)) return marginMemo.get(key);
  let m = GAP + Math.max(1 / cols, A / rows) + 0.005;
  while (slots(cols, rows, A, m).length < cols * rows && m < 1.5) m += 0.02;
  m = r4(m);
  marginMemo.set(key, m);
  return m;
}
/** Kulakların taşabileceği pay: masanın keçesi kenar payından bu kadar geniş çizilir. */
const tabPad = (cols, rows, A) => 0.3 * Math.max(1 / cols, A / rows);

// ---------- Kesim: klasik yapboz kulakları (her iç kenar tohumla rastgele, iki komşu parçada aynı) ----------
function cut(cols, rows, seed) {
  const r = rng(seed), J = 0.04;
  const mk = () => { const u = () => (r() * 2 - 1) * J; return { s: r() < 0.5 ? 1 : -1, a: u(), b: u(), c: u(), d: u(), e: u() }; };
  const H = [], V = [];
  for (let y = 1; y < rows; y++) { H[y] = []; for (let x = 0; x < cols; x++) H[y][x] = mk(); }
  for (let y = 0; y < rows; y++) { V[y] = []; for (let x = 1; x < cols; x++) V[y][x] = mk(); }
  return { cols, rows, H, V };
}
/** Kenarın denetim noktaları: l kenar boyunca 0..1, w dik yönde (parça boyu cinsinden; işaret kulağın yönü). */
function edgePts({ a, b, c, d, e, s }) {
  const T = 0.1;
  return [[0, 0], [0.2, a], [0.5 + b + d, -T + c], [0.5 - T + b, T + c], [0.5 - 2 * T + b - d, 3 * T + c], [0.5 + 2 * T + b - d, 3 * T + c],
    [0.5 + T + b, T + c], [0.5 + b + d, -T + c], [0.8, e], [1, 0]].map(([l, w]) => [l, w * s]);
}
function piecePath(cs, c, r, W, H) {
  const p = new Path2D();
  const seg = (pts, map, end) => {
    if (!pts) return p.lineTo(...end);
    const q = pts.map(([l, w]) => map(l, w));
    for (let i = 1; i < 10; i += 3) p.bezierCurveTo(...q[i], ...q[i + 1], ...q[i + 2]);
  };
  p.moveTo(0, 0);
  seg(r > 0 ? edgePts(cs.H[r][c]) : null, (l, w) => [l * W, w * H], [W, 0]);
  seg(c < cs.cols - 1 ? edgePts(cs.V[r][c + 1]) : null, (l, w) => [W + w * W, l * H], [W, H]);
  seg(r < cs.rows - 1 ? edgePts(cs.H[r + 1][c]).reverse() : null, (l, w) => [l * W, H + w * H], [0, H]);
  seg(c > 0 ? edgePts(cs.V[r][c]).reverse() : null, (l, w) => [w * W, l * H], [0, 0]);
  p.closePath();
  return p;
}
function scatter(cols, rows, A, m, seed) {
  const r = rng(seed ^ 0x5bd1e995), pw = 1 / cols, ph = A / rows, sl = slots(cols, rows, A, m);
  for (let i = sl.length - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; [sl[i], sl[j]] = [sl[j], sl[i]]; }
  return Array.from({ length: cols * rows }, (_, i) => {
    const [x, y] = sl.length ? sl[i % sl.length] : [-m, -m];
    return { x: r4(clamp(x + (r() - 0.5) * pw * 0.2, -m, 1 + m - pw)), y: r4(clamp(y + (r() - 0.5) * ph * 0.2, -m, A + m - ph)), d: 0, z: i };
  });
}
/** Seçilen fotoğrafı küçültür; çok uzunsa ortadan kırpar. Döndürür: { img (dataURL), aspect }. */
async function prepare(src) {
  const url = await compressImage(src, 1100, 0.84);
  const im = await loadImg(url);
  const w = im.naturalWidth, hh = im.naturalHeight, a = hh / w;
  if (a >= ASPECT[0] && a <= ASPECT[1]) return { img: url, aspect: r4(a) };
  const ta = clamp(a, ...ASPECT), cw = a > ta ? w : Math.round(hh / ta), ch = a > ta ? Math.round(w * ta) : hh;
  const c = h('canvas', { width: cw, height: ch });
  c.getContext('2d').drawImage(im, (w - cw) / 2, (hh - ch) / 2, cw, ch, 0, 0, cw, ch);
  return { img: c.toDataURL('image/jpeg', 0.84), aspect: r4(ch / cw) };
}

// Partnerin eli (piksel işaret parmağı; uç noktası sol üstte)
const HAND_ROWS = ['..ww......', '..ww......', '..ww......', '..wwwwww..', '..wwwwwww.', 'wwwwwwwwww', 'wwwwwwwwww', '.wwwwwwwww', '..wwwwwww.', '...wwwww..'];
const handSprites = {};
const handSprite = (side) => (handSprites[side] ??= sprite(HAND_ROWS, { w: side === 'sun' ? '#ffd447' : '#cfe8ff' }));

/** Bitmiş yapbozun paylaşım görseli (1080×1350, Instagram dikey): fotoğraf, ince parça ek yerleri, kısa yazı ve adres. */
async function shareCard(d, img) {
  const CW = 1080, CH = 1350, c = h('canvas', { width: CW, height: CH }), g = c.getContext('2d');
  const FONT = "'Pixelify Sans', 'Tajawal', system-ui, sans-serif";
  try { await document.fonts?.load(`72px 'Pixelify Sans'`); } catch { /* yazı tipi yoksa yedeği kullanılır */ }
  const bg = g.createLinearGradient(0, 0, 0, CH);
  bg.addColorStop(0, '#3a2416'); bg.addColorStop(1, '#120b06');
  g.fillStyle = bg; g.fillRect(0, 0, CW, CH);
  const glow = g.createRadialGradient(CW / 2, 640, 80, CW / 2, 640, 720);
  glow.addColorStop(0, 'rgba(255,214,150,0.16)'); glow.addColorStop(1, 'rgba(255,214,150,0)');
  g.fillStyle = glow; g.fillRect(0, 0, CW, CH);
  // Fotoğraf: 860'lık kutuya sığar, ahşap çerçeve ve gölge
  const A = d.aspect, box = 820;
  let w = box, hh = box * A;
  if (hh > box) { hh = box; w = box / A; }
  const x = (CW - w) / 2, y = 250 + (box - hh) / 2, rim = 26;
  g.save(); g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 50; g.shadowOffsetY = 24;
  g.fillStyle = '#4e2c1a'; g.fillRect(x - rim, y - rim, w + 2 * rim, hh + 2 * rim); g.restore();
  g.fillStyle = '#7a4a2c'; g.fillRect(x - rim + 5, y - rim + 5, w + 2 * rim - 10, hh + 2 * rim - 10);
  g.fillStyle = '#5e3822'; g.fillRect(x - 4, y - 4, w + 8, hh + 8);
  g.drawImage(img, x, y, w, hh);
  // Ek yerleri: aynı kesimle, çok hafif
  const cs = cut(d.cols, d.rows, d.seed | 0), PW = w / d.cols, PH = hh / d.rows;
  g.save(); g.beginPath(); g.rect(x, y, w, hh); g.clip();
  for (let i = 0; i < d.cols * d.rows; i++) {
    const col = i % d.cols, row = (i / d.cols) | 0, path = piecePath(cs, col, row, PW, PH);
    g.save(); g.translate(x + col * PW + 1, y + row * PH + 1); g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.16)'; g.stroke(path); g.restore();
    g.save(); g.translate(x + col * PW, y + row * PH); g.lineWidth = 2; g.strokeStyle = 'rgba(30,18,8,0.34)'; g.stroke(path); g.restore();
  }
  g.restore();
  // Yazılar
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillStyle = '#fcdf4b'; g.font = `600 38px ${FONT}`; g.fillText('Get Love Room', CW / 2, 110);
  g.fillStyle = '#fff6d8'; g.font = `700 72px ${FONT}`; g.fillText(t('Birlikte tamamladık'), CW / 2, 190);
  g.fillStyle = 'rgba(255,246,216,0.78)'; g.font = `500 42px ${FONT}`; g.fillText(t('{n} parçalık yapbozumuz', { n: d.cols * d.rows }), CW / 2, 1175);
  g.fillStyle = 'rgba(255,246,216,0.6)'; g.font = `500 34px ${FONT}`; g.fillText(`getloveroom.com  ·  ${TREND}`, CW / 2, 1270);
  return c.toDataURL('image/png');
}

export function createPuzzle(ctx, table) {
  const { live, uid } = ctx;
  const ref = (p = '') => live.ref('games/puzzle' + (p ? '/' + p : ''));
  let data = null, img = null, imgSrc = '', imgFail = false, cs = null, view = null, loaded = false;

  const pName = () => ctx.partnerName() || t('Partnerin');
  function list() {
    if (!data) return [];
    const v = data.pieces || {}, n = data.cols * data.rows, out = [];
    for (let i = 0; i < n; i++) out.push(v[i] || { x: -data.m, y: -data.m, d: 0, z: 0 });
    return out;
  }

  live.on('games/puzzle', (v) => {
    const prev = data, prevP = list();
    data = v && typeof v.img === 'string' && v.cols > 1 && v.rows > 1 && v.aspect > 0 && v.m > 0 ? v : null;
    const fresh = !!data && (!prev || prev.round !== data.round || prev.img !== data.img);
    if (!data) { cs = null; img = null; imgSrc = ''; imgFail = false; }
    else if (fresh) {
      cs = cut(data.cols, data.rows, data.seed | 0);
      DECOR.puzzle = null;
      loadImage();
      if (loaded && data.by !== uid && !view && document.visibilityState === 'visible') toast(t('{name} hobi köşesinde yeni bir yapboz başlattı.', { name: pName() }), 4200);
    }
    // Son iki parça aynı anda yerleşse de bitiş bir kez yazılır
    if (data && !data.doneAt && list().every((p) => p.d)) runTransaction(ref('doneAt'), (x) => x || now()).catch(() => {});
    if (view && data && !fresh) list().forEach((p, i) => { if (p.d && prevP[i] && !prevP[i].d && p.by !== uid) view.snapFx(i); });
    if (loaded && data && !fresh && !prev?.doneAt && data.doneAt) completed();
    refreshMini();
    loaded = true;
    view?.sync(fresh);
  });

  async function loadImage() {
    const src = data.img;
    imgSrc = src; img = null; imgFail = false;
    let im = null;
    try { im = await loadImg(src); } catch { im = null; }
    if (imgSrc !== src) return;
    img = im; imgFail = !im;
    refreshMini();
    view?.imageReady();
  }
  /** Odadaki masanın üstü: tepside yerleşen parçalar resmin kendisiyle, kutu kapağında resmin küçüğü. */
  function refreshMini() {
    if (!data) { DECOR.puzzle = null; return; }
    const P = list(), left = P.filter((p) => !p.d).length;
    let canvas = null, thumb = DECOR.puzzle?.thumb || null;
    if (img) {
      canvas = DECOR.puzzle?.canvas || h('canvas', { width: 16, height: 8 });
      const q = canvas.getContext('2d');
      q.clearRect(0, 0, 16, 8); q.drawImage(img, 0, 0, 16, 8);
      q.fillStyle = '#d9c7a0';
      P.forEach((p, i) => {
        if (p.d) return;
        const c = i % data.cols, r = (i / data.cols) | 0;
        const x0 = Math.floor((c * 16) / data.cols), x1 = Math.floor(((c + 1) * 16) / data.cols), y0 = Math.floor((r * 8) / data.rows), y1 = Math.floor(((r + 1) * 8) / data.rows);
        q.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
      });
      if (!thumb) { thumb = h('canvas', { width: 9, height: 6 }); thumb.getContext('2d').drawImage(img, 0, 0, 9, 6); }
    }
    DECOR.puzzle = { canvas, thumb: img ? thumb : null, left };
  }
  function completed() {
    if (view) view.celebrate();
    else if (document.visibilityState === 'visible') toast(t('Yapboz tamamlandı! Hobi köşesindeki masaya bak.'), 4200);
  }

  function open() {
    table.enter('puzzle', { scene: 'hobi', group: 'puzzle', focus: FOCUS, at: { x: 40, y: 118 }, mount });
  }

  // ---------- Masa başı görünümü ----------
  function mount(stage, api) {
    const cv = h('canvas', { class: 'pzcanvas' });
    const g = cv.getContext('2d');
    const hit = h('canvas', { width: 1, height: 1 }).getContext('2d');
    const tray = h('button', { class: 'pztray', hidden: true, onclick: () => upload() });
    const chips = h('div', { class: 'pzchips', hidden: true });
    const polaRow = h('div', { class: 'pzpolarow' });
    const polas = h('div', { class: 'pzpolas', hidden: true }, polaRow);
    stage.append(cv, tray, chips, polas);
    const newSetup = () => ({ img: null, aspect: 0.75, n: 24, from: null });
    let sw = 1, sh = 1, dpr = 1, base = 1, zoom = 1, panX = 0, panY = 0, renderedBase = 0;
    let R = null; // { W, H, pad, k, cvs, paths, tray, done }: ekrana göre hazırlanmış parça resimleri
    let lastTs = 0, mine = null, pinch = null, pan = null, raf = 0, lastTap = 0, sparks = [], shineAt = 0, busy = false;
    let setup = data ? null : newSetup(), album = null, hands = {}, added = 0, hung = 0, sharing = false;
    let hint = localStorage.getItem('lr.pzHint') !== '0';
    const pointers = new Map(), pHand = { x: 0, y: 0, on: false };
    let lastCursorSend = 0;
    const handRef = live.ref(`games/puzzleHand/${uid}`);
    onDisconnect(handRef).remove();
    const offHands = live.on('games/puzzleHand', (v) => { hands = v || {}; loop(); });
    // Kurulum (fotoğraf ve parça sayısı) ikinizde ortak: biri seçince diğerinin masasında da aynısı görünür
    const setupRef = live.ref('games/puzzleSetup');
    let setupSeen = 0, cursor = null, cursorAt = 0;
    const pushSetup = async () => {
      if (!ctx.partnerUid()) return;
      if (!setup) return set(setupRef, null).catch(() => {});
      const s0 = setup;
      if (s0.img && s0.img.startsWith('data:') && !s0.from) { const url = await storeImage(s0.img); if (setup === s0 && s0.img.startsWith('data:')) s0.img = url; }
      if (setup !== s0) return;
      set(setupRef, { img: s0.img || null, aspect: s0.aspect, n: s0.n, from: s0.from || null, by: uid, at: now() }).catch(() => {});
    };
    const offSetup = live.on('games/puzzleSetup', (v) => {
      if (!v || v.by === uid) { if (!v && setup && data && setupSeen) { setupSeen = 0; setup = null; placeSetup(); fit(); syncStatus(); } return; }
      if ((v.at || 0) <= setupSeen || now() - (v.at || 0) > 15 * 60_000) return;
      setupSeen = v.at;
      if (mine) drop();
      setup = { img: typeof v.img === 'string' ? v.img : null, aspect: v.aspect > 0 ? v.aspect : 0.75, n: COUNTS.includes(v.n) ? v.n : 24, from: v.from || null };
      R = null; zoom = 1; panX = panY = 0;
      if (!album) loadAlbum();
      showSetup();
    });

    // Geometri: tepsi birimi → ekran
    const geo = () => (setup || !data ? { A: setup?.aspect || 0.75, M: 0.36, E: 0.06 } : { A: data.aspect, M: data.m, E: tabPad(data.cols, data.rows, data.aspect) });
    const S = () => base * zoom;
    const tableRect = () => { const G = geo(), k = G.M + G.E; return { x: -k, y: -k, w: 1 + 2 * k, h: G.A + 2 * k }; };
    const ox = () => { const T = tableRect(); return (sw - T.w * S()) / 2 - T.x * S() + panX; };
    const oy = () => { const T = tableRect(); return (sh - T.h * S()) / 2 - T.y * S() + panY; };
    const toScreen = (u, v) => [ox() + u * S(), oy() + v * S()];
    const toUnits = (x, y) => [(x - ox()) / S(), (y - oy()) / S()];
    const local = (e) => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };

    // ---------- Parça resimleri ----------
    function renderAll() {
      R = null;
      if (!data || !img || !cs || setup) return;
      const { cols, rows } = data, pw = 1 / cols, ph = data.aspect / rows;
      const W = Math.max(24, Math.min(240, Math.round(pw * base * dpr * 1.6))), H = Math.max(16, Math.round((W * ph) / pw));
      const pad = Math.ceil(Math.max(W, H) * 0.36) + 4;
      const paths = [];
      for (let i = 0; i < cols * rows; i++) paths.push(piecePath(cs, i % cols, (i / cols) | 0, W, H));
      R = { W, H, pad, k: img.naturalWidth / (cols * W), cvs: [], paths, tray: h('canvas', { width: cols * W, height: rows * H }), done: new Set() };
      renderedBase = base;
      syncTray();
    }
    function drawImgPart(q, c, r) {
      const { W, H, pad, k } = R;
      q.drawImage(img, (c * W - pad) * k, (r * H - pad) * k, (W + 2 * pad) * k, (H + 2 * pad) * k, -pad, -pad, W + 2 * pad, H + 2 * pad);
    }
    function pieceCanvas(i) {
      if (R.cvs[i]) return R.cvs[i];
      const { W, H, pad } = R, c = i % data.cols, r = (i / data.cols) | 0, path = R.paths[i];
      const pc = h('canvas', { width: W + 2 * pad, height: H + 2 * pad }), q = pc.getContext('2d');
      q.translate(pad, pad);
      q.save(); q.shadowColor = 'rgba(20,10,0,0.45)'; q.shadowBlur = Math.max(2, W * 0.08); q.shadowOffsetX = W * 0.012; q.shadowOffsetY = Math.max(1, W * 0.04);
      q.fillStyle = '#5a4430'; q.fill(path); q.restore();
      q.save(); q.clip(path); drawImgPart(q, c, r);
      const bw = Math.max(1, W * 0.03);
      q.lineWidth = bw * 2;
      q.translate(bw * 0.6, bw * 0.6); q.strokeStyle = 'rgba(255,255,255,0.36)'; q.stroke(path);
      q.translate(-bw * 1.2, -bw * 1.2); q.strokeStyle = 'rgba(0,0,0,0.3)'; q.stroke(path);
      q.restore();
      q.lineWidth = Math.max(0.8, W * 0.012); q.strokeStyle = 'rgba(40,24,10,0.5)'; q.stroke(path);
      return (R.cvs[i] = pc);
    }
    /** Yerine oturan parçalar tepsi katmanına bir kez düz çizilir (gölgesiz, ince ek yeri görünür). */
    function syncTray() {
      if (!R) return;
      const P = list(), q = R.tray.getContext('2d');
      if (P.some((p, i) => !p.d && R.done.has(i))) { q.clearRect(0, 0, R.tray.width, R.tray.height); R.done.clear(); }
      P.forEach((p, i) => {
        if (!p.d || R.done.has(i)) return;
        R.done.add(i);
        const c = i % data.cols, r = (i / data.cols) | 0;
        q.save(); q.translate(c * R.W, r * R.H); q.save(); q.clip(R.paths[i]); drawImgPart(q, c, r); q.restore();
        q.lineWidth = Math.max(0.6, R.W * 0.01); q.strokeStyle = 'rgba(40,24,10,0.24)'; q.stroke(R.paths[i]); q.restore();
        R.cvs[i] = null; // gölgeli kopyası artık gerekmez
      });
    }

    // ---------- Çizim ----------
    let felt = null;
    function feltPattern() {
      if (felt) return felt;
      const c = h('canvas', { width: 64, height: 64 }), q = c.getContext('2d'), r = rng(42);
      q.fillStyle = '#2e6a4e'; q.fillRect(0, 0, 64, 64);
      for (let i = 0; i < 900; i++) { q.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)'; q.fillRect((r() * 64) | 0, (r() * 64) | 0, 1, 1); }
      return (felt = g.createPattern(c, 'repeat'));
    }
    const rr = (x, y, w, hh, rad) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, hh, rad); else g.rect(x, y, w, hh); };
    function drawTable() {
      const T = tableRect(), [X0, Y0] = toScreen(T.x, T.y), w = T.w * S(), hh = T.h * S();
      const rim = clamp(S() * 0.035, 8, 18);
      g.save(); g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = 26; g.shadowOffsetY = 12;
      g.fillStyle = '#4e2c1a'; rr(X0 - rim, Y0 - rim, w + 2 * rim, hh + 2 * rim, rim); g.fill(); g.restore();
      g.fillStyle = '#7a4a2c'; rr(X0 - rim + 2, Y0 - rim + 2, w + 2 * rim - 4, hh + 2 * rim - 4, rim - 2); g.fill();
      g.fillStyle = '#5e3822'; rr(X0 - 2, Y0 - 2, w + 4, hh + 4, 5); g.fill();
      g.fillStyle = feltPattern(); rr(X0, Y0, w, hh, 4); g.fill();
      const gr = g.createRadialGradient(X0 + w / 2, Y0 + hh / 2, Math.min(w, hh) * 0.25, X0 + w / 2, Y0 + hh / 2, Math.max(w, hh) * 0.72);
      gr.addColorStop(0, 'rgba(255,230,170,0.06)'); gr.addColorStop(1, 'rgba(0,0,0,0.34)');
      g.fillStyle = gr; rr(X0, Y0, w, hh, 4); g.fill();
      // Tepsi: hafif gömük karton
      const G = geo(), [tx, ty] = toScreen(0, 0), tw = S(), th = G.A * S();
      g.fillStyle = 'rgba(0,0,0,0.28)'; rr(tx - 5, ty - 3, tw + 10, th + 10, 6); g.fill();
      g.fillStyle = '#b89a66'; rr(tx - 5, ty - 5, tw + 10, th + 10, 6); g.fill();
      g.fillStyle = '#e6d6b2'; g.fillRect(tx, ty, tw, th);
      g.fillStyle = 'rgba(90,60,30,0.18)'; g.fillRect(tx, ty, tw, 3); g.fillRect(tx, ty, 3, th);
      return [tx, ty, tw, th];
    }
    function drawPiece(i, u, v, lifted) {
      const pc = pieceCanvas(i), f = S() / data.cols / R.W, [x, y] = toScreen(u, v);
      if (lifted) { g.save(); g.shadowColor = 'rgba(0,0,0,0.38)'; g.shadowBlur = 14; g.shadowOffsetY = 9; }
      const s = lifted ? 1.05 : 1, cx = x + S() / data.cols / 2, cy = y + (S() * data.aspect) / data.rows / 2;
      g.drawImage(pc, cx + (x - R.pad * f - cx) * s, cy + (y - R.pad * f - cy) * s, pc.width * f * s, pc.height * f * s);
      if (lifted) g.restore();
    }
    function drawHand(x, y, a = 1) {
      g.globalAlpha = a;
      const hs = handSprite(ctx.partnerProfile()?.side === 'sun' ? 'sun' : 'moon'), z = 2;
      g.imageSmoothingEnabled = false;
      g.drawImage(hs, Math.round(x - 3 * z), Math.round(y - z), hs.width * z, hs.height * z);
      g.imageSmoothingEnabled = true;
      g.font = '600 12px "Pixelify Sans", sans-serif'; g.textBaseline = 'top';
      const label = pName(), lw = g.measureText(label).width + 10, ly = y + hs.height * z;
      g.fillStyle = 'rgba(18,15,9,0.82)'; rr(x - 4, ly, lw, 18, 6); g.fill();
      g.fillStyle = '#fff6d8'; g.fillText(label, x + 1, ly + 3);
      g.globalAlpha = 1;
    }
    function partnerHand() {
      const p = ctx.partnerUid(), hd = p && hands[p];
      return hd && now() - (hd.t || 0) < (hd.i >= 0 ? HAND_MS : IDLE_MS) ? hd : null;
    }
    function draw(ts = performance.now()) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, sw, sh);
      const [tx, ty, tw, th] = drawTable();
      const dt = Math.min(100, Math.max(1, ts - (lastTs || ts - 16))); lastTs = ts;
      let more = !!mine || sparks.length > 0 || (shineAt && ts - shineAt < 1700);
      const playing = !!data && !setup;
      if (playing && img) {
        if (hint && !data.doneAt) { g.globalAlpha = 0.17; g.drawImage(img, tx, ty, tw, th); g.globalAlpha = 1; }
        if (R) g.drawImage(R.tray, tx, ty, tw, th);
      }
      if (playing && R) {
        const P = list(), hd = partnerHand();
        const pHeld = hd && hd.i >= 0 && P[hd.i] && !P[hd.i].d ? hd.i : -1;
        const order = P.map((_, i) => i).filter((i) => !P[i].d && i !== mine?.i && i !== pHeld).sort((a, b) => (P[a].z || 0) - (P[b].z || 0));
        for (const i of order) drawPiece(i, P[i].x, P[i].y, false);
        // Partnerin eli yumuşakça izler; tuttuğu parça elinin altında
        if (hd) {
          if (!pHand.on) { pHand.x = hd.x; pHand.y = hd.y; pHand.on = true; }
          const k = 1 - Math.exp(-dt / 45); // zamana bağlı yumuşatma: her ekran hızında aynı akıcılık
          pHand.x += (hd.x - pHand.x) * k; pHand.y += (hd.y - pHand.y) * k;
          if (Math.abs(hd.x - pHand.x) > 0.0005 || Math.abs(hd.y - pHand.y) > 0.0005) more = true;
          if (pHeld >= 0) drawPiece(pHeld, pHand.x + (hd.ox || 0), pHand.y + (hd.oy || 0), true);
          const age = now() - (hd.t || 0), a = hd.i >= 0 ? 1 : clamp((IDLE_MS - age) / 600, 0, 1);
          if (a < 1) more = true;
          drawHand(...toScreen(pHand.x, pHand.y), a);
        } else pHand.on = false;
        if (mine) drawPiece(mine.i, mine.px, mine.py, true);
      }
      // Kıvılcımlar (parça yerine oturunca)
      sparks = sparks.filter((s) => ts - s.t0 < s.life);
      for (const s of sparks) {
        const e = (ts - s.t0) / s.life, x = Math.round(s.x + s.vx * e), y = Math.round(s.y + s.vy * e - 10 * e);
        g.globalAlpha = 1 - e; g.fillStyle = s.c;
        g.fillRect(x - 1, y - 1, 3, 3); g.fillRect(x, y - 3, 1, 7); g.fillRect(x - 3, y, 7, 1);
      }
      g.globalAlpha = 1;
      // Bitince resmin üstünden ışık geçer
      if (shineAt && ts - shineAt < 1700) {
        const e = (ts - shineAt) / 1700, x = tx - tw * 0.6 + e * tw * 2.2;
        g.save(); g.beginPath(); g.rect(tx, ty, tw, th); g.clip();
        const gr = g.createLinearGradient(x - tw * 0.25, ty, x + tw * 0.25, ty + th);
        gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,248,220,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(tx, ty, tw, th); g.restore();
      }
      return more;
    }
    const loop = () => { if (!raf) raf = requestAnimationFrame((ts) => { raf = 0; if (draw(ts)) loop(); }); };
    const paint = () => { if (draw()) loop(); };

    // ---------- Fotoğraf seçimi (masanın üstünde: tepsi, pullar, polaroidler) ----------
    function placeSetup() {
      const on = !!setup;
      tray.hidden = chips.hidden = !on;
      polas.hidden = !on || !album?.length;
      if (!on) return;
      const G = geo(), [tx, ty] = toScreen(0, 0), tw = S(), th = G.A * S(), band = (G.M + G.E) * S();
      Object.assign(tray.style, { left: `${tx}px`, top: `${ty}px`, width: `${tw}px`, height: `${th}px` });
      Object.assign(chips.style, { left: `${tx + tw / 2}px`, top: `${ty - band / 2}px` });
      const ph = clamp(band - 16, 34, 84);
      Object.assign(polas.style, { left: `${tx - band + 10}px`, width: `${tw + 2 * band - 20}px`, top: `${ty + th + band / 2}px`, height: `${ph + 10}px` });
      polas.style.setProperty('--ph', `${ph}px`);
    }
    function buildSetup() {
      const has = !!setup.img;
      tray.classList.toggle('has', has);
      tray.replaceChildren(...(has
        ? [h('img', { src: setup.img, alt: '' }), h('span', { class: 'pzchange' }, 'Değiştir')]
        : [h('span', { class: 'pzicon', html: icon('upload') }), h('b', {}, 'Fotoğrafınızı tepsiye koyun'), h('small', {}, album?.length ? 'Dokunup yükle ya da aşağıdaki albümden seç' : 'Dokunup telefonundan ya da bilgisayarından seç')]));
      chips.replaceChildren(...COUNTS.map((n) => h('button', { class: 'pzchip' + (n === setup.n ? ' sel' : ''), onclick: () => { setup.n = n; buildSetup(); syncStatus(); pushSetup(); } }, n)), h('small', {}, 'parça'));
      polaRow.replaceChildren(...(album || []).map((it, i) => h('button', { class: 'pola' + (setup.from === it.key ? ' sel' : ''), style: `--r:${((i * 37) % 9) - 4}deg`, onclick: () => choose(it.img, it.key) }, h('img', { src: it.img, alt: '', loading: 'lazy' }))));
      placeSetup();
    }
    function showSetup() { buildSetup(); fit(); syncStatus(); }
    async function loadAlbum() {
      album = [];
      try {
        const snap = await get(query(live.ref('album'), limitToLast(8)));
        const items = [];
        snap.forEach((c) => { const v = c.val(); if (typeof v?.img === 'string') items.unshift({ key: c.key, img: v.img }); });
        album = items;
      } catch { album = []; }
      if (setup) showSetup();
    }
    async function choose(src, from = null) {
      if (busy || !setup) return;
      busy = true; syncStatus();
      try {
        const p = await prepare(src);
        if (setup) Object.assign(setup, { img: p.img, aspect: p.aspect, from });
      } catch (e) {
        toast(e?.message === 'heic' ? t('Bu fotoğraf HEIC biçiminde, açılamadı. Kamera ayarlarından JPEG seç ya da başka bir fotoğraf dene.') : t('Bu fotoğraf açılamadı. Başka bir fotoğraf dene.'), 4200);
      }
      busy = false;
      if (setup) { showSetup(); pushSetup(); }
    }
    async function upload() { const f = await pickImage(); if (f) choose(f); }
    function openSetup() {
      if (mine) drop();
      setup = newSetup();
      R = null; zoom = 1; panX = panY = 0;
      if (!album) loadAlbum();
      showSetup();
      pushSetup();
    }
    function cancelSetup() {
      setup = null;
      set(setupRef, null).catch(() => {});
      placeSetup(); fit(); syncStatus();
    }
    async function start() {
      if (!setup?.img || busy) return;
      busy = true; syncStatus();
      const s0 = setup, { cols, rows } = grid(s0.n, s0.aspect), m = margin(cols, rows, s0.aspect), seed = (Math.random() * 2 ** 31) | 0;
      try {
        const url = await storeImage(s0.img);
        await set(ref(), { img: url, aspect: s0.aspect, cols, rows, seed, m, from: s0.from || null, by: uid, at: now(), round: (data?.round || 0) + 1, pieces: scatter(cols, rows, s0.aspect, m, seed), doneAt: null });
        set(live.ref('games/puzzleHand'), null).catch(() => {});
        set(setupRef, null).catch(() => {});
      } catch (e) { console.warn('yapboz', e); toast(t('Yapboz kaydedilemedi; internetini kontrol edip tekrar dene.')); }
      busy = false;
      syncStatus();
    }

    // ---------- Dokunma: parça tut, taşı, bırak; boş keçede kaydır, iki parmakla yakınlaştır ----------
    function pick(u, v) {
      const P = list(), hd = partnerHand(), pw = 1 / data.cols, ph = data.aspect / data.rows;
      const free = (i) => !P[i].d && i !== hd?.i && !(P[i].lock && P[i].lock !== uid && now() - (P[i].lockAt || 0) < LOCK_MS);
      const order = P.map((_, i) => i).filter(free).sort((a, b) => (P[b].z || 0) - (P[a].z || 0));
      for (const i of order) {
        const lx = ((u - P[i].x) / pw) * R.W, ly = ((v - P[i].y) / ph) * R.H;
        if (lx >= -R.pad && ly >= -R.pad && lx <= R.W + R.pad && ly <= R.H + R.pad && hit.isPointInPath(R.paths[i], lx, ly)) return i;
      }
      // Küçük parçalarda parmak tam tutturamazsa biraz geniş bir alan da sayılır
      for (const i of order) if (u >= P[i].x - pw * 0.12 && u <= P[i].x + pw * 1.12 && v >= P[i].y - ph * 0.12 && v <= P[i].y + ph * 1.12) return i;
      return -1;
    }
    function sendHand() {
      if (!ctx.partnerUid()) return;
      const idle = !mine && cursor && performance.now() - cursorAt < IDLE_MS;
      set(handRef, mine ? { x: r4(mine.px - mine.ox), y: r4(mine.py - mine.oy), i: mine.i, ox: r4(mine.ox), oy: r4(mine.oy), t: now() } : idle ? { x: r4(cursor[0]), y: r4(cursor[1]), i: -1, t: now() } : null).catch(() => {});
    }
    function release(msg) {
      if (!mine) return;
      clearInterval(mine.keep); mine = null;
      sendHand();
      if (msg) toast(msg);
      loop();
    }
    function grab(i, u, v, id) {
      const p = list()[i];
      const held = (mine = { i, id, ox: p.x - u, oy: p.y - v, px: p.x, py: p.y, sentAt: 0, keep: 0 });
      sfx.lift();
      sendHand();
      runTransaction(ref(`pieces/${i}`), (q) => {
        if (!q) return q;
        if (q.d || (q.lock && q.lock !== uid && now() - (q.lockAt || 0) < LOCK_MS)) return;
        q.lock = uid; q.lockAt = now();
        return q;
      }).then((r) => { if (!r.committed && mine === held) release(t('{name} bu parçayı tutuyor.', { name: pName() })); }).catch(() => {});
      // Uzun süre tutulan parçanın kilidi ve el tazelenir
      held.keep = setInterval(() => {
        if (mine !== held) return clearInterval(held.keep);
        update(ref(`pieces/${i}`), { lockAt: now() }).catch(() => {});
        sendHand();
      }, 2500);
      loop();
    }
    function drop() {
      const m = mine;
      if (!m) return;
      mine = null; clearInterval(m.keep);
      const i = m.i, c = i % data.cols, r = (i / data.cols) | 0, pw = 1 / data.cols, ph = data.aspect / data.rows, tx = c * pw, ty = r * ph;
      if (Math.hypot((m.px - tx) / pw, (m.py - ty) / ph) < SNAP) {
        update(ref(`pieces/${i}`), { x: r4(tx), y: r4(ty), d: 1, by: uid, z: 0, lock: null, lockAt: null }).catch(() => {});
        sfx.snap();
        const [sx, sy] = toScreen(tx + pw / 2, ty + ph / 2), t0 = performance.now();
        for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; sparks.push({ x: sx, y: sy, vx: Math.cos(a) * 34, vy: Math.sin(a) * 26, t0, life: 520, c: k % 2 ? '#fcdf4b' : '#fff6d8' }); }
      } else {
        const z = Math.max(0, ...list().map((p) => p.z || 0)) + 1;
        update(ref(`pieces/${i}`), { x: r4(m.px), y: r4(m.py), z, lock: null, lockAt: null }).catch(() => {});
      }
      sendHand();
      loop();
    }
    function clampPan() {
      if (zoom <= 1.001) { zoom = 1; panX = panY = 0; return; }
      const T = tableRect(), mx = Math.max(0, (T.w * S() - sw) / 2 + 60), my = Math.max(0, (T.h * S() - sh) / 2 + 60);
      panX = clamp(panX, -mx, mx); panY = clamp(panY, -my, my);
    }
    function zoomAt(z, sx, sy) {
      const [u, v] = toUnits(sx, sy);
      zoom = clamp(z, 1, 4);
      const [nx, ny] = toScreen(u, v);
      panX += sx - nx; panY += sy - ny;
      clampPan();
    }
    cv.onpointerdown = (e) => {
      if (setup) return;
      e.preventDefault();
      try { cv.setPointerCapture(e.pointerId); } catch { /* sentetik olay */ }
      const [x, y] = local(e);
      pointers.set(e.pointerId, { x, y });
      if (pointers.size === 2 && !mine) {
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: zoom };
        pan = null;
        return;
      }
      if (pointers.size > 1) return;
      if (data && R && !data.doneAt) {
        const [u, v] = toUnits(x, y), i = pick(u, v);
        cursor = [u, v]; cursorAt = performance.now();
        if (i >= 0) return grab(i, u, v, e.pointerId);
      }
      const tn = performance.now();
      if (tn - lastTap < 320 && zoom > 1) { zoom = 1; panX = panY = 0; loop(); }
      lastTap = tn;
      pan = { id: e.pointerId, x, y, px: panX, py: panY };
    };
    cv.onpointermove = (e) => {
      const [x, y] = local(e);
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x, y });
      if (pinch && pointers.size >= 2) {
        const [a, b] = [...pointers.values()];
        zoomAt(pinch.z * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d), (a.x + b.x) / 2, (a.y + b.y) / 2);
        return loop();
      }
      if (mine && e.pointerId === mine.id) {
        const [u, v] = toUnits(x, y), G = geo(), pw = 1 / data.cols, ph = G.A / data.rows;
        mine.px = clamp(u + mine.ox, -G.M, 1 + G.M - pw); mine.py = clamp(v + mine.oy, -G.M, G.A + G.M - ph);
        const tn = performance.now();
        cursor = [u, v]; cursorAt = tn;
        if (tn - mine.sentAt > SEND_MS) { mine.sentAt = tn; sendHand(); }
        return loop();
      }
      // Parça tutmadan masada gezinen parmak ya da imleç de partnerde el olarak görünür
      if (!setup && data && !pinch) {
        cursor = toUnits(x, y); const tn = performance.now(); cursorAt = tn;
        if (tn - lastCursorSend > SEND_MS) { lastCursorSend = tn; sendHand(); }
      }
      if (pan && e.pointerId === pan.id && zoom > 1) { panX = pan.px + (x - pan.x); panY = pan.py + (y - pan.y); clampPan(); loop(); }
    };
    const up = (e) => {
      pointers.delete(e.pointerId);
      if (pinch && pointers.size < 2) pinch = null;
      if (pan?.id === e.pointerId) pan = null;
      if (mine && e.pointerId === mine.id) drop();
    };
    cv.onpointerleave = (e) => { if (e.pointerType === 'mouse' && !mine) { cursor = null; sendHand(); } };
    cv.onpointerup = up;
    cv.onpointercancel = up;
    cv.onwheel = (e) => {
      if (setup || !data) return;
      e.preventDefault();
      const [x, y] = local(e);
      zoomAt(zoom * Math.exp(-e.deltaY * 0.0015), x, y);
      loop();
    };

    // ---------- Alt çubuk ----------
    function syncStatus() {
      const name = pName();
      if (setup) {
        const gr = grid(setup.n, setup.aspect), unfinished = data && !data.doneAt;
        api.status(busy ? t('Fotoğraf hazırlanıyor…') : setup.img ? t('{n} parça olacak. Hazır olunca başlatın.', { n: gr.cols * gr.rows }) : t('Yapboz yapmak istediğiniz fotoğrafı seçin.'));
        api.actions([
          data && { label: 'Vazgeç', onClick: cancelSetup },
          { label: 'Başlat', primary: true, disabled: !setup.img || busy, confirm: unfinished ? 'Emin misin? Şu anki yapboz kapanır' : null, onClick: start },
        ]);
        return;
      }
      if (!data) return;
      if (!img) {
        api.status(imgFail ? t('Bu yapbozun fotoğrafı açılamadı.') : t('Fotoğraf yükleniyor…'), imgFail ? 'warn' : '');
        api.actions(imgFail ? [{ label: 'Yeni yapboz', primary: true, onClick: openSetup }] : []);
        return;
      }
      const P = list(), n = P.length, done = P.filter((p) => p.d).length;
      if (data.doneAt) {
        const a = P.filter((p) => p.by === uid).length;
        const msg = !ctx.partnerUid() || a === n ? t('Tamamlandı!') : a === 0 ? t('Tamamlandı! Parçaların hepsini {name} yerleştirdi.', { name }) : t('Tamamlandı! {a} parçayı sen, {b} parçayı {name} yerleştirdi.', { a, b: n - a, name });
        api.status(msg, 'ok');
        api.actions([
          { label: 'Paylaş', primary: true, disabled: sharing, onClick: shareIt },
          !data.from && added !== data.round && { label: 'Albüme ekle', onClick: addAlbum },
          hung === data.round ? { label: 'Salona asıldı', disabled: true, onClick: () => {} } : { label: 'Salona as', confirm: DECOR.frames?.salon1 ? 'Emin misin? Eski tablo kalkar' : null, onClick: hang },
          { label: 'Yeni yapboz', onClick: openSetup },
        ]);
        return;
      }
      const p = ctx.partnerUid(), here = !!p && ctx.partnerOnline() && ctx.game.seatGroup('partner') === 'puzzle';
      api.status(t('{done}/{n} parça yerinde', { done, n }) + (p ? ' · ' + (here ? t('{name} masada', { name }) : t('{name} masada değil', { name })) : ''), here ? 'ok' : '');
      api.actions([
        { label: hint ? 'İpucu: açık' : 'İpucu: kapalı', onClick: () => { hint = !hint; localStorage.setItem('lr.pzHint', hint ? '1' : '0'); syncStatus(); loop(); } },
        { label: 'Yeni yapboz', onClick: openSetup },
      ]);
    }
    /** Paylaş: görseli hazırlar, açıklamayı panoya kopyalar, telefonun paylaşım menüsünü açar (bilgisayarda indirir). */
    async function shareIt() {
      if (!data || !img || sharing) return;
      sharing = true; syncStatus();
      try {
        const url = await shareCard(data, img), name = 'getloveroom-yapboz.png';
        const caption = `${t('Kendi fotoğrafımızdan yapbozu birlikte tamamladık.')} ${TREND} #GetLoveRoom ${IG_ALL} ${t('Siz de kendi evinizi kurun:')} https://getloveroom.com`;
        navigator.clipboard?.writeText(caption).then(() => toast(t("Açıklama kopyalandı: Instagram'da yapıştır, {ig} etiketi hazır", { ig: IG }), 4000)).catch(() => {});
        live.stat?.('shares');
        if (window.LoveRoomApp?.shareImage) window.LoveRoomApp.shareImage(url, caption, name);
        else {
          let done = false;
          try {
            const file = new File([await (await fetch(url)).blob()], name, { type: 'image/png' });
            if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text: caption }); done = true; }
          } catch (e) { if (e?.name === 'AbortError') done = true; }
          if (!done) { await saveImage(url, name); toast(t('Görsel indirildi, açıklama kopyalandı')); }
        }
      } catch (e) { console.warn('yapboz paylaşım', e); toast(t('Görsel hazırlanamadı.')); }
      sharing = false; syncStatus();
    }
    async function addAlbum() {
      if (!data || added === data.round) return;
      added = data.round; syncStatus();
      try { await ctx.photos.addToAlbum(data.img, t('Yapbozumuz')); toast(t('Albüme eklendi.')); } catch { added = 0; syncStatus(); toast(t('Albüme eklenemedi; internetini kontrol et.')); }
    }
    async function hang() {
      if (!data) return;
      const round = data.round;
      try {
        await set(live.ref('frames/salon1'), { img: data.img, by: uid, at: serverTimestamp() });
        hung = round; syncStatus();
        toast(t('Salondaki tabloya asıldı.'));
      } catch { toast(t('Tabloya asılamadı; internetini kontrol et.')); }
    }

    function fit() {
      const b = stage.getBoundingClientRect();
      sw = Math.max(1, b.width); sh = Math.max(1, b.height);
      dpr = Math.min(3, devicePixelRatio || 1);
      const cw = Math.round(sw * dpr), ch = Math.round(sh * dpr);
      if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
      const T = tableRect(), rim = 22;
      base = Math.max(10, Math.min((sw - rim * 2) / T.w, (sh - rim * 2) / T.h));
      clampPan();
      if (!setup && data && img && (!R || Math.abs(base - renderedBase) / renderedBase > 0.2)) renderAll();
      placeSetup();
      paint();
    }

    view = {
      sync(fresh) {
        if (fresh) {
          if (mine) { clearInterval(mine.keep); mine = null; }
          setup = null; R = null; zoom = 1; panX = panY = 0;
          placeSetup(); fit();
        }
        if (!data && !setup) { setup = newSetup(); if (!album) loadAlbum(); showSetup(); }
        if (R) syncTray();
        const q = mine && list()[mine.i];
        if (mine && (!data || !q || q.d || (q.lock && q.lock !== uid))) { clearInterval(mine.keep); mine = null; sendHand(); }
        syncStatus(); loop();
      },
      imageReady() { if (!setup) renderAll(); syncStatus(); loop(); },
      snapFx(i) {
        if (setup || !data) return;
        const pw = 1 / data.cols, ph = data.aspect / data.rows, c = i % data.cols, r = (i / data.cols) | 0;
        const [sx, sy] = toScreen(c * pw + pw / 2, r * ph + ph / 2), t0 = performance.now();
        for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; sparks.push({ x: sx, y: sy, vx: Math.cos(a) * 34, vy: Math.sin(a) * 26, t0, life: 520, c: k % 2 ? '#fcdf4b' : '#fff6d8' }); }
        sfx.snap(); loop();
      },
      celebrate() { shineAt = performance.now(); confetti(); sfx.badge(); syncStatus(); loop(); },
    };
    const tick = setInterval(() => { syncStatus(); loop(); }, 1200);
    if (setup) { loadAlbum(); buildSetup(); }
    fit();
    syncStatus();

    return {
      resize: fit,
      destroy() {
        clearInterval(tick); cancelAnimationFrame(raf); raf = 0;
        if (mine) drop();
        offHands?.(); offSetup?.();
        set(handRef, null).catch(() => {});
        onDisconnect(handRef).cancel();
        view = null;
      },
    };
  }

  return { open };
}
