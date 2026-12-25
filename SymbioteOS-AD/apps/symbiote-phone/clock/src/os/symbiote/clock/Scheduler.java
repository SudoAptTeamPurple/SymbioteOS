/*
 * Symbiote Cicada
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.clock;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import java.util.List;

/**
 * Hands alarms to Android's AlarmManager. Alarms use setAlarmClock, which rings even in Doze,
 * shows the alarm icon in the status bar and is what the Remora launcher reads as "next alarm".
 */
public final class Scheduler {
    private Scheduler() {}

    static final String ACTION_ALARM = "os.symbiote.clock.ALARM";
    static final String ACTION_TIMER = "os.symbiote.clock.TIMER";
    static final String EXTRA_ID = "id", EXTRA_AT = "at";
    static final int TIMER_CODE = 900_000;

    static int flags() { return PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE; }

    static PendingIntent firePI(Context c, int id, long at) {
        Intent i = new Intent(c, AlarmReceiver.class).setAction(ACTION_ALARM)
                .putExtra(EXTRA_ID, id).putExtra(EXTRA_AT, at);
        return PendingIntent.getBroadcast(c, id, i, flags());
    }

    static PendingIntent showPI(Context c) {
        Intent i = new Intent(c, MainActivity.class).putExtra(MainActivity.EXTRA_TAB, MainActivity.TAB_ALARMS)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, 1, i, flags());
    }

    /** Schedules (or cancels) every alarm from what's stored. Safe to call any time. */
    public static void syncAll(Context c) {
        Store s = new Store(c);
        List<Alarm> list = s.alarms();
        long now = System.currentTimeMillis();
        for (Alarm a : list) a.scheduledAt = schedule(c, a, now);
        s.saveAlarms(list);
    }

    /** Schedules one alarm and returns the time it will ring, or 0 if it won't. Doesn't save. */
    static long schedule(Context c, Alarm a, long now) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        long at = a.next(now);
        if (at <= 0) {
            PendingIntent old = firePI(c, a.id, 0);
            am.cancel(old);
            old.cancel();
            return 0;
        }
        am.setAlarmClock(new AlarmManager.AlarmClockInfo(at, showPI(c)), firePI(c, a.id, at));
        return at;
    }

    static void cancel(Context c, int id) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent old = firePI(c, id, 0);
        am.cancel(old);
        old.cancel();
    }

    /** The next alarm of this app (ms), or 0. */
    public static long nextAlarm(Context c) {
        long best = 0, now = System.currentTimeMillis();
        for (Alarm a : new Store(c).alarms()) {
            long at = a.next(now);
            if (at > 0 && (best == 0 || at < best)) best = at;
        }
        return best;
    }

    // ---- Timer
    static PendingIntent timerPI(Context c) {
        Intent i = new Intent(c, AlarmReceiver.class).setAction(ACTION_TIMER);
        return PendingIntent.getBroadcast(c, TIMER_CODE, i, flags());
    }

    public static void scheduleTimer(Context c, long endAt) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        // A timer is set by hand, so ring on the dot even when the phone dozes.
        if (Build.VERSION.SDK_INT >= 23) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, endAt, timerPI(c));
        else am.setExact(AlarmManager.RTC_WAKEUP, endAt, timerPI(c));
    }

    public static void cancelTimer(Context c) {
        ((AlarmManager) c.getSystemService(Context.ALARM_SERVICE)).cancel(timerPI(c));
    }
}
