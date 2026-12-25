// Yönetim paneli (yonetim.html, K12-C): günlük aktif kullanıcı, D1/D7 geri dönüş, olay sayaçları, huni ve görüşler.
// Veriler yalnızca adminlere açık (database.rules.json: metrics, feedback). Hiçbir yere yazmaz.
import { auth, db, get, ref, firstUser, loginGoogle } from './fb.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const addDays = (d, n) => day(new Date(`${d}T00:00:00Z`).getTime() + n * 864e5);
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–');
const EVENTS = {
  home_created: 'Ev kuruldu', partner_joined: 'Partner katıldı', invite_share: 'Davet paylaşıldı', invite_copy: 'Davet kopyalandı',
  movies: 'Film/video', songs: 'Şarkı', diary: 'Mektup/günlük', answers: 'Kavanoz cevabı', photos: 'Fotoğraf', meals: 'Yemek',
  wins: 'Oyun kazanıldı', decor: 'Dekor', hugs: 'Sarılma', kisses: 'Öpücük', shares: 'Paylaşım kartı', showcases: 'Vitrin',
  weekly_badge: 'Haftalık rozet', feedback: 'Görüş', push_on: 'Bildirim açıldı', news_open: 'Yenilikler açıldı', news_try: 'Yenilikten denendi', push_open: 'Bildirimden açıldı', app_update: 'Play güncellemesine gitti',
};

async function load() {
  const [active, events, online, fb, rooms, play, pushSent, pushTok] = await Promise.all(['metrics/active', 'metrics/events', 'metrics/online', 'feedback', 'rooms', 'metrics/play', 'metrics/push', 'metrics/pushTokens'].map((p) => get(ref(db, p)).then((s) => s.val() || {})));
  const today = day(Date.now());
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, -i));
  const users = (d) => Object.keys(active[d] || {});
  const uniq = (n) => new Set(Array.from({ length: n }, (_, i) => users(addDays(today, -i))).flat()).size;

  // Geri dönüş: kişinin ilk aktif günü d ise d+1 / d+7 günü de aktif miydi
  const first = {};
  for (const d of Object.keys(active).sort()) for (const u of Object.keys(active[d])) first[u] ??= d;
  const ret = (n) => {
    let base = 0, back = 0;
    for (const [u, d] of Object.entries(first)) { const t = addDays(d, n); if (t >= today) continue; base++; if (active[t]?.[u]) back++; }
    return [back, base];
  };
  const [r1, b1] = ret(1), [r7, b7] = ret(7);
  const onlineNow = Object.values(online).filter((ts) => Date.now() - ts < 3 * 60_000).length;
  const sum = (ev, n) => Array.from({ length: n }, (_, i) => events[addDays(today, -i)]?.[ev] || 0).reduce((a, b) => a + b, 0);
  const homes = sum('home_created', 30), joined = sum('partner_joined', 30);
  // Kuzey yıldızı (K13): son 7 günde en az 2 gün ikisi de aktif olan çift; tüm evlerde partner gelme oranı
  const roomList = Object.values(rooms || {});
  const paired = roomList.filter((r) => r.a && r.b);
  const last7 = Array.from({ length: 7 }, (_, i) => addDays(today, -i));
  const together = paired.filter((r) => last7.filter((d) => active[d]?.[r.a] && active[d]?.[r.b]).length >= 2).length;

  const evNames = [...new Set([...Object.keys(EVENTS), ...days.flatMap((d) => Object.keys(events[d] || {}))])].filter((e) => days.some((d) => events[d]?.[e]));
  const fbList = Object.entries(fb).flatMap(([uid, items]) => Object.values(items || {}).map((x) => ({ ...x, uid }))).sort((a, b) => (b.at || 0) - (a.at || 0));

  $('out').innerHTML = `
    <section data-tab="genel"><h2>Kuzey yıldızı</h2><div class="kpis">
      <div class="kpi"><b>${together}</b><span>son 7 günde en az 2 gün birlikte kullanan çift</span></div>
      <div class="kpi"><b>${pct(paired.length, roomList.length)}</b><span>partnerini getiren ev (${paired.length}/${roomList.length})</span></div>
      <div class="kpi"><b>${users(today).length}</b><span>günlük aktif kullanıcı</span></div>
    </div></section>
    <section data-tab="genel"><h2>Özet</h2><div class="kpis">
      <div class="kpi"><b>${onlineNow}</b><span>şu an çevrimiçi</span></div>
      <div class="kpi"><b>${users(today).length}</b><span>bugün aktif</span></div>
      <div class="kpi"><b>${uniq(7)}</b><span>son 7 gün tekil</span></div>
      <div class="kpi"><b>${uniq(30)}</b><span>son 30 gün tekil</span></div>
      <div class="kpi"><b>${pct(r1, b1)}</b><span>D1 geri dönüş (${r1}/${b1})</span></div>
      <div class="kpi"><b>${pct(r7, b7)}</b><span>D7 geri dönüş (${r7}/${b7})</span></div>
      <div class="kpi"><b>${pct(joined, homes)}</b><span>30 gün: partner gelen ev (${joined}/${homes})</span></div>
    </div></section>
    ${playSection(play)}
    ${pushSection(pushSent, pushTok, events, days)}
    <section data-tab="olaylar"><h2>Son 14 gün</h2><table>
      <tr><th>Olay</th>${days.map((d) => `<th>${d.slice(5)}</th>`).join('')}</tr>
      <tr><td><b>Aktif kullanıcı</b></td>${days.map((d) => `<td><b>${users(d).length}</b></td>`).join('')}</tr>
      ${evNames.map((e) => `<tr><td>${esc(EVENTS[e] || e)}</td>${days.map((d) => `<td>${events[d]?.[e] || ''}</td>`).join('')}</tr>`).join('')}
    </table></section>
    <section data-tab="gorusler"><h2>Görüşler (${fbList.length})</h2>
      ${fbList.map((x) => `<div class="fb"><span class="tag">${esc({ like: 'Sevdiği', bug: 'Sorun', idea: 'Fikir' }[x.kind] || x.kind)} · ${x.at ? new Date(x.at).toLocaleString('tr-TR') : ''} · ${esc(x.lang || '')}${x.app ? ' · Android' : ''} · ${esc(x.uid.slice(0, 6))}</span><p>${esc(x.text)}</p></div>`).join('') || '<p class="dim">Henüz görüş yok.</p>'}
    </section>`;
  tabs([['genel', 'Genel'], ['play', 'Google Play'], ['bildirim', 'Bildirimler'], ['olaylar', 'Olaylar'], ['gorusler', `Görüşler (${fbList.length})`]]);
  $('out').hidden = false;
}

/** Bildirimler: tools/apps-script/bildirim.gs gönderdikçe metrics/push/{gün}/{tür} sayar; dokunup açılanları site
 *  metrics/events/{gün}/po_{tür} olarak sayar. metrics/pushTokens: bildirimi açık kişi ve cihaz sayısı (saatlik). */
const PUSH_KINDS = { home: 'Partnerin evde', jar: 'Kavanoz cevabı', surprise: 'Sürpriz mektup', event: 'Etkinlik duyurusu', gift: 'Hediye hatırlatması', invite: 'Davet (1. gün)', reinvite: 'Davet (4. gün)' };
function pushSection(sent, tok, events, days) {
  const kinds = [...new Set([...Object.keys(PUSH_KINDS), ...Object.values(sent).flatMap((d) => Object.keys(d || {}))])];
  const s = (d, k) => sent[d]?.[k] || 0, o = (d, k) => events[d]?.[`po_${k}`] || 0;
  const tot = (f, n) => days.slice(0, n).reduce((a, d) => a + kinds.reduce((b, k) => b + f(d, k), 0), 0);
  const s7 = tot(s, 7), o7 = tot(o, 7);
  const row = (k) => `<tr><td>${esc(PUSH_KINDS[k] || k)}</td>${days.map((d) => `<td>${s(d, k) ? `${s(d, k)}${o(d, k) ? ` / ${o(d, k)}` : ''}` : ''}</td>`).join('')}</tr>`;
  return `<section data-tab="bildirim"><h2>Bildirimler</h2>
    <p class="dim">Otomatik gönderilir (tools/apps-script/bildirim.gs). Kişi başına günde en fazla 1, haftada 4; gece 22-09 arası ve uygulamadayken gönderilmez.${tok.at ? ` Cihaz sayısı: ${new Date(tok.at).toLocaleString('tr-TR')}` : ''}</p>
    <div class="kpis">
      <div class="kpi"><b>${tok.users ?? '–'}</b><span>bildirimi açık kişi</span></div>
      <div class="kpi"><b>${tok.android ?? '–'} / ${tok.web ?? '–'}</b><span>cihaz: uygulama / tarayıcı</span></div>
      <div class="kpi"><b>${s7}</b><span>son 7 gün gönderilen</span></div>
      <div class="kpi"><b>${o7}</b><span>son 7 gün dokunulup açılan</span></div>
      <div class="kpi"><b>${pct(o7, s7)}</b><span>açılma oranı (7 gün)</span></div>
      <div class="kpi"><b>${tot(s, 14)}</b><span>son 14 gün gönderilen</span></div>
    </div>
    <h3>Son 14 gün (gönderilen / açılan)</h3>
    <table><tr><th>Tür</th>${days.map((d) => `<th>${d.slice(5)}</th>`).join('')}</tr>${kinds.map(row).join('')}</table>
  </section>`;
}

/** Google Play: tools/apps-script/play-verisi.gs günde iki kez Play Console raporlarından metrics/play'e yazar.
 *  Google raporları 2-3 gün geriden gelir; en son dolu gün gösterilir. */
function playSection(p) {
  const all = Object.entries(p.days || {}).sort(([a], [b]) => (a < b ? -1 : 1));
  if (!all.length) return `<section data-tab="play"><h2>Google Play</h2><p class="dim">${p.at ? 'Play raporlarında henüz veri yok.' : 'Play verisi henüz gelmedi. Kurulum: tools/apps-script/play-verisi.gs.'}</p></section>`;
  const last = (k) => { for (let i = all.length - 1; i >= 0; i--) if (all[i][1][k]) return [all[i][0], all[i][1][k]]; return ['', 0]; };
  const sum = (k, n) => all.slice(-n).reduce((a, [, x]) => a + (x[k] || 0), 0);
  const [aDay, act] = last('active'), [, tot] = last('total'), [, avg] = last('avg');
  const rows = all.slice(-14).reverse();
  const stars = (n) => `${n}/5 puan`;
  const rv = (p.reviews || []).slice(0, 12);
  return `<section data-tab="play"><h2>Google Play</h2>
    <p class="dim">Son güncelleme: ${p.at ? new Date(p.at).toLocaleString('tr-TR') : '–'} · Google verisi 2-3 gün geriden gelir (son dolu gün: ${esc(aDay || all[all.length - 1][0])})${p.errors?.length ? ' · Okunamayan: ' + esc(p.errors.join(', ')) : ''}</p>
    <div class="kpis">
      <div class="kpi"><b>${act}</b><span>etkin cihaz (uygulama yüklü)</span></div>
      ${tot ? `<div class="kpi"><b>${tot}</b><span>toplam kullanıcı yüklemesi</span></div>` : `<div class="kpi"><b>${sum('in', all.length)}</b><span>yükleme (${all.length} gün)</span></div>`}
      <div class="kpi"><b>${sum('in', 7)}</b><span>son 7 gün yükleme</span></div>
      <div class="kpi"><b>${sum('out', 7)}</b><span>son 7 gün kaldırma</span></div>
      <div class="kpi"><b>${sum('in', 30)}</b><span>son 30 gün yükleme</span></div>
      <div class="kpi"><b>${avg ? avg.toFixed(2) : '–'}</b><span>ortalama puan</span></div>
      <div class="kpi"><b>${sum('crash', 30)} / ${sum('anr', 30)}</b><span>30 gün çökme / donma</span></div>
    </div>
    <table><tr><th>Gün</th><th>Yükleme</th><th>Kaldırma</th><th>Güncelleme</th><th>Etkin cihaz</th><th>Puan</th><th>Çökme</th></tr>
      ${rows.map(([d, x]) => `<tr><td>${esc(d.slice(5))}</td><td>${x.in || ''}</td><td>${x.out || ''}</td><td>${x.up || ''}</td><td>${x.active || ''}</td><td>${x.rate ? x.rate.toFixed(1) : ''}</td><td>${x.crash || x.anr ? `${x.crash || 0}/${x.anr || 0}` : ''}</td></tr>`).join('')}
    </table>
    <h3>Play yorumları (${(p.reviews || []).length})</h3>
    ${rv.length ? rv.map((r) => `<div class="fb"><span class="tag">${stars(r.stars | 0)} · ${r.at ? new Date(r.at).toLocaleString('tr-TR') : ''} · ${esc(r.lang)} · ${esc(r.device)} · ${esc(r.ver)}${r.reply ? ' · yanıtlandı' : ''}</span><p>${esc([r.title, r.text].filter(Boolean).join(' — ')) || '<i class="dim">yazısız puan</i>'}</p></div>`).join('') : '<p class="dim">Yorum yok.</p>'}
  </section>`;
}

/** Bölüm düğmeleri: her seferinde tek bölüm görünür; seçim adres çubuğunda (#play gibi) durur, yenileyince aynı bölüm açılır. */
function tabs(list) {
  const nav = $('tabs'), secs = [...$('out').querySelectorAll('section[data-tab]')];
  const show = (id) => {
    if (!list.some(([k]) => k === id)) id = list[0][0];
    secs.forEach((x) => { x.hidden = x.dataset.tab !== id; });
    nav.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === id)));
    if (location.hash.slice(1) !== id) history.replaceState(null, '', `#${id}`);
  };
  nav.innerHTML = list.map(([k, name]) => `<button role="tab" data-tab="${k}">${esc(name)}</button>`).join('');
  nav.onclick = (e) => { const b = e.target.closest('button[data-tab]'); if (b) { show(b.dataset.tab); scrollTo(0, 0); } };
  onhashchange = () => show(location.hash.slice(1));
  nav.hidden = false;
  show(location.hash.slice(1));
}

async function start() {
  const u = await firstUser();
  if (!u || u.isAnonymous) return;
  $('gate').hidden = true;
  $('who').textContent = `${u.email || u.uid} olarak girildi.`;
  const isAdmin = await get(ref(db, `admins/${u.uid}`)).then((s) => s.exists()).catch(() => false);
  if (!isAdmin) { $('who').textContent += ' Bu hesap admin değil.'; return; }
  try { await load(); } catch (e) { $('who').textContent += ` Veriler okunamadı: ${e.message}`; }
}
$('login').onclick = async () => { await loginGoogle().catch((e) => alert(e.message)); start(); };
start();
