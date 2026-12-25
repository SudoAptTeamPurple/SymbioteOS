/*
 * Symbiote Phone
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.phone;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Answer, Decline and Hang up from the notification. Not exported. */
public class ActionReceiver extends BroadcastReceiver {
    static final String ANSWER = "os.symbiote.phone.ANSWER", DECLINE = "os.symbiote.phone.DECLINE", HANG_UP = "os.symbiote.phone.HANG_UP";

    @Override public void onReceive(Context c, Intent in) {
        String a = in.getAction();
        if (ANSWER.equals(a)) {
            CallService.answer(Calls.main());
            c.startActivity(new Intent(c, CallActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } else if (DECLINE.equals(a)) {
            CallService.decline(Calls.main());
        } else if (HANG_UP.equals(a)) {
            CallService.hangUp(Calls.main());
        }
    }
}
