package com.eclip.getloveroom;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import androidx.annotation.NonNull;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/**
 * Sunucunun (tools/apps-script/bildirim.gs) gönderdiği bildirimler. Mesaj yalnızca veri taşır: { kind, title, body, url };
 * bildirimi uygulama kendisi gösterir, dokununca site url ile açılır (?n=tür, açılma sayılır).
 * Yeni jeton: site bir sonraki açılışta LoveRoomApp.pushToken() ile alır ve push/{uid} altına yazar.
 */
public class PushService extends FirebaseMessagingService {
  static final String CHANNEL = "lr";

  @Override public void onNewToken(@NonNull String token) {
    Bridge.prefs(this).edit().putString("fcm", token).apply();
  }

  @Override public void onMessageReceived(@NonNull RemoteMessage m) {
    Map<String, String> d = m.getData();
    String title = d.get("title"), body = d.get("body"), url = d.get("url"), kind = d.get("kind");
    if (title == null || body == null) return;
    Uri u = url == null ? null : Uri.parse(url);
    if (u == null || !"https".equals(u.getScheme()) || u.getHost() == null || !MainActivity.isOurHost(u.getHost())) u = Uri.parse(MainActivity.SITE);
    show(this, kind == null ? "lr" : kind, title, body, u);
  }

  static void channel(android.content.Context c) {
    if (Build.VERSION.SDK_INT < 26) return;
    NotificationManager nm = c.getSystemService(NotificationManager.class);
    if (nm.getNotificationChannel(CHANNEL) != null) return;
    nm.createNotificationChannel(new NotificationChannel(CHANNEL, c.getString(R.string.push_channel), NotificationManager.IMPORTANCE_DEFAULT));
  }

  static void show(android.content.Context c, String kind, String title, String body, Uri url) {
    channel(c);
    Intent open = new Intent(c, MainActivity.class).setAction(Intent.ACTION_VIEW).setData(url)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    PendingIntent pi = PendingIntent.getActivity(c, kind.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CHANNEL) : new Notification.Builder(c);
    b.setSmallIcon(R.drawable.ic_notify).setColor(0xFFE0476E).setContentTitle(title).setContentText(body)
        .setStyle(new Notification.BigTextStyle().bigText(body)).setAutoCancel(true).setContentIntent(pi);
    try { c.getSystemService(NotificationManager.class).notify(kind.hashCode(), b.build()); } catch (SecurityException ignored) { /* izin yok */ }
  }
}
