package os.symbiote.notes;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.GregorianCalendar;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Reads a note's reminder and marks it done, exactly like ui/src/text.js. shared/cases.json tests both. */
final class Remind {
  final Calendar at;
  final String repeat;
  private Remind(Calendar at, String repeat) { this.at = at; this.repeat = repeat; }

  private static final Pattern FRONT = Pattern.compile("\\A---[ \\t]*\\r?\\n([\\s\\S]*?)(?:\\r?\\n)?^---[ \\t]*(?:\\r?\\n|\\z)", Pattern.MULTILINE | Pattern.UNIX_LINES);
  private static final Pattern WHEN = Pattern.compile("(\\d{4})-(\\d{2})-(\\d{2})(?:[T ](\\d{2}):(\\d{2})(?::\\d{2})?)?");
  private static final Pattern REPEAT = Pattern.compile("(?:(daily|weekdays|weekly|monthly|yearly)|every (\\d{1,3}) (day|week|month|year)s?)(?: on (\\d{1,2}))?");

  private static String prop(String body, String key) {
    Matcher m = Pattern.compile("^" + key + ":[ \\t]*(.*?)[ \\t]*\\r?$", Pattern.MULTILINE | Pattern.UNIX_LINES).matcher(body);
    if (!m.find()) return "";
    String v = m.group(1).trim();
    char q = v.length() > 1 ? v.charAt(0) : 0;
    return (q == '"' || q == '\'') && v.charAt(v.length() - 1) == q ? v.substring(1, v.length() - 1) : v;
  }
  static Calendar when(String s) {
    Matcher m = WHEN.matcher(s);
    if (!m.matches()) return null;
    int month = Integer.parseInt(m.group(2)) - 1, day = Integer.parseInt(m.group(3));
    Calendar c = new GregorianCalendar(Integer.parseInt(m.group(1)), month, day, m.group(4) == null ? 9 : Integer.parseInt(m.group(4)), m.group(5) == null ? 0 : Integer.parseInt(m.group(5)));
    return c.get(Calendar.MONTH) == month && c.get(Calendar.DAY_OF_MONTH) == day ? c : null;
  }
  static String stamp(Calendar c) { return String.format(java.util.Locale.ROOT, "%04d-%02d-%02dT%02d:%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH), c.get(Calendar.HOUR_OF_DAY), c.get(Calendar.MINUTE)); }

  /** The parts of a repeat: how many, of what, and the day of the month (0 for none). null when it is not one. */
  private static Object[] rule(String s) {
    Matcher m = REPEAT.matcher(s.trim().toLowerCase(java.util.Locale.ROOT));
    if (!m.matches()) return null;
    String word = m.group(1);
    if ("weekdays".equals(word)) return new Object[] {1, "weekday", 0};
    String unit = m.group(3) != null ? m.group(3) : word.equals("daily") ? "day" : word.equals("weekly") ? "week" : word.equals("monthly") ? "month" : "year";
    int n = m.group(2) == null ? 1 : Integer.parseInt(m.group(2)), on = m.group(4) == null || !unit.equals("month") ? 0 : Integer.parseInt(m.group(4));
    return n == 0 ? null : new Object[] {n, unit, on > 31 ? 0 : on};
  }

  static Remind of(String text) {
    Matcher f = FRONT.matcher(text);
    if (!f.find()) return null;
    Calendar at = when(prop(f.group(1), "remind"));
    if (at == null) return null;
    String repeat = prop(f.group(1), "repeat");
    return new Remind(at, rule(repeat) == null ? "" : repeat);
  }

  static Calendar next(Calendar at, String repeat, long now) {
    Object[] r = rule(repeat);
    if (r == null) return null;
    int n = (Integer) r[0], on = (Integer) r[2], day = on > 0 ? on : at.get(Calendar.DAY_OF_MONTH), y = at.get(Calendar.YEAR), mo = at.get(Calendar.MONTH), h = at.get(Calendar.HOUR_OF_DAY), mi = at.get(Calendar.MINUTE);
    String unit = (String) r[1];
    for (int k = 1; k < 100000; k++) {
      Calendar d;
      if (unit.equals("month") || unit.equals("year")) {
        int months = mo + k * n * (unit.equals("year") ? 12 : 1);
        int last = new GregorianCalendar(y, months + 1, 0).get(Calendar.DAY_OF_MONTH);
        d = new GregorianCalendar(y, months, Math.min(day, last), h, mi);
      } else d = new GregorianCalendar(y, mo, at.get(Calendar.DAY_OF_MONTH) + k * n * (unit.equals("week") ? 7 : 1), h, mi);
      int week = d.get(Calendar.DAY_OF_WEEK);
      if (unit.equals("weekday") && (week == Calendar.SATURDAY || week == Calendar.SUNDAY)) continue;
      if (d.getTimeInMillis() > now) return d;
    }
    return null;
  }

  /** The note's text with the reminder moved to its next time, or taken off. */
  static String done(String text, long now) {
    Remind r = of(text);
    if (r == null) return text;
    Calendar next = r.repeat.isEmpty() ? null : next(r.at, r.repeat, now);
    if (next == null) return set(set(text, "remind", null), "repeat", null);
    String out = set(text, "remind", stamp(next));
    Object[] rule = rule(r.repeat);
    int day = r.at.get(Calendar.DAY_OF_MONTH);
    return rule[1].equals("month") && rule[2].equals(0) && day > 28 ? set(out, "repeat", r.repeat + " on " + day) : out;
  }

  private static String set(String text, String key, String value) {
    Matcher f = FRONT.matcher(text);
    boolean has = f.find();
    List<String> lines = new ArrayList<String>();
    if (has && !f.group(1).isEmpty()) lines.addAll(Arrays.asList(f.group(1).split("\n", -1)));
    int at = -1;
    for (int i = 0; i < lines.size() && at < 0; i++) if (lines.get(i).startsWith(key + ":")) at = i;
    if (at >= 0) {
      lines.remove(at);
      while (at < lines.size() && Pattern.compile("^(\\s+\\S|-\\s)").matcher(lines.get(at)).find()) lines.remove(at); // a list below the key belongs to it
      if (value != null) lines.add(at, key + ": " + value);
    } else if (value != null) lines.add(key + ": " + value);
    String rest = has ? text.substring(f.end()) : text;
    if (lines.isEmpty()) return rest;
    StringBuilder out = new StringBuilder("---\n");
    for (String l : lines) out.append(l).append('\n');
    return out.append("---\n").append(rest).toString();
  }
}
