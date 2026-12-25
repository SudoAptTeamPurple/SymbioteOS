/*
 * Symbiote Messages
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.messages;

import android.app.Service;
import android.content.Intent;
import android.net.Uri;
import android.os.IBinder;

/**
 * "Reply with a message" when you decline a call. Only Android can start it (SEND_RESPOND_VIA_MESSAGE).
 */
public class RespondService extends Service {
    @Override public IBinder onBind(Intent i) { return null; }

    @Override public int onStartCommand(Intent in, int flags, int id) {
        if (in != null && in.getData() != null) {
            Uri u = in.getData();
            String address = u.getSchemeSpecificPart();
            int q = address == null ? -1 : address.indexOf('?');
            if (q >= 0) address = address.substring(0, q);
            String text = in.getStringExtra(Intent.EXTRA_TEXT);
            if (address != null && !address.isEmpty() && text != null && !text.trim().isEmpty()) {
                try { Sms.send(this, address, text.trim(), Sms.subOf(in)); } catch (Throwable t) { Sms.notifyFailed(this, address); }
            }
        }
        stopSelf(id);
        return START_NOT_STICKY;
    }
}
