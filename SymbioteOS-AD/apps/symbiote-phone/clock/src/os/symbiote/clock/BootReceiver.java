/*
 * Symbiote Cicada
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.clock;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Android drops scheduled alarms on restart and when the clock or time zone changes, so put them back.
 * Exported only because Android sends these broadcasts; it acts on these system actions alone.
 */
public class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent in) {
        String a = in.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(a)) {
            AlarmReceiver.afterBoot(c);
        } else if (Intent.ACTION_TIME_CHANGED.equals(a) || Intent.ACTION_TIMEZONE_CHANGED.equals(a)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a) || Intent.ACTION_LOCALE_CHANGED.equals(a)) {
            Scheduler.syncAll(c);
            Store s = new Store(c);
            if (s.timerEndAt() > System.currentTimeMillis()) Scheduler.scheduleTimer(c, s.timerEndAt());
        }
    }
}
