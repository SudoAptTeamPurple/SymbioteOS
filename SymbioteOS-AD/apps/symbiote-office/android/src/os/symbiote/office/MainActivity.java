package os.symbiote.office;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** One window with the bundled page. The page lives at an address that only this class answers. */
public class MainActivity extends Activity {
  static final String PAGE = "https://symbiote-office.invalid/";
  private static final int FOLDER = 1, OPEN = 2, SAVE = 3, PICTURE = 4;
  private static final Object LATER = new Object();
  private final ExecutorService worker = Executors.newSingleThreadExecutor();
  private final Map<String, byte[]> outgoing = new ConcurrentHashMap<String, byte[]>();
  private WebView web;
  private Files files;
  private int waiting; // the call that waits for one of Android's windows
  private String waitingVault = "";
  private ValueCallback<Uri[]> picture;
  private String first; // the file this app was started with

  @Override protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    files = new Files(this);
    if (saved == null) first = handed(getIntent());
    web = new WebView(this);
    web.setBackgroundColor(0xFF070709);
    web.getSettings().setJavaScriptEnabled(true);
    web.getSettings().setDomStorageEnabled(true); // the page keeps its small settings there
    web.getSettings().setAllowFileAccess(false);
    web.getSettings().setAllowContentAccess(false);
    web.getSettings().setTextZoom(100);
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return page(r.getUrl()); }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams params) {
        if (picture != null) picture.onReceiveValue(null);
        picture = done;
        try { startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*"), PICTURE); return true; }
        catch (ActivityNotFoundException e) { picture = null; return false; }
      }
    });
    web.addJavascriptInterface(this, "OfficePhone");
    setContentView(web);
    web.loadUrl(PAGE + "index.html");
  }

  /** Only the files packed in the app, and a document that is being opened. Everything else is not found. */
  WebResourceResponse page(Uri url) {
    String path = url.toString().startsWith(PAGE) && url.getPath() != null ? url.getPath().substring(1) : "..";
    InputStream in = null;
    if (path.startsWith("bytes/")) { byte[] b = outgoing.remove(path.substring(6)); if (b != null) in = new ByteArrayInputStream(b); }
    else if (!path.contains("..")) try { in = getAssets().open("ui/" + path); } catch (IOException e) { /* not found */ }
    if (in == null) return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
    return new WebResourceResponse(mime(path), "utf-8", 200, "OK", Collections.singletonMap("Cache-Control", "no-store"), in);
  }
  static String mime(String path) {
    String[][] types = {{".html", "text/html"}, {".js", "text/javascript"}, {".mjs", "text/javascript"}, {".css", "text/css"}, {".svg", "image/svg+xml"}, {".gif", "image/gif"}, {".woff2", "font/woff2"}, {".wasm", "application/wasm"}};
    for (String[] t : types) if (path.endsWith(t[0])) return t[1];
    return "application/octet-stream";
  }

  private String handed(Intent i) {
    if (i == null || i.getData() == null || !(Intent.ACTION_VIEW.equals(i.getAction()) || Intent.ACTION_EDIT.equals(i.getAction()))) return null;
    try { return files.grant(i.getData(), i.getFlags()); } catch (IOException e) { return null; }
  }
  @Override protected void onNewIntent(Intent i) {
    super.onNewIntent(i);
    String id = handed(i);
    if (id != null) js("officeEvent({kind:'open',id:" + JSONObject.quote(id) + "})");
  }
  @Override protected void onPause() { event("pause"); super.onPause(); }
  @Override protected void onDestroy() { worker.shutdown(); web.destroy(); super.onDestroy(); }
  @Override public void onBackPressed() { event("back"); }
  private void event(String kind) { js("window.officeEvent&&officeEvent({kind:'" + kind + "'})"); }
  private void js(final String code) { runOnUiThread(new Runnable() { @Override public void run() { if (!isDestroyed()) web.evaluateJavascript(code, null); } }); }
  private void reply(int id, String key, Object value) {
    try { js("officeReply(" + id + "," + new JSONObject().put(key, value == null ? JSONObject.NULL : value) + ")"); } catch (JSONException e) { throw new IllegalStateException(e); }
  }
  private void fail(int id, Exception e) { reply(id, "error", e instanceof IOException && e.getMessage() != null ? e.getMessage() : "Something went wrong: " + e); }

  @JavascriptInterface public void call(final int id, final String name, final String json) {
    worker.execute(new Runnable() {
      @Override public void run() {
        try { Object value = answer(id, name, new JSONArray(json)); if (value != LATER) reply(id, "value", value); }
        catch (Exception e) { fail(id, e); }
        catch (OutOfMemoryError e) { fail(id, new IOException("This file is too large for the phone’s memory.")); }
      }
    });
  }
  private static byte[] bytes(JSONArray a, int i) throws JSONException { return Base64.decode(a.getJSONObject(i).getString("base64"), Base64.DEFAULT); }
  private JSONObject withBytes(JSONObject answer, byte[][] got) throws JSONException { String key = UUID.randomUUID().toString(); outgoing.clear(); outgoing.put(key, got[0]); return answer.put("bytesAt", PAGE + "bytes/" + key); }
  private static String text(JSONArray a, int i) { return a.isNull(i) ? null : a.optString(i); }

  Object answer(int id, String name, final JSONArray a) throws Exception {
    byte[][] got = new byte[1][];
    switch (name) {
      case "info": return new JSONObject().put("phone", true).put("version", getPackageManager().getPackageInfo(getPackageName(), 0).versionName).put("vaults", files.vaults());
      case "launch": { String was = first; first = null; return was == null ? null : new JSONObject().put("id", was); }
      case "list": return files.list(a.getString(0));
      case "recent": return files.recent();
      case "star": files.star(a.getString(0), a.optBoolean(1)); return true;
      case "read": { JSONObject about = files.read(a.getString(0), got); return withBytes(about, got); }
      case "write": return files.write(a.getString(0), bytes(a, 1), text(a, 2));
      case "create": return files.create(a.getString(0), a.getString(1), bytes(a, 2));
      case "cancelSave": files.untarget(a.getString(0)); return true;
      case "drafts": return files.draftList();
      case "draft": files.saveDraft(a.getString(0), a.getJSONObject(1), bytes(a, 2)); return true;
      case "readDraft": { JSONObject about = files.readDraft(a.getString(0), got); return withBytes(about, got); }
      case "dropDraft": files.dropDraft(a.getString(0)); return true;
      case "dirty": case "stay": return true;
      case "exit": runOnUiThread(new Runnable() { @Override public void run() { moveTaskToBack(true); } }); return true;
      case "folder":
        if (!Files.VAULTS.contains(a.getString(0))) throw new IOException("Unknown vault.");
        waitingVault = a.getString(0);
        return ask(id, new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), FOLDER);
      case "open": return ask(id, new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), OPEN);
      case "saveAs": return ask(id, new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE, a.getString(0)), SAVE);
      case "share": {
        Uri file = files.shared(a.getString(0));
        String type = getContentResolver().getType(file);
        Intent send = new Intent(Intent.ACTION_SEND).setType(type == null ? "application/octet-stream" : type).putExtra(Intent.EXTRA_STREAM, file).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        send.setClipData(ClipData.newRawUri("", file));
        startActivity(Intent.createChooser(send, null));
        return true;
      }
      case "link": {
        Uri to = Uri.parse(a.getString(0));
        if (to.getScheme() == null || !to.getScheme().toLowerCase(java.util.Locale.ROOT).matches("https?|mailto")) throw new IOException("That link can’t be opened.");
        try { startActivity(new Intent(Intent.ACTION_VIEW, to)); } catch (ActivityNotFoundException e) { throw new IOException("No app on this phone opens that link."); }
        return true;
      }
      case "clip": getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("", a.getString(0))); return true;
      case "paste": { ClipData c = getSystemService(ClipboardManager.class).getPrimaryClip(); return c == null || c.getItemCount() == 0 ? "" : String.valueOf(c.getItemAt(0).coerceToText(this)); }
      case "pdf": case "print":
        runOnUiThread(new Runnable() { @Override public void run() { print(a.optString(0, "Symbiote Folium"), a.optJSONObject(1)); } });
        return null;
      default: throw new IOException("Unknown call.");
    }
  }
  private Object ask(int id, Intent window, int kind) throws IOException {
    waiting = id;
    try { startActivityForResult(window, kind); } catch (ActivityNotFoundException e) { throw new IOException("This phone has no file window."); }
    return LATER;
  }
  private static int mils(JSONObject page, String side) { return (int) Math.round(page.optDouble(side, 0) / 0.0254); }
  /** Android's print window also saves as PDF. */
  private void print(String name, JSONObject page) {
    if (page == null) page = new JSONObject();
    int w = Math.max(1000, mils(page, "w")), h = Math.max(1000, mils(page, "h"));
    PrintAttributes.MediaSize size = new PrintAttributes.MediaSize("symbiote", "Document", w, h);
    for (PrintAttributes.MediaSize known : new PrintAttributes.MediaSize[] {PrintAttributes.MediaSize.ISO_A4, PrintAttributes.MediaSize.NA_LETTER, PrintAttributes.MediaSize.ISO_A5, PrintAttributes.MediaSize.NA_LEGAL, PrintAttributes.MediaSize.ISO_A3}) if (Math.abs(known.getWidthMils() - w) < 60 && Math.abs(known.getHeightMils() - h) < 60) size = known;
    if (page.optBoolean("landscape")) size = size.asLandscape();
    PrintAttributes look = new PrintAttributes.Builder().setMediaSize(size).setMinMargins(new PrintAttributes.Margins(mils(page, "left"), mils(page, "top"), mils(page, "right"), mils(page, "bottom"))).build();
    getSystemService(PrintManager.class).print(name, web.createPrintDocumentAdapter(name), look);
  }

  @Override protected void onActivityResult(final int kind, int result, final Intent data) {
    final Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
    if (kind == PICTURE) { if (picture != null) picture.onReceiveValue(uri == null ? null : new Uri[] {uri}); picture = null; return; }
    final int id = waiting;
    if (uri == null) { reply(id, "value", null); return; }
    worker.execute(new Runnable() {
      @Override public void run() {
        try {
          if (kind == FOLDER) { files.setFolder(waitingVault, uri); reply(id, "value", true); }
          else if (kind == OPEN) reply(id, "value", files.grant(uri, data.getFlags()));
          else reply(id, "value", files.target(uri, data.getFlags()));
        } catch (Exception e) { fail(id, e); }
      }
    });
  }
}
