/*
 * Symbiote Messages
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.messages;

import android.content.BroadcastReceiver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;

/**
 * Incoming texts. SMS_DELIVER comes only to the default app (which must save it); SMS_RECEIVED comes to
 * every app with permission, so when Symbiote Messages isn't the default it stays quiet and lets that app notify.
 * Only Android can send these (BROADCAST_SMS).
 */
public class SmsReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent in) {
        if (!Telephony.Sms.Intents.SMS_DELIVER_ACTION.equals(in.getAction())) return;
        SmsMessage[] parts = Telephony.Sms.Intents.getMessagesFromIntent(in);
        if (parts == null || parts.length == 0) return;
        StringBuilder body = new StringBuilder();
        for (SmsMessage p : parts) if (p != null && p.getMessageBody() != null) body.append(p.getMessageBody());
        String address = parts[0].getDisplayOriginatingAddress();
        if (address == null) address = "";
        int sub = Sms.subOf(in);
        ContentValues v = new ContentValues();
        v.put(Telephony.Sms.ADDRESS, address);
        v.put(Telephony.Sms.BODY, body.toString());
        v.put(Telephony.Sms.DATE, System.currentTimeMillis());
        v.put(Telephony.Sms.DATE_SENT, parts[0].getTimestampMillis());
        v.put(Telephony.Sms.READ, 0);
        v.put(Telephony.Sms.SEEN, 0);
        v.put(Telephony.Sms.TYPE, Telephony.Sms.MESSAGE_TYPE_INBOX);
        v.put(Telephony.Sms.SUBJECT, parts[0].getPseudoSubject());
        if (sub >= 0) v.put(Telephony.Sms.SUBSCRIPTION_ID, sub);
        try { c.getContentResolver().insert(Telephony.Sms.Inbox.CONTENT_URI, v); } catch (Throwable ignored) {}
        long thread = Sms.threadFor(c, address);
        Sms.notify(c, address, body.toString(), thread < 0 ? 0 : thread, sub);
        MainActivity.refreshOpen();
    }
}
