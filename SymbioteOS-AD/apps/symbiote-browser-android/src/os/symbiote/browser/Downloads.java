package os.symbiote.browser;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.Uri;
import android.os.Environment;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.MediaStore;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/** Saves files into Download/<vault>, and keeps going with a notification when the app is not in front. */
public class Downloads extends Service {
  static final class Job {
    final Vault vault; final InputStream body; final String name, type; final long size;
    volatile boolean stop;
    Job(Vault vault, InputStream body, String name, String type, long size) { this.vault = vault; this.body = body; this.name = name; this.type = type; this.size = size; }
  }
  private static final String CHANNEL = "downloads", STOP = "stop", ID = "id";
  private static final int BUSY = 1;
  private static final AtomicInteger next = new AtomicInteger(10);
  private static final Map<Integer, Job> jobs = new ConcurrentHashMap<>();
  private final ExecutorService pool = Executors.newFixedThreadPool(3);
  private final Handler main = new Handler(Looper.getMainLooper());

  static void start(Context c, Job job) {
    int id = next.incrementAndGet();
    jobs.put(id, job);
    c.startForegroundService(new Intent(c, Downloads.class).putExtra(ID, id));
  }
  @Override public IBinder onBind(Intent i) { return null; }
  @Override public void onDestroy() { for (Job j : jobs.values()) j.stop = true; pool.shutdown(); }

  @Override public int onStartCommand(Intent intent, int flags, int startId) {
    int id = intent == null ? 0 : intent.getIntExtra(ID, 0);
    Job job = jobs.get(id);
    if (intent != null && STOP.equals(intent.getAction())) { if (job != null) job.stop = true; return START_NOT_STICKY; }
    notes(this).createNotificationChannel(new NotificationChannel(CHANNEL, "Downloads", NotificationManager.IMPORTANCE_LOW));
    startForeground(BUSY, note("Downloading", "Files are being saved", true).build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
    if (job == null) { rest(); return START_NOT_STICKY; }
    pool.execute(() -> {
      // A private download leaves no name behind in the notification.
      String shown = job.vault.keeps() ? job.name : "Private download";
      try {
        Uri saved = save(id, job, shown);
        notes(this).notify(id, note(shown, "Saved in " + folder(job.vault), false).setContentIntent(PendingIntent.getActivity(this, id, view(saved, getContentResolver().getType(saved)), PendingIntent.FLAG_IMMUTABLE)).build());
      } catch (IOException | RuntimeException e) {
        if (job.stop) notes(this).cancel(id);
        else notes(this).notify(id, note(shown, "Not saved: " + (e instanceof IOException && e.getMessage() != null ? e.getMessage() : "something went wrong"), false).build());
      }
      jobs.remove(id);
      main.post(this::rest);
    });
    return START_NOT_STICKY;
  }
  private void rest() { if (jobs.isEmpty()) { stopForeground(STOP_FOREGROUND_REMOVE); stopSelf(); } }

  private Uri save(int id, Job job, String shown) throws IOException {
    try (InputStream in = job.body) {
      long total = job.size, done = 0, told = 0;
      Uri file = create(this, job.vault, job.name, job.type);
      boolean ok = false;
      try (OutputStream out = getContentResolver().openOutputStream(file)) {
        byte[] buffer = new byte[1 << 16];
        for (int n; (n = in.read(buffer)) >= 0;) {
          if (job.stop) throw new IOException("stopped");
          out.write(buffer, 0, n);
          done += n;
          long now = System.currentTimeMillis();
          if (now - told > 700) {
            told = now;
            PendingIntent stop = PendingIntent.getService(this, id, new Intent(this, Downloads.class).setAction(STOP).putExtra(ID, id), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            notes(this).notify(id, note(shown, size(done) + (total > 0 ? " of " + size(total) : ""), true).setProgress(1000, total > 0 ? (int) (done * 1000 / total) : 0, total <= 0)
                .addAction(new Notification.Action.Builder(null, "Stop", stop).build()).build());
          }
        }
        // The size a site states can be the packed size, so only a file that is too short counts as cut off.
        if (total >= 0 && done < total) throw new IOException("the connection ended early");
        ok = true;
      } finally { if (!ok) getContentResolver().delete(file, null, null); }
      finish(this, file);
      return file;
    }
  }

  // ---------- files ----------
  static String folder(Vault v) { return Environment.DIRECTORY_DOWNLOADS + (v.folder.isEmpty() ? "" : "/" + v.folder); }
  static Uri create(Context c, Vault v, String name, String type) throws IOException {
    ContentValues values = new ContentValues();
    values.put(MediaStore.Downloads.DISPLAY_NAME, name);
    if (type != null && type.matches("[\\w.+-]+/[\\w.+-]+")) values.put(MediaStore.Downloads.MIME_TYPE, type);
    values.put(MediaStore.Downloads.RELATIVE_PATH, folder(v));
    values.put(MediaStore.Downloads.IS_PENDING, 1);
    Uri made = c.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
    if (made == null) throw new IOException("Android did not make the file");
    return made;
  }
  static void finish(Context c, Uri file) {
    ContentValues values = new ContentValues();
    values.put(MediaStore.Downloads.IS_PENDING, 0);
    c.getContentResolver().update(file, values, null, null);
  }
  /** Bytes the page already had, such as a file a site put together in the browser. */
  static void write(Context c, Vault v, String name, String type, byte[] bytes) throws IOException {
    Uri file = create(c, v, name, type);
    try (OutputStream out = c.getContentResolver().openOutputStream(file)) { out.write(bytes); }
    catch (IOException e) { c.getContentResolver().delete(file, null, null); throw e; }
    finish(c, file);
  }
  static Intent view(Uri file, String type) { return new Intent(Intent.ACTION_VIEW).setDataAndType(file, type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK); }
  static String size(long n) { return n < 1000 ? n + " B" : n < 1000000 ? n / 1000 + " kB" : n < 1000000000 ? String.format(java.util.Locale.ROOT, "%.1f MB", n / 1e6) : String.format(java.util.Locale.ROOT, "%.2f GB", n / 1e9); }

  private static NotificationManager notes(Context c) { return c.getSystemService(NotificationManager.class); }
  private Notification.Builder note(String title, String text, boolean busy) {
    return new Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.i_download).setColor(0xFFF3EFF8).setContentTitle(title).setContentText(text).setOngoing(busy).setOnlyAlertOnce(true).setAutoCancel(!busy);
  }
}
