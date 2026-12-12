// Sesli/görüntülü sohbet (WebRTC, eşler arası). Sinyalleşme Firebase üzerinden.
//
// İki kişi de odadayken bağlantı kendiliğinden kurulur (konuşma her zaman açık bir oda gibi).
// Bağlantıda baştan dört kanal açılır: mikrofon, kamera, ekran görüntüsü ve ekran sesi. Kamerayı/ekranı
// açıp kapatmak yeniden anlaşma gerektirmez; sadece o kanaldaki parça değişir.
// Farklı ağlarda (mobil veri, sıkı modemler) bağlantı config.js'teki TURN sunucusu üzerinden geçer.
import { ICE_SERVERS, loadIce } from './config.js';
import { t } from './i18n.js';
import { capture, tune, changeQuality, savedOpts } from './screenshare.js';

const SLOTS = ['audio', 'cam', 'screen', 'screenAudio'];

/** Tarayıcı hatasını kullanıcıya anlaşılır bir cümleye çevirir. */
export function mediaError(e, what) {
  const n = e?.name || '';
  what = t(what);
  if (!window.isSecureContext) return t('{what} sadece https adresinde çalışır.', { what });
  if (n === 'NotAllowedError' || n === 'SecurityError') return t('{what} izni verilmedi. Adres çubuğundaki kilit simgesinden izin verip sayfayı yenile.', { what });
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return t('{what} bulunamadı.', { what });
  if (n === 'NotReadableError' || n === 'AbortError') return t('{what} başka bir uygulama tarafından kullanılıyor (Zoom, Discord vb. kapat).', { what });
  return t('{what} açılamadı.', { what });
}

export function createCall({ uid, send, onRemote, onState }) {
  loadIce(); // TURN kimliği arka planda gelir; ilk bağlantıya kadar hazır olur
  let pc = null, partner = null, pendingIce = [];
  let mic = null, cam = null, screen = null, shareOpts = savedOpts();
  let discT = null, upT = null;
  // Kurulum adımları sıraya girer. İkisi odaya aynı anda girince art arda iki teklif doğar; iç içe işlenirse
  // cevap "yalnızca alırım" diye çıkıyor, bağlantı kurulu görünürken partnerin sesi ve görüntüsü hiç gelmiyordu.
  // Zaman sınırı: kapatılan bağlantıda bekleyen adım hiç bitmez, sırayı kilitlemesin.
  let queue = Promise.resolve(), n = 0; // n: geçerli teklifin numarası; eski teklifin cevabı ve adayları karışmasın
  const inTurn = (fn) => (queue = queue.then(() => Promise.race([fn(), new Promise((r) => setTimeout(r, 8000))]))
    .catch((e) => console.debug('sinyal yok sayıldı', e))); // eski teklife geç gelen cevap vb.
  const remote = Object.fromEntries(SLOTS.map((s) => [s, new MediaStream()]));
  const levels = { me: 0, partner: 0 };
  const status = { mic: 'unknown', micError: '', connection: 'idle', route: '' };
  let audioCtx = null;
  const emit = (patch) => { Object.assign(status, patch); onState?.({ ...status, ...patch }); };

  // Mikrofon kapatılınca yalnızca susturulmaz, tamamen bırakılır: yankı gidermeli bir mikrofon açık kaldıkça Android
  // telefonu "görüşme" kipine alır; TV ve pikap boğuk arama sesinden çıkar, ses düzeyi de sıfıra inmez.
  // "Kulaklıktayım" seçiliyse yankı giderme istenmez (kulaklıkta yankı olmaz): mikrofon açıkken de kip değişmez.
  let wantMic = true, micReq = null;
  const headset = () => { try { return localStorage.getItem('lr.headset') === '1'; } catch { return false; } };
  const getMic = () => (micReq ??= openMic().finally(() => (micReq = null)));
  async function openMic() {
    if (mic) return mic;
    wantMic = true;
    const fx = !headset();
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: fx, noiseSuppression: fx, autoGainControl: fx } });
      if (!wantMic) { s.getTracks().forEach((x) => x.stop()); return null; } // izin beklenirken kapatıldı
      mic = s;
      meter('me', mic);
      emit({ mic: 'ok', micError: '' });
      if (pc) await attachTracks();
    } catch (e) {
      mic = null; wantMic = false;
      emit({ mic: 'error', micError: mediaError(e, 'Mikrofon') });
    }
    return mic;
  }

  async function dropMic() {
    wantMic = false;
    mic?.getTracks().forEach((x) => x.stop());
    mic = null;
    meters.me?.disconnect(); delete meters.me; levels.me = 0;
    await attachTracks();
  }

  /** Ses seviyesi: konuşan kişinin isminin yanında dalga gösterilir. */
  const meters = {};
  function meter(who, stream) {
    try {
      audioCtx ??= new AudioContext();
      meters[who]?.disconnect();
      const src = audioCtx.createMediaStreamSource(stream);
      const an = audioCtx.createAnalyser();
      an.fftSize = 256;
      src.connect(an);
      meters[who] = src;
      const buf = new Uint8Array(an.frequencyBinCount);
      const tick = () => {
        if (meters[who] !== src) return;
        an.getByteFrequencyData(buf);
        let sum = 0;
        for (const v of buf) sum += v;
        levels[who] = sum / buf.length;
        setTimeout(tick, 60); // rAF değil: sekme arka planda da çalışsın
      };
      tick();
    } catch { /* ses ölçümü desteklenmiyor */ }
  }

  function newPeer(id) {
    n = id || 0;
    pc?.close();
    pendingIce = [];
    pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const me = pc;
    // Kurulum takılırsa tarayıcının 'failed' demesi çok sürer (hiç demeyebilir): 10 sn'de bağlanmadıysa baştan kur
    clearTimeout(upT);
    upT = setTimeout(() => me === pc && ['new', 'connecting'].includes(pc.connectionState) && reconnect(), 10000);
    pc.onicecandidate = (e) => e.candidate && me === pc && send(partner, { t: 'ice', c: e.candidate.toJSON(), ...(id ? { n: id } : {}) });
    pc.ontrack = (e) => {
      const slot = SLOTS[+e.transceiver.mid] ?? 'screen';
      const st = remote[slot];
      st.getTracks().forEach((t) => st.removeTrack(t));
      st.addTrack(e.track);
      // TV yayını: alıcı tamponu kısa (gecikme az olsun) ama sıfır değil: sıfırda ses çıtırdıyor
      if (slot === 'screen' || slot === 'screenAudio') { try { e.receiver.jitterBufferTarget = 80; e.receiver.playoutDelayHint = 0.08; } catch { /* eski tarayıcı */ } }
      if (slot === 'audio') meter('partner', st);
      onRemote?.(slot, st);
    };
    pc.onconnectionstatechange = () => {
      if (me !== pc) return;
      const s = pc.connectionState;
      emit({ connection: s });
      clearTimeout(discT);
      if (s === 'connected') routeInfo();
      if (s === 'failed') reconnect();
      // Kısa kopmalar kendiliğinden düzelir; 5 sn'den uzunsa yeniden kur.
      if (s === 'disconnected') discT = setTimeout(() => pc?.connectionState === 'disconnected' && reconnect(), 5000);
    };
    return pc;
  }

  /** Bağlantı doğrudan mı yoksa TURN aktarıcısıyla mı kuruldu (tanı penceresi için). */
  async function routeInfo() {
    try {
      const stats = await pc.getStats();
      let pair = null;
      stats.forEach((r) => { if (r.type === 'candidate-pair' && r.state === 'succeeded' && (r.nominated || r.selected)) pair = r; });
      const local = pair && stats.get(pair.localCandidateId);
      emit({ route: local?.candidateType === 'relay' ? 'aktarıcı (TURN)' : local ? 'doğrudan' : '' });
    } catch { /* yok say */ }
  }

  const isOfferer = () => partner && uid < partner;

  async function attachTracks() {
    if (!pc) return;
    const tr = pc.getTransceivers();
    const tracks = [mic?.getAudioTracks()[0], cam?.getVideoTracks()[0], screen?.getVideoTracks()[0], screen?.getAudioTracks()[0]];
    for (let i = 0; i < 4; i++) if (tr[i]) await tr[i].sender.replaceTrack(tracks[i] ?? null).catch(() => {});
    // Seçilen yayın kalitesi: bit hızı, fps ve öncelik
    if (tr[2] && screen) await tune(tr[2].sender, shareOpts);
  }

  const restart = () => inTurn(makeOffer);
  async function makeOffer() {
    if (!partner) return;
    const id = Date.now(), pc = newPeer(id);
    emit({ connection: 'connecting' });
    pc.addTransceiver('audio', { direction: 'sendrecv' });
    pc.addTransceiver('video', { direction: 'sendrecv' });
    pc.addTransceiver('video', { direction: 'sendrecv' });
    pc.addTransceiver('audio', { direction: 'sendrecv' });
    await attachTracks();
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    if (partner) send(partner, { t: 'offer', sdp: offer.sdp, n: id });
  }

  function reconnect() {
    if (!partner) return;
    if (isOfferer()) restart();
    else send(partner, { t: 'hello', force: true });
  }

  const onSignal = (msg) => inTurn(() => handle(msg));

  async function handle(msg) {
    if (msg.from !== partner) return;
    if (msg.t === 'offer') {
      if (msg.n && msg.n < n) return; // sırası geçmiş teklif
      const pc = newPeer(msg.n);
      emit({ connection: 'connecting' });
      await pc.setRemoteDescription({ type: 'offer', sdp: msg.sdp });
      pc.getTransceivers().forEach((t) => (t.direction = 'sendrecv'));
      await attachTracks();
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (partner) send(partner, { t: 'answer', sdp: answer.sdp, ...(msg.n ? { n: msg.n } : {}) });
      flush();
    } else if (msg.t === 'answer' && pc && pc.signalingState === 'have-local-offer' && (!msg.n || msg.n === n)) {
      await pc.setRemoteDescription({ type: 'answer', sdp: msg.sdp });
      flush();
    } else if (msg.t === 'ice' && (!msg.n || msg.n === n)) {
      if (pc?.remoteDescription) await pc.addIceCandidate(msg.c).catch(() => {});
      else pendingIce.push(msg.c);
    } else if (msg.t === 'hello' && isOfferer() && (msg.force || !pc || ['failed', 'closed', 'disconnected'].includes(pc.connectionState) || !pc.remoteDescription)) {
      restart();
    }
  }
  function flush() {
    const q = pendingIce;
    pendingIce = [];
    q.forEach((c) => pc.addIceCandidate(c).catch(() => {}));
  }

  return {
    levels,
    remote,
    status,
    getMic,
    onSignal,
    reconnect,
    /** Tarayıcıların otomatik ses engelini aşmak için bir dokunuşla çağrılır. */
    unlock() { audioCtx?.state === 'suspended' && audioCtx.resume(); },
    /** Partner odaya girdi/çıktı. */
    async setPartner(p) {
      if (p === partner) return;
      partner = p;
      if (!p) { pc?.close(); pc = null; n = 0; emit({ connection: 'idle', route: '' }); return; }
      if (wantMic) await getMic();
      if (isOfferer()) restart();
      else send(partner, { t: 'hello' }); // teklifçi tarafı uyandır
    },
    get micOn() { return !!mic; },
    /** Aç / kapat; yeni durumu döndürür. Açılamadıysa status.mic 'error' olur. */
    async toggleMic() {
      if (mic || micReq) await dropMic(); else await getMic();
      return !!mic;
    },
    get headset() { return headset(); },
    async setHeadset(on) {
      try { localStorage.setItem('lr.headset', on ? '1' : '0'); } catch { /* gizli sekme */ }
      if (mic) { await dropMic(); await getMic(); }
    },
    async toggleCam() {
      if (cam) {
        cam.getTracks().forEach((t) => t.stop());
        cam = null;
      } else {
        try { cam = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 640 }, facingMode: 'user' } }); }
        catch (e) { onState?.({ ...status, camError: mediaError(e, 'Kamera') }); return false; }
      }
      await attachTracks();
      return !!cam;
    },
    get camStream() { return cam; },
    get canShareScreen() { return !!navigator.mediaDevices?.getDisplayMedia; },
    /** opts: { q, mode } yayın kalitesi (screenshare.js); verilmezse son seçilen. */
    async toggleScreen(opts) {
      if (screen) {
        screen.getTracks().forEach((t) => t.stop());
        screen = null;
      } else {
        try {
          shareOpts = opts || savedOpts();
          screen = await capture(shareOpts);
          const v = screen.getVideoTracks()[0];
          if (v) v.onended = () => { screen = null; attachTracks(); onState?.({ ...status, screen: false }); };
          if (!screen.getAudioTracks()[0]) onState?.({ ...status, screenNoAudio: true });
        } catch { return false; }
      }
      await attachTracks();
      return !!screen;
    },
    /** Yayın sürerken kaliteyi değiştirir. */
    async setScreenQuality(opts) {
      shareOpts = opts;
      if (screen) await changeQuality(screen, opts, pc ? [pc.getTransceivers()[2]?.sender].filter(Boolean) : []);
    },
    get screenStream() { return screen; },
    /** Hazır bir akışı TV kanalından gönderir (telefondan video dosyası ya da arka kamera). null → durdur. */
    async useStream(stream) {
      if (screen && screen !== stream) screen.getTracks().forEach((t) => t.stop());
      screen = stream || null;
      const v = stream?.getVideoTracks()[0], a = stream?.getAudioTracks()[0];
      if (a) a.contentHint = 'music'; // film sesi konuşma sanılıp süzülmesin
      if (v) {
        v.contentHint = 'motion';
        v.addEventListener('ended', () => { if (screen === stream) { screen = null; attachTracks(); onState?.({ ...status, screen: false }); } });
      }
      await attachTracks();
      return !!screen;
    },
  };
}
