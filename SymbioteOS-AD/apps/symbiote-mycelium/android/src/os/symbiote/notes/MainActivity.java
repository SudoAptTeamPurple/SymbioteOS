package os.symbiote.notes;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.storage.StorageManager;
import android.os.storage.StorageVolume;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** One window with the bundled page. Every call from the page is checked here or in Vaults. */
public class MainActivity extends Activity {
  static final String PAGE = "file:///android_asset/ui/", OPEN = "os.symbiote.notes.OPEN";
  private static final int PICTURE = 1;
  private final ExecutorService worker = Executors.newSingleThreadExecutor();
  private WebView web;
  private boolean ready;
  private final List<String> held = new ArrayList<String>(); // what to open, until the page can
  private ValueCallback<Uri[]> chosen;

  @Override protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    web = new WebView(this);
    web.setBackgroundColor(0xFF070709);
    web.getSettings().setJavaScriptEnabled(true);
    web.getSettings().setDomStorageEnabled(true);
    web.getSettings().setAllowFileAccess(false);
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return page(r.getUrl().toString()); }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> to, FileChooserParams p) {
        if (chosen != null) chosen.onReceiveValue(null);
        chosen = to;
        startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true), PICTURE);
        return true;
      }
    });
    web.addJavascriptInterface(this, "NotesPhone");
    setContentView(web);
    web.loadUrl(PAGE + "index.html");
    if (saved == null) take(getIntent());
    shortcuts();
    Phone.setJob(this);
  }

  /** Only the files packed in the app load; everything else is not found. */
  static WebResourceResponse page(String url) {
    if (url.startsWith(PAGE) && !url.contains("..")) return null; // WebView reads it from the package
    return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
  }

  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); take(i); }
  @Override protected void onResume() { super.onResume(); event("resume"); }
  @Override protected void onPause() { event("pause"); super.onPause(); }
  @Override protected void onDestroy() { worker.shutdown(); web.destroy(); super.onDestroy(); }
  @Override public void onBackPressed() { event("back"); }

  // ---------- what the page hears ----------
  /** A notification, the widget, a shortcut or text shared from another app. */
  private void take(Intent i) {
    if (i == null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
    try {
      JSONObject m = null;
      if (OPEN.equals(i.getAction()) && i.getStringExtra("open") != null) {
        // This window can be opened by any app, so only these plain words pass, and the page checks the path again.
        JSONObject from = new JSONObject(i.getStringExtra("open"));
        m = new JSONObject();
        for (String k : new String[] {"v", "path", "view", "make"}) if (from.has(k)) m.put(k, from.getString(k));
      } else if (Intent.ACTION_SEND.equals(i.getAction()) && i.getCharSequenceExtra(Intent.EXTRA_TEXT) != null) {
        String text = i.getCharSequenceExtra(Intent.EXTRA_TEXT).toString(), title = i.getStringExtra(Intent.EXTRA_SUBJECT);
        m = new JSONObject().put("text", text.substring(0, Math.min(text.length(), 1000000))).put("title", title == null ? "" : title);
      }
      if (m == null) return;
      String code = "window.notesEvent(" + m.put("kind", "open") + ")";
      if (ready) js(code); else held.add(code);
    } catch (JSONException e) { /* not one of ours */ }
  }
  private void event(String kind) { js("window.notesEvent&&notesEvent({kind:'" + kind + "'})"); }
  private void js(final String code) { runOnUiThread(new Runnable() { @Override public void run() { if (!isDestroyed()) web.evaluateJavascript(code, null); } }); }
  private void reply(int id, String key, Object value) {
    try { js("notesReply(" + id + "," + new JSONObject().put(key, value == null ? JSONObject.NULL : value) + ")"); } catch (JSONException e) { throw new IllegalStateException(e); }
  }

  @JavascriptInterface public void call(final int id, final String name, final String json) {
    worker.execute(new Runnable() {
      @Override public void run() {
        try { reply(id, "value", answer(name, new JSONArray(json))); }
        catch (Exception e) { reply(id, "error", e instanceof IOException && e.getMessage() != null ? e.getMessage() : "Something went wrong: " + e); }
      }
    });
  }

  Object answer(String name, JSONArray a) throws Exception {
    if (name.equals("info")) return info();
    if (name.equals("ready")) { runOnUiThread(new Runnable() { @Override public void run() { ready = true; for (String code : held) js(code); held.clear(); } }); return true; }
    if (name.equals("exit")) { runOnUiThread(new Runnable() { @Override public void run() { moveTaskToBack(true); } }); return true; }
    if (name.equals("askAccess")) { startActivity(new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + getPackageName()))); return true; }
    if (name.equals("askNotify")) { askNotify(); return true; }
    if (name.equals("askAlarms")) { if (Build.VERSION.SDK_INT >= 31 && !Phone.exact(this)) startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + getPackageName()))); return true; }
    if (name.equals("web")) {
      Uri url = Uri.parse(a.getString(0));
      if (!Arrays.asList("http", "https", "mailto").contains(String.valueOf(url.getScheme()).toLowerCase(java.util.Locale.ROOT))) throw new IOException("Only web and mail addresses can be opened.");
      try { startActivity(new Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE)); } catch (android.content.ActivityNotFoundException e) { throw new IOException("No app on this phone opens that address."); }
      return true;
    }
    if (name.equals("keep")) { setting("keep", a.getBoolean(0)); return true; }
    if (name.equals("briefAt")) { if (!a.getString(0).matches("([01]\\d|2[0-3]):[0-5]\\d|")) throw new IOException("That is not a time."); setting("briefAt", a.getString(0)); return true; }
    if (name.equals("reminders")) return reminders(a.getJSONArray(0));
    if (!Environment.isExternalStorageManager()) throw new IOException("Turn on “All files access” for Symbiote Mycelium first.");
    if (name.equals("folders")) return folders(a.optString(0));
    if (name.equals("makeFolder")) return makeFolder(a.getString(0), a.getString(1));
    if (name.equals("use")) return use(a.getString(0), a.getString(1));
    Vaults vaults = Phone.vaults(this);
    String v = a.getString(0);
    if (name.equals("list")) return vaults.list(v);
    if (name.equals("read")) return vaults.read(v, a.getJSONArray(1));
    if (name.equals("write")) return vaults.write(v, a.getString(1), a.getString(2), a.isNull(3) ? null : a.getString(3));
    if (name.equals("picture")) { Object[] p = vaults.picture(v, a.getString(1)); return "data:" + p[0] + ";base64," + Base64.encodeToString((byte[]) p[1], Base64.NO_WRAP); }
    if (name.equals("addPicture")) return vaults.addPicture(v, a.getString(1), Base64.decode(a.getString(2), Base64.DEFAULT));
    if (name.equals("folder")) return vaults.folder(v, a.getString(1));
    if (name.equals("move")) return vaults.move(v, a.getString(1), a.getString(2));
    if (name.equals("trash")) return vaults.trash(v, a.getString(1));
    if (name.equals("bin")) return vaults.bin(v);
    if (name.equals("restore")) return vaults.restore(v, a.getString(1));
    if (name.equals("emptyBin")) return vaults.emptyBin(v);
    throw new IOException("Unknown call.");
  }

  private void setting(String key, Object value) throws JSONException, IOException { synchronized (Phone.class) { Phone.state(this).put(key, value); Phone.save(this); } }
  /** The page knows every reminder, event and brief of the open vaults. The alarms work from this list. */
  private boolean reminders(JSONArray list) throws JSONException, IOException {
    JSONArray good = new JSONArray();
    for (int i = 0; i < list.length() && i < 5000; i++) { JSONObject r = list.getJSONObject(i); if (Arrays.asList(Phone.OPEN).contains(r.optString("v")) && r.optLong("at") > 0) good.put(r); }
    synchronized (Phone.class) {
      JSONObject later = Due.part(Phone.state(this), "later");
      JSONArray old = Phone.state(this).optJSONArray("list");
      java.util.Set<String> keys = new java.util.HashSet<String>();
      for (int i = 0; i < good.length(); i++) keys.add(Due.key(good.getJSONObject(i)));
      for (int i = 0; old != null && i < old.length(); i++) { JSONObject o = old.getJSONObject(i); if (!Due.isNote(o) && later.has(Due.key(o)) && !keys.contains(Due.key(o))) good.put(o); } // an event that was put off
      Phone.state(this).put("list", good);
    }
    Phone.turn(this);
    return true;
  }
  private void askNotify() {
    if (Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return;
    runOnUiThread(new Runnable() { @Override public void run() { requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 0); } });
  }

  private JSONObject info() throws JSONException {
    JSONObject state = Phone.state(this), roots = state.optJSONObject("roots");
    File documents = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS);
    JSONArray vaults = new JSONArray();
    String[][] all = {{"os", "Symbiote OS", ""}, {"colony", "Symbiote Colony", "Symbiote Colony"}, {"work", "Work/Personal", "Work-Personal"}};
    for (String[] v : all) vaults.put(new JSONObject().put("id", v[0]).put("name", v[1]).put("away", v[0].equals("os")).put("guess", "").put("path", roots == null || v[0].equals("os") ? "" : roots.optString(v[0])).put("suggested", v[2].isEmpty() ? "" : new File(documents, v[2]).getPath()));
    boolean notify = getSystemService(android.app.NotificationManager.class).areNotificationsEnabled();
    String version = "";
    try { version = getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (PackageManager.NameNotFoundException e) { /* always there */ }
    return new JSONObject().put("platform", "phone").put("version", version).put("home", Environment.getExternalStorageDirectory().getPath()).put("access", !Environment.isExternalStorageManager())
        .put("notify", notify).put("alarms", Phone.exact(this)).put("keep", state.optBoolean("keep", true)).put("briefAt", state.optString("briefAt", "07:30")).put("vaults", vaults);
  }

  // ---------- folders ----------
  private Map<String, String> drives() {
    Map<String, String> out = new LinkedHashMap<String, String>();
    for (StorageVolume v : getSystemService(StorageManager.class).getStorageVolumes()) if (v.getDirectory() != null) out.put(v.getDirectory().getPath(), v.isPrimary() ? "Phone storage" : v.getDescription(this));
    return out;
  }
  private String checked(String path) throws IOException {
    String real = new File(path).getCanonicalPath();
    for (String drive : drives().keySet()) if (Vaults.inside(real, new File(drive).getCanonicalPath())) return real;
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
    if (files == null) throw new IOException("That folder could not be opened.");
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
  private String use(String v, String path) throws IOException, JSONException {
    Vaults.name(v);
    String real = checked(path);
    for (String drive : drives().keySet()) if (real.equals(new File(drive).getCanonicalPath()) || Vaults.inside(real, new File(drive, "Android").getCanonicalPath())) throw new IOException("Choose a folder just for these notes.");
    if (real.contains("/.")) throw new IOException("Choose a normal folder for your notes.");
    synchronized (Phone.class) {
      JSONObject roots = Due.part(Phone.state(this), "roots");
      for (String o : Phone.OPEN) if (!o.equals(v) && !roots.optString(o).isEmpty() && new File(roots.optString(o)).getCanonicalPath().equals(real)) throw new IOException("That folder is already " + Vaults.name(o) + ". Each vault needs its own.");
      File f = new File(real);
      if (!f.isDirectory() && !f.mkdirs()) throw new IOException("That folder could not be made.");
      roots.put(v, real);
      Phone.save(this);
    }
    return real;
  }

  @Override protected void onActivityResult(int request, int result, Intent data) {
    if (request != PICTURE || chosen == null) return;
    Uri[] files = null;
    if (result == RESULT_OK && data != null) {
      if (data.getClipData() != null) { files = new Uri[data.getClipData().getItemCount()]; for (int i = 0; i < files.length; i++) files[i] = data.getClipData().getItemAt(i).getUri(); }
      else if (data.getData() != null) files = new Uri[] {data.getData()};
    }
    chosen.onReceiveValue(files);
    chosen = null;
  }

  /** Long-press the app's icon. */
  private void shortcuts() {
    List<ShortcutInfo> list = new ArrayList<ShortcutInfo>();
    for (String[] s : new String[][] {{"note", "New note"}, {"checklist", "New checklist"}, {"daily", "Daily note"}})
      list.add(new ShortcutInfo.Builder(this, s[0]).setShortLabel(s[1]).setIcon(Icon.createWithResource(this, R.mipmap.ic_launcher)).setIntent(new Intent(this, MainActivity.class).setAction(OPEN).putExtra("open", "{\"make\":\"" + s[0] + "\"}")).build());
    getSystemService(ShortcutManager.class).setDynamicShortcuts(list);
  }
}
