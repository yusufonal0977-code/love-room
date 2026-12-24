// Get Love Room servisi: bildirim gönderir (doPost + saatlik zamanlayıcı) ve Android widget'larına veri verir (doGet).
// Google Apps Script web uygulaması (eclipsoftware.dev hesabı, "Get Love Room bildirim"). Çalıştıran: Ben, Erişim: Herkes.
// Koda gizli bilgi yazılmaz. Bu hesap Firebase projesinde (love-room-aaf7e) Sahip ya da Düzenleyici olmalı; veritabanını ve
// FCM'yi kendi yetkisiyle kullanır (ScriptApp.getOAuthToken). appsscript.json'daki kapsamlar:
//   https://www.googleapis.com/auth/script.external_request
//   https://www.googleapis.com/auth/script.scriptapp
//   https://www.googleapis.com/auth/userinfo.email
//   https://www.googleapis.com/auth/firebase.database
//   https://www.googleapis.com/auth/firebase.messaging
// Kurulum: kodu yapıştır, kaydet, "kur" işlevini bir kez çalıştır (saatlik zamanlayıcıyı kurar). doPost değişince
// Dağıt > Dağıtımları yönet > düzenle > Yeni sürüm (adres aynı kalır).
//
// Bildirim türleri
//   home     partnerin evde (site, partner uygulamayı açınca doPost ile ister)
//   jar      partnerin kavanoz sorusunu cevapladı (doPost)
//   surprise partnerinin bıraktığı sürpriz mektubun açılma günü geldi, henüz açılmadı (saatlik)
//   event    etkinlik başladı, her etkinlikte bir kez (saatlik)
//   gift     etkinlik hediyesi duyurudan 3 gün sonra hâlâ alınmadıysa, bir kez (saatlik)
//   invite   ev kurulmuş, partner gelmemiş: 1. ve 4. gün, en fazla iki kez; 10 günden eski evlere hiç (saatlik)
// Sınırlar (send): kişi uygulamadayken gönderilmez; kişinin saatiyle 22:00-09:00 arası gönderilmez; günde en fazla 1,
// 7 günde en fazla 4; üst üste 3 bildirimden sonra uygulamayı hiç açmadıysa 7 gün ara. Aynı olay (key) iki kez gönderilmez.
// Kayıtlar (yalnızca bu betik okur/yazar; istemciye kural yok, kimse okuyamaz):
//   pushLog/{uid} = { day, week: [ms], last, checked, miss, pause, done: { key: ms } }
//   metrics/push/{gün}/{tür} = gönderilen sayısı (yalnızca adminler okur; açılmalar metrics/events/{gün}/po_{tür})
//   metrics/pushTokens = { users, web, android, at }
const PROJECT = 'love-room-aaf7e';
const DB = 'https://love-room-aaf7e-default-rtdb.europe-west1.firebasedatabase.app';
const WEB_KEY = 'AIzaSyCrFiwx-bcYCBKXWHYoK0EQvnmxr3teUdU'; // Firebase web anahtarı: herkese açıktır, sitede de yazar
const SITE = 'https://getloveroom.com/';
const H = 3600 * 1000, DAY = 24 * H;
// Etkinlikler: başlangıç/bitiş, veritabanı kurallarındaki hediye penceresiyle aynı (24 Aralık 13:00 - 8 Ocak 15:00, TR)
const EVENTS = [2026, 2027, 2028, 2029, 2030].map(function (y) { return { id: 'yilbasi' + y, from: Date.UTC(y, 11, 24, 10), to: Date.UTC(y + 1, 0, 8, 12) }; });

const TEXT = {
  tr: { home: ['{n} evde', 'Ortak evinize uğradı. Sen de gel.'], jar: ['{n} kavanoz sorusunu cevapladı', 'Sen de cevapla, cevaplar aynı anda açılsın.'],
    surprise: ['{n} sana bir mektup bıraktı', 'Açılma günü geldi. Zarf seni evde bekliyor.'],
    event: ['Yılbaşı evinize geldi', 'Balkon karla kaplandı, odalarda hediye kutuları var. 31 Aralık gecesi balkonda birlikte geri sayın.'],
    gift: ['Evinde bir hediye var', 'Yılbaşı hediyen hâlâ kutusunda. Açmak için eve uğra.'],
    invite: ['Evin hazır, bir kişi eksik', 'Partnerine davet linkini gönder, evinize birlikte girin.'],
    reinvite: ['Ev partnerini bekliyor', 'Davet linkini gönder; birlikte film izleyin, oyun oynayın.'] },
  en: { home: ['{n} is home', 'They just dropped by your shared home. Come say hi.'], jar: ['{n} answered the jar question', 'Answer too and both answers open together.'],
    surprise: ['{n} left you a letter', 'Today is the day it opens. The envelope is waiting at home.'],
    event: ['New Year has come to your home', 'The balcony is covered in snow and there are gifts in every room. Count down together on the balcony on New Year\'s Eve.'],
    gift: ['There is a gift in your home', 'Your New Year gift is still in its box. Drop by to open it.'],
    invite: ['Your home is ready, one person is missing', 'Send your partner the invite link and step in together.'],
    reinvite: ['Your home is waiting for your partner', 'Send the invite link and watch films and play games together.'] },
  es: { home: ['{n} está en casa', 'Acaba de pasar por vuestra casa. Ven tú también.'], jar: ['{n} respondió la pregunta del frasco', 'Responde tú y las respuestas se abren a la vez.'],
    surprise: ['{n} te dejó una carta', 'Hoy es el día en que se abre. El sobre te espera en casa.'],
    event: ['El Año Nuevo llegó a vuestra casa', 'El balcón está nevado y hay regalos en cada habitación. Haced la cuenta atrás juntos en el balcón en Nochevieja.'],
    gift: ['Hay un regalo en tu casa', 'Tu regalo de Año Nuevo sigue en su caja. Pasa a abrirlo.'],
    invite: ['Tu casa está lista, falta una persona', 'Envía el enlace de invitación a tu pareja y entrad juntos.'],
    reinvite: ['Tu casa espera a tu pareja', 'Envía el enlace y ved películas y jugad juntos.'] },
  de: { home: ['{n} ist zu Hause', 'Gerade in eurem gemeinsamen Zuhause. Komm vorbei.'], jar: ['{n} hat die Glasfrage beantwortet', 'Antworte auch, dann öffnen sich beide Antworten.'],
    surprise: ['{n} hat dir einen Brief hinterlassen', 'Heute darf er geöffnet werden. Der Umschlag wartet zu Hause.'],
    event: ['Silvester ist bei euch eingezogen', 'Der Balkon ist verschneit, in jedem Zimmer liegen Geschenke. Zählt an Silvester gemeinsam auf dem Balkon herunter.'],
    gift: ['In deinem Zuhause wartet ein Geschenk', 'Dein Neujahrsgeschenk liegt noch in der Schachtel. Schau vorbei und öffne es.'],
    invite: ['Dein Zuhause ist fertig, eine Person fehlt', 'Schick deinem Partner den Einladungslink und zieht zusammen ein.'],
    reinvite: ['Dein Zuhause wartet auf deinen Partner', 'Schick den Link und schaut Filme und spielt zusammen.'] },
  fr: { home: ['{n} est à la maison', 'Vient de passer dans votre maison. Rejoins-le.'], jar: ['{n} a répondu à la question du bocal', 'Réponds aussi et les réponses s\'ouvrent ensemble.'],
    surprise: ['{n} t\'a laissé une lettre', 'C\'est le jour où elle s\'ouvre. L\'enveloppe t\'attend à la maison.'],
    event: ['Le Nouvel An est arrivé chez vous', 'Le balcon est enneigé et il y a des cadeaux dans chaque pièce. Faites le compte à rebours ensemble sur le balcon le 31 décembre.'],
    gift: ['Un cadeau t\'attend à la maison', 'Ton cadeau du Nouvel An est encore dans sa boîte. Passe l\'ouvrir.'],
    invite: ['Ta maison est prête, il manque quelqu\'un', 'Envoie le lien d\'invitation à ton partenaire et entrez ensemble.'],
    reinvite: ['Ta maison attend ton partenaire', 'Envoie le lien et regardez des films, jouez ensemble.'] },
  pt: { home: ['{n} está em casa', 'Acabou de passar pela casa de vocês. Vem também.'], jar: ['{n} respondeu à pergunta do pote', 'Responda também e as respostas abrem juntas.'],
    surprise: ['{n} deixou uma carta para você', 'Hoje é o dia de abrir. O envelope está esperando em casa.'],
    event: ['O Ano-Novo chegou à casa de vocês', 'A varanda está coberta de neve e há presentes em cada cômodo. Façam a contagem regressiva juntos na varanda no Réveillon.'],
    gift: ['Tem um presente na sua casa', 'Seu presente de Ano-Novo ainda está na caixa. Passe para abrir.'],
    invite: ['Sua casa está pronta, falta uma pessoa', 'Envie o link de convite para seu par e entrem juntos.'],
    reinvite: ['Sua casa espera seu par', 'Envie o link e vejam filmes e joguem juntos.'] },
  ar: { home: ['{n} في البيت', 'مرّ للتو على بيتكما المشترك. تعال أنت أيضًا.'], jar: ['{n} أجاب على سؤال الجرة', 'أجب أنت أيضًا لتُفتح الإجابتان معًا.'],
    surprise: ['{n} ترك لك رسالة', 'حان يوم فتحها. الظرف ينتظرك في البيت.'],
    event: ['رأس السنة وصل إلى بيتكما', 'الشرفة مغطاة بالثلج وفي كل غرفة هدايا. اعدّا معًا في الشرفة ليلة رأس السنة.'],
    gift: ['في بيتك هدية', 'هدية رأس السنة ما زالت في صندوقها. تعال وافتحها.'],
    invite: ['بيتك جاهز وينقصه شخص', 'أرسل رابط الدعوة إلى شريكك وادخلا معًا.'],
    reinvite: ['بيتك ينتظر شريكك', 'أرسل الرابط وشاهدا الأفلام والعبا معًا.'] },
  ko: { home: ['{n}님이 집에 있어요', '함께하는 집에 방금 들렀어요. 같이 가요.'], jar: ['{n}님이 병 질문에 답했어요', '당신도 답하면 두 답이 함께 열려요.'],
    surprise: ['{n}님이 편지를 남겼어요', '오늘 열어 볼 수 있어요. 봉투가 집에서 기다려요.'],
    event: ['집에 새해가 찾아왔어요', '발코니에 눈이 쌓이고 방마다 선물이 있어요. 12월 31일 밤 발코니에서 함께 카운트다운해요.'],
    gift: ['집에 선물이 있어요', '새해 선물이 아직 상자 안에 있어요. 들러서 열어 보세요.'],
    invite: ['집이 준비됐어요, 한 사람이 빠졌어요', '파트너에게 초대 링크를 보내고 함께 들어가요.'],
    reinvite: ['집이 파트너를 기다려요', '링크를 보내고 함께 영화 보고 게임해요.'] },
  zh: { home: ['{n} 在家', '刚刚来到你们的共同小屋，快来吧。'], jar: ['{n} 回答了罐子里的问题', '你也回答吧，两个答案会同时揭晓。'],
    surprise: ['{n} 给你留了一封信', '今天就能打开了，信封在家里等你。'],
    event: ['新年来到你们的家', '阳台铺满了雪，每个房间都有礼物。除夕夜一起在阳台倒数吧。'],
    gift: ['家里有一份礼物', '你的新年礼物还在盒子里，回家打开吧。'],
    invite: ['家已经准备好，还差一个人', '把邀请链接发给另一半，一起住进来吧。'],
    reinvite: ['家在等你的另一半', '发送链接，一起看电影、玩游戏。'] },
  ja: { home: ['{n}さんが家にいます', 'ふたりの家に来ています。あなたも来てね。'], jar: ['{n}さんが瓶の質問に答えました', 'あなたも答えると、ふたりの答えが同時に開きます。'],
    surprise: ['{n}さんから手紙が届いています', '今日が開封日です。封筒が家で待っています。'],
    event: ['ふたりの家にお正月がやってきました', 'バルコニーは雪に包まれ、どの部屋にもプレゼントがあります。大みそかの夜はバルコニーでいっしょにカウントダウン。'],
    gift: ['家にプレゼントがあります', 'お正月のプレゼントがまだ箱の中です。開けに来てね。'],
    invite: ['家の準備ができました。あとひとり', 'パートナーに招待リンクを送って、いっしょに入りましょう。'],
    reinvite: ['家がパートナーを待っています', 'リンクを送って、いっしょに映画やゲームを楽しもう。'] },
};

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    const kind = body.kind === 'jar' ? 'jar' : 'home';
    const uid = whoIs(body.idToken);
    if (!uid) return out({ ok: false, why: 'kimlik' });
    const me = dbGet('users/' + uid) || {};
    const room = me.roomId ? dbGet('rooms/' + me.roomId) : null;
    if (!room || (room.a !== uid && room.b !== uid)) return out({ ok: false, why: 'oda' });
    const partner = room.a === uid ? room.b : room.a;
    if (!partner) return out({ ok: false, why: 'partner yok' });
    const lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      return out(send(partner, kind, { name: me.name }));
    } finally { lock.releaseLock(); }
  } catch (err) {
    return out({ ok: false, why: String(err && err.message || err).slice(0, 120) });
  }
}

/** Saatlik zamanlayıcı: koşulu oluşan bildirimleri gönderir (sırayla sürpriz, hediye, etkinlik, davet; kişiye en fazla 1). */
function saatlik() {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(30000)) return;
  try {
    const now = Date.now();
    const push = dbGet('push') || {}, rooms = dbGet('rooms') || {};
    const byUid = {};
    Object.keys(rooms).forEach(function (rid) { const r = rooms[rid] || {}; if (r.a) byUid[r.a] = [rid, r]; if (r.b) byUid[r.b] = [rid, r]; });
    const ev = EVENTS.filter(function (x) { return now >= x.from && now < x.to; })[0];
    let web = 0, android = 0, users = 0;
    const result = {};
    Object.keys(push).forEach(function (uid) {
      const toks = push[uid] || {}, keys = Object.keys(toks);
      if (!keys.length) return;
      users++; keys.forEach(function (k) { if (toks[k] && toks[k].p === 'a') android++; else web++; });
      const hit = byUid[uid]; if (!hit) return;
      const rid = hit[0], room = hit[1], partner = room.a === uid ? room.b : room.a;
      const log = dbGet('pushLog/' + uid) || {}, done = log.done || {};
      const tries = [];
      if (partner) {
        const sur = dbGet('live/' + rid + '/surprise') || {};
        Object.keys(sur).forEach(function (id) { const s = sur[id] || {}; if (s.to === uid && !s.seen && s.openAt <= now && !done['s_' + id]) tries.push(['surprise', 's_' + id, true]); });
      }
      if (ev) {
        if (!done['ev_' + ev.id]) tries.push(['event', 'ev_' + ev.id]);
        else if (!done['gift_' + ev.id] && now - done['ev_' + ev.id] > 3 * DAY && !dbGet('users/' + uid + '/inv/santaHat')) tries.push(['gift', 'gift_' + ev.id]);
      }
      const age = room.info && room.info.createdAt ? now - room.info.createdAt : 0;
      if (!partner && room.a === uid && age < 10 * DAY) {
        if (age > DAY && !done.invite1) tries.push(['invite', 'invite1']);
        else if (age > 4 * DAY && done.invite1 && !done.invite2) tries.push(['reinvite', 'invite2']);
      }
      for (let i = 0; i < tries.length; i++) {
        const t = tries[i];
        const r = send(uid, t[0], { key: t[1], name: t[2] && partner ? dbGet('users/' + partner + '/name') : '' });
        result[uid.slice(0, 6) + ':' + t[1]] = r.ok ? 'gönderildi' : r.why;
        if (r.ok || r.stop) break; // günlük sınır, sessiz saat vb.: sıradakini de deneme
      }
    });
    dbPut('metrics/pushTokens', { users: users, web: web, android: android, at: now });
    // Hesabı silinen kişinin bildirim günlüğü (istemci pushLog'a yazamaz, silmeyi betik yapar)
    Object.keys(dbGet('pushLog') || {}).forEach(function (uid) {
      if (!push[uid] && dbGet('users/' + uid + '/roomId') === null && dbGet('users/' + uid + '/name') === null) dbPut('pushLog/' + uid, null);
    });
    Logger.log(JSON.stringify(result));
  } finally { lock.releaseLock(); }
}

/** Bütün sınırları uygular, kişinin her cihazına gönderir, kaydı ve sayacı yazar. stop: bugün bu kişiye başka deneme yapma. */
function send(uid, kind, opt) {
  opt = opt || {};
  const now = Date.now();
  const tokens = dbGet('push/' + uid) || {}, keys = Object.keys(tokens);
  if (!keys.length) return { ok: false, why: 'jeton yok', stop: true };
  const seen = dbGet('metrics/online/' + uid) || 0;
  if (now - seen < 3 * 60 * 1000) return { ok: false, why: 'çevrimiçi', stop: true };
  const log = dbGet('pushLog/' + uid) || {};
  log.done = log.done || {};
  // Son bildirimden sonra uygulamayı açtı mı (yeni bildirimden önce bakılır)? 3 kez üst üste açmadıysa 7 gün ara
  if (log.last && !log.checked && now - log.last > 6 * H) {
    log.miss = seen > log.last ? 0 : (log.miss || 0) + 1;
    log.checked = true;
    if (log.miss >= 3) { log.pause = now + 7 * DAY; log.miss = 0; }
    dbPut('pushLog/' + uid, log);
  }
  if (log.pause && log.pause > now) return { ok: false, why: 'ara', stop: true };
  if (opt.key && log.done[opt.key]) return { ok: false, why: 'gönderilmişti' };
  const z = Number(tokens[keys[0]].z); const off = isFinite(z) && Math.abs(z) <= 840 ? z : 180; // dakika; yoksa Türkiye
  const local = new Date(now + off * 60 * 1000), hour = local.getUTCHours(), today = local.toISOString().slice(0, 10);
  if (hour < 9 || hour >= 22) return { ok: false, why: 'sessiz saat', stop: true };
  if (log.day === today) return { ok: false, why: 'bugün gönderildi', stop: true };
  const week = (log.week || []).filter(function (t) { return now - t < 7 * DAY; });
  if (week.length >= 4) return { ok: false, why: 'haftalık sınır', stop: true };

  let sent = 0;
  const url = SITE + '?n=' + kind;
  keys.forEach(function (k) {
    const tk = tokens[k] || {};
    const L = TEXT[tk.l] || TEXT.en;
    const tx = (L[kind] || TEXT.en[kind]).map(function (s) { return s.replace('{n}', String(opt.name || (tk.l === 'tr' ? 'Partnerin' : 'Your partner')).slice(0, 30)); });
    const msg = tk.p === 'a'
      ? { token: tk.t, android: { priority: 'high', ttl: '43200s' }, data: { kind: kind, title: tx[0], body: tx[1], url: url } }
      : { token: tk.t, webpush: { notification: { title: tx[0], body: tx[1], icon: SITE + 'assets/icon-192.png', tag: 'lr-' + kind }, fcm_options: { link: url } } };
    const r = UrlFetchApp.fetch('https://fcm.googleapis.com/v1/projects/' + PROJECT + '/messages:send', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': PROJECT }, // kota Firebase projesine yazılır
      payload: JSON.stringify({ message: msg }),
    });
    const code = r.getResponseCode();
    if (code === 200) sent++;
    else if (code === 404 || code === 400 && /UNREGISTERED|INVALID_ARGUMENT/.test(r.getContentText())) dbPut('push/' + uid + '/' + k, null);
  });
  if (!sent) return { ok: false, why: 'gönderilemedi' };
  week.push(now);
  log.day = today; log.week = week; log.last = now; log.checked = false;
  if (opt.key) log.done[opt.key] = now;
  dbPut('pushLog/' + uid, log);
  const day = Utilities.formatDate(new Date(), 'Europe/Istanbul', 'yyyy-MM-dd');
  const c = dbGet('metrics/push/' + day + '/' + kind) || 0;
  dbPut('metrics/push/' + day + '/' + kind, c + 1);
  return { ok: true, sent: sent };
}

/** Kurulumdan sonra bir kez editörden çalıştır: izin ister, saatlik zamanlayıcıyı kurar ve bir kez çalıştırır. */
function kur() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'saatlik') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('saatlik').timeBased().everyHours(1).create();
  saatlik();
}

// K5-B: Android widget'ları buradan okur. GET ?k=<uid>.<anahtar>  ->  { draw, pet, rel, ytradio, music }
// Anahtar yalnızca widgetKeys/{uid}/{anahtar} kayıtlıysa ve kişi hâlâ o evin üyesiyse geçerlidir; yalnızca widget verisi döner.
function doGet(e) {
  try {
    const k = String(e.parameter.k || '');
    const m = k.match(/^([A-Za-z0-9]{10,40})\.([a-f0-9]{36})$/);
    if (!m) return out({ ok: false, why: 'anahtar' });
    const rec = dbGet('widgetKeys/' + m[1] + '/' + m[2]);
    if (!rec || !rec.rid) return out({ ok: false, why: 'anahtar' });
    const room = dbGet('rooms/' + rec.rid);
    if (!room || (room.a !== m[1] && room.b !== m[1])) return out({ ok: false, why: 'oda' });
    const live = 'live/' + rec.rid + '/';
    return out({ ok: true, draw: dbGet(live + 'draw'), pet: dbGet(live + 'pet'), rel: dbGet(live + 'rel'), ytradio: dbGet(live + 'ytradio'), music: dbGet(live + 'music') });
  } catch (err) {
    return out({ ok: false, why: String(err && err.message || err).slice(0, 120) });
  }
}

function whoIs(idToken) {
  if (!idToken) return null;
  const r = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + WEB_KEY, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ idToken: idToken }),
  });
  if (r.getResponseCode() !== 200) return null;
  const u = (JSON.parse(r.getContentText()).users || [])[0];
  return u && u.localId || null;
}
function dbGet(path) {
  const r = UrlFetchApp.fetch(DB + '/' + path + '.json?access_token=' + ScriptApp.getOAuthToken(), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('okuma ' + r.getResponseCode());
  return JSON.parse(r.getContentText());
}
function dbPut(path, value) {
  UrlFetchApp.fetch(DB + '/' + path + '.json?access_token=' + ScriptApp.getOAuthToken(), {
    method: value === null ? 'delete' : 'put', contentType: 'application/json', muteHttpExceptions: true,
    payload: value === null ? undefined : JSON.stringify(value),
  });
}
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/** Kurulumdan sonra bir kez editörden çalıştır: yetki ister ve veritabanına erişimi dener. */
function deneme() {
  const r = UrlFetchApp.fetch(DB + '/rooms.json?shallow=true&access_token=' + ScriptApp.getOAuthToken(), { muteHttpExceptions: true });
  Logger.log(r.getResponseCode() === 200 ? 'veritabanı erişimi tamam' : 'veritabanı erişimi YOK: ' + r.getResponseCode());
}
