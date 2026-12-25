/*
 * Symbiote Cicada
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.clock;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;

/** Everything Symbiote Cicada keeps, in one private preferences file on the phone. Nothing leaves the phone. */
public final class Store {
    private final SharedPreferences p;

    public Store(Context c) { p = c.getApplicationContext().getSharedPreferences("sym_clock", Context.MODE_PRIVATE); }

    // ---- Alarms
    public synchronized List<Alarm> alarms() {
        List<Alarm> out = new ArrayList<Alarm>();
        try {
            JSONArray a = new JSONArray(p.getString("alarms", "[]"));
            for (int i = 0; i < a.length(); i++) out.add(Alarm.fromJson(a.getJSONObject(i)));
        } catch (JSONException ignored) {}
        return out;
    }

    public synchronized void saveAlarms(List<Alarm> list) {
        JSONArray a = new JSONArray();
        try { for (Alarm x : list) a.put(x.toJson()); } catch (JSONException ignored) {}
        p.edit().putString("alarms", a.toString()).apply();
    }

    public synchronized Alarm alarm(int id) {
        for (Alarm a : alarms()) if (a.id == id) return a;
        return null;
    }

    /** Adds the alarm (giving it a new id) or replaces the one with the same id. */
    public synchronized void put(Alarm al) {
        List<Alarm> list = alarms();
        if (al.id <= 0) {
            int next = p.getInt("next_id", 1);
            al.id = next;
            p.edit().putInt("next_id", next + 1).apply();
            list.add(al);
        } else {
            boolean found = false;
            for (int i = 0; i < list.size(); i++) if (list.get(i).id == al.id) { list.set(i, al); found = true; }
            if (!found) list.add(al);
        }
        saveAlarms(list);
    }

    public synchronized void remove(int id) {
        List<Alarm> list = alarms();
        for (int i = list.size() - 1; i >= 0; i--) if (list.get(i).id == id) list.remove(i);
        saveAlarms(list);
    }

    // ---- Settings
    public int snoozeMinutes() { return p.getInt("snooze", 10); }
    public void setSnoozeMinutes(int m) { p.edit().putInt("snooze", m).apply(); }
    public int silenceMinutes() { return p.getInt("silence", 10); }
    public void setSilenceMinutes(int m) { p.edit().putInt("silence", m).apply(); }
    public boolean gentleStart() { return p.getBoolean("gentle", true); }
    public void setGentleStart(boolean b) { p.edit().putBoolean("gentle", b).apply(); }
    public int lastTab() { return p.getInt("tab", 0); }
    public void setLastTab(int t) { p.edit().putInt("tab", t).apply(); }

    // ---- World clocks: time zone ids, in the order added
    public List<String> cities() {
        List<String> out = new ArrayList<String>();
        try {
            JSONArray a = new JSONArray(p.getString("cities", "[]"));
            for (int i = 0; i < a.length(); i++) out.add(a.getString(i));
        } catch (JSONException ignored) {}
        return out;
    }

    public void saveCities(List<String> list) {
        JSONArray a = new JSONArray();
        for (String s : list) a.put(s);
        p.edit().putString("cities", a.toString()).apply();
    }

    // ---- Timer. Running: endAt > 0. Paused: remaining > 0 and endAt == 0. total = length for the ring.
    public long timerEndAt() { return p.getLong("t_end", 0); }
    public long timerRemaining() { return p.getLong("t_left", 0); }
    public long timerTotal() { return p.getLong("t_total", 0); }
    public long timerLastLength() { return p.getLong("t_last", 5 * 60_000L); }

    public void setTimer(long endAt, long remaining, long total) {
        SharedPreferences.Editor e = p.edit().putLong("t_end", endAt).putLong("t_left", remaining).putLong("t_total", total);
        if (total > 0) e.putLong("t_last", total);
        e.commit(); // commit: the alarm receiver may read this straight away
    }

    // ---- Stopwatch. Running: base (elapsedRealtime at start, minus earlier time) > 0. Paused: held > 0.
    public long swBase() { return p.getLong("sw_base", 0); }
    public long swHeld() { return p.getLong("sw_held", 0); }
    public String swLaps() { return p.getString("sw_laps", "[]"); }

    public void setStopwatch(long base, long held, String laps) {
        p.edit().putLong("sw_base", base).putLong("sw_held", held).putString("sw_laps", laps).apply();
    }
}
