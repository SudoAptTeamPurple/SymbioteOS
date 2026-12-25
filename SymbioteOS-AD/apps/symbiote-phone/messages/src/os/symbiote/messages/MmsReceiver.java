/*
 * Symbiote Messages
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.messages;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import os.symbiote.base.Compat;
import os.symbiote.base.Symbiote;

/**
 * Picture and group messages (MMS). Android requires a default messages app to accept these, but Symbiote
 * Messages 0.2 can't download them yet, so it says so plainly instead of dropping them silently.
 * Only Android can send this (BROADCAST_WAP_PUSH).
 */
public class MmsReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent in) {
        Compat.channel(c, Sms.CH, "New messages", 4, false);
        android.app.Notification n = Compat.builder(c, Sms.CH)
                .setSmallIcon(R.drawable.ic_stat_message)
                .setColor(Symbiote.GOLD)
                .setContentTitle("Picture or group message waiting")
                .setContentText("Symbiote Messages can't open these yet. Set your old messages app as default to download it.")
                .setStyle(new android.app.Notification.BigTextStyle().bigText(
                        "Symbiote Messages can't open picture or group messages yet. Set your old messages app as the default "
                        + "(Settings > Apps > Default apps > SMS app) to download it; your carrier usually keeps it for a few days."))
                .setAutoCancel(true)
                .build();
        ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).notify(Sms.ID_MMS, n);
    }
}
