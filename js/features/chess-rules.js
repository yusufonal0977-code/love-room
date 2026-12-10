// Satranç kuralları (arayüzsüz, saf mantık): yasal hamleler, şah, mat, pat, rok, geçerken alma, terfi,
// 50 hamle kuralı, üç kez aynı konum ve yetersiz taş. chess.js oyunu bu dosyayla oynatır.
//
// Tahta: 64 kare, i = satır * 8 + sütun. Satır 0 = 8. yatay (siyahın tarafı), sütun 0 = a. Yani a8 = 0, h1 = 63.
// Taşlar: beyaz büyük harf (P N B R Q K), siyah küçük harf; boş kare ''.
// Hamle: { from, to, piece, cap, promo, castle: 'K' | 'Q' | null, ep: bool, double: bool }
// Kayıt biçimi UCI: 'e2e4', terfide 'e7e8q'.

const FILES = 'abcdefgh';
export const sqName = (i) => FILES[i & 7] + (8 - (i >> 3));
export const sqIndex = (s) => (8 - +s[1]) * 8 + FILES.indexOf(s[0]);
export const colorOf = (p) => (!p ? null : p === p.toUpperCase() ? 'w' : 'b');
const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const KING = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const ROOK_D = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const BISHOP_D = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

export function start() {
  const b = Array(64).fill('');
  const back = 'rnbqkbnr';
  for (let f = 0; f < 8; f++) {
    b[f] = back[f]; b[8 + f] = 'p';
    b[48 + f] = 'P'; b[56 + f] = back[f].toUpperCase();
  }
  return { b, turn: 'w', castle: { K: true, Q: true, k: true, q: true }, ep: -1, half: 0, full: 1 };
}

/** FEN'den konum (testler ve ileride hazır pozisyonlar için). */
export function fromFen(fen) {
  const [rows, turn, cas, ep, half, full] = fen.trim().split(/\s+/);
  const b = [];
  for (const ch of rows.replace(/\//g, '')) {
    if (/\d/.test(ch)) for (let k = 0; k < +ch; k++) b.push('');
    else b.push(ch);
  }
  return {
    b, turn: turn || 'w',
    castle: { K: cas?.includes('K') || false, Q: cas?.includes('Q') || false, k: cas?.includes('k') || false, q: cas?.includes('q') || false },
    ep: ep && ep !== '-' ? sqIndex(ep) : -1, half: +half || 0, full: +full || 1,
  };
}

const on = (r, f) => r >= 0 && r < 8 && f >= 0 && f < 8;

/** sq karesi, by renginden bir taş tarafından tehdit ediliyor mu? */
export function attacked(s, sq, by) {
  const b = s.b, r = sq >> 3, f = sq & 7;
  const own = (p) => p && colorOf(p) === by;
  // Piyon: beyaz piyon aşağıdan (r+1) yukarı vurur, siyah piyon yukarıdan (r-1)
  const pr = by === 'w' ? r + 1 : r - 1, pawn = by === 'w' ? 'P' : 'p';
  for (const df of [-1, 1]) if (on(pr, f + df) && b[pr * 8 + f + df] === pawn) return true;
  const kn = by === 'w' ? 'N' : 'n';
  for (const [dr, df] of KNIGHT) if (on(r + dr, f + df) && b[(r + dr) * 8 + f + df] === kn) return true;
  const kg = by === 'w' ? 'K' : 'k';
  for (const [dr, df] of KING) if (on(r + dr, f + df) && b[(r + dr) * 8 + f + df] === kg) return true;
  const slide = (dirs, kinds) => {
    for (const [dr, df] of dirs) {
      let rr = r + dr, ff = f + df;
      while (on(rr, ff)) {
        const p = b[rr * 8 + ff];
        if (p) { if (own(p) && kinds.includes(p.toUpperCase())) return true; break; }
        rr += dr; ff += df;
      }
    }
    return false;
  };
  return slide(ROOK_D, 'RQ') || slide(BISHOP_D, 'BQ');
}

export const kingSq = (s, c) => s.b.indexOf(c === 'w' ? 'K' : 'k');
export const inCheck = (s, c = s.turn) => { const k = kingSq(s, c); return k >= 0 && attacked(s, k, c === 'w' ? 'b' : 'w'); };

function pseudo(s) {
  const out = [], b = s.b, me = s.turn, them = me === 'w' ? 'b' : 'w';
  const add = (from, to, extra = {}) => out.push({ from, to, piece: b[from], cap: b[to] || '', promo: null, castle: null, ep: false, double: false, ...extra });
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (!p || colorOf(p) !== me) continue;
    const r = i >> 3, f = i & 7, k = p.toUpperCase();
    if (k === 'P') {
      const dir = me === 'w' ? -1 : 1, startR = me === 'w' ? 6 : 1, lastR = me === 'w' ? 0 : 7;
      const pushTo = (to, extra) => {
        if ((to >> 3) === lastR) for (const pr of 'QRBN') add(i, to, { ...extra, promo: me === 'w' ? pr : pr.toLowerCase() });
        else add(i, to, extra);
      };
      const one = (r + dir) * 8 + f;
      if (on(r + dir, f) && !b[one]) {
        pushTo(one);
        const two = (r + 2 * dir) * 8 + f;
        if (r === startR && !b[two]) add(i, two, { double: true });
      }
      for (const df of [-1, 1]) {
        if (!on(r + dir, f + df)) continue;
        const to = (r + dir) * 8 + f + df;
        if (b[to] && colorOf(b[to]) === them) pushTo(to);
        else if (to === s.ep) add(i, to, { ep: true, cap: me === 'w' ? 'p' : 'P' });
      }
    } else if (k === 'N' || k === 'K') {
      for (const [dr, df] of k === 'N' ? KNIGHT : KING) {
        if (!on(r + dr, f + df)) continue;
        const to = (r + dr) * 8 + f + df;
        if (!b[to] || colorOf(b[to]) === them) add(i, to);
      }
      if (k === 'K') { // rok: şah ve kale yerinde, arası boş, şah geçtiği karelerde tehdit altında değil
        const home = me === 'w' ? 60 : 4, R = me === 'w' ? 'R' : 'r';
        const [ks, qs] = me === 'w' ? ['K', 'Q'] : ['k', 'q'];
        if (i === home && !attacked(s, home, them)) {
          if (s.castle[ks] && b[home + 3] === R && !b[home + 1] && !b[home + 2] && !attacked(s, home + 1, them) && !attacked(s, home + 2, them)) add(i, home + 2, { castle: 'K' });
          if (s.castle[qs] && b[home - 4] === R && !b[home - 1] && !b[home - 2] && !b[home - 3] && !attacked(s, home - 1, them) && !attacked(s, home - 2, them)) add(i, home - 2, { castle: 'Q' });
        }
      }
    } else {
      const dirs = k === 'R' ? ROOK_D : k === 'B' ? BISHOP_D : [...ROOK_D, ...BISHOP_D];
      for (const [dr, df] of dirs) {
        let rr = r + dr, ff = f + df;
        while (on(rr, ff)) {
          const to = rr * 8 + ff;
          if (b[to]) { if (colorOf(b[to]) === them) add(i, to); break; }
          add(i, to);
          rr += dr; ff += df;
        }
      }
    }
  }
  return out;
}

/** Hamleyi uygular, yeni konumu döndürür (eski konum değişmez). */
export function make(s, m) {
  const b = s.b.slice(), me = s.turn;
  b[m.to] = m.promo || b[m.from];
  b[m.from] = '';
  if (m.ep) b[m.to + (me === 'w' ? 8 : -8)] = '';
  if (m.castle === 'K') { b[m.to - 1] = b[m.to + 1]; b[m.to + 1] = ''; }
  if (m.castle === 'Q') { b[m.to + 1] = b[m.to - 2]; b[m.to - 2] = ''; }
  const castle = { ...s.castle };
  const kind = m.piece.toUpperCase();
  if (kind === 'K') { if (me === 'w') castle.K = castle.Q = false; else castle.k = castle.q = false; }
  // Köşedeki kale oynarsa ya da alınırsa o taraftaki rok hakkı gider
  for (const sq of [m.from, m.to]) {
    if (sq === 63) castle.K = false; if (sq === 56) castle.Q = false;
    if (sq === 7) castle.k = false; if (sq === 0) castle.q = false;
  }
  return {
    b, turn: me === 'w' ? 'b' : 'w', castle,
    ep: m.double ? (m.from + m.to) / 2 : -1,
    half: kind === 'P' || m.cap ? 0 : s.half + 1,
    full: s.full + (me === 'b' ? 1 : 0),
  };
}

/** Yasal hamleler: kendi şahını tehlikede bırakan hamleler elenir. */
export function legal(s) {
  return pseudo(s).filter((m) => !inCheck(make(s, m), s.turn));
}

export const uci = (m) => sqName(m.from) + sqName(m.to) + (m.promo ? m.promo.toLowerCase() : '');
export function fromUci(s, u, moves = legal(s)) {
  const from = sqIndex(u.slice(0, 2)), to = sqIndex(u.slice(2, 4)), pr = u[4];
  return moves.find((m) => m.from === from && m.to === to && (!m.promo || m.promo.toLowerCase() === (pr || 'q'))) || null;
}

/** Geçerken alma gerçekten mümkün mü (yoksa iki konum tekrar sayımında aynı kabul edilir). */
function epMatters(s) {
  if (s.ep < 0) return false;
  const r = s.ep >> 3, f = s.ep & 7, pr = s.turn === 'w' ? r + 1 : r - 1, pawn = s.turn === 'w' ? 'P' : 'p';
  return [-1, 1].some((df) => on(pr, f + df) && s.b[pr * 8 + f + df] === pawn);
}
/** Tekrar sayımı için konum anahtarı (taşlar, sıra, rok hakları, geçerken alma karesi). */
export const key = (s) => s.b.map((p) => p || '.').join('') + s.turn + (s.castle.K ? 'K' : '') + (s.castle.Q ? 'Q' : '') + (s.castle.k ? 'k' : '') + (s.castle.q ? 'q' : '') + (epMatters(s) ? s.ep : -1);

/** Mat edecek taş kalmadı mı (şah-şah, şah+fil/at-şah, aynı renk karelerde fillerle şah+fil-şah+fil). */
export function insufficient(s) {
  const rest = [];
  s.b.forEach((p, i) => { if (p && p.toUpperCase() !== 'K') rest.push([p, i]); });
  if (!rest.length) return true;
  if (rest.length === 1 && 'NB'.includes(rest[0][0].toUpperCase())) return true;
  if (rest.every(([p]) => p.toUpperCase() === 'B')) {
    const shade = (i) => ((i >> 3) + (i & 7)) & 1;
    return rest.every(([, i]) => shade(i) === shade(rest[0][1]));
  }
  return false;
}

/** Kayıtlı hamle listesini baştan oynatır. Bozuk bir hamlede durur (kalanı yok sayılır). */
export function replay(list = []) {
  let s = start();
  const counts = new Map([[key(s), 1]]);
  const played = [];
  for (const u of list) {
    const m = u && fromUci(s, String(u));
    if (!m) break;
    played.push({ ...m, before: s });
    s = make(s, m);
    const k = key(s);
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const moves = legal(s);
  const check = inCheck(s);
  let over = null;
  if (!moves.length) over = check ? { kind: 'mate', winner: s.turn === 'w' ? 'b' : 'w' } : { kind: 'stalemate', winner: null };
  else if ((counts.get(key(s)) || 0) >= 3) over = { kind: 'repetition', winner: null };
  else if (s.half >= 100) over = { kind: 'fifty', winner: null };
  else if (insufficient(s)) over = { kind: 'material', winner: null };
  return { s, moves, check, over, played, last: played[played.length - 1] || null };
}

/** Kısa cebirsel gösterim (SAN). letters: taş harfleri, ör. { N: 'A', B: 'F', R: 'K', Q: 'V', K: 'Ş' }. */
export function san(s, m, letters = { N: 'N', B: 'B', R: 'R', Q: 'Q', K: 'K' }) {
  if (m.castle) return m.castle === 'K' ? 'O-O' : 'O-O-O';
  const k = m.piece.toUpperCase();
  let out = '';
  if (k === 'P') {
    if (m.cap) out = FILES[m.from & 7] + 'x';
    out += sqName(m.to);
    if (m.promo) out += '=' + letters[m.promo.toUpperCase()];
  } else {
    out = letters[k];
    // Aynı türden başka bir taş da aynı kareye gidebiliyorsa ayırt edici sütun/satır eklenir
    const twins = legal(s).filter((o) => o.to === m.to && o.from !== m.from && o.piece === m.piece);
    if (twins.length) {
      const sameFile = twins.some((o) => (o.from & 7) === (m.from & 7)), sameRank = twins.some((o) => (o.from >> 3) === (m.from >> 3));
      out += !sameFile ? FILES[m.from & 7] : !sameRank ? String(8 - (m.from >> 3)) : sqName(m.from);
    }
    if (m.cap) out += 'x';
    out += sqName(m.to);
  }
  const after = make(s, m);
  if (inCheck(after)) out += legal(after).length ? '+' : '#';
  return out;
}

/** Alınan taşlar ve taş üstünlüğü (piyon 1, at/fil 3, kale 5, vezir 9). */
export function captured(s) {
  const full = { P: 8, N: 2, B: 2, R: 2, Q: 1 }, val = { P: 1, N: 3, B: 3, R: 5, Q: 9 };
  const have = { w: {}, b: {} };
  s.b.forEach((p) => { if (p && p.toUpperCase() !== 'K') { const c = colorOf(p), k = p.toUpperCase(); have[c][k] = (have[c][k] || 0) + 1; } });
  const lost = { w: [], b: [] };
  let score = 0; // beyazın üstünlüğü
  for (const k of 'QRBNP') for (const c of ['w', 'b']) {
    const n = Math.max(0, full[k] - (have[c][k] || 0));
    for (let i = 0; i < n; i++) lost[c].push(k);
    score += (c === 'w' ? 1 : -1) * (have[c][k] || 0) * val[k];
  }
  return { lost, score };
}
