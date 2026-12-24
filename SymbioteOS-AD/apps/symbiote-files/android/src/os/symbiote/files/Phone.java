package os.symbiote.files;

import android.content.Context;
import android.media.MediaScannerConnection;
import android.os.Environment;
import android.os.StatFs;
import android.os.storage.StorageManager;
import android.os.storage.StorageVolume;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** What the window and the sharing part both need from the phone. */
final class Phone {
  private static Engine engine;
  private Phone() {}

  private static String asset(Context c, String name) throws IOException {
    try (InputStream in = c.getAssets().open("ui/" + name)) {
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      byte[] buffer = new byte[8192];
      for (int n; (n = in.read(buffer)) > 0;) out.write(buffer, 0, n);
      return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }
  }
  static synchronized Engine engine(Context context) throws IOException, JSONException {
    if (engine == null) {
      final Context app = context.getApplicationContext();
      engine = new Engine(app.getFilesDir(), new JSONObject(asset(app, "kinds.json")), new JSONObject(asset(app, "folders.json")), new Engine.Place() {
        @Override public List<String> roots() { return new ArrayList<String>(drives(app).keySet()); }
      });
    }
    return engine;
  }

  /** Phone storage first, then cards and sticks. */
  static Map<String, String> drives(Context c) {
    Map<String, String> out = new LinkedHashMap<String, String>();
    out.put(Environment.getExternalStorageDirectory().getPath(), "Phone storage");
    for (StorageVolume v : c.getSystemService(StorageManager.class).getStorageVolumes()) if (v.getDirectory() != null && !v.isPrimary()) out.put(v.getDirectory().getPath(), v.getDescription(c));
    return out;
  }

  static JSONObject places(Context c) throws JSONException {
    JSONArray folders = new JSONArray(), drives = new JSONArray();
    folders.put(new JSONObject().put("key", "home").put("name", "Phone storage").put("path", Environment.getExternalStorageDirectory().getPath()));
    String[][] known = {{"downloads", "Downloads", Environment.DIRECTORY_DOWNLOADS}, {"camera", "Camera", Environment.DIRECTORY_DCIM}, {"pictures", "Pictures", Environment.DIRECTORY_PICTURES}, {"documents", "Documents", Environment.DIRECTORY_DOCUMENTS}, {"music", "Music", Environment.DIRECTORY_MUSIC}, {"videos", "Videos", Environment.DIRECTORY_MOVIES}};
    for (String[] k : known) {
      File f = Environment.getExternalStoragePublicDirectory(k[2]);
      if (k[0].equals("camera") && new File(f, "Camera").isDirectory()) f = new File(f, "Camera");
      if (f.isDirectory()) folders.put(new JSONObject().put("key", k[0]).put("name", k[1]).put("path", f.getPath()));
    }
    for (Map.Entry<String, String> d : drives(c).entrySet()) {
      JSONObject one = new JSONObject().put("name", d.getValue()).put("path", d.getKey());
      try { StatFs s = new StatFs(d.getKey()); one.put("free", s.getAvailableBytes()).put("all", s.getTotalBytes()); } catch (IllegalArgumentException e) { /* taken out just now */ }
      drives.put(one);
    }
    return new JSONObject().put("folders", folders).put("drives", drives);
  }

  /** Tells the gallery and the music player what moved. */
  static void tellGallery(Context c, Engine e, String record) throws IOException, JSONException {
    List<String> paths = new ArrayList<String>();
    JSONArray lines = e.record(record);
    for (int i = 0; i < lines.length(); i++) for (String key : new String[] {"from", "to"}) { String p = lines.getJSONObject(i).optString(key); if (!p.isEmpty() && !p.contains("/.symbiote-files/")) paths.add(p); }
    if (!paths.isEmpty()) MediaScannerConnection.scanFile(c.getApplicationContext(), paths.toArray(new String[0]), null, null);
  }
}
