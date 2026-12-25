/*
 * Symbiote Messages
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.messages;

import android.app.NotificationManager;
import android.app.RemoteInput;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

/** Sends what you type in a notification's Reply box. Not exported. */
public class ReplyReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent in) {
        Bundle r = RemoteInput.getResultsFromIntent(in);
        String address = in.getStringExtra(Sms.EXTRA_ADDRESS);
        long thread = in.getLongExtra(Sms.EXTRA_THREAD, 0);
        CharSequence text = r == null ? null : r.getCharSequence(Sms.KEY_REPLY);
        if (address == null || text == null || text.toString().trim().isEmpty()) return;
        try {
            Sms.send(c, address, text.toString().trim(), in.getIntExtra(Sms.EXTRA_SUB, -1));
        } catch (Throwable t) {
            Sms.notifyFailed(c, address);
        }
        Sms.markRead(c, thread);
        ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel((int) thread);
    }
}
