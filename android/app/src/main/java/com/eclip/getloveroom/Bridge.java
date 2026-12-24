package com.eclip.getloveroom;

import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * Sitenin uygulamaya verdiği bilgiler ve istekleri (window.LoveRoomApp).
 * Güvenli yol: MainActivity yalnızca https://getloveroom.com ana çerçevesine küçük bir aracı betik koyar; istekler
 * mesaj olarak handle()'a gelir. Sitenin TV'sinde açılan başka siteler (iframe) bu köprüye ulaşamaz.
 * Eski WebView'lerde (mesaj kanalı yoksa) aynı metotlar @JavascriptInterface ile verilir.
 */
public class Bridge {
  private final Context ctx;
  private final java.lang.ref.WeakReference<MainActivity> act;
  Bridge(Context c, MainActivity a) { ctx = c.getApplicationContext(); act = new java.lang.ref.WeakReference<>(a); }
  static SharedPreferences prefs(Context c) { return c.getSharedPreferences("lr", Context.MODE_PRIVATE); }

  /** Oturum: { rid, uid, refreshToken, lang } — widget'lar Firebase'den bununla okur. */
  @JavascriptInterface public void session(String json) {
    prefs(ctx).edit().putString("session", json).apply();
    WidgetWorker.runNow(ctx);
  }
  /** Çıkış yapınca widget'lar boşalsın. */
  @JavascriptInterface public void logout() {
    prefs(ctx).edit().clear().apply();
    WidgetWorker.runNow(ctx);
  }
  /** Evcil hayvanın piksel resmi (PNG dataURL); türü/rengi değişince site yeniden gönderir. */
  @JavascriptInterface public void petImage(String key, String dataUrl) {
    try {
      try (FileOutputStream o = new FileOutputStream(new File(ctx.getFilesDir(), "pet.png"))) { o.write(decode(dataUrl)); }
      prefs(ctx).edit().putString("petKey", key).apply();
      WidgetWorker.runNow(ctx);
    } catch (Exception ignored) { }
  }
  /** Widget arka planı: sitenin çizdiği oda resmi (clock | pet | draw | music). */
  @JavascriptInterface public void sceneArt(String kind, String dataUrl) {
    if (!kind.matches("clock|pet|draw|music")) return;
    try (FileOutputStream o = new FileOutputStream(new File(ctx.getFilesDir(), "art_" + kind + ".png"))) { o.write(decode(dataUrl)); } catch (Exception ignored) { }
  }
  /** Bir şey değişti (çizim, hayvan bakımı): widget'ları hemen yenile. */
  @JavascriptInterface public void refresh() { WidgetWorker.runNow(ctx); }
  /** Ekran yönü: "auto" (varsayılan, telefonun eğimi), "portrait" ya da "landscape"; telefonda kalıcı. Eski "orientation" anahtarı okunmaz: orada hep yatay varsayılandı. */
  @JavascriptInterface public String orientation() { return prefs(ctx).getString("orient2", "auto"); }
  @JavascriptInterface public void setOrientation(String o) {
    prefs(ctx).edit().putString("orient2", "portrait".equals(o) || "landscape".equals(o) ? o : "auto").apply();
    MainActivity a = act.get();
    if (a != null) a.runOnUiThread(() -> { MainActivity.applyOrientation(a); a.refreshShim(); });
  }
  /** Telefonun ana ekranı widget'ı uygulamanın içinden eklemeye izin veriyor mu (Android 8+ ve destekleyen ana ekran). */
  @JavascriptInterface public boolean canPinWidget() {
    return Build.VERSION.SDK_INT >= 26 && android.appwidget.AppWidgetManager.getInstance(ctx).isRequestPinAppWidgetSupported();
  }
  /** "Widget ekle": telefon "ana ekrana eklensin mi?" diye sorar; onaylanınca widget ekrana yerleşir. */
  @JavascriptInterface public boolean pinWidget(String kind) {
    if (!canPinWidget()) return false;
    Class<?> cls = "pet".equals(kind) ? PetWidget.class : "draw".equals(kind) ? DrawWidget.class : "music".equals(kind) ? MusicWidget.class : ClockWidget.class;
    WidgetWorker.runNow(ctx);
    return android.appwidget.AppWidgetManager.getInstance(ctx).requestPinAppWidget(new android.content.ComponentName(ctx, cls), null, null);
  }
  @JavascriptInterface public String version() { return BuildConfig.VERSION_NAME; }
  /** Google Play'in uygulama içi yorum penceresi (açılamazsa Play Store'daki sayfa). */
  @JavascriptInterface public void review() {
    MainActivity a = act.get();
    if (a != null) a.runOnUiThread(a::requestReview);
  }

  /** Google ile giriş: Google, uygulama içindeki sayfada girişe izin vermez; tarayıcıda yapılır, sonuç getloveroom://auth ile döner. */
  @JavascriptInterface public void googleLogin() {
    // Tek seferlik doğrulama kodu: tarayıcıdan dönen giriş yalnızca bu kodla kabul edilir (başka uygulama sahte giriş yollayamasın)
    String st = new java.math.BigInteger(130, new java.security.SecureRandom()).toString(32);
    prefs(ctx).edit().putString("gstate", st).putLong("gstateAt", System.currentTimeMillis()).apply();
    Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(MainActivity.SITE + "app-login.html?s=" + st)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    ctx.startActivity(i);
  }

  /** Görseli galeriye (Resimler/Get Love Room) kaydeder. */
  @JavascriptInterface public boolean saveImage(String dataUrl, String name) {
    try {
      byte[] data = decode(dataUrl);
      String mime = dataUrl.startsWith("data:image/png") ? "image/png" : "image/jpeg";
      if (Build.VERSION.SDK_INT >= 29) {
        ContentValues v = new ContentValues();
        v.put(MediaStore.Images.Media.DISPLAY_NAME, name);
        v.put(MediaStore.Images.Media.MIME_TYPE, mime);
        v.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Get Love Room");
        Uri u = ctx.getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
        try (OutputStream o = ctx.getContentResolver().openOutputStream(u)) { o.write(data); }
      } else {
        File dir = new File(ctx.getExternalFilesDir(Environment.DIRECTORY_PICTURES), "Get Love Room");
        dir.mkdirs();
        try (FileOutputStream o = new FileOutputStream(new File(dir, name))) { o.write(data); }
      }
      return true;
    } catch (Exception e) { return false; }
  }

  /** Görseli telefonun paylaşım menüsüyle paylaşır (Instagram, WhatsApp...). */
  @JavascriptInterface public boolean shareImage(String dataUrl, String text, String name) {
    try {
      File dir = new File(ctx.getCacheDir(), "share"); dir.mkdirs();
      File f = new File(dir, name.replaceAll("[^\\w.-]", "_"));
      try (FileOutputStream o = new FileOutputStream(f)) { o.write(decode(dataUrl)); }
      Uri u = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".files", f);
      Intent s = new Intent(Intent.ACTION_SEND).setType(dataUrl.startsWith("data:image/png") ? "image/png" : "image/jpeg")
          .putExtra(Intent.EXTRA_STREAM, u).putExtra(Intent.EXTRA_TEXT, text).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
      ctx.startActivity(Intent.createChooser(s, null).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION));
      return true;
    } catch (Exception e) { return false; }
  }

  /** Yazıyı/linki telefonun uygulama seçme menüsüyle paylaşır. */
  @JavascriptInterface public boolean shareText(String text) {
    try {
      Intent s = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
      ctx.startActivity(Intent.createChooser(s, null).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
      return true;
    } catch (Exception e) { return false; }
  }

  // ---------- Bildirimler (PushService, tools/apps-script/bildirim.gs) ----------
  /** "granted" | "default" (hiç sorulmadı) | "denied" (kapalı; yalnızca ayarlardan açılır). */
  @JavascriptInterface public String pushState() {
    boolean on = androidx.core.app.NotificationManagerCompat.from(ctx).areNotificationsEnabled();
    if (Build.VERSION.SDK_INT >= 33) on = on && ctx.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) == android.content.pm.PackageManager.PERMISSION_GRANTED;
    if (on) return "granted";
    return Build.VERSION.SDK_INT >= 33 && !prefs(ctx).getBoolean("pushAsked", false) ? "default" : "denied";
  }
  /** İzin ister (Android 13+, bir kez); sonuç ve jeton window.__lrPush(jeton, durum) ile döner. */
  @JavascriptInterface public void pushAsk() {
    if ("default".equals(pushState())) {
      prefs(ctx).edit().putBoolean("pushAsked", true).apply();
      ui((m) -> m.requestPermissions(new String[]{ android.Manifest.permission.POST_NOTIFICATIONS }, 9));
    } else pushToken();
  }
  /** Bildirim jetonu (izin yoksa boş); sonuç window.__lrPush(jeton, durum) ile döner. */
  @JavascriptInterface public void pushToken() {
    String st = pushState();
    if (!"granted".equals(st)) { reply("", st); return; }
    try {
      com.google.firebase.messaging.FirebaseMessaging.getInstance().getToken().addOnCompleteListener((t) -> {
        String tok = t.isSuccessful() && t.getResult() != null ? t.getResult() : prefs(ctx).getString("fcm", "");
        if (t.isSuccessful() && t.getResult() != null) prefs(ctx).edit().putString("fcm", tok).apply();
        reply(tok, pushState());
      });
    } catch (Exception e) { reply("", "error"); }
  }
  /** Telefonun bu uygulamaya ait bildirim ayarları (izin kalıcı olarak kapatıldıysa tek yol). */
  @JavascriptInterface public void pushSettings() {
    Intent i = Build.VERSION.SDK_INT >= 26
        ? new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, ctx.getPackageName())
        : new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + ctx.getPackageName()));
    try { ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignored) { }
  }
  private void reply(String tok, String state) {
    ui((m) -> m.evalJs("window.__lrPush && window.__lrPush(" + JSONObject.quote(tok) + "," + JSONObject.quote(state) + ")"));
  }

  /** Google girişinden dönen kod, uygulamanın az önce ürettiğiyle aynı mı (15 dk geçerli, bir kez kullanılır). */
  static boolean checkLoginState(Context c, String s) {
    SharedPreferences p = prefs(c);
    String want = p.getString("gstate", null);
    long at = p.getLong("gstateAt", 0);
    p.edit().remove("gstate").remove("gstateAt").apply();
    return want != null && want.equals(s) && System.currentTimeMillis() - at < 15 * 60_000;
  }

  /** TV'nin ikinci tarayıcısı (yalnızca mesaj kanalıyla: eski WebView'lerde site iframe'de açılmaya devam eder). */
  private void ui(java.util.function.Consumer<MainActivity> f) {
    MainActivity a = act.get();
    if (a != null) a.runOnUiThread(() -> f.accept(a));
  }

  /** Güvenli mesaj kanalından gelen istek: { m: metot, a: [argümanlar] }. */
  void handle(String json) {
    try {
      JSONObject o = new JSONObject(json);
      JSONArray a = o.optJSONArray("a");
      if (a == null) a = new JSONArray();
      switch (o.optString("m")) {
        case "session": session(a.optString(0)); break;
        case "logout": logout(); break;
        case "petImage": petImage(a.optString(0), a.optString(1)); break;
        case "sceneArt": sceneArt(a.optString(0), a.optString(1)); break;
        case "refresh": refresh(); break;
        case "setOrientation": setOrientation(a.optString(0)); break;
        case "pinWidget": pinWidget(a.optString(0)); break;
        case "googleLogin": googleLogin(); break;
        case "review": review(); break;
        case "saveImage": if (!saveImage(a.optString(0), a.optString(1))) Toast.makeText(ctx, R.string.save_failed, Toast.LENGTH_SHORT).show(); break;
        case "shareImage": shareImage(a.optString(0), a.optString(1), a.optString(2)); break;
        case "siteOpen": { String u = a.optString(0); ui((m) -> m.siteOpen(u)); break; }
        case "siteMove": { double x = a.optDouble(0), y = a.optDouble(1), w = a.optDouble(2), h = a.optDouble(3); boolean v = a.optBoolean(4); ui((m) -> m.siteMove(x, y, w, h, v)); break; }
        case "siteClose": ui(MainActivity::siteClose); break;
        case "castStart": ui(MainActivity::castStart); break;
        case "castStop": ui(MainActivity::castStop); break;
        case "pushAsk": pushAsk(); break;
        case "pushToken": pushToken(); break;
        case "pushSettings": pushSettings(); break;
        case "siteVideo": { String c = a.optString(0); ui((m) -> m.siteVideo(c)); break; }
        default: break;
      }
    } catch (Exception ignored) { }
  }

  /** Sayfa başlarken konan aracı betiğin bildiği durum (sürüm, ekran yönü, widget eklenebilir mi). */
  String stateJson() {
    try {
      return new JSONObject().put("version", BuildConfig.VERSION_NAME).put("orientation", orientation()).put("canPin", canPinWidget()).put("push", pushState()).toString();
    } catch (Exception e) { return "{}"; }
  }

  private static byte[] decode(String dataUrl) { return Base64.decode(dataUrl.substring(dataUrl.indexOf(',') + 1), Base64.DEFAULT); }
}
