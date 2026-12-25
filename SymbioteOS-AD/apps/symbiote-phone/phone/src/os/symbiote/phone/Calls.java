/*
 * Symbiote Phone: the calls Android hands to us while Symbiote Phone is the default phone app.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.phone;

import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.provider.ContactsContract;
import android.telecom.Call;
import android.telecom.CallAudioState;
import java.util.ArrayList;
import java.util.List;

final class Calls {
    private Calls() {}

    interface Listener { void changed(); }

    static final List<Call> live = new ArrayList<Call>();
    static CallAudioState audio;
    private static final List<Listener> listeners = new ArrayList<Listener>();

    static void listen(Listener l) { if (!listeners.contains(l)) listeners.add(l); }
    static void unlisten(Listener l) { listeners.remove(l); }

    static void changed() { for (Listener l : new ArrayList<Listener>(listeners)) l.changed(); }

    /** The call to show: a ringing one first, then one being placed, then an active one, then any.
     *  People inside a conference are skipped; the conference itself stands for them. */
    static Call main() {
        for (Call c : live) if (top(c) && c.getState() == Call.STATE_RINGING) return c;
        for (Call c : live) if (top(c) && c.getState() == Call.STATE_SELECT_PHONE_ACCOUNT) return c;
        for (Call c : live) if (top(c) && (c.getState() == Call.STATE_DIALING || c.getState() == Call.STATE_CONNECTING)) return c;
        for (Call c : live) if (top(c) && c.getState() == Call.STATE_ACTIVE) return c;
        for (Call c : live) if (top(c) && c.getState() != Call.STATE_DISCONNECTED) return c;
        for (Call c : live) if (top(c)) return c;
        return live.isEmpty() ? null : live.get(0);
    }

    private static boolean top(Call c) { return c.getParent() == null; }

    /** What to call the call on screen: "Conference call", the contact's name, the number, or "Unknown number". */
    static String title(Context ctx, Call c) {
        if (c != null && !c.getChildren().isEmpty()) return "Conference call";
        String number = number(c), name = name(ctx, number);
        return name.isEmpty() ? (number.isEmpty() ? "Unknown number" : number) : name;
    }

    static String number(Call c) {
        if (c == null || c.getDetails() == null || c.getDetails().getHandle() == null) return "";
        String n = c.getDetails().getHandle().getSchemeSpecificPart();
        return n == null ? "" : n;
    }

    /** Contact name for a number, or "" (needs contacts access). */
    static String name(Context ctx, String number) {
        if (number == null || number.isEmpty()) return "";
        try {
            Uri u = Uri.withAppendedPath(ContactsContract.PhoneLookup.CONTENT_FILTER_URI, Uri.encode(number));
            Cursor cur = ctx.getContentResolver().query(u, new String[]{ContactsContract.PhoneLookup.DISPLAY_NAME}, null, null, null);
            if (cur == null) return "";
            try { return cur.moveToFirst() ? cur.getString(0) : ""; } finally { cur.close(); }
        } catch (Throwable t) { return ""; }
    }

    static String stateText(Call c) {
        if (c == null) return "";
        switch (c.getState()) {
            case Call.STATE_RINGING: return "Incoming call";
            case Call.STATE_DIALING: case Call.STATE_CONNECTING: return "Calling…";
            case Call.STATE_SELECT_PHONE_ACCOUNT: return "Choose a SIM";
            case Call.STATE_ACTIVE: return "";
            case Call.STATE_HOLDING: return "On hold";
            case Call.STATE_DISCONNECTING: case Call.STATE_DISCONNECTED: return "Call ended";
            default: return "";
        }
    }

    /** 1:05 or 1:02:05 */
    static String duration(long ms) {
        long s = ms / 1000, h = s / 3600, m = (s % 3600) / 60;
        s %= 60;
        return h > 0 ? String.format(java.util.Locale.US, "%d:%02d:%02d", h, m, s) : String.format(java.util.Locale.US, "%d:%02d", m, s);
    }
}
