package os.symbiote.mail;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** When reminders ring. Plain Java. Each bell has a clock time ("wall") and how many minutes before it to ring, so a trip to another time zone moves it along. */
class Bells {
  private static final long DAY = 86400000L;
  /** The moment to ring, or -1 for a bell that can't be read. */
  static long moment(JSONObject bell, ZoneId zone) {
    try { return LocalDateTime.parse(bell.optString("wall")).atZone(zone).toInstant().toEpochMilli() - bell.optLong("bell") * 60000L; } catch (DateTimeParseException e) { return -1; }
  }
  /** What should ring now: all that came up since the last look, but nothing more than a day old. */
  static List<JSONObject> due(JSONArray bells, long last, long now, ZoneId zone) {
    List<JSONObject> out = new ArrayList<JSONObject>();
    for (int i = 0; i < bells.length(); i++) { long t = moment(bells.optJSONObject(i), zone); if (t > Math.max(last, now - DAY) && t <= now) out.add(bells.optJSONObject(i)); }
    return out;
  }
  /** The next moment to wake up for, or -1. */
  static long next(JSONArray bells, long now, ZoneId zone) {
    long out = -1;
    for (int i = 0; i < bells.length(); i++) { long t = moment(bells.optJSONObject(i), zone); if (t > now && (out < 0 || t < out)) out = t; }
    return out;
  }
}
