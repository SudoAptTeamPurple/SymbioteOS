/*
 * Symbiote base: calls to newer Android APIs, made by reflection so the suite can build
 * against the Ubuntu android-23 platform and still use features of newer phones.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.base;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.view.WindowManager;

public final class Compat {
    private Compat() {}

    /** Creates a notification channel on Android 8+ (no-op before). importance: 2 low .. 4 high. */
    public static void channel(Context c, String id, String name, int importance, boolean silent) {
        if (Build.VERSION.SDK_INT < 26) return;
        try {
            Class<?> ch = Class.forName("android.app.NotificationChannel");
            Object o = ch.getConstructor(String.class, CharSequence.class, int.class).newInstance(id, name, importance);
            if (silent) {
                ch.getMethod("setSound", android.net.Uri.class, android.media.AudioAttributes.class).invoke(o, null, null);
                ch.getMethod("enableVibration", boolean.class).invoke(o, false);
            }
            ch.getMethod("setLockscreenVisibility", int.class).invoke(o, Notification.VISIBILITY_PUBLIC);
            ch.getMethod("setBypassDnd", boolean.class).invoke(o, true);
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            NotificationManager.class.getMethod("createNotificationChannel", ch).invoke(nm, o);
        } catch (Throwable ignored) {}
    }

    /** Notification.Builder on the given channel (Android 8+), or the old builder. */
    @SuppressWarnings("deprecation")
    public static Notification.Builder builder(Context c, String channel) {
        if (Build.VERSION.SDK_INT >= 26) {
            try {
                return (Notification.Builder) Notification.Builder.class
                        .getConstructor(Context.class, String.class).newInstance(c, channel);
            } catch (Throwable ignored) {}
        }
        return new Notification.Builder(c);
    }

    /** startForegroundService on Android 8+, startService before. */
    public static void startForeground(Context c, Intent i) {
        if (Build.VERSION.SDK_INT >= 26) {
            try {
                Context.class.getMethod("startForegroundService", Intent.class).invoke(c, i);
                return;
            } catch (Throwable ignored) {}
        }
        c.startService(i);
    }

    /** Lets an activity show over the lock screen and wake the screen (alarms). */
    @SuppressWarnings("deprecation")
    public static void showOverLock(Activity a) {
        a.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_ALLOW_LOCK_WHILE_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 27) {
            try {
                Activity.class.getMethod("setShowWhenLocked", boolean.class).invoke(a, true);
                Activity.class.getMethod("setTurnScreenOn", boolean.class).invoke(a, true);
            } catch (Throwable ignored) {}
        }
    }

    /** True when the app may show full-screen alarms (Android 14 lets the user turn this off). */
    public static boolean canFullScreen(Context c) {
        if (Build.VERSION.SDK_INT < 34) return true;
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            return (Boolean) NotificationManager.class.getMethod("canUseFullScreenIntent").invoke(nm);
        } catch (Throwable t) { return true; }
    }

    public static final int FLAG_IMMUTABLE = 1 << 26; // PendingIntent.FLAG_IMMUTABLE (API 23)
}
