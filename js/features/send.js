// Link gönderme: telefonda doğrudan telefonun uygulama seçme menüsü açılır (WhatsApp, Instagram, mesajlar…),
// bilgisayarda küçük bir pencereden uygulama seçilir. Davet linki, vitrin linki ve "uygulamayı paylaş" bunu kullanır.
import { h, icon, openSheet, closeSheet, toast } from '../ui.js';
import { t } from '../i18n.js';

const phone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
export async function copyText(s) { try { await navigator.clipboard.writeText(s); return true; } catch { return false; } }

/** text: linkin önündeki cümle. Dönüş: 'share' | 'copy' | 'sheet' | null (vazgeçildi). */
export async function sendLink({ text, url, copied = 'Link kopyalandı' }) {
  const full = `${text} ${url}`, app = window.LoveRoomApp;
  try {
    if (app?.shareText) { if (app.shareText(full)) return 'share'; }
    else if (app?.shareImage) { // 2.2.1'den eski uygulama yalnızca görsel paylaşabiliyor: kapak görseli + link yazısı
      const blob = await (await fetch('assets/og-image.png')).blob();
      const img = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(blob); });
      if (app.shareImage(img, full, 'getloveroom.png')) return 'share';
    } else if (phone() && navigator.share) { await navigator.share({ title: 'Get Love Room', text, url }); return 'share'; }
  } catch (e) { if (e?.name === 'AbortError') return null; }
  if (app || phone()) { toast(t(await copyText(full) ? copied : 'Kopyalanamadı. Linke basılı tutup kopyala.')); return 'copy'; }
  // Bilgisayar
  const b = openSheet({ title: 'Nereden gönderelim?', iconName: 'send' });
  const go = (ic, name, href) => h('a', { class: 'btn', href, target: '_blank', rel: 'noopener', html: `${icon(ic)} ${name}`, onclick: () => closeSheet() });
  const e = encodeURIComponent;
  b.append(h('div', { class: 'linkbox' }, url), h('div', { class: 'row wrap sendrow' },
    go('chat', 'WhatsApp', `https://wa.me/?text=${e(full)}`),
    go('send', 'Telegram', `https://t.me/share/url?url=${e(url)}&text=${e(text)}`),
    go('user', t('E-posta'), `mailto:?subject=${e('Get Love Room')}&body=${e(full)}`),
    navigator.share ? h('button', { html: `${icon('share')} ${t('Diğer uygulamalar')}`, onclick: () => navigator.share({ title: 'Get Love Room', text, url }).then(closeSheet).catch(() => {}) }) : null,
    h('button', { class: 'primary', html: `${icon('copy')} ${t('Linki kopyala')}`, onclick: async () => { if (await copyText(url)) { closeSheet(); toast(t(copied)); } else toast(t('Kopyalanamadı. Linke basılı tutup kopyala.')); } })));
  return 'sheet';
}
