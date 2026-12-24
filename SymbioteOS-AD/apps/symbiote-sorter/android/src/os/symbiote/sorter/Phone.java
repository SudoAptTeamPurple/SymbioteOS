package os.symbiote.sorter;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.media.MediaScannerConnection;
import android.os.Environment;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;
import org.json.JSONObject;

/** What the window and the background job share. */
final class Phone {
  private static final int JOB = 1;
  private static Store store;
  private Phone() {}

  static byte[] readAll(InputStream in, int max) throws IOException {
    try {
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      byte[] buffer = new byte[16384];
      for (int n; (n = in.read(buffer)) > 0;) { out.write(buffer, 0, n); if (out.size() > max) throw new IOException("That file is too large to be a rules file."); }
      return out.toByteArray();
    } finally { in.close(); }
  }

  static synchronized Store store(Context context) throws IOException, JSONException {
    if (store == null) {
      Context app = context.getApplicationContext();
      Engine engine = new Engine(new JSONObject(new String(readAll(app.getAssets().open("ui/kinds.json"), 1 << 20), "UTF-8")), true);
      store = new Store(app.getFilesDir(), new File(Environment.getExternalStorageDirectory(), ".symbiote-sorter/bin"), engine);
    }
    return store;
  }

  /** The job exists only while a rule has a schedule. */
  static void setJob(Context context) throws IOException, JSONException {
    JobScheduler jobs = context.getSystemService(JobScheduler.class);
    if (!store(context).anySchedule()) { jobs.cancel(JOB); return; }
    if (jobs.getPendingJob(JOB) != null) return;
    jobs.schedule(new JobInfo.Builder(JOB, new ComponentName(context, SortJob.class)).setPeriodic(30 * 60 * 1000L).setPersisted(true).build());
  }

  /** Remembers which files moved, so the gallery can be told. */
  static final class Moved {
    private final List<String> paths = new ArrayList<String>();
    void add(JSONObject line) {
      for (String key : new String[] {"from", "to"}) { String p = line.optString(key); if (!p.isEmpty() && !p.contains("/.symbiote-sorter/")) paths.add(p); }
    }
    void tellGallery(Context context) { if (!paths.isEmpty()) MediaScannerConnection.scanFile(context.getApplicationContext(), paths.toArray(new String[0]), null, null); }
  }
}
