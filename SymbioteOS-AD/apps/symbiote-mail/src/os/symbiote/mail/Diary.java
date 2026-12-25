package os.symbiote.mail;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.FormatStyle;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Keeps the calendar in the app's own storage and rings its reminders. One alarm is set at a time: the next one. */
public class Diary extends BroadcastReceiver {
  static synchronized JSONArray items(Context c) throws IOException, JSONException { return new JSONArray(read(new File(c.getFilesDir(), "calendar.json"), "[]")); }
  static synchronized void keep(Context c, JSONArray items, JSONArray bells) throws IOException, JSONException {
    write(new File(c.getFilesDir(), "calendar.json"), items.toString());
    bells(c, bells);
  }
  static synchronized void bells(Context c, JSONArray bells) throws IOException, JSONException {
    ring(c); // what is due under the old list still rings
    write(file(c), new JSONObject().put("last", System.currentTimeMillis()).put("bells", bells).toString());
    set(c, bells);
  }

  private static File file(Context c) { return new File(c.getFilesDir(), "bells.json"); }
  private static String read(File f, String none) throws IOException { return f.exists() ? new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8) : none; }
  private static void write(File f, String text) throws IOException {
    File next = new File(f.getPath() + ".new");
    FileOutputStream out = new FileOutputStream(next);
    try { out.write(text.getBytes(StandardCharsets.UTF_8)); out.getFD().sync(); } finally { out.close(); }
    if (!next.renameTo(f)) throw new Engine.Fail("The calendar could not be saved.");
  }

  /** The alarm went off, the phone started, the clock or time zone changed, or the app was updated. */
  @Override public void onReceive(final Context c, Intent i) {
    final PendingResult job = goAsync();
    new Thread(new Runnable() { @Override public void run() {
      try { ring(c); } catch (IOException | JSONException e) { /* the page tells about a file that can't be read */ } finally { job.finish(); }
    } }, "reminders").start();
  }
  static synchronized void ring(Context c) throws IOException, JSONException {
    JSONObject state = new JSONObject(read(file(c), "{}"));
    JSONArray bells = state.optJSONArray("bells");
    if (bells == null) return;
    long now = System.currentTimeMillis(), last = state.optLong("last");
    // A clock that was set back must not keep reminders quiet.
    List<JSONObject> due = Bells.due(bells, last > now ? now : last, now, ZoneId.systemDefault());
    if (!due.isEmpty() || last > now) write(file(c), state.put("last", now).toString());
    for (JSONObject b : due) show(c, b);
    set(c, bells);
  }
  private static void set(Context c, JSONArray bells) {
    AlarmManager clock = c.getSystemService(AlarmManager.class);
    PendingIntent wake = PendingIntent.getBroadcast(c, 0, new Intent(c, Diary.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    long at = Bells.next(bells, System.currentTimeMillis(), ZoneId.systemDefault());
    if (at < 0) clock.cancel(wake);
    else if (Build.VERSION.SDK_INT < 31 || clock.canScheduleExactAlarms()) clock.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, wake);
    else clock.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, wake);
  }
  private static void show(Context c, JSONObject b) {
    NotificationManager bar = c.getSystemService(NotificationManager.class);
    bar.createNotificationChannel(new NotificationChannel("calendar", "Calendar reminders", NotificationManager.IMPORTANCE_HIGH));
    LocalDateTime wall = LocalDateTime.parse(b.optString("wall"));
    boolean today = wall.toLocalDate().equals(LocalDateTime.ofInstant(Instant.now(), ZoneId.systemDefault()).toLocalDate());
    String day = today ? "Today" : wall.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM)), time = b.optString("tm").isEmpty() ? "all day" : wall.format(DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT)), place = b.optString("place");
    PendingIntent tap = PendingIntent.getActivity(c, b.optString("key").hashCode(), new Intent(c, MainActivity.class).putExtra("day", b.optString("d")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    bar.notify(b.optString("key"), 2, new Notification.Builder(c, "calendar").setSmallIcon(R.drawable.ic_calendar).setContentTitle(b.optString("title")).setContentText(day + ", " + time + (place.isEmpty() ? "" : ", " + place))
        .setCategory(Notification.CATEGORY_REMINDER).setContentIntent(tap).setAutoCancel(true).setWhen(System.currentTimeMillis()).setShowWhen(true)
        .setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(new Notification.Builder(c, "calendar").setSmallIcon(R.drawable.ic_calendar).setContentTitle("Calendar reminder").build()).build());
  }
}
