package os.symbiote.mail;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import java.io.IOException;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Looks for new mail about every 15 minutes, for accounts where that is on. */
public class Check extends JobService {
  private static final int JOB = 1;
  private static final long EVERY = 15 * 60 * 1000L;

  /** Turns the check on or off to match the accounts. */
  static void plan(Context c) throws IOException, JSONException {
    boolean on = false;
    JSONArray all = Keep.shown(c);
    for (int i = 0; i < all.length(); i++) on |= all.getJSONObject(i).optBoolean("notify");
    JobScheduler jobs = c.getSystemService(JobScheduler.class);
    if (!on) jobs.cancel(JOB);
    else if (jobs.getPendingJob(JOB) == null) jobs.schedule(new JobInfo.Builder(JOB, new ComponentName(c, Check.class)).setPeriodic(EVERY).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).build());
  }

  private volatile boolean stopped;
  @Override public boolean onStartJob(final JobParameters job) {
    stopped = false;
    new Thread(new Runnable() { @Override public void run() {
      try {
        JSONArray all = Keep.shown(Check.this);
        for (int i = 0; i < all.length() && !stopped; i++) if (all.getJSONObject(i).optBoolean("notify")) try { look(Check.this, all.getJSONObject(i)); } catch (IOException e) { /* offline, or the computer sleeps: next time */ }
      } catch (IOException | JSONException e) { /* next time */ }
      jobFinished(job, false);
    } }, "new mail").start();
    return true;
  }
  @Override public boolean onStopJob(JobParameters job) { stopped = true; return false; }

  static void look(Context c, JSONObject conf) throws IOException, JSONException {
    String id = conf.getString("id");
    JSONObject a = Keep.account(c, id);
    if (a == null) return;
    // Its own engine, so a check never holds up the open window.
    Engine engine = new Engine();
    JSONObject got;
    try { got = engine.fresh(conf, a.getString("password"), a.optLong("validity"), a.optLong("last")); } finally { engine.close(); }
    synchronized (Keep.class) {
      a.put("validity", got.getLong("validity")).put("last", got.getLong("last"));
      Keep.save(c);
    }
    JSONArray items = got.getJSONArray("items");
    if (items.length() == 0) return;
    NotificationManager bar = c.getSystemService(NotificationManager.class);
    bar.createNotificationChannel(new NotificationChannel("mail", "New mail", NotificationManager.IMPORTANCE_DEFAULT));
    String title = items.length() == 1 ? sender(items.getJSONObject(0)) : items.length() + " new messages";
    Notification.InboxStyle lines = new Notification.InboxStyle();
    for (int i = items.length() - 1; i >= Math.max(0, items.length() - 5); i--) lines.addLine(sender(items.getJSONObject(i)) + ": " + items.getJSONObject(i).getString("subject"));
    PendingIntent tap = PendingIntent.getActivity(c, id.hashCode(), new Intent(c, MainActivity.class).putExtra("account", id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    Notification.Builder n = new Notification.Builder(c, "mail").setSmallIcon(R.drawable.ic_mail).setContentTitle(title).setContentText(items.getJSONObject(items.length() - 1).getString("subject")).setSubText(conf.getString("user"))
        .setStyle(lines).setContentIntent(tap).setAutoCancel(true).setColor(conf.getString("vault").equals("colony") ? 0xFFE24A4A : 0xFFF08A24)
        // A locked screen shows only that there is mail.
        .setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(new Notification.Builder(c, "mail").setSmallIcon(R.drawable.ic_mail).setContentTitle("New mail").build());
    bar.notify(id, 1, n.build());
  }
  private static String sender(JSONObject m) throws JSONException {
    JSONArray from = m.getJSONArray("from");
    if (from.length() == 0) return "Unknown sender";
    String name = from.getJSONObject(0).getString("name");
    return name.isEmpty() ? from.getJSONObject(0).getString("addr") : name;
  }
}
