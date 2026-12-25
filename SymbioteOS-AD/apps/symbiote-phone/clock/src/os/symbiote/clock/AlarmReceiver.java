/*
 * Symbiote Cicada
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.clock;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import java.text.DateFormat;
import java.util.Date;
import java.util.List;
import os.symbiote.base.Compat;
import os.symbiote.base.Symbiote;

/** Our own alarms and timer going off. Not exported: only Android's AlarmManager can reach it. */
public class AlarmReceiver extends BroadcastReceiver {
    private static android.os.PowerManager.WakeLock wake;

    /** Keeps the phone awake from the alarm firing until the ring service is in the foreground. */
    private static synchronized void holdWake(Context c) {
        if (wake == null) {
            android.os.PowerManager pm = (android.os.PowerManager) c.getApplicationContext().getSystemService(Context.POWER_SERVICE);
            if (pm == null) return;
            wake = pm.newWakeLock(android.os.PowerManager.PARTIAL_WAKE_LOCK, "SymbioteClock:ring");
            wake.setReferenceCounted(false);
        }
        wake.acquire(60_000);
    }

    static synchronized void releaseWake() {
        if (wake != null && wake.isHeld()) try { wake.release(); } catch (Throwable ignored) {}
    }

    @Override public void onReceive(Context c, Intent in) {
        String act = in.getAction();
        if (Scheduler.ACTION_ALARM.equals(act) || Scheduler.ACTION_TIMER.equals(act)) holdWake(c);
        if (Scheduler.ACTION_ALARM.equals(act)) {
            int id = in.getIntExtra(Scheduler.EXTRA_ID, -1);
            long at = in.getLongExtra(Scheduler.EXTRA_AT, 0);
            Store s = new Store(c);
            Alarm a = s.alarm(id);
            if (a == null) return;
            boolean wasSnooze = a.snoozeUntil != 0 && Math.abs(a.snoozeUntil - at) < 1000;
            a.snoozeUntil = 0;
            if (!a.repeats() && !wasSnooze) a.enabled = false;
            a.scheduledAt = Scheduler.schedule(c, a, System.currentTimeMillis() + 1000);
            s.put(a);
            RingService.start(c, RingService.KIND_ALARM, id);
        } else if (Scheduler.ACTION_TIMER.equals(act)) {
            Store s = new Store(c);
            if (s.timerEndAt() == 0) return; // reset in the meantime
            s.setTimer(0, 0, s.timerTotal());
            RingService.start(c, RingService.KIND_TIMER, 0);
        }
    }

    /** After a restart: spot alarms that were due while the phone was off, then schedule everything again. */
    static void afterBoot(Context c) {
        Store s = new Store(c);
        long now = System.currentTimeMillis();
        List<Alarm> list = s.alarms();
        for (Alarm a : list) {
            if (a.scheduledAt > 0 && a.scheduledAt < now) {
                missed(c, a, a.scheduledAt);
                a.snoozeUntil = 0;
                if (!a.repeats()) a.enabled = false;
            }
        }
        s.saveAlarms(list);
        Scheduler.syncAll(c);
        long end = s.timerEndAt();
        if (end > 0) {
            if (end <= now) {
                s.setTimer(0, 0, s.timerTotal());
                note(c, 3, "Timer finished while the phone was off", null);
            } else {
                Scheduler.scheduleTimer(c, end);
            }
        }
    }

    static void missed(Context c, Alarm a, long at) {
        String when = DateFormat.getTimeInstance(DateFormat.SHORT).format(new Date(at));
        String label = a.label.isEmpty() ? "Alarm" : a.label;
        note(c, 1000 + a.id, "Missed alarm at " + when, label);
    }

    static void note(Context c, int id, String title, String text) {
        RingService.channels(c);
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        Notification.Builder b = Compat.builder(c, RingService.CH_INFO)
                .setSmallIcon(R.drawable.ic_stat_symbiote)
                .setColor(Symbiote.GOLD)
                .setContentTitle(title)
                .setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(c, 2, open, Scheduler.flags()));
        if (text != null) b.setContentText(text);
        ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).notify(id, b.build());
    }
}
