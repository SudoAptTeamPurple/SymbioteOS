package os.symbiote.sorter;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobParameters;
import android.app.job.JobService;
import android.content.Intent;
import android.os.Environment;
import java.util.List;
import org.json.JSONObject;

/** Runs the rules that are due, about every half hour while a rule has a schedule. */
public class SortJob extends JobService {
  private volatile boolean stop;

  @Override public boolean onStartJob(final JobParameters job) {
    if (!Environment.isExternalStorageManager()) return false;
    stop = false;
    new Thread(new Runnable() {
      @Override public void run() {
        final Phone.Moved moved = new Phone.Moved();
        try {
          List<String> done = Phone.store(SortJob.this).runDue(System.currentTimeMillis(), new Store.Watcher() {
            @Override public boolean step(int n, JSONObject line) { moved.add(line); return !stop; }
          });
          if (!done.isEmpty()) tell(String.join("\n", done));
        } catch (Exception e) { tell(e.getMessage() == null ? e.toString() : e.getMessage()); }
        moved.tellGallery(SortJob.this);
        jobFinished(job, false);
      }
    }).start();
    return true;
  }

  @Override public boolean onStopJob(JobParameters job) { stop = true; return false; }

  private void tell(String text) {
    NotificationManager manager = getSystemService(NotificationManager.class);
    manager.createNotificationChannel(new NotificationChannel("runs", "Scheduled sorting", NotificationManager.IMPORTANCE_LOW));
    PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
    manager.notify(1, new Notification.Builder(this, "runs").setSmallIcon(R.drawable.ic_note).setColor(0xFFF08A24).setContentTitle("Symbiote Leafcutter").setContentText(text)
        .setStyle(new Notification.BigTextStyle().bigText(text)).setContentIntent(open).setAutoCancel(true).build());
  }
}
