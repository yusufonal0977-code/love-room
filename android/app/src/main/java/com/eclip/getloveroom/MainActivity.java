package com.eclip.getloveroom;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.PictureInPictureParams;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Rational;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;
import android.view.WindowInsets;
import androidx.webkit.ScriptHandler;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.util.Collections;
import java.util.Set;
import org.json.JSONObject;

/**
 * Siteyi tam ekran açar. Tarayıcıdaki her şeyin uygulamada da çalışması için:
 * mikrofon/kamera izni, fotoğraf seçme, tam ekran video, geri tuşu (açık pencereyi kapatır),
 * davet linkleri (getloveroom.com linkleri uygulamada açılır), Google ile giriş (tarayıcıda yapılır, uygulamaya döner).
 */
public class MainActivity extends Activity {
  static final String SITE = "https://getloveroom.com/";
  static final String ORIGIN = "https://getloveroom.com";
  private static final Set<String> ORIGINS = Collections.singleton(ORIGIN);
  private WebView web;
  private Bridge bridge;
  private ScriptHandler shim;
  private FrameLayout root;
  private View fullView;
  private boolean boxed; // sitenin tam ekranı: yalnızca film alanını doldurur, kameralar/sohbet görünür kalır
  private WebChromeClient.CustomViewCallback fullCb;
  private ValueCallback<Uri[]> fileCb;
  private PermissionRequest pendingPerm;
  /** TV'nin ikinci tarayıcısı: gömülmeye izin vermeyen siteler (iframe'de boş kalanlar) burada üst düzey sayfa olarak açılır. */
  private WebView site;
  private String siteUrl;
  /** Sitedeki videoya (her çerçevede) ulaşan kanallar: oynat/durdur/sar komutları buradan gider */
  private final java.util.List<androidx.webkit.JavaScriptReplyProxy> vids = new java.util.concurrent.CopyOnWriteArrayList<>();

  @SuppressLint("SetJavaScriptEnabled")
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    applyOrientation(this);
    root = new FrameLayout(this);
    web = new WebView(this);
    root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    setContentView(root);
    root.setBackgroundColor(0xFF000000);
    // Android 15+ uygulamayı kenardan kenara çizer: içerik durum/gezinme çubuklarının ve kamera çentiğinin altında kalmasın
    root.setOnApplyWindowInsetsListener((v, ins) -> {
      if (Build.VERSION.SDK_INT >= 30) {
        android.graphics.Insets bar = ins.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
        v.setPadding(bar.left, bar.top, bar.right, bar.bottom);
      } else {
        v.setPadding(ins.getSystemWindowInsetLeft(), ins.getSystemWindowInsetTop(), ins.getSystemWindowInsetRight(), ins.getSystemWindowInsetBottom());
      }
      return ins;
    });
    if ("deneme".equals(BuildConfig.BUILD_TYPE)) WebView.setWebContentsDebuggingEnabled(true);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setDatabaseEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    // Güvenlik: yerel dosyalara erişim yok, şifresiz içerik yok, Google Güvenli Tarama açık
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    s.setGeolocationEnabled(false);
    if (Build.VERSION.SDK_INT >= 26) s.setSafeBrowsingEnabled(true);
    s.setUserAgentString(s.getUserAgentString() + " GetLoveRoomApp/2");
    CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
    bridge = new Bridge(this, this);
    installBridge();
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        String host = u.getHost() == null ? "" : u.getHost();
        // Site, kendi Firebase girişimiz ve Spotify girişi uygulamada; diğer linkler (YouTube, GitHub, maç siteleri...) tarayıcıda.
        // Alan adı tam eşleşmeli: "kotugetloveroom.com" gibi benzer adresler uygulamada açılmaz.
        if (!"https".equals(u.getScheme())) { openOutside(u); return true; }
        String path = u.getPath() == null ? "" : u.getPath();
        if (isOurHost(host) && !path.startsWith("/app-login")) return false;
        if (host.equals(AUTH_HOST) || host.endsWith(".googleapis.com") || host.equals("accounts.spotify.com")) return false;
        openOutside(u);
        return true;
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public void onPermissionRequest(PermissionRequest req) {
        // Spotify'ın şifreli müziği (Widevine) için izin; mikrofon ve kamera için önce Android izni
        boolean media = false;
        for (String r : req.getResources()) if (!r.equals(PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID)) media = true;
        // Mikrofon ve kamera yalnızca bizim sitemize: TV'de açılan başka bir site kamerayı isteyemez
        Uri o = req.getOrigin();
        if (media && (o == null || !"https".equals(o.getScheme()) || !isOurHost(o.getHost() == null ? "" : o.getHost()))) { req.deny(); return; }
        if (!media || hasMedia()) { req.grant(req.getResources()); return; }
        pendingPerm = req;
        requestPermissions(new String[]{ Manifest.permission.RECORD_AUDIO, Manifest.permission.CAMERA }, 7);
      }
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
        if (fileCb != null) fileCb.onReceiveValue(null);
        fileCb = cb;
        try { startActivityForResult(p.createIntent(), 8); } catch (Exception e) { fileCb = null; return false; }
        return true;
      }
      // Tam ekran (YouTube videosu, "Tam ekran" düğmesi)
      @Override public void onShowCustomView(View view, CustomViewCallback cb) { showFull(view, cb); }
      @Override public void onHideCustomView() { exitFull(); }
    });
    // Linkle ya da widget'la açıldıysa doğrudan; yoksa ilk açılışta mağazadan gelen davete bakılır (en çok 1,5 sn)
    Intent first = getIntent();
    if (first != null && (first.getData() != null || first.hasExtra("ac"))) web.loadUrl(urlFor(first));
    else InstallInvite.read(this, (code) -> { if (web.getUrl() == null) web.loadUrl(code == null ? urlFor(first) : SITE + "?app=1&davet=" + code); });
    WidgetWorker.schedule(this);
    if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBack);
  }

  static final String AUTH_HOST = "love-room-aaf7e.firebaseapp.com";
  static boolean isOurHost(String h) { return "getloveroom.com".equals(h) || "www.getloveroom.com".equals(h); }

  /** Köprü: mesaj kanalı varsa yalnızca getloveroom.com ana çerçevesine verilir; yoksa (çok eski WebView) eski yol. */
  private void installBridge() {
    if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
      WebViewCompat.addWebMessageListener(web, "LoveRoomNative", ORIGINS, (view, msg, origin, isMainFrame, reply) -> {
        if (isMainFrame && msg.getData() != null) bridge.handle(msg.getData());
      });
      refreshShim();
    } else {
      web.addJavascriptInterface(bridge, "LoveRoomApp");
    }
  }
  /** window.LoveRoomApp'i tanımlayan aracı betik; ekran yönü değişince güncel durumla yeniden konur. */
  void refreshShim() {
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return;
    if (shim != null) shim.remove();
    String js = "(function(){if(window.top!==window||window.LoveRoomApp)return;var st=" + bridge.stateJson() + ";"
        + "var p=function(m,a){try{LoveRoomNative.postMessage(JSON.stringify({m:m,a:a}))}catch(e){}};"
        + "window.LoveRoomApp={session:function(j){p('session',[j])},logout:function(){p('logout',[])},"
        + "petImage:function(k,d){p('petImage',[k,d])},sceneArt:function(k,d){p('sceneArt',[k,d])},refresh:function(){p('refresh',[])},"
        + "googleLogin:function(){p('googleLogin',[])},orientation:function(){return st.orientation},"
        + "setOrientation:function(o){st.orientation=o==='portrait'||o==='landscape'?o:'auto';p('setOrientation',[st.orientation])},"
        + "canPinWidget:function(){return !!st.canPin},pinWidget:function(k){p('pinWidget',[k]);return !!st.canPin},"
        + "version:function(){return st.version},saveImage:function(d,n){p('saveImage',[String(d),n]);return true},"
        + "shareImage:function(d,t,n){p('shareImage',[String(d),t,n]);return true},review:function(){p('review',[])},"
        + "castStart:function(){p('castStart',[])},castStop:function(){p('castStop',[])},siteVideo:function(c){p('siteVideo',[String(c)])},siteOpen:function(u){p('siteOpen',[String(u)])},siteMove:function(x,y,w,h,v){p('siteMove',[+x,+y,+w,+h,!!v])},siteClose:function(){p('siteClose',[])},"
        + "pushState:function(){return st.push},pushAsk:function(){p('pushAsk',[])},pushToken:function(){p('pushToken',[])},pushSettings:function(){p('pushSettings',[])}};})();";
    shim = WebViewCompat.addDocumentStartJavaScript(web, js, ORIGINS);
  }

  private void showFull(View view, WebChromeClient.CustomViewCallback cb) {
    if (fullView != null) { cb.onCustomViewHidden(); return; }
    fullView = view; fullCb = cb;
    root.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    web.setVisibility(View.GONE);
    if (site != null) site.setVisibility(View.GONE);
    immersive(true);
  }

  // ---------- TV'nin ikinci tarayıcısı ----------
  // Site sayfanın içinde (iframe) değil, TV alanının üstüne yerleşen ayrı bir WebView'da açılır: "beni çerçeveye koyma"
  // kuralı yalnızca çerçeveler için geçerli olduğundan çoğu site açılır. Bu WebView'a köprü verilmez, kamera/mikrofon istemez.
  @SuppressLint("SetJavaScriptEnabled")
  void siteOpen(String url) {
    Uri u = Uri.parse(url);
    if (u.getScheme() == null || !(u.getScheme().equals("https") || u.getScheme().equals("http"))) return;
    if (site == null) {
      site = new WebView(this);
      site.setBackgroundColor(0xFF000000);
      WebSettings s = site.getSettings();
      s.setJavaScriptEnabled(true);
      s.setDomStorageEnabled(true);
      s.setMediaPlaybackRequiresUserGesture(false);
      s.setAllowFileAccess(false);
      s.setAllowContentAccess(false);
      s.setGeolocationEnabled(false);
      s.setSupportMultipleWindows(false); // yeni pencere açan linkler aynı yerde açılsın
      s.setUseWideViewPort(true);
      s.setLoadWithOverviewMode(true);
      s.setBuiltInZoomControls(true);
      s.setDisplayZoomControls(false);
      if (Build.VERSION.SDK_INT >= 26) s.setSafeBrowsingEnabled(true);
      CookieManager.getInstance().setAcceptThirdPartyCookies(site, true);
      // Video eşleme: her çerçeveye küçük bir betik; sitedeki en büyük videonun oynat/durdur/sar hareketleri sayfaya bildirilir
      if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
        Set<String> any = Collections.singleton("*");
        WebViewCompat.addWebMessageListener(site, "LRVid", any, (v, msg, origin, main, reply) -> {
          String d = msg.getData();
          if (d == null) return;
          if (d.startsWith("a:")) { if (CastService.running && d.length() < 8000) castAudio(d.substring(2)); return; } // yayın sesi
          if (d.length() > 200) return;
          if (d.equals("{\"t\":\"hi\"}")) { vids.add(reply); if (CastService.running) try { reply.postMessage("{\"cast\":1}"); } catch (Exception ignored) { } return; }
          web.evaluateJavascript("window.__lrSiteVideo&&window.__lrSiteVideo(" + JSONObject.quote(d) + ")", null);
        });
        try (java.io.InputStream in = getAssets().open("vid.js")) {
          java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream(); byte[] buf = new byte[4096]; int n;
          while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
          WebViewCompat.addDocumentStartJavaScript(site, bo.toString("UTF-8"), any);
        } catch (Exception ignored) { }
      }
      site.setWebViewClient(new WebViewClient() {
        @Override public void onPageStarted(WebView v, String url, android.graphics.Bitmap f) { vids.clear(); }
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
          String sc = r.getUrl().getScheme();
          return sc == null || !(sc.equals("https") || sc.equals("http")); // uygulama açtıran linkler (intent:, market:) yok sayılır
        }
        @Override public void doUpdateVisitedHistory(WebView v, String url, boolean reload) {
          web.evaluateJavascript("window.__lrSiteNav && window.__lrSiteNav(" + JSONObject.quote(url) + ")", null);
        }
      });
      site.setWebChromeClient(new WebChromeClient() {
        @Override public void onPermissionRequest(PermissionRequest req) {
          // Yalnızca şifreli video (Widevine); kamera ve mikrofon bu tarayıcıya hiç verilmez
          for (String r : req.getResources()) if (!r.equals(PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID)) { req.deny(); return; }
          req.grant(req.getResources());
        }
        @Override public void onShowCustomView(View view, CustomViewCallback cb) { showBoxed(view, cb); }
        @Override public void onHideCustomView() { exitFull(); }
      });
      site.setVisibility(View.GONE);
      root.addView(site, new FrameLayout.LayoutParams(1, 1));
    }
    siteUrl = url; site.loadUrl(url); // tekrarları sayfa tarafı süzer
  }
  /** Konum ve boyut sayfanın CSS pikselleriyle gelir (WebView'ın sol üst köşesine göre). */
  private void showBoxed(View view, WebChromeClient.CustomViewCallback cb) {
    if (fullView != null) { cb.onCustomViewHidden(); return; }
    fullView = view; fullCb = cb; boxed = true;
    view.setBackgroundColor(0xFF000000);
    root.addView(view, new FrameLayout.LayoutParams(site.getLayoutParams()));
    site.setVisibility(View.INVISIBLE);
  }
  void siteMove(double x, double y, double w, double h, boolean visible) {
    if (site == null) return;
    float d = getResources().getDisplayMetrics().density;
    FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(Math.max(1, (int) Math.round(w * d)), Math.max(1, (int) Math.round(h * d)));
    lp.leftMargin = (int) Math.round(x * d); lp.topMargin = (int) Math.round(y * d);
    site.setLayoutParams(lp);
    int[] o = new int[2]; root.getLocationOnScreen(o); o[0] += root.getPaddingLeft(); o[1] += root.getPaddingTop();
    CastService.crop = new android.graphics.Rect(o[0] + lp.leftMargin, o[1] + lp.topMargin, o[0] + lp.leftMargin + lp.width, o[1] + lp.topMargin + lp.height);
    if (boxed && fullView != null) { fullView.setLayoutParams(new FrameLayout.LayoutParams(lp)); fullView.setVisibility(visible ? View.VISIBLE : View.GONE); site.setVisibility(View.INVISIBLE); }
    else site.setVisibility(visible && fullView == null ? View.VISIBLE : View.GONE);
    if (!visible) site.onPause(); else site.onResume();
  }
  void siteClose() {
    if (site == null) return;
    if (fullView != null) exitFull();
    root.removeView(site);
    site.stopLoading(); site.loadUrl("about:blank"); site.destroy();
    site = null; siteUrl = null;
  }
  // ---------- TV yayını (CastService) ----------
  void castStart() {
    if (CastService.running) return;
    android.media.projection.MediaProjectionManager m = getSystemService(android.media.projection.MediaProjectionManager.class);
    // Android 14+: uygulama seçme listesi yerine doğrudan "tüm ekran" onayı (yalnızca film alanı kırpılıp gönderilir)
    Intent i = Build.VERSION.SDK_INT >= 34 ? m.createScreenCaptureIntent(android.media.projection.MediaProjectionConfig.createConfigForDefaultDisplay()) : m.createScreenCaptureIntent();
    try { startActivityForResult(i, 9); } catch (Exception e) { castEnded(); }
  }
  void castStop() { stopService(new Intent(this, CastService.class)); }
  private final java.util.concurrent.atomic.AtomicInteger castPending = new java.util.concurrent.atomic.AtomicInteger();
  /** Sayfa yetişemiyorsa kare atlanır: görüntü geriye düşmez, canlı kalır. */
  boolean castReady() { return castPending.get() < 2; }
  void castFrame(String b64) { castPending.incrementAndGet(); runOnUiThread(() -> web.evaluateJavascript("window.__lrCast&&__lrCast.f('" + b64 + "')", (r) -> castPending.decrementAndGet())); }
  void castAudio(String b64) { web.evaluateJavascript("window.__lrCast&&__lrCast.a(" + JSONObject.quote(b64) + ")", null); } // siteden gelir: tırnaklanır
  void castSound(boolean on) { runOnUiThread(() -> siteVideo(on ? "{\"cast\":1}" : "{\"cast\":0}")); }
  void castEnded() { castSound(false); runOnUiThread(() -> web.evaluateJavascript("window.__lrCast&&__lrCast.end()", null)); }
  void siteVideo(String cmd) { for (androidx.webkit.JavaScriptReplyProxy p : vids) { try { p.postMessage(cmd); } catch (Exception ignored) { } } }
  boolean siteBack() {
    if (site != null && site.getVisibility() == View.VISIBLE && site.canGoBack()) { site.goBack(); return true; }
    return false;
  }

  private void exitFull() {
    if (fullView == null) return;
    root.removeView(fullView); fullView = null;
    if (boxed) { boxed = false; if (site != null) site.setVisibility(View.VISIBLE); if (fullCb != null) { fullCb.onCustomViewHidden(); fullCb = null; } return; }
    web.setVisibility(View.VISIBLE);
    immersive(false);
    if (fullCb != null) { fullCb.onCustomViewHidden(); fullCb = null; }
  }
  @SuppressWarnings("deprecation")
  private void immersive(boolean on) {
    getWindow().getDecorView().setSystemUiVisibility(on
        ? View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
        : View.SYSTEM_UI_FLAG_VISIBLE);
    if (!on) applyOrientation(this);
    else setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE); // video tam ekranı hep yatay
  }
  /** Kayıtlı ekran yönü: varsayılan otomatik (telefonun eğimi), istenirse hep dikey ya da hep yatay. */
  static void applyOrientation(Activity a) {
    String o = Bridge.prefs(a).getString("orient2", "auto");
    a.setRequestedOrientation("portrait".equals(o) ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
        : "landscape".equals(o) ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_SENSOR);
  }
  /** Uygulama içi yorum: Google günlük sınırı aşılınca pencereyi hiç göstermez ve hemen biter; o zaman Play sayfası açılır. */
  void requestReview() {
    Uri market = Uri.parse("market://details?id=" + getPackageName());
    try {
      com.google.android.play.core.review.ReviewManager m = com.google.android.play.core.review.ReviewManagerFactory.create(this);
      m.requestReviewFlow().addOnCompleteListener(t -> {
        if (!t.isSuccessful() || isFinishing()) { openOutside(market); return; }
        long t0 = android.os.SystemClock.elapsedRealtime();
        m.launchReviewFlow(this, t.getResult()).addOnCompleteListener(r -> {
          if (android.os.SystemClock.elapsedRealtime() - t0 < 1500) openOutside(market);
        });
      });
    } catch (Exception e) { openOutside(market); }
  }
  void openOutside(Uri u) { try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { } }

  private boolean hasMedia() {
    return checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
  }
  /** Köprünün yanıtı sayfaya (bildirim jetonu gibi). */
  void evalJs(String js) { if (web != null) web.evaluateJavascript(js, null); }
  @Override public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
    if (code == 9) { bridge.pushToken(); return; }
    if (code == 7 && pendingPerm != null) {
      boolean mic = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
      boolean cam = checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
      java.util.List<String> ok = new java.util.ArrayList<>();
      for (String r : pendingPerm.getResources()) {
        if (r.equals(PermissionRequest.RESOURCE_AUDIO_CAPTURE) && mic) ok.add(r);
        if (r.equals(PermissionRequest.RESOURCE_VIDEO_CAPTURE) && cam) ok.add(r);
        if (r.equals(PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID)) ok.add(r);
      }
      if (ok.isEmpty()) pendingPerm.deny(); else pendingPerm.grant(ok.toArray(new String[0]));
      pendingPerm = null;
    }
  }
  @Override protected void onActivityResult(int req, int res, Intent data) {
    if (req == 9) {
      if (res != RESULT_OK || data == null) { castEnded(); return; }
      CastService.host = this; castPending.set(0);
      Intent i = new Intent(this, CastService.class).putExtra("code", res).putExtra("data", data);
      if (Build.VERSION.SDK_INT >= 26) startForegroundService(i); else startService(i);
      return;
    }
    if (req == 8 && fileCb != null) { fileCb.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data)); fileCb = null; return; }
    super.onActivityResult(req, res, data);
  }

  /** Açılış adresi: widget (?ac=...), davet ya da paylaşılan getloveroom.com linki, yoksa ana sayfa. */
  static String urlFor(Intent i) {
    Uri d = i == null ? null : i.getData();
    if (d != null && "https".equals(d.getScheme()) && d.getHost() != null && isOurHost(d.getHost())) {
      return d.buildUpon().appendQueryParameter("app", "1").build().toString();
    }
    String ac = i == null ? null : i.getStringExtra("ac");
    return ac == null ? SITE + "?app=1" : SITE + "?app=1&ac=" + ac;
  }
  @Override protected void onNewIntent(Intent i) {
    super.onNewIntent(i);
    Uri d = i.getData();
    if (d != null && "getloveroom".equals(d.getScheme())) { // Google girişi tarayıcıdan döndü
      String id = d.getQueryParameter("id");
      if (id == null) id = i.getStringExtra("id");
      if (!Bridge.checkLoginState(this, d.getQueryParameter("s"))) id = ""; // bizim başlatmadığımız giriş: reddet
      web.evaluateJavascript("window.__lrGoogle && window.__lrGoogle(" + JSONObject.quote(id == null ? "" : id) + ")", null);
      return;
    }
    if (d != null && "https".equals(d.getScheme()) && d.getHost() != null && isOurHost(d.getHost())) { web.loadUrl(urlFor(i)); return; } // davet linki
    String ac = i.getStringExtra("ac");
    if (ac != null) web.evaluateJavascript("window.__lrAction && window.__lrAction('" + ac.replaceAll("[^a-z]", "") + "')", null);
  }

  // Arka plana atılınca küçük pencere (görüşme sürerken kopmasın)
  @Override protected void onUserLeaveHint() {
    super.onUserLeaveHint();
    if (Build.VERSION.SDK_INT >= 26) {
      try { enterPictureInPictureMode(new PictureInPictureParams.Builder().setAspectRatio(new Rational(4, 3)).build()); } catch (Exception ignored) { }
    }
  }
  /** Geri tuşu: tam ekrandan çık; site açık bir pencereyi kapatırsa orada kal; yoksa uygulamayı arka plana al. */
  @SuppressWarnings("deprecation")
  @Override public void onBackPressed() { goBack(); } // Android 12 ve öncesi; 13+ OnBackInvokedCallback
  private void goBack() {
    if (fullView != null) { exitFull(); return; }
    if (siteBack()) return;
    web.evaluateJavascript("window.__lrBack ? window.__lrBack() : false", (r) -> { if (!"true".equals(r)) moveTaskToBack(true); });
  }
  @Override protected void onPause() { super.onPause(); frontAt = 0; WidgetWorker.runNow(this); }
  /** Yayın ekranın film bölümünü kırpar: uygulama önde değilken (başka uygulama, bildirim paneli, küçük pencere) o bölgede özel şeyler olabilir, kare gönderilmez. */
  private volatile long frontAt = 0;
  @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); frontAt = f ? android.os.SystemClock.uptimeMillis() : 0; }
  boolean castFront() { long t = frontAt; return t > 0 && android.os.SystemClock.uptimeMillis() - t > 600 && !(Build.VERSION.SDK_INT >= 26 && isInPictureInPictureMode()); }
  @Override protected void onDestroy() { castStop(); CastService.host = null; siteClose(); super.onDestroy(); }
}
