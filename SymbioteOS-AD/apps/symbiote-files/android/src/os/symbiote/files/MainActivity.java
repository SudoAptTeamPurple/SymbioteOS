package os.symbiote.files;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.ImageDecoder;
import android.media.ThumbnailUtils;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.provider.Settings;
import android.util.Base64;
import android.util.Size;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** One window with the bundled page. Every call from the page is checked here or in the engine. */
public class MainActivity extends Activity {
  static final String PAGE = "file:///android_asset/ui/";
  private static final String SORTER = "os.symbiote.sorter";
  /** Browsing, pictures and jobs do not wait for each other. */
  private final ExecutorService quick = Executors.newFixedThreadPool(3), pictures = Executors.newFixedThreadPool(2), jobs = Executors.newSingleThreadExecutor();
  private WebView web;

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
    web.addJavascriptInterface(this, "FilesPhone");
    setContentView(web);
    web.loadUrl(PAGE + "index.html");
    quick.execute(new Runnable() { @Override public void run() { try { if (Environment.isExternalStorageManager()) Phone.engine(MainActivity.this).cleanUp(System.currentTimeMillis()); } catch (IOException | JSONException e) { /* next time */ } } });
  }

  /** Only the files packed in the app load; everything else is not found. */
  static WebResourceResponse page(String url) {
    if ((url.startsWith(PAGE) && !url.contains("..")) || url.startsWith("data:image/jpeg;")) return null; // WebView reads it by itself
    return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
  }

  @Override protected void onResume() { super.onResume(); event("resume"); }
  @Override protected void onDestroy() { quick.shutdown(); pictures.shutdown(); jobs.shutdown(); web.destroy(); super.onDestroy(); }
  @Override public void onBackPressed() { event("back"); }
  private void event(String kind) { js("window.filesEvent&&filesEvent({kind:'" + kind + "'})"); }
  private void js(final String code) { runOnUiThread(new Runnable() { @Override public void run() { if (!isDestroyed()) web.evaluateJavascript(code, null); } }); }
  private void reply(int id, String key, Object value) {
    try { js("filesReply(" + id + "," + new JSONObject().put(key, value == null ? JSONObject.NULL : value) + ")"); } catch (JSONException e) { throw new IllegalStateException(e); }
  }

  @JavascriptInterface public void call(final int id, final String name, final String json) {
    (Engine.isJob(name) ? jobs : name.equals("picture") ? pictures : quick).execute(new Runnable() {
      @Override public void run() {
        try { reply(id, "value", answer(name, new JSONArray(json))); }
        catch (Exception e) { reply(id, "error", e instanceof IOException && e.getMessage() != null ? e.getMessage() : "Something went wrong: " + e); }
      }
    });
  }

  Object answer(String name, JSONArray a) throws IOException, JSONException {
    if (name.equals("info")) return info();
    if (name.equals("askAccess")) { startActivity(new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + getPackageName()))); return true; }
    if (name.equals("exit")) { runOnUiThread(new Runnable() { @Override public void run() { moveTaskToBack(true); } }); return true; }
    if (!Environment.isExternalStorageManager()) throw new IOException("Turn on “All files access” for Symbiote Rhizome first.");
    Engine engine = Phone.engine(this);
    if (name.equals("stop")) { engine.stop(); return true; }
    if (name.equals("places")) return Phone.places(this);
    if (name.equals("picture")) return picture(engine.viewable(a.getString(0)), a.optBoolean(1));
    if (name.equals("open")) { open(engine, engine.viewable(a.getString(0))); return true; }
    if (name.equals("share")) { share(engine, a.getJSONArray(0)); return true; }
    if (name.equals("sorter")) {
      Intent sorter = getPackageManager().getLaunchIntentForPackage(SORTER);
      if (sorter == null) throw new IOException("Symbiote Leafcutter is not installed.");
      startActivity(sorter);
      return true;
    }
    if (Engine.isJob(name)) awake(true);
    try {
      Object value = engine.answer(name, a, new Engine.Tell() { @Override public void at(JSONObject p) { try { js("filesEvent(" + p.put("kind", "progress") + ")"); } catch (JSONException e) { throw new IllegalStateException(e); } } });
      if (value == engine) throw new IOException("Unknown call.");
      if (Arrays.asList("transfer", "tidy", "bin", "undo", "rename", "make", "unpack", "pack", "change").contains(name)) {
        String record = name.equals("undo") ? a.getString(0) : ((JSONObject) value).optString("id");
        if (!record.isEmpty()) Phone.tellGallery(this, engine, record);
      }
      return value;
    } finally { if (Engine.isJob(name)) awake(false); }
  }
  /** Android may end an app in the background, so the screen stays on while files are copied. */
  private void awake(final boolean on) {
    runOnUiThread(new Runnable() { @Override public void run() { if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); } });
  }

  private JSONObject info() throws JSONException, IOException {
    return new JSONObject().put("phone", true).put("version", "2.0.1").put("access", Environment.isExternalStorageManager()).put("openVaults", new JSONArray(Arrays.asList("colony", "work")))
        .put("kinds", Phone.engine(this).kindLists()).put("sorter", getPackageManager().getLaunchIntentForPackage(SORTER) != null).put("start", "").put("binDays", 30);
  }

  // ---------- pictures ----------
  private static String picture(String path, boolean small) throws IOException {
    File file = new File(path);
    Bitmap bitmap;
    if (small) bitmap = Share.type(path).startsWith("video/") ? ThumbnailUtils.createVideoThumbnail(file, new Size(320, 320), null) : ThumbnailUtils.createImageThumbnail(file, new Size(320, 320), null);
    else bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(file), new ImageDecoder.OnHeaderDecodedListener() {
      @Override public void onHeaderDecoded(ImageDecoder d, ImageDecoder.ImageInfo i, ImageDecoder.Source s) {
        d.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
        d.setTargetSampleSize(Math.max(1, Math.max(i.getSize().getWidth(), i.getSize().getHeight()) / 2048));
      }
    });
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    bitmap.compress(Bitmap.CompressFormat.JPEG, small ? 80 : 90, out);
    bitmap.recycle();
    return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
  }

  // ---------- other apps ----------
  private void open(Engine engine, String path) throws IOException {
    if (!new File(path).isFile()) throw new IOException("That is not a file.");
    if (Engine.extension(Engine.leaf(path)).equals("apk")) throw new IOException("Install apps from Android's own Files app. Symbiote Rhizome does not ask for that permission.");
    Intent view = new Intent(Intent.ACTION_VIEW).setDataAndType(Share.link(path), Share.type(path)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | (engine.isPeek(path) ? 0 : Intent.FLAG_GRANT_WRITE_URI_PERMISSION)); // changes to a file from an archive would be lost
    try { startActivity(view); } catch (ActivityNotFoundException e) { throw new IOException("No app on this phone opens this kind of file."); }
  }
  private void share(Engine engine, JSONArray paths) throws IOException {
    ArrayList<Uri> links = new ArrayList<Uri>();
    String type = "";
    List<String> all = Engine.strings(paths);
    for (String p : all) {
      if (!new File(engine.allowed(p)).isFile()) throw new IOException("Only files can be shared, not folders.");
      links.add(Share.link(p));
      type = type.isEmpty() || type.equals(Share.type(p)) ? Share.type(p) : "*/*";
    }
    if (links.isEmpty()) throw new IOException("Choose something first.");
    Intent send = new Intent(links.size() == 1 ? Intent.ACTION_SEND : Intent.ACTION_SEND_MULTIPLE).setType(type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
    if (links.size() == 1) send.putExtra(Intent.EXTRA_STREAM, links.get(0)); else send.putParcelableArrayListExtra(Intent.EXTRA_STREAM, links);
    ClipData clip = ClipData.newRawUri("", links.get(0));
    for (int i = 1; i < links.size(); i++) clip.addItem(new ClipData.Item(links.get(i)));
    send.setClipData(clip);
    startActivity(Intent.createChooser(send, null));
  }
}
