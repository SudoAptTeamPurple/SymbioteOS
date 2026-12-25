// Checks Symbiote Cicada's time math on a computer (no phone needed).
// Run: see README ("Tests").
import java.util.*;
import os.symbiote.clock.Alarm;

public class LogicTest {
    static int fails = 0;
    static void eq(String what, Object got, Object want) {
        if (!String.valueOf(got).equals(String.valueOf(want))) { fails++; System.out.println("FAIL " + what + ": got " + got + ", want " + want); }
        else System.out.println("ok   " + what);
    }
    static long at(int y, int mo, int d, int h, int mi) {
        Calendar c = Calendar.getInstance(); c.clear(); c.set(y, mo - 1, d, h, mi, 0); return c.getTimeInMillis();
    }
    static String fmt(long t) { java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("EEE yyyy-MM-dd HH:mm", Locale.US); return f.format(new Date(t)); }

    public static void main(String[] a) throws Exception {
        TimeZone.setDefault(TimeZone.getTimeZone("America/New_York"));
        Alarm x = new Alarm(); x.hour = 7; x.minute = 30;
        eq("once, later today", fmt(x.nextRegular(at(2026, 12, 20, 6, 0))), "Sun 2026-12-20 07:30");
        eq("once, already passed -> tomorrow", fmt(x.nextRegular(at(2026, 12, 20, 8, 0))), "Mon 2026-12-21 07:30");
        eq("once, exactly now -> tomorrow", fmt(x.nextRegular(at(2026, 12, 20, 7, 30))), "Mon 2026-12-21 07:30");
        x.days = Alarm.WEEKDAYS;
        eq("weekdays from Saturday", fmt(x.nextRegular(at(2026, 12, 19, 9, 0))), "Mon 2026-12-21 07:30");
        eq("weekdays Friday after time", fmt(x.nextRegular(at(2026, 12, 25, 9, 0))), "Mon 2026-12-28 07:30");
        x.days = 1 << (Calendar.WEDNESDAY - 1);
        eq("only Wednesday, on Wednesday after", fmt(x.nextRegular(at(2026, 12, 23, 8, 0))), "Wed 2026-12-30 07:30");
        x.days = 0; x.enabled = false;
        eq("off -> never", x.next(at(2026, 12, 20, 6, 0)), -1);
        x.snoozeUntil = at(2026, 12, 20, 6, 10);
        eq("snooze still counts when off", fmt(x.next(at(2026, 12, 20, 6, 0))), "Sun 2026-12-20 06:10");
        // Daylight saving: spring forward 2027-03-14 in New York, 2:30 doesn't exist
        Alarm d = new Alarm(); d.hour = 2; d.minute = 30;
        eq("DST gap moves to 3:30", fmt(d.nextRegular(at(2027, 3, 14, 1, 0))), "Sun 2027-03-14 03:30");
        Alarm e = new Alarm(); e.hour = 7; e.minute = 0; e.days = Alarm.ALL_DAYS;
        eq("every day across DST keeps 7:00", fmt(e.nextRegular(at(2027, 3, 13, 23, 0))), "Sun 2027-03-14 07:00");
        eq("fall back keeps 7:00", fmt(e.nextRegular(at(2026, 11, 1, 1, 0))), "Sun 2026-11-01 07:00");
        long n = at(2026, 12, 20, 6, 0);
        eq("until 1h30", Alarm.untilText(n, n + 90 * 60_000L), "in 1 h 30 min");
        eq("until 59s", Alarm.untilText(n, n + 59_000L), "in 1 min");
        eq("until 2 days", Alarm.untilText(n, n + (2 * 1440 + 61) * 60_000L), "in 2 days 1 h");
        String[] names = {"Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"};
        eq("days text weekdays", Alarm.daysText(Alarm.WEEKDAYS, Calendar.MONDAY, names), "Weekdays");
        eq("days text custom", Alarm.daysText((1 << 1) | (1 << 3) | (1 << 0), Calendar.MONDAY, names), "Mon, Wed, Sun");
        eq("timer digits 130 = 1:30", os.symbiote.clock.MainActivity.digitsToMs("130"), 90_000);
        eq("timer digits 10000 = 1h", os.symbiote.clock.MainActivity.digitsToMs("10000"), 3_600_000);
        eq("clock text", os.symbiote.clock.MainActivity.clockText(3_725_400, true), "1:02:05.40");
        eq("timer text rounds up", os.symbiote.clock.MainActivity.clockText(59_001, false), "1:00");
        eq("offset +5:30", os.symbiote.clock.MainActivity.offsetText(330), "5:30 h ahead");
        eq("offset -3", os.symbiote.clock.MainActivity.offsetText(-180), "3 h behind");
        System.out.println(fails == 0 ? "ALL PASSED" : fails + " FAILED");
        System.exit(fails == 0 ? 0 : 1);
    }
}
