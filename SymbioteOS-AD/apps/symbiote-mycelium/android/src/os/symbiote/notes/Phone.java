package os.symbiote.notes;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** What the window, the alarms, the job and the widget share: settings, the plan and the notifications. */
final class Phone {
  static final String[] OPEN = {"colony", "work"}; // Symbiote OS stays on the computer
  static final long HOUR = 3600000L;
  private static JSONObject state;
  private Phone() {}

  // ---------- the app's own state (not notes) ----------
  private static AtomicFile file(Context c) { return new AtomicFile(new File(c.getApplicationContext().getFilesDir(), "state.json")); }
  static synchronized JSONObject state(Context c) {
    if (state == null) {
      try { state = new JSONObject(new String(file(c).readFully(), "UTF-8")); } catch (Exception first) { state = new JSONObject(); }
    }
    return state;
  }
  static synchronized void save(Context c) throws IOException {
    AtomicFile f = file(c);
    FileOutputStream out = f.startWrite();
    try { out.write(state(c).toString().getBytes("UTF-8")); f.finishWrite(out); } catch (IOException e) { f.failWrite(out); throw e; }
  }
  static synchronized Vaults vaults(Context c) {
    Map<String, String> roots = new HashMap<String, String>();
    JSONObject saved = state(c).optJSONObject("roots");
    if (saved != null) for (String v : OPEN) if (!saved.optString(v).isEmpty()) roots.put(v, saved.optString(v));
    return new Vaults(roots);
  }

  // ---------- the plan ----------
  /** Show what is due, set the next alarm, refresh the widget. */
  static synchronized void turn(Context c) throws IOException, JSONException {
    JSONObject s = state(c);
    Due due = Due.turn(s, System.currentTimeMillis());
    save(c);
    for (String key : due.gone) c.getSystemService(NotificationManager.class).cancel(key, 1);
    int n = 0;
    for (JSONObject item : due.show) if (n++ < 20) notify(c, item, false);
    AlarmManager alarms = c.getSystemService(AlarmManager.class);
    PendingIntent ring = PendingIntent.getBroadcast(c, 0, new Intent(c, Bell.class).setAction(Bell.RING), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    if (due.next == Long.MAX_VALUE) alarms.cancel(ring);
    else if (exact(c)) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, due.next, ring);
    else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, due.next, ring);
    AppWidgetManager widgets = AppWidgetManager.getInstance(c);
    if (widgets != null) for (int id : widgets.getAppWidgetIds(new ComponentName(c, Widget.class))) widgets.updateAppWidget(id, Widget.draw(c));
  }
  static boolean exact(Context c) { return Build.VERSION.SDK_INT < 31 || c.getSystemService(AlarmManager.class).canScheduleExactAlarms(); }

  /** Read the reminders from the files again: a sync app may have changed them while this app was closed. */
  static void rescan(Context c) throws IOException, JSONException {
    if (!Environment.isExternalStorageManager()) return;
    Vaults vaults = vaults(c);
    for (String v : OPEN) {
      JSONArray fresh;
      try { fresh = vaults.reminders(v); } catch (IOException noFolder) { continue; }
      synchronized (Phone.class) { Due.replace(state(c), v, fresh); }
    }
  }
  /** Look at the folders a few times a day. */
  static void setJob(Context c) {
    JobScheduler jobs = c.getSystemService(JobScheduler.class);
    if (jobs.getPendingJob(1) == null) jobs.schedule(new JobInfo.Builder(1, new ComponentName(c, ScanJob.class)).setPeriodic(3 * HOUR).setPersisted(true).build());
  }

  // ---------- notifications ----------
  static PendingIntent open(Context c, String what, JSONObject target) {
    Intent i = new Intent(c, MainActivity.class).setAction(MainActivity.OPEN).setData(Uri.fromParts("notes", what, null)).putExtra("open", target.toString()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
  }
  private static PendingIntent bell(Context c, String action, String key, JSONObject item) {
    Intent i = new Intent(c, Bell.class).setAction(action).setData(Uri.fromParts("notes", key, null)).putExtra("item", item.toString());
    return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
  }
  static void notify(Context c, JSONObject item, boolean quiet) throws JSONException {
    NotificationManager m = c.getSystemService(NotificationManager.class);
    m.createNotificationChannel(new NotificationChannel("due", "Reminders", NotificationManager.IMPORTANCE_HIGH));
    m.createNotificationChannel(new NotificationChannel("kept", "Reminders that wait", NotificationManager.IMPORTANCE_LOW));
    m.createNotificationChannel(new NotificationChannel("brief", "Daily brief", NotificationManager.IMPORTANCE_DEFAULT));
    boolean note = Due.isNote(item), brief = item.optString("kind").equals("brief"), work = item.optString("v").equals("work");
    String key = Due.key(item), body = note ? (work ? "Work/Personal" : "Symbiote Colony") : item.optString("body");
    JSONObject target = brief ? new JSONObject().put("view", "today") : note ? new JSONObject().put("v", item.getString("v")).put("path", item.getString("path")) : new JSONObject().put("v", item.getString("v")).put("view", "calendar");
    Notification.Builder b = new Notification.Builder(c, brief ? "brief" : quiet ? "kept" : "due").setSmallIcon(R.drawable.ic_note).setColor(brief ? 0xFFA9A3B5 : work ? 0xFFF08A24 : 0xFFE24A4A)
        .setContentTitle(item.optString("title")).setContentText(body).setStyle(new Notification.BigTextStyle().bigText(body)).setCategory(Notification.CATEGORY_REMINDER)
        .setContentIntent(open(c, key, target)).setAutoCancel(!note).setShowWhen(true).setWhen(item.optLong("at"));
    if (note) b.addAction(action("Done", bell(c, Bell.DONE, key, item))).setDeleteIntent(bell(c, Bell.SWIPED, key, item));
    if (!brief) b.addAction(action("In 1 hour", bell(c, Bell.LATER, key, item)));
    // The Work/Personal vault keeps its words off a locked screen.
    b.setVisibility(work ? Notification.VISIBILITY_PRIVATE : Notification.VISIBILITY_PUBLIC);
    if (work) b.setPublicVersion(new Notification.Builder(c, "due").setSmallIcon(R.drawable.ic_note).setContentTitle("Symbiote Mycelium").setContentText("A reminder in Work/Personal").build());
    m.notify(key, 1, b.build());
  }
  private static Notification.Action action(String label, PendingIntent what) { return new Notification.Action.Builder(null, label, what).build(); }
}
