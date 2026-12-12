package com.eclip.getloveroom;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioPlaybackCaptureConfiguration;
import android.media.AudioRecord;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.util.Base64;
import android.util.DisplayMetrics;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;

/**
 * TV yayını: siteyi açan telefon, film alanının görüntüsünü (JPEG kareler) ve çalan sesi (PCM) yakalayıp
 * sayfaya verir; sayfa bunları görüntülü aramanın TV kanalından partnere gönderir. Ekran yakalama izni Android'den istenir.
 */
public class CastService extends Service {
  static volatile MainActivity host;
  static volatile Rect crop = new Rect();      // ekran pikseli: sitenin yeri
  static volatile boolean running;
  private MediaProjection mp;
  private VirtualDisplay vd;
  private ImageReader ir;
  private HandlerThread th;
  private AudioRecord rec;
  private Thread audio;
  private long last;
  private Handler hd;
  private float scale = 0.5f; // kısa kenar 720 piksel olacak biçimde

  @Override public IBinder onBind(Intent i) { return null; }

  @Override public int onStartCommand(Intent i, int flags, int id) {
    NotificationManager nm = getSystemService(NotificationManager.class);
    if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel("cast", "TV yayını", NotificationManager.IMPORTANCE_LOW));
    Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, "cast") : new Notification.Builder(this);
    Notification n = b.setSmallIcon(R.mipmap.ic_launcher).setContentTitle("Get Love Room").setContentText("TV partnerine yayınlanıyor").build();
    if (Build.VERSION.SDK_INT >= 29) startForeground(7, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION); else startForeground(7, n);
    try {
      MediaProjectionManager m = getSystemService(MediaProjectionManager.class);
      mp = m.getMediaProjection(i.getIntExtra("code", 0), (Intent) i.getParcelableExtra("data"));
      if (mp == null) { stopSelf(); return START_NOT_STICKY; }
      mp.registerCallback(new MediaProjection.Callback() { @Override public void onStop() { stopSelf(); } }, null);
      startVideo();
      startAudio();
      running = true;
    } catch (Exception e) { stopSelf(); }
    return START_NOT_STICKY;
  }

  private void startVideo() {
    th = new HandlerThread("cast"); th.start();
    hd = new Handler(th.getLooper());
    screen();
  }

  /** Telefon dönünce ekran boyutu değişir: yakalama yüzeyi yeni boyuta göre yeniden kurulur. */
  @Override public void onConfigurationChanged(android.content.res.Configuration c) {
    super.onConfigurationChanged(c);
    if (vd != null) try { screen(); } catch (Exception ignored) { }
  }

  private void screen() {
    DisplayMetrics dm = new DisplayMetrics();
    ((android.view.WindowManager) getSystemService(WINDOW_SERVICE)).getDefaultDisplay().getRealMetrics(dm); // gezinme çubuğu dahil gerçek ekran
    scale = Math.min(1f, 720f / Math.min(dm.widthPixels, dm.heightPixels));
    final float SCALE = scale;
    int w = Math.round(dm.widthPixels * SCALE), h = Math.round(dm.heightPixels * SCALE);
    if (ir != null && ir.getWidth() == w && ir.getHeight() == h) return;
    ImageReader old = ir;
    ir = ImageReader.newInstance(w, h, PixelFormat.RGBA_8888, 2);
    ir.setOnImageAvailableListener((r) -> {
      Image img = null;
      try {
        img = r.acquireLatestImage();
        if (img == null) return;
        long now = System.currentTimeMillis();
        MainActivity a = host;
        if (now - last < 36 || a == null || !a.castReady()) return; // en çok ~25 kare/sn
        last = now;
        Image.Plane p = img.getPlanes()[0];
        ByteBuffer buf = p.getBuffer();
        int ps = p.getPixelStride(), rs = p.getRowStride();
        Bitmap full = Bitmap.createBitmap(rs / ps, h, Bitmap.Config.ARGB_8888);
        full.copyPixelsFromBuffer(buf);
        Rect c = crop;
        int x = clamp(Math.round(c.left * SCALE), 0, w - 2), y = clamp(Math.round(c.top * SCALE), 0, h - 2);
        int cw = clamp(Math.round(c.width() * SCALE), 2, w - x), ch = clamp(Math.round(c.height() * SCALE), 2, h - y);
        Bitmap part = Bitmap.createBitmap(full, x, y, cw, ch);
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        part.compress(Bitmap.CompressFormat.JPEG, 60, o);
        full.recycle(); if (part != full) part.recycle();
        a.castFrame(Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP));
      } catch (Exception ignored) {
      } finally { if (img != null) img.close(); }
    }, hd);
    int dpi = Math.round(dm.densityDpi * SCALE);
    if (vd != null) { vd.resize(w, h, dpi); vd.setSurface(ir.getSurface()); if (old != null) old.close(); return; }
    vd = mp.createVirtualDisplay("lrcast", w, h, dpi, DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, ir.getSurface(), null, hd);
  }

  @android.annotation.SuppressLint("MissingPermission")
  private void startAudio() {
    if (Build.VERSION.SDK_INT < 29) return;
    try {
      AudioPlaybackCaptureConfiguration cfg = new AudioPlaybackCaptureConfiguration.Builder(mp)
        .addMatchingUsage(AudioAttributes.USAGE_MEDIA).addMatchingUsage(AudioAttributes.USAGE_GAME).addMatchingUsage(AudioAttributes.USAGE_UNKNOWN).build();
      AudioFormat f = new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(48000).setChannelMask(AudioFormat.CHANNEL_IN_MONO).build();
      rec = new AudioRecord.Builder().setAudioFormat(f).setBufferSizeInBytes(48000 * 2).setAudioPlaybackCaptureConfig(cfg).build();
      rec.startRecording();
      audio = new Thread(() -> {
        byte[] b = new byte[3840]; // 40 ms
        while (running || rec != null) {
          AudioRecord r = rec; if (r == null) break;
          int n = r.read(b, 0, b.length);
          if (n <= 0) continue;
          MainActivity a = host;
          if (a != null) a.castAudio(Base64.encodeToString(b, 0, n, Base64.NO_WRAP));
        }
      }, "castaudio");
      audio.start();
    } catch (Exception ignored) { rec = null; }
  }

  private static int clamp(int v, int lo, int hi) { return Math.max(lo, Math.min(hi, v)); }

  @Override public void onDestroy() {
    running = false;
    AudioRecord r = rec; rec = null;
    if (r != null) { try { r.stop(); } catch (Exception ignored) { } r.release(); }
    if (vd != null) vd.release();
    if (ir != null) ir.close();
    if (th != null) th.quitSafely();
    if (mp != null) mp.stop();
    MainActivity a = host;
    if (a != null) a.castEnded();
    super.onDestroy();
  }
}
