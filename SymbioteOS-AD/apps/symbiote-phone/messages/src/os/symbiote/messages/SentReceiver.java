/*
 * Symbiote Messages
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.messages;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;

/** Marks a sent text as sent or failed. Not exported; only our own send calls reach it. */
public class SentReceiver extends BroadcastReceiver {
    static final String SENT = "os.symbiote.messages.SENT";

    @Override public void onReceive(Context c, Intent in) {
        if (!SENT.equals(in.getAction())) return;
        boolean ok = getResultCode() == Activity.RESULT_OK;
        // Long texts report once per part: mark sent only after the last part, and never over a part that failed.
        if (in.getData() != null && Sms.isDefault(c) && (!ok || in.getBooleanExtra("last", true))) {
            ContentValues v = new ContentValues();
            v.put(Telephony.Sms.TYPE, ok ? Telephony.Sms.MESSAGE_TYPE_SENT : Telephony.Sms.MESSAGE_TYPE_FAILED);
            try {
                c.getContentResolver().update(in.getData(), v,
                        ok ? Telephony.Sms.TYPE + "<>" + Telephony.Sms.MESSAGE_TYPE_FAILED : null, null);
            } catch (Throwable ignored) {}
        }
        if (!ok) Sms.notifyFailed(c, in.getStringExtra(Sms.EXTRA_ADDRESS));
        MainActivity.refreshOpen();
    }
}
