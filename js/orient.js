// Android uygulamasında ekran yönü. Varsayılan "auto": telefon nasıl tutuluyorsa öyle.
// 2.2.1+ bunu kendisi yapar (sensörle sürekli). Daha eski uygulamalar yalnızca "landscape" / "portrait" bilir:
// orada açılışta eğim bir kez okunur ve yön ona göre seçilir. Menüden seçilen yön telefonda kalıcıdır (lr.orient).
const KEY = 'lr.orient', app = () => (window.LoveRoomApp?.setOrientation ? window.LoveRoomApp : null);
const ver = (v) => String(v || '0').split('.').reduce((n, p) => n * 1000 + (parseInt(p, 10) || 0), 0);
const nativeAuto = () => ver(app()?.version?.()) >= ver('2.2.1');
const set = (o) => { if (app().orientation?.() !== o) app().setOrientation(o); };

export const orientPref = () => { const o = localStorage.getItem(KEY); return o === 'portrait' || o === 'landscape' ? o : 'auto'; };
export const orientKnown = { ok: false }; // eğim gerçekten okunabildi mi (Yenilikler kartı buna bakar)
const isPortrait = () => matchMedia('(orientation: portrait)').matches;

/** Yerçekiminden yön: x, y cihazın doğal duruşuna göredir (tabletlerde doğal duruş yatay olabilir). Masada düz duruyorsa null. */
export function tiltToOrient(x, y, naturalLandscape) {
  if (Math.hypot(x, y) < 4 || Math.abs(Math.abs(x) - Math.abs(y)) < 1.5) return null; // düz ya da çapraz: karar verme
  return (Math.abs(y) > Math.abs(x)) !== naturalLandscape ? 'portrait' : 'landscape';
}
const readTilt = () => new Promise((done) => {
  let left = null;
  const end = (o) => { removeEventListener('devicemotion', on); clearTimeout(left); done(o); };
  const on = (e) => {
    const g = e.accelerationIncludingGravity;
    if (g?.x == null || g.y == null) return;
    orientKnown.ok = true;
    const so = screen.orientation, turned = (so?.angle ?? 90) % 180 !== 0;
    end(tiltToOrient(g.x, g.y, isPortrait() === turned));
  };
  left = setTimeout(() => end(null), 2500);
  addEventListener('devicemotion', on);
});

/** Açılışta ve sinemadan çıkınca: seçilmiş yön ya da telefonun eğimi. */
export async function applyOrient() {
  if (!app()) return;
  const p = orientPref();
  if (p !== 'auto') return set(p);
  if (nativeAuto()) { orientKnown.ok = true; return set('auto'); }
  const o = await readTilt();
  if (o && orientPref() === 'auto') set(o);
}
/** Menü düğmesi: otomatik → dikey → yatay. Yeni seçimi döndürür. */
export function cycleOrient() {
  const next = { auto: 'portrait', portrait: 'landscape', landscape: 'auto' }[orientPref()];
  if (next === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, next);
  applyOrient();
  return next;
}
/** Sinemadaki döndür düğmesi: yalnızca o an için çevirir; çıkınca applyOrient eski hâle getirir. */
export const flipOrient = () => app()?.setOrientation(isPortrait() ? 'landscape' : 'portrait');
