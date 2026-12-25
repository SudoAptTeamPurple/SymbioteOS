/*
 * Symbiote Messages: reading and sending texts through Android's own message store.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.messages;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.ContactsContract;
import android.provider.Telephony;
import android.telephony.SmsManager;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import os.symbiote.base.Compat;
import os.symbiote.base.Symbiote;

final class Sms {
    private Sms() {}

    static final String CH = "messages";
    static final String EXTRA_ADDRESS = "address", EXTRA_THREAD = "thread", EXTRA_SUB = "sub", KEY_REPLY = "reply";
    /** Notification ids: a thread's new-message notice uses the thread id; these stay clear of real thread ids. */
    static final int ID_MMS = 0x3fffffff;
    static int failId(long thread) { return 0x40000000 | (int) (thread & 0x0fffffff); }
    private static final AtomicInteger CODES = new AtomicInteger((int) (System.currentTimeMillis() & 0x0fffffff));

    static final class Thread {
        long id;
        String address = "", snippet = "";
        long date;
        boolean unread;
    }

    static final class Msg {
        long id, date;
        String body = "";
        boolean mine, failed, pending;
    }

    static boolean isDefault(Context c) {
        return c.getPackageName().equals(Telephony.Sms.getDefaultSmsPackage(c));
    }

    /** Conversations, newest first, built from the SMS store (picture messages show as a note). */
    static List<Thread> threads(Context c) {
        Map<Long, Thread> map = new HashMap<Long, Thread>();
        List<Thread> out = new ArrayList<Thread>();
        Cursor cur = c.getContentResolver().query(Telephony.Sms.CONTENT_URI,
                new String[]{Telephony.Sms.THREAD_ID, Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE, Telephony.Sms.READ, Telephony.Sms.TYPE},
                Telephony.Sms.TYPE + "<>" + Telephony.Sms.MESSAGE_TYPE_DRAFT, null, Telephony.Sms.DATE + " DESC");
        if (cur == null) return out;
        try {
            int rows = 0;
            while (cur.moveToNext() && ++rows < 30000) {
                long tid = cur.getLong(0);
                Thread t = map.get(tid);
                if (t == null) {
                    t = new Thread();
                    t.id = tid;
                    t.address = nz(cur.getString(1));
                    t.snippet = nz(cur.getString(2));
                    t.date = cur.getLong(3);
                    map.put(tid, t);
                    out.add(t);
                }
                if (cur.getInt(4) == 0 && cur.getInt(5) == Telephony.Sms.MESSAGE_TYPE_INBOX) t.unread = true;
            }
        } finally { cur.close(); }
        return out;
    }

    static List<Msg> messages(Context c, long thread) {
        List<Msg> out = new ArrayList<Msg>();
        Cursor cur = c.getContentResolver().query(Telephony.Sms.CONTENT_URI,
                new String[]{Telephony.Sms._ID, Telephony.Sms.BODY, Telephony.Sms.DATE, Telephony.Sms.TYPE},
                Telephony.Sms.THREAD_ID + "=? AND " + Telephony.Sms.TYPE + "<>" + Telephony.Sms.MESSAGE_TYPE_DRAFT,
                new String[]{String.valueOf(thread)}, Telephony.Sms.DATE + " ASC");
        if (cur == null) return out;
        try {
            while (cur.moveToNext()) {
                Msg m = new Msg();
                m.id = cur.getLong(0);
                m.body = nz(cur.getString(1));
                m.date = cur.getLong(2);
                int type = cur.getInt(3);
                m.mine = type != Telephony.Sms.MESSAGE_TYPE_INBOX;
                m.failed = type == Telephony.Sms.MESSAGE_TYPE_FAILED;
                m.pending = type == Telephony.Sms.MESSAGE_TYPE_OUTBOX || type == Telephony.Sms.MESSAGE_TYPE_QUEUED;
                out.add(m);
            }
        } finally { cur.close(); }
        return out;
    }

    static void markRead(Context c, long thread) {
        if (!isDefault(c)) return; // only the default app may change the store
        ContentValues v = new ContentValues();
        v.put(Telephony.Sms.READ, 1);
        v.put(Telephony.Sms.SEEN, 1);
        try {
            c.getContentResolver().update(Telephony.Sms.CONTENT_URI, v,
                    Telephony.Sms.THREAD_ID + "=? AND " + Telephony.Sms.READ + "=0", new String[]{String.valueOf(thread)});
        } catch (Throwable ignored) {}
        ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel((int) thread);
    }

    /** The SIM the newest text in this conversation arrived on (-1: the phone's default SIM). */
    static int subFor(Context c, long thread) {
        if (thread < 0) return -1;
        try {
            Cursor cur = c.getContentResolver().query(Telephony.Sms.CONTENT_URI, new String[]{Telephony.Sms.SUBSCRIPTION_ID},
                    Telephony.Sms.THREAD_ID + "=? AND " + Telephony.Sms.TYPE + "=" + Telephony.Sms.MESSAGE_TYPE_INBOX,
                    new String[]{String.valueOf(thread)}, Telephony.Sms.DATE + " DESC");
            if (cur == null) return -1;
            try { return cur.moveToFirst() && !cur.isNull(0) ? cur.getInt(0) : -1; } finally { cur.close(); }
        } catch (Throwable t) { return -1; }
    }

    /** The SIM an incoming broadcast or call came in on, or -1. */
    static int subOf(Intent in) {
        if (in == null) return -1;
        int s = in.getIntExtra("android.telephony.extra.SUBSCRIPTION_INDEX", -1);
        if (s < 0) s = in.getIntExtra("subscription", -1);
        return s;
    }

    static long threadFor(Context c, String address) {
        try { return Telephony.Threads.getOrCreateThreadId(c, address); } catch (Throwable t) { return -1; }
    }

    /**
     * Sends a text. As the default app, Symbiote Messages writes it to the store itself; otherwise Android
     * writes it for us.
     */
    static void send(Context c, String address, String body) { send(c, address, body, -1); }

    /** sub: the SIM to send from (-1: the phone's default), so a reply goes out on the SIM the text came in on. */
    static void send(Context c, String address, String body, int sub) {
        SmsManager sm = sub >= 0 ? SmsManager.getSmsManagerForSubscriptionId(sub) : SmsManager.getDefault();
        ArrayList<String> parts = sm.divideMessage(body);
        Uri row = null;
        if (isDefault(c)) {
            ContentValues v = new ContentValues();
            v.put(Telephony.Sms.ADDRESS, address);
            v.put(Telephony.Sms.BODY, body);
            v.put(Telephony.Sms.DATE, System.currentTimeMillis());
            v.put(Telephony.Sms.READ, 1);
            v.put(Telephony.Sms.SEEN, 1);
            v.put(Telephony.Sms.TYPE, Telephony.Sms.MESSAGE_TYPE_OUTBOX);
            if (sub >= 0) v.put(Telephony.Sms.SUBSCRIPTION_ID, sub);
            try { row = c.getContentResolver().insert(Telephony.Sms.CONTENT_URI, v); } catch (Throwable ignored) {}
        }
        ArrayList<PendingIntent> sent = new ArrayList<PendingIntent>();
        for (int i = 0; i < parts.size(); i++) {
            Intent in = new Intent(c, SentReceiver.class).setAction(SentReceiver.SENT);
            if (row != null) in.setData(row);
            in.putExtra("last", i == parts.size() - 1).putExtra(EXTRA_ADDRESS, address);
            sent.add(PendingIntent.getBroadcast(c, CODES.incrementAndGet() & 0x3fffffff, in,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        try {
            sm.sendMultipartTextMessage(address, null, parts, sent, null);
        } catch (RuntimeException e) {
            // Never handed to the radio (no permission, no SIM): don't leave it showing "sending" forever.
            if (row != null) {
                ContentValues f = new ContentValues();
                f.put(Telephony.Sms.TYPE, Telephony.Sms.MESSAGE_TYPE_FAILED);
                try { c.getContentResolver().update(row, f, null, null); } catch (Throwable ignored) {}
            }
            throw e;
        }
    }

    static String name(Context c, String number) {
        if (number == null || number.isEmpty()) return "";
        try {
            Uri u = Uri.withAppendedPath(ContactsContract.PhoneLookup.CONTENT_FILTER_URI, Uri.encode(number));
            Cursor cur = c.getContentResolver().query(u, new String[]{ContactsContract.PhoneLookup.DISPLAY_NAME}, null, null, null);
            if (cur == null) return "";
            try { return cur.moveToFirst() ? cur.getString(0) : ""; } finally { cur.close(); }
        } catch (Throwable t) { return ""; }
    }

    static String who(Context c, String number) {
        String n = name(c, number), num = nz(number);
        return n.isEmpty() ? (num.isEmpty() ? "Unknown" : num) : n;
    }

    static String nz(String s) { return s == null ? "" : s; }

    /** New-message notification with a Reply box and Mark read. */
    static void notify(Context c, String address, String body, long thread, int sub) {
        Compat.channel(c, CH, "New messages", 4, false);
        String who = who(c, address);
        Intent open = new Intent(c, MainActivity.class).putExtra(EXTRA_THREAD, thread).putExtra(EXTRA_ADDRESS, address)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, (int) thread, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Intent reply = new Intent(c, ReplyReceiver.class).putExtra(EXTRA_ADDRESS, address).putExtra(EXTRA_THREAD, thread)
                .putExtra(EXTRA_SUB, sub);
        // Mutable: Android puts the typed reply into this intent (FLAG_MUTABLE must be said out loud on Android 12+).
        PendingIntent rpi = PendingIntent.getBroadcast(c, (int) thread, reply,
                PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? 0x02000000 : 0));
        Notification.Action replyAction = new Notification.Action.Builder(0, "Reply", rpi)
                .addRemoteInput(new RemoteInput.Builder(KEY_REPLY).setLabel("Reply to " + who).build()).build();
        Notification.Builder b = Compat.builder(c, CH)
                .setSmallIcon(R.drawable.ic_stat_message)
                .setColor(Symbiote.WORK)
                .setContentTitle(who)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setCategory(Notification.CATEGORY_MESSAGE)
                .setAutoCancel(true)
                .setContentIntent(pi)
                .addAction(replyAction)
                .setDefaults(Notification.DEFAULT_ALL);
        ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).notify((int) thread, b.build());
    }

    /** Tells the person a text didn't go out, so a failed reply from a notification isn't lost silently. */
    static void notifyFailed(Context c, String address) {
        String a = nz(address);
        long thread = a.isEmpty() ? -1 : threadFor(c, a);
        Compat.channel(c, CH, "New messages", 4, false);
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (thread >= 0) open.putExtra(EXTRA_THREAD, thread).putExtra(EXTRA_ADDRESS, a);
        int id = failId(thread);
        PendingIntent pi = PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Compat.builder(c, CH)
                .setSmallIcon(R.drawable.ic_stat_message)
                .setColor(Symbiote.GOLD)
                .setContentTitle("Text not sent")
                .setContentText("Your text to " + who(c, a) + " was not sent. Check signal and try again.")
                .setCategory(Notification.CATEGORY_ERROR)
                .setAutoCancel(true)
                .setContentIntent(pi);
        ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).notify(id, b.build());
    }
}
