// Get Love Room: Google Play istatistiklerini yönetim paneline taşır (yonetim.html "Google Play" bölümü).
// Google Apps Script projesi "Get Love Room Play verisi" (eclipsoftware.dev hesabı). Web uygulaması DEĞİL: yalnızca
// günde bir çalışan zamanlayıcı. Play Console'un aylık rapor dosyalarını (Cloud Storage, pubsite_prod_...) bu hesabın
// kendi yetkisiyle okur, özetini veritabanında metrics/play altına yazar. metrics yalnızca adminlere açıktır.
// Koda gizli bilgi yazılmaz. appsscript.json'daki kapsamlar:
//   https://www.googleapis.com/auth/devstorage.read_only
//   https://www.googleapis.com/auth/firebase.database
//   https://www.googleapis.com/auth/userinfo.email
//   https://www.googleapis.com/auth/script.external_request
//   https://www.googleapis.com/auth/script.scriptapp
// Kurulum: kodu yapıştır, kur() fonksiyonunu bir kez çalıştır (izin ister, günlük zamanlayıcıyı kurar ve ilk veriyi yazar).
const BUCKET = 'pubsite_prod_4997240862492757293';
const PKG = 'com.eclip.getloveroom';
const DB = 'https://love-room-aaf7e-default-rtdb.europe-west1.firebasedatabase.app';

function kur() {
  ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL); // izinlerden biri işaretlenmeden geçildiyse onay penceresi yeniden açılır
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('guncelle').timeBased().everyDays(1).atHour(9).create();
  ScriptApp.newTrigger('guncelle').timeBased().everyDays(1).atHour(21).create();
  guncelle();
}

function guncelle() {
  ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL);
  const months = [];
  const d = new Date();
  for (let i = 0; i < 3; i++) { const m = new Date(d.getFullYear(), d.getMonth() - i, 15); /* ayın ortası: saat dilimi farkı ayı kaydırmasın */ months.push(Utilities.formatDate(m, 'UTC', 'yyyyMM')); }
  const days = {};
  const day = (k) => (days[k] = days[k] || {});
  const num = (v) => { const n = Number(String(v || '').replace(/,/g, '')); return isFinite(n) ? n : 0; };
  const errors = [];

  for (const ym of months) {
    // Yüklemeler: günlük cihaz yükleme/kaldırma, etkin cihaz, toplam kullanıcı
    rows(`stats/installs/installs_${PKG}_${ym}_overview.csv`, errors).forEach((r) => {
      const x = day(r['Date']);
      x.in = num(r['Daily Device Installs'] ?? r['Install events']);
      x.out = num(r['Daily Device Uninstalls'] ?? r['Uninstall events']);
      x.up = num(r['Daily Device Upgrades'] ?? r['Update events']);
      x.users = num(r['Daily User Installs']);
      x.active = num(r['Active Device Installs']);
      x.total = num(r['Total User Installs']);
    });
    // Puan: günün ortalaması ve toplam ortalama
    rows(`stats/ratings/ratings_${PKG}_${ym}_overview.csv`, errors).forEach((r) => {
      const x = day(r['Date']);
      const a = num(r['Daily Average Rating']), b = num(r['Total Average Rating']);
      if (a) x.rate = a;
      if (b) x.avg = b;
    });
    // Çökme ve donma
    rows(`stats/crashes/crashes_${PKG}_${ym}_overview.csv`, errors).forEach((r) => {
      const x = day(r['Date']);
      x.crash = num(r['Daily Crashes']);
      x.anr = num(r['Daily ANRs']);
    });
  }

  // Yorumlar: son 3 ayın en yeni 30 yorumu
  const reviews = [];
  for (const ym of months) {
    rows(`reviews/reviews_${PKG}_${ym}.csv`, errors).forEach((r) => {
      const at = Date.parse(r['Review Submit Date and Time'] || r['Review Last Update Date and Time'] || '') || 0;
      const text = String(r['Review Text'] || '').slice(0, 600);
      const title = String(r['Review Title'] || '').slice(0, 120);
      reviews.push({
        at, stars: num(r['Star Rating']), lang: String(r['Reviewer Language'] || ''), device: String(r['Device'] || ''),
        ver: String(r['App Version Name'] || ''), title, text, reply: !!r['Developer Reply Text'],
      });
    });
  }
  reviews.sort((a, b) => b.at - a.at);

  // Veritabanı anahtarlarında nokta olamaz; tarih yyyy-mm-dd biçiminde kalır
  const clean = {};
  Object.keys(days).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort().slice(-95).forEach((k) => (clean[k] = days[k]));
  const out = { at: Date.now(), days: clean, reviews: reviews.slice(0, 30), errors: errors.slice(0, 5) };
  // Veritabanı REST'i Google OAuth jetonunu access_token parametresiyle kabul eder (başlıkla 401 verir)
  const r = UrlFetchApp.fetch(`${DB}/metrics/play.json?access_token=${ScriptApp.getOAuthToken()}`, {
    method: 'put', contentType: 'application/json', payload: JSON.stringify(out), muteHttpExceptions: true,
  });
  if (r.getResponseCode() !== 200) throw new Error('Veritabanına yazılamadı: ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 200));
  console.log(`Yazıldı: ${Object.keys(clean).length} gün, ${out.reviews.length} yorum, hata: ${errors.join(' | ') || 'yok'}`);
}

/** Bir rapor dosyasını satır nesnelerine çevirir. Dosya yoksa boş liste (yeni ayın raporu henüz oluşmamış olabilir). */
function rows(path, errors) {
  const url = `https://storage.googleapis.com/storage/v1/b/${BUCKET}/o/${encodeURIComponent(path)}?alt=media`;
  const r = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  const code = r.getResponseCode();
  if (code === 404) return [];
  if (code !== 200) { errors.push(`${path.split('/').pop()}: ${code}`); return []; }
  const bytes = r.getContent();
  // Play raporları UTF-16 (BOM'lu) gelir; bazı dosyalar UTF-8 olabilir
  const utf16 = bytes.length > 1 && ((bytes[0] & 255) === 0xff && (bytes[1] & 255) === 0xfe);
  let text = Utilities.newBlob(bytes).getDataAsString(utf16 ? 'UTF-16LE' : 'UTF-8').replace(/^﻿/, '');
  const csv = Utilities.parseCsv(text);
  if (csv.length < 2) return [];
  const head = csv[0].map((h) => h.trim());
  return csv.slice(1).filter((c) => c.length === head.length).map((c) => Object.fromEntries(head.map((h, i) => [h, c[i]])));
}

/** Sorun giderme: bu projeye verilmiş izinleri günlüğe yazar (veritabanı 401 verirse firebase.database izni eksik olabilir). */
function izinler() {
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?access_token=' + ScriptApp.getOAuthToken(), { muteHttpExceptions: true });
  const scopes = String(JSON.parse(r.getContentText()).scope || '').split(' ');
  console.log(scopes.map((s) => s.replace('https://www.googleapis.com/auth/', '')).join('\n'));
}
