package os.symbiote.notes;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * What to show now and when to look again. An item is a note's reminder (no kind), an "event" or the "brief".
 * `told` holds what was shown, `later` what was put off. No Android in here, so it can be tested.
 */
final class Due {
  static final long EVENT_STALE = 6 * 3600000L; // an event alert that is this late helps nobody
  final List<JSONObject> show = new ArrayList<JSONObject>();
  final List<String> gone = new ArrayList<String>(); // shown note reminders that are done or changed by now
  long next = Long.MAX_VALUE;

  static boolean isNote(JSONObject item) { return item.optString("kind").isEmpty(); }
  static String key(JSONObject item) { return item.optString("kind") + "\n" + item.optString("v") + "\n" + item.optString("path") + "\n" + item.optString("title") + "\n" + item.optLong("at"); }

  static Due turn(JSONObject state, long now) throws JSONException {
    Due out = new Due();
    JSONArray list = state.optJSONArray("list");
    JSONObject told = part(state, "told"), later = part(state, "later");
    Set<String> known = new HashSet<String>();
    for (int i = 0; list != null && i < list.length(); i++) {
      JSONObject item = list.getJSONObject(i);
      String key = key(item);
      known.add(key);
      long at = later.has(key) ? later.getLong(key) : item.getLong("at");
      if (at > now) { out.next = Math.min(out.next, at); continue; }
      if (told.has(key)) continue;
      told.put(key, now);
      later.remove(key);
      if (isNote(item) || now - at < EVENT_STALE) out.show.add(item);
    }
    // Forget what is no longer planned. Alerts leave the page's list once they pass, so they stay known for a day.
    for (Iterator<String> i = told.keys(); i.hasNext();) { 
      String k = i.next();
      if (known.contains(k)) continue;
      if (k.startsWith("\n")) { out.gone.add(k); i.remove(); } else if (now - told.getLong(k) > 86400000L) i.remove();
    }
    for (Iterator<String> i = later.keys(); i.hasNext();) { String k = i.next(); if (!known.contains(k)) i.remove(); }
    return out;
  }
  static JSONObject part(JSONObject state, String name) throws JSONException { if (state.optJSONObject(name) == null) state.put(name, new JSONObject()); return state.getJSONObject(name); }

  static void snooze(JSONObject state, String key, long until) throws JSONException { part(state, "told").remove(key); part(state, "later").put(key, until); }

  /** Put fresh reminders of one vault in place of the old ones. Events and the brief stay: only the page makes those. */
  static void replace(JSONObject state, String v, JSONArray fresh) throws JSONException {
    JSONArray out = new JSONArray(), old = state.optJSONArray("list");
    for (int i = 0; old != null && i < old.length(); i++) if (!isNote(old.getJSONObject(i)) || !v.equals(old.getJSONObject(i).optString("v"))) out.put(old.getJSONObject(i));
    for (int i = 0; i < fresh.length(); i++) out.put(fresh.getJSONObject(i));
    state.put("list", out);
  }
}
