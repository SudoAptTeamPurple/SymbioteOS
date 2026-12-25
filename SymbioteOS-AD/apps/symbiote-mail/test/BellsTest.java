package os.symbiote.mail;

import java.time.Instant;
import java.time.ZoneId;
import org.json.JSONArray;
import org.json.JSONObject;

/** When reminders ring, across time zones, clock changes and a phone that was off. */
public class BellsTest {
  static int n = 0;
  static void is(Object want, Object got, String what) { n++; if (!String.valueOf(want).equals(String.valueOf(got))) throw new AssertionError(what + ": wanted " + want + ", got " + got); }
  static JSONObject bell(String wall, int before) { return new JSONObject().put("key", wall).put("wall", wall).put("bell", before); }
  static long at(String t) { return Instant.parse(t).toEpochMilli(); }
  public static void main(String[] a) {
    ZoneId ny = ZoneId.of("America/New_York"), cph = ZoneId.of("Europe/Copenhagen");
    JSONArray b = new JSONArray().put(bell("2026-12-24T10:00", 30)).put(bell("2026-12-24T09:00", 1440)).put(bell("2026-12-26T18:30", 0)).put(bell("nonsense", 0));
    is(at("2026-12-24T14:30:00Z"), Bells.moment(b.getJSONObject(0), ny), "New York");
    is(at("2026-12-24T08:30:00Z"), Bells.moment(b.getJSONObject(0), cph), "the same clock time in Copenhagen");
    is(at("2027-03-14T07:30:00Z"), Bells.moment(bell("2027-03-14T02:30", 0), ny), "an hour that the clock change skips");
    is(at("2026-12-24T14:30:00Z"), Bells.next(b, at("2026-12-24T12:00:00Z"), ny), "next");
    is(at("2026-12-26T23:30:00Z"), Bells.next(b, at("2026-12-24T14:30:00Z"), ny), "next after one rang");
    is(-1, Bells.next(b, at("2026-12-30T00:00:00Z"), ny), "none left");
    is(1, Bells.due(b, at("2026-12-24T14:00:00Z"), at("2026-12-24T14:30:00Z"), ny).size(), "on time");
    is(0, Bells.due(b, at("2026-12-24T14:30:00Z"), at("2026-12-24T14:31:00Z"), ny).size(), "only once");
    is(2, Bells.due(b, at("2026-12-23T00:00:00Z"), at("2026-12-24T14:45:00Z"), ny).size() + (Bells.due(b, at("2026-12-23T00:00:00Z"), at("2026-12-24T13:00:00Z"), ny).size()), "missed ones ring late, up to a day");
    is(0, Bells.due(b, 0, at("2026-12-30T00:00:00Z"), ny).size(), "nothing older than a day");
    System.out.println(n + " reminder checks passed");
  }
}
