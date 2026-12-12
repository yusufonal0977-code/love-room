// Link gönderme: her cihazda aynı küçük pencere, yalnızca WhatsApp, Instagram ve kopyalama (kullanıcı isteği).
// Davet linki, vitrin linki ve "uygulamayı paylaş" bunu kullanır.
import { h, icon, openSheet, closeSheet, toast } from '../ui.js';
import { t } from '../i18n.js';

export async function copyText(s) { try { await navigator.clipboard.writeText(s); return true; } catch { return false; } }
const outside = (u) => { if (window.LoveRoomApp || !window.open(u, '_blank')) location.href = u; }; // uygulama dış adresi kendi uygulamasında açar

/** text: linkin önündeki cümle. Dönüş: 'share' | 'copy' | null (vazgeçildi). */
export function sendLink({ text, url, copied = 'Link kopyalandı' }) {
  const full = `${text} ${url}`, fail = () => toast(t('Kopyalanamadı. Linke basılı tutup kopyala.'));
  return new Promise((done) => {
    const b = openSheet({ title: 'Nereden gönderelim?', iconName: 'send', onClose: () => done(null) });
    const btn = (ic, name, cls, fn) => h('button', { class: cls, html: `${icon(ic)} ${name}`, onclick: fn });
    b.append(h('div', { class: 'linkbox' }, url), h('div', { class: 'row wrap sendrow' },
      btn('chat', 'WhatsApp', '', () => { done('share'); closeSheet(); outside(`https://wa.me/?text=${encodeURIComponent(full)}`); }),
      // Instagram hazır mesaj kabul etmez: yazı kopyalanır, mesaj kutusu açılır
      btn('cam', 'Instagram', '', async () => { if (!await copyText(full)) return fail(); done('share'); closeSheet(); toast(t('Kopyalandı: Instagram\'da mesaja yapıştır')); outside('https://www.instagram.com/direct/inbox/'); }),
      btn('copy', t('Linki kopyala'), 'primary', async () => { if (!await copyText(url)) return fail(); done('copy'); closeSheet(); toast(t(copied)); })));
  });
}
