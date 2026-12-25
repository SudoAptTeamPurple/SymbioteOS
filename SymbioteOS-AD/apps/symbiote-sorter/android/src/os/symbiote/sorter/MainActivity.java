package os.symbiote.sorter;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.storage.StorageManager;
import android.os.storage.StorageVolume;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** One window with the bundled page. Every call from the page is checked here or in the engine. */
public class MainActivity extends Activity {
  static final String PAGE = "file:///android_asset/ui/";
  private static final int EXPORT = 1, IMPORT = 2;
  private static final Object LATER = new Object();
  private final ExecutorService worker = Executors.newSingleThreadExecutor();
  private WebView web;
  private volatile boolean stop;
  private Engine.Plan planned;
  private String planId = "";
  private int waiting; // the call that waits for Android's file window

  @Override protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    web = new WebView(this);
    web.setBackgroundColor(0xFF070709);
    web.getSettings().setJavaScriptEnabled(true);
    web.getSettings().setAllowFileAccess(false);
    web.getSettings().setAllowContentAccess(false);
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return page(r.getUrl().toString()); }
    });
    web.addJavascriptInterface(this, "SorterPhone");
    setContentView(web);
    web.loadUrl(PAGE + "index.html");
  }

  /** Only the files packed in the app load; everything else is not found. */
  static WebResourceResponse page(String url) {
    if (url.startsWith(PAGE) && !url.contains("..")) return null; // WebView reads it from the package
    return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
  }

  @Override protected void onResume() { super.onResume(); event("resume"); }
  @Override protected void onDestroy() { stop = true; worker.shutdown(); web.destroy(); super.onDestroy(); }
  @Override public void onBackPressed() { event("back"); }
  private void event(String kind) { js("window.sorterEvent&&sorterEvent({kind:'" + kind + "'})"); }
  private void js(final String code) { runOnUiThread(new Runnable() { @Override public void run() { if (!isDestroyed()) web.evaluateJavascript(code, null); } }); }
  private void reply(int id, String key, Object value) {
    try { js("sorterReply(" + id + "," + new JSONObject().put(key, value == null ? JSONObject.NULL : value) + ")"); } catch (JSONException e) { throw new IllegalStateException(e); }
  }

  @JavascriptInterface public void call(final int id, final String name, final String json) {
    if (name.equals("stop")) { stop = true; reply(id, "value", true); return; } // must not wait behind the run
    worker.execute(new Runnable() {
      @Override public void run() {
        try { Object value = answer(id, name, new JSONArray(json)); if (value != LATER) reply(id, "value", value); }
        catch (Exception e) { reply(id, "error", e instanceof IOException && e.getMessage() != null ? e.getMessage() : "Something went wrong: " + e); }
      }
    });
  }

  Object answer(int id, String name, JSONArray a) throws Exception {
    Store store = Phone.store(this);
    if (name.equals("info")) return info();
    if (name.equals("state")) return store.stateForPage();
    if (name.equals("runs")) return store.history();
    if (name.equals("files")) return store.run(a.getString(0)).getJSONArray("files");
    if (name.equals("vault")) { store.setVault(a.getString(0), a.getString(1)); return true; }
    if (name.equals("remove")) { store.deleteRule(a.getString(0)); Phone.setJob(this); return true; }
    if (name.equals("save")) {
      store.saveRule(a.getJSONObject(0));
      Phone.setJob(this);
      if (store.anySchedule() && Build.VERSION.SDK_INT >= 33) runOnUiThread(new Runnable() { @Override public void run() { requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 0); } });
      return true;
    }
    if (name.equals("askAccess")) { startActivity(new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + getPackageName()))); return true; }
    if (name.equals("exit")) { runOnUiThread(new Runnable() { @Override public void run() { moveTaskToBack(true); } }); return true; }
    if (name.equals("export") || name.equals("import")) {
      waiting = id;
      boolean out = name.equals("export");
      Intent files = new Intent(out ? Intent.ACTION_CREATE_DOCUMENT : Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(out ? "application/json" : "*/*");
      if (out) files.putExtra(Intent.EXTRA_TITLE, "symbiote-sorter-rules.json");
      startActivityForResult(files, out ? EXPORT : IMPORT);
      return LATER;
    }
    if (!Environment.isExternalStorageManager()) throw new IOException("Turn on “All files access” for Symbiote Leafcutter first.");
    if (name.equals("folders")) return folders(a.optString(0));
    if (name.equals("makeFolder")) return makeFolder(a.getString(0), a.getString(1));
    if (name.equals("preview")) return preview(store.plan(a.getJSONObject(0), System.currentTimeMillis(), false));
    if (name.equals("run")) return run(store, a.getString(0), a.optBoolean(1));
    if (name.equals("undo")) {
      final Phone.Moved moved = new Phone.Moved();
      try { return store.undo(a.getString(0), a.optJSONArray(1), new Store.Watcher() { @Override public boolean step(int n, JSONObject line) { moved.add(line); return true; } }); }
      finally { moved.tellGallery(this); }
    }
    throw new IOException("Unknown call.");
  }

  private static String known(String kind) { File f = Environment.getExternalStoragePublicDirectory(kind); return f.isDirectory() ? f.getPath() : ""; }

  private JSONObject info() throws JSONException {
    String camera = known(Environment.DIRECTORY_DCIM);
    if (new File(camera, "Camera").isDirectory()) camera += "/Camera";
    return new JSONObject().put("home", Environment.getExternalStorageDirectory().getPath()).put("homeName", "Phone storage").put("picker", "list")
        .put("openVaults", new JSONArray(Arrays.asList("colony", "work"))).put("access", !Environment.isExternalStorageManager())
        .put("starters", new JSONObject().put("downloads", known(Environment.DIRECTORY_DOWNLOADS)).put("pictures", known(Environment.DIRECTORY_PICTURES)).put("camera", camera))
        .put("autoNote", "Android picks the exact moment, usually within half an hour of the time you set. Battery saver can delay it.");
  }

  // ---------- folders ----------
  private Map<String, String> drives() {
    Map<String, String> out = new LinkedHashMap<String, String>();
    for (StorageVolume v : getSystemService(StorageManager.class).getStorageVolumes()) if (v.getDirectory() != null) out.put(v.getDirectory().getPath(), v.isPrimary() ? "Phone storage" : v.getDescription(this));
    return out;
  }
  private String checked(String path) throws IOException {
    String real = Engine.real(path);
    for (String drive : drives().keySet()) if (Engine.inside(real, Engine.real(drive))) return real;
    throw new IOException("That folder is not in the phone's storage.");
  }
  private JSONObject folders(String asked) throws IOException, JSONException {
    JSONArray list = new JSONArray();
    Map<String, String> drives = drives();
    if (asked.isEmpty()) {
      for (Map.Entry<String, String> d : drives.entrySet()) list.put(new JSONObject().put("name", d.getValue()).put("path", d.getKey()));
      return new JSONObject().put("path", "").put("up", JSONObject.NULL).put("folders", list);
    }
    String path = checked(asked);
    File[] files = new File(path).listFiles();
    if (files == null) throw new IOException("Could not open that folder.");
    Arrays.sort(files);
    boolean top = drives.containsKey(path);
    for (File f : files) if (f.isDirectory() && !f.getName().startsWith(".") && !(top && f.getName().equals("Android"))) list.put(new JSONObject().put("name", f.getName()).put("path", f.getPath()));
    return new JSONObject().put("path", path).put("up", top ? "" : new File(path).getParent()).put("folders", list);
  }
  private String makeFolder(String parent, String name) throws IOException {
    if (name.isEmpty() || name.startsWith(".") || name.contains("/")) throw new IOException("Use a name without / and not starting with a dot.");
    File f = new File(checked(parent), name);
    if (!f.isDirectory() && !f.mkdir()) throw new IOException("That folder could not be made.");
    return f.getPath();
  }

  // ---------- preview and run ----------
  private JSONObject preview(Engine.Plan plan) throws JSONException {
    planned = plan;
    planId = Engine.newId();
    JSONArray files = new JSONArray();
    int go = 0;
    long bytes = 0;
    for (Engine.Item f : plan.files) {
      if (f.go) { go++; bytes += f.size; }
      if (files.length() < 500) files.put(new JSONObject().put("from", f.from).put("to", f.to).put("size", f.size).put("go", f.go).put("note", f.note));
    }
    return new JSONObject().put("id", planId).put("total", plan.files.size()).put("go", go).put("bytes", bytes).put("files", files).put("notes", new JSONArray(plan.notes)).put("crossings", plan.crossings);
  }

  private JSONObject run(Store store, String id, boolean allowCrossing) throws IOException, JSONException {
    if (planned == null || !planId.equals(id)) throw new IOException("Preview the rule again first.");
    Engine.Plan plan = planned;
    planned = null; // a run does exactly what was shown, once
    stop = false;
    final Phone.Moved moved = new Phone.Moved();
    try {
      return store.execute(plan, allowCrossing, new Store.Watcher() {
        long shown;
        @Override public boolean step(int n, JSONObject line) {
          moved.add(line);
          if (System.currentTimeMillis() - shown > 100) { shown = System.currentTimeMillis(); js("sorterEvent({kind:'progress',done:" + n + ",file:" + JSONObject.quote(line.optString("from")) + "})"); }
          return !stop;
        }
      });
    } finally { moved.tellGallery(this); }
  }

  // ---------- rules files ----------
  @Override protected void onActivityResult(final int request, int result, final Intent data) {
    final int id = waiting;
    final Uri file = result == RESULT_OK && data != null ? data.getData() : null;
    if (file == null) { reply(id, "value", request == EXPORT ? Boolean.FALSE : null); return; }
    worker.execute(new Runnable() {
      @Override public void run() {
        try {
          Store store = Phone.store(MainActivity.this);
          if (request == IMPORT) { reply(id, "value", store.importRules(new String(Phone.readAll(getContentResolver().openInputStream(file), 5000000), "UTF-8"))); return; }
          OutputStream out = getContentResolver().openOutputStream(file, "wt");
          try { out.write(store.exportRules().getBytes("UTF-8")); } finally { out.close(); }
          reply(id, "value", true);
        } catch (Exception e) { reply(id, "error", e.getMessage() == null ? e.toString() : e.getMessage()); }
      }
    });
  }
}
