// Android uygulamasının sürümü ve "Google Play'den güncelle" hatırlatıcısı (Yenilikler rehberinde kart olarak çıkar).
// Site uygulamanın içinde açıldığı için yeni site kodu eski uygulamaya da hemen ulaşır; uygulama ise ancak Play'den güncellenir.
//
// YENİ ANDROID SÜRÜMÜ PLAY'DE YAYINA GİRİNCE: APP_LATEST.v'yi o sürüme, live'ı yayına girdiği güne ('YYYY-AA-GG') çek ve siteyi yayınla.
// live boşken kart hiç çıkmaz (Play'de henüz onay bekleyen sürüme insanları göndermeyelim).
export const APP_LATEST = { v: '2.3.0', live: '2026-12-25' };
const EVERY = 5, TIMES = 3, DAY = 864e5; // 5 günde bir, en çok 3 kez hatırlatır (Kapat'a basan da sonraki turda yine görür)

/** '2.2.5' < '2.3.0' gibi karşılaştırma; sayı olmayan parçalar 0 sayılır. */
export function older(a, b) {
  const x = String(a || '').split('.').map((n) => parseInt(n, 10) || 0), y = String(b || '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0);
  return false;
}

/** Uygulamadaysa sürümü ('2.2.5'), tarayıcıdaysa null. */
export function appVersion(app = globalThis.window?.LoveRoomApp) {
  try { return app?.version?.() || null; } catch { return null; }
}

/** Bugün gösterilecek hatırlatıcının kimliği (görülen kart bir daha çıkmaz; her turun kimliği ayrı). Gerek yoksa null. */
export function updateId(ver, today = new Date(), latest = APP_LATEST) {
  if (!ver || !latest.live || !older(ver, latest.v)) return null;
  const k = Math.floor((today - new Date(`${latest.live}T00:00:00`)) / DAY / EVERY);
  return k >= 0 && k < TIMES ? `guncelle-${latest.v}-${k}` : null;
}
