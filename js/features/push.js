// Bildirimler: tarayıcıda web bildirimi, Android uygulamasında (2.3.0+) uygulamanın kendi bildirimi (PushService, FCM).
// Yalnızca kullanıcı "Bildirimleri aç" deyince izin istenir. Ne zaman, kime gönderileceğine sunucu karar verir
// (tools/apps-script/bildirim.gs): partnerin evde, kavanoz, sürpriz mektup, etkinlik, hediye, davet hatırlatması;
// günde en fazla 1, haftada 4, gece 22-09 arası hiç.
//   push/{uid}/{anahtar} = { t: FCM jetonu, l: dil, z: saat farkı (dk), p: 'a' (uygulama) | 'w' (tarayıcı), at }
//   yalnızca kişinin kendisi yazar; kimse okuyamaz (gönderici sunucu okur)
// Bildirime dokununca site ?n=<tür> ile açılır: açılma metrics/events/po_<tür> olarak sayılır (yönetim paneli).
import { h, openSheet, closeSheet, toast } from '../ui.js';
import { auth, db, ref, set, update, remove, serverTimestamp } from '../fb.js';
import { t, lang } from '../i18n.js';
import { app } from '../fb.js';
import { VAPID_KEY, PUSH_URL } from '../config.js';
import { track } from './metrics.js';
import { PLAY_MARKET } from './app.js';

const FB = 'https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging.js';
const KEY = 'lr.pushKey', ASKED = 'lr.pushAsked';
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* gizli sekme */ } } };

/** Bildirim servisi kuruldu mu (config.js'de VAPID anahtarı ve gönderici adresi var mı)? Kurulmadıysa menüde düğme görünmez. */
export const pushConfigured = () => !!(VAPID_KEY && PUSH_URL);
/** Android uygulaması bildirim veriyor mu (2.3.0+; eskilerde köprüde yok)? */
const inApp = () => typeof window.LoveRoomApp?.pushAsk === 'function';
/** Bu cihazda bildirim mümkün mü? */
export const pushSupported = () => !!(PUSH_URL && (inApp() || (VAPID_KEY && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !window.LoveRoomApp)));
const zone = () => -new Date().getTimezoneOffset();
/** Uygulamadan jeton ve izin durumu ister; yanıt window.__lrPush ile gelir. */
const appToken = (ask) => new Promise((res) => {
  const done = setTimeout(() => res(['', 'error']), 20_000);
  window.__lrPush = (tok, state) => { clearTimeout(done); res([tok, state]); };
  ask ? window.LoveRoomApp.pushAsk() : window.LoveRoomApp.pushToken();
});

/** Bildirime dokunarak açıldıysa (?n=tür) say ve adresten sil. */
export function countPushOpen() {
  const q = new URLSearchParams(location.search), n = q.get('n');
  if (!n) return;
  if (/^[a-z]{2,12}$/.test(n)) { track('push_open'); track(`po_${n}`); }
  q.delete('n');
  history.replaceState(null, '', location.pathname + (q.toString() ? `?${q}` : '') + location.hash);
}

export function createPush(ctx) {
  const uid = ctx.uid;
  const on = () => pushSupported() && !!ls.get(KEY) && (inApp() ? window.LoveRoomApp.pushState() === 'granted' : Notification.permission === 'granted');
  const save = async (token, p) => {
    const key = token.slice(-20).replace(/[^A-Za-z0-9_-]/g, '_');
    const old = ls.get(KEY);
    if (old && old !== key) await remove(ref(db, `push/${uid}/${old}`)).catch(() => {});
    await set(ref(db, `push/${uid}/${key}`), { t: token, l: lang, z: zone(), p, at: serverTimestamp() });
    ls.set(KEY, key);
  };

  async function enableApp() {
    const [tok, state] = await appToken(true);
    if (!tok) {
      if (state === 'denied') toast(t('Bildirimler telefonun ayarlarında kapalı. Ayarlardan açabilirsin.'), 5000);
      else toast(t('Bildirimler açılamadı.'));
      return false;
    }
    try { await save(tok, 'a'); } catch { toast(t('Bildirimler açılamadı.')); return false; }
    track('push_on');
    toast(t('Bildirimler açık. Günde en fazla bir tane gelir.'), 4000);
    return true;
  }

  async function enable() {
    if (inApp()) return enableApp();
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { toast(t('Bildirim izni verilmedi. Tarayıcı ayarlarından açabilirsin.'), 4500); return false; }
    try {
      const reg = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
      const { getMessaging, getToken } = await import(FB);
      const token = await getToken(getMessaging(app), { vapidKey: VAPID_KEY, serviceWorkerRegistration: reg });
      if (!token) throw new Error('jeton yok');
      await save(token, 'w');
      track('push_on');
      toast(t('Bildirimler açık. Günde en fazla bir tane gelir.'), 4000);
      return true;
    } catch (e) { console.warn('bildirim', e); toast(t('Bildirimler açılamadı.')); return false; }
  }
  async function disable() {
    const key = ls.get(KEY);
    if (key) await remove(ref(db, `push/${uid}/${key}`)).catch(() => {});
    ls.set(KEY, null);
    toast(t('Bildirimler kapandı.'));
  }

  /** Ayar penceresi (menüdeki Bildirim düğmesi). */
  function open() {
    const b = openSheet({ title: 'Bildirimler', iconName: 'bell' });
    if (!pushSupported()) {
      b.append(h('p', {}, t(window.LoveRoomApp ? 'Bildirimler için uygulamayı Google Play\'den güncelle.' : 'Bu tarayıcı bildirimleri desteklemiyor. iPhone\'da önce siteyi Ana Ekrana ekle, sonra buradan aç.')));
      if (window.LoveRoomApp) b.append(h('button', { class: 'primary', onclick: () => { location.href = PLAY_MARKET; } }, t('Google Play\'de güncelle')));
      return;
    }
    const blocked = inApp() && window.LoveRoomApp.pushState() === 'denied';
    b.append(
      h('p', {}, t('Partnerin eve geldiğinde, sana mektup bıraktığında ya da evde bir etkinlik başladığında haber verelim. Günde en fazla bir bildirim, gece hiç.')),
      on() ? h('button', { onclick: async () => { await disable(); closeSheet(); } }, 'Bildirimleri kapat')
        : blocked ? h('button', { class: 'primary', onclick: () => { window.LoveRoomApp.pushSettings(); closeSheet(); } }, 'Telefon ayarlarını aç')
          : h('button', { class: 'primary', onclick: async () => { if (await enable()) closeSheet(); } }, 'Bildirimleri aç'),
    );
  }

  /** Partnere haber ver (sunucu: partner şu an evdeyse ya da bugün zaten bildirim aldıysa göndermez). */
  async function notify(kind) {
    if (!PUSH_URL || !ctx.partnerUid() || ctx.partnerOnline()) return;
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) return;
      // text/plain: Apps Script'e ön kontrol (CORS preflight) olmadan gider; yanıt okunmaz
      fetch(PUSH_URL, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ idToken, kind }) }).catch(() => {});
    } catch { /* bildirim hiçbir zaman uygulamayı bozmamalı */ }
  }

  /** İzin hiç sorulmadıysa bir kez nazikçe öner (izin yalnızca düğmeye basınca istenir). Uygulamada partner gelmeden de:
   *  davet hatırlatması ve etkinlikler de bildirim. Tarayıcıda yalnızca partner varken (eski davranış). */
  function suggest() {
    if (!pushSupported() || ls.get(ASKED) || on()) return;
    if (inApp() ? window.LoveRoomApp.pushState() !== 'default' && window.LoveRoomApp.pushState() !== 'granted' : Notification.permission !== 'default' || !ctx.partnerUid()) return;
    ls.set(ASKED, '1');
    setTimeout(open, 1500);
  }

  // Açılışta: kaydı tazele (jeton değişmiş, dil ya da saat dilimi değişmiş olabilir); izin geri alındıysa kaydı sil
  if (pushSupported() && ls.get(KEY)) {
    if (inApp()) appToken(false).then(([tok, state]) => (tok ? save(tok, 'a') : state === 'denied' ? disable() : null)).catch(() => {}); // geçici hata: kayıt kalsın
    else if (Notification.permission !== 'granted') disable();
    else update(ref(db, `push/${uid}/${ls.get(KEY)}`), { l: lang, z: zone() }).catch(() => {});
  }
  return { open, notify, suggest, enabled: on };
}
