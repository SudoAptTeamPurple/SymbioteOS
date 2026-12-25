/*
 * Symbiote Cicada
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.clock;

import java.util.Calendar;
import org.json.JSONException;
import org.json.JSONObject;

/** One alarm. Plain Java on purpose (no Android types), so the time math can be tested on a computer. */
public final class Alarm {
    public int id;
    public int hour = 7, minute = 0;
    /** Repeat days as bits: bit 0 = Sunday ... bit 6 = Saturday (Calendar.DAY_OF_WEEK - 1). 0 = rings once. */
    public int days;
    public String label = "";
    public boolean enabled = true;
    /** 0 = Symbiote Colony (red), 1 = Work/Personal (orange). */
    public int vault;
    /** Alarm sound as a content URI string; empty = the phone's default alarm sound. */
    public String sound = "";
    public boolean vibrate = true;
    /** When snoozed, the time it rings again (ms since epoch), else 0. */
    public long snoozeUntil;
    /** The time it was last scheduled for (ms), used to spot alarms missed while the phone was off. */
    public long scheduledAt;

    public static final int ALL_DAYS = 0x7f, WEEKDAYS = 0x3e, WEEKEND = 0x41;

    public boolean repeats() { return days != 0; }

    public boolean ringsOn(int dayOfWeek) { return (days & (1 << (dayOfWeek - 1))) != 0; }

    /** Next time this alarm's hour:minute comes round after {@code now}, honoring repeat days. */
    public long nextRegular(long now) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(now);
        c.set(Calendar.HOUR_OF_DAY, hour);
        c.set(Calendar.MINUTE, minute);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        for (int i = 0; i < 8; i++) {
            if (c.getTimeInMillis() > now && (days == 0 || ringsOn(c.get(Calendar.DAY_OF_WEEK)))) {
                return c.getTimeInMillis();
            }
            c.add(Calendar.DAY_OF_YEAR, 1);
            // add() keeps the wall-clock time across daylight-saving changes; set it again to be sure.
            c.set(Calendar.HOUR_OF_DAY, hour);
            c.set(Calendar.MINUTE, minute);
        }
        return -1;
    }

    /** When it should ring next: a pending snooze first, otherwise the regular time if switched on. -1 = never. */
    public long next(long now) {
        if (snoozeUntil > now) return snoozeUntil;
        return enabled ? nextRegular(now) : -1;
    }

    public JSONObject toJson() throws JSONException {
        JSONObject o = new JSONObject();
        o.put("id", id); o.put("h", hour); o.put("m", minute); o.put("d", days);
        o.put("l", label); o.put("on", enabled); o.put("v", vault); o.put("s", sound);
        o.put("vib", vibrate); o.put("snz", snoozeUntil); o.put("at", scheduledAt);
        return o;
    }

    public static Alarm fromJson(JSONObject o) {
        Alarm a = new Alarm();
        a.id = o.optInt("id");
        a.hour = clamp(o.optInt("h", 7), 0, 23);
        a.minute = clamp(o.optInt("m", 0), 0, 59);
        a.days = o.optInt("d", 0) & ALL_DAYS;
        a.label = o.optString("l", "");
        a.enabled = o.optBoolean("on", true);
        a.vault = o.optInt("v", 0) == 1 ? 1 : 0;
        a.sound = o.optString("s", "");
        a.vibrate = o.optBoolean("vib", true);
        a.snoozeUntil = o.optLong("snz", 0);
        a.scheduledAt = o.optLong("at", 0);
        return a;
    }

    public Alarm copy() {
        try { return fromJson(toJson()); } catch (JSONException e) { return this; }
    }

    static int clamp(int v, int lo, int hi) { return v < lo ? lo : v > hi ? hi : v; }

    /** "in 7 h 5 min", "in 12 min", "in less than a minute". */
    public static String untilText(long now, long at) {
        long mins = (at - now + 59_999) / 60_000;
        if (mins <= 0) return "in less than a minute";
        long d = mins / 1440, h = (mins % 1440) / 60, m = mins % 60;
        StringBuilder sb = new StringBuilder("in ");
        if (d > 0) sb.append(d).append(d == 1 ? " day " : " days ");
        if (h > 0) sb.append(h).append(" h ");
        if (m > 0 && d == 0) sb.append(m).append(" min");
        return sb.toString().trim();
    }

    /** Short repeat summary: "Once", "Every day", "Weekdays", "Weekends" or "Mon, Wed, Fri". */
    public static String daysText(int days, int firstDay, String[] shortNames) {
        if (days == 0) return "Once";
        if (days == ALL_DAYS) return "Every day";
        if (days == WEEKDAYS) return "Weekdays";
        if (days == WEEKEND) return "Weekends";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < 7; i++) {
            int dow = (firstDay - 1 + i) % 7 + 1;
            if ((days & (1 << (dow - 1))) != 0) {
                if (sb.length() > 0) sb.append(", ");
                sb.append(shortNames[dow - 1]);
            }
        }
        return sb.toString();
    }
}
