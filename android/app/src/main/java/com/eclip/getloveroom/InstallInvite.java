package com.eclip.getloveroom;

import android.app.Activity;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import com.android.installreferrer.api.InstallReferrerClient;
import com.android.installreferrer.api.InstallReferrerStateListener;
import java.util.function.Consumer;

/**
 * Davetle gelen kişi uygulamayı Play'den kurunca davet kaybolmasın: site Play linkine referrer=...&davet=KOD ekler,
 * uygulama ilk açılışta bunu Google Play'den okur. Yalnızca davet kodu kullanılır; başka bir şey saklanmaz, gönderilmez.
 */
final class InstallInvite {
  private static final String DONE = "referrer_done";
  private static final long WAIT_MS = 1500; // Play yanıt vermezse açılış bekletilmez

  private InstallInvite() { }

  /** then: davet kodu ya da null. Her zaman tam bir kez, ana iş parçacığında çağrılır. */
  static void read(Activity a, Consumer<String> then) {
    SharedPreferences p = a.getSharedPreferences("install", Activity.MODE_PRIVATE);
    if (p.getBoolean(DONE, false)) { then.accept(null); return; }
    if (!fresh(a)) { p.edit().putBoolean(DONE, true).apply(); then.accept(null); return; } // güncelleme: eski davet geri gelmesin
    Handler main = new Handler(Looper.getMainLooper());
    boolean[] over = {false};
    InstallReferrerClient c = InstallReferrerClient.newBuilder(a.getApplicationContext()).build();
    Consumer<String> finish = (code) -> main.post(() -> {
      if (over[0]) return;
      over[0] = true;
      p.edit().putBoolean(DONE, true).apply();
      try { c.endConnection(); } catch (Exception ignored) { }
      if (!a.isDestroyed()) then.accept(code);
    });
    main.postDelayed(() -> finish.accept(null), WAIT_MS);
    try {
      c.startConnection(new InstallReferrerStateListener() {
        @Override public void onInstallReferrerSetupFinished(int r) {
          String code = null;
          try { if (r == InstallReferrerClient.InstallReferrerResponse.OK) code = parse(c.getInstallReferrer().getInstallReferrer()); } catch (Exception ignored) { }
          finish.accept(code);
        }
        @Override public void onInstallReferrerServiceDisconnected() { finish.accept(null); }
      });
    } catch (Exception e) { finish.accept(null); }
  }

  /** "utm_source=site&...&davet=KOD" içinden kod; biçimi bozuksa null (adres çubuğuna yabancı metin girmesin). */
  static String parse(String referrer) {
    if (referrer == null) return null;
    for (String kv : referrer.split("&")) {
      if (!kv.startsWith("davet=")) continue;
      String code = Uri.decode(kv.substring(6));
      return code.matches("[A-Za-z0-9_-]{4,40}") ? code : null;
    }
    return null;
  }

  private static boolean fresh(Activity a) {
    try { PackageInfo i = a.getPackageManager().getPackageInfo(a.getPackageName(), 0); return i.firstInstallTime == i.lastUpdateTime; } catch (Exception e) { return false; }
  }
}
