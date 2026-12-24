package os.symbiote.mail;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** One window with the bundled page. The page never touches the network or a password it did not just get typed in. */
public class MainActivity extends Activity {
  /** Not a real site: every request the page makes is answered from the app itself. */
  static final String PAGE = "https://mail.symbiote.invalid/";
  private static final int PICK = 1, NOTIFY = 2, ICS = 3;
  private static final long MOST = 20L * 1024 * 1024;
  private static final Map<String, Engine> engines = new HashMap<String, Engine>();
  private final ExecutorService mail = Executors.newFixedThreadPool(3), pictures = Executors.newFixedThreadPool(4);
  private WebView web;
  private JSONObject start;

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
    web.addJavascriptInterface(this, "MailPhone");
    setContentView(web);
    if (saved == null) arrive(getIntent());
    web.loadUrl(PAGE + "index.html");
    mail.execute(new Runnable() { @Override public void run() { tidy(Lend.box(MainActivity.this), 1); tidy(outbox(), 7); try { Check.plan(MainActivity.this); } catch (IOException | JSONException e) { /* the page tells it */ } } });
  }

  /** Only the files packed in the app load. Everything else is not found, so nothing in an email can reach the web. */
  WebResourceResponse page(String url) {
    String name = url.startsWith(PAGE) ? url.substring(PAGE.length()) : "";
    if (name.matches("[a-z0-9-]+(/[a-z0-9-]+)?\\.(html|js|css|woff2)")) try {
      String type = name.endsWith(".html") ? "text/html" : name.endsWith(".js") ? "text/javascript" : name.endsWith(".css") ? "text/css" : "font/woff2";
      return new WebResourceResponse(type, "utf-8", getAssets().open("ui/" + name));
    } catch (IOException e) { /* not packed */ }
    return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
  }

  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); arrive(i); }
  @Override protected void onDestroy() {
    mail.shutdown(); pictures.shutdown(); web.destroy();
    if (isFinishing()) new Thread(new Runnable() { @Override public void run() { synchronized (engines) { for (Engine e : engines.values()) e.close(); engines.clear(); } } }).start();
    super.onDestroy();
  }
  @Override public void onBackPressed() { event("back", null); }
  private void event(String kind, JSONObject more) {
    try { js("window.mailEvent&&mailEvent(" + (more == null ? new JSONObject() : more).put("kind", kind) + ")"); } catch (JSONException e) { throw new IllegalStateException(e); }
  }
  private void js(final String code) { runOnUiThread(new Runnable() { @Override public void run() { if (!isDestroyed()) web.evaluateJavascript(code, null); } }); }
  private void reply(int id, String key, Object value) {
    try { js("mailReply(" + id + "," + new JSONObject().put(key, value == null ? JSONObject.NULL : value) + ")"); } catch (JSONException e) { throw new IllegalStateException(e); }
  }
  @JavascriptInterface public void call(final int id, final String name, final String json) {
    (name.equals("picture") ? pictures : mail).execute(new Runnable() { @Override public void run() {
      try { reply(id, "value", answer(name, new JSONArray(json))); }
      catch (Exception e) { reply(id, "error", e instanceof IOException && e.getMessage() != null ? e.getMessage() : "Something went wrong: " + e); }
    } });
  }

  private static Engine engine(String id) { synchronized (engines) { Engine e = engines.get(id); if (e == null) engines.put(id, e = new Engine()); return e; } }

  Object answer(String name, JSONArray a) throws IOException, JSONException {
    if (name.equals("info")) return info();
    if (name.equals("exit")) { runOnUiThread(new Runnable() { @Override public void run() { moveTaskToBack(true); } }); return true; }
    if (name.equals("look")) return new Engine().look(Engine.clean(a.getJSONObject(0)));
    if (name.equals("save")) return save(a.getJSONObject(0), a.optString(1));
    if (name.equals("picture")) return new Engine().picture(a.getString(0));
    if (name.equals("diary")) return Diary.items(this);
    if (name.equals("keepDiary")) { Diary.keep(this, a.getJSONArray(0), a.getJSONArray(1)); return true; }
    if (name.equals("bells")) { Diary.bells(this, a.getJSONArray(0)); return true; }
    if (name.equals("pickIcs")) { startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), ICS); return true; }
    if (name.equals("shareText")) {
      File dir = new File(Lend.box(this), UUID.randomUUID().toString()), f = new File(dir, Engine.safeName(a.getString(0), "text/calendar"));
      if (!dir.mkdirs()) throw new Engine.Fail("There is no room for the file.");
      Files.write(f.toPath(), a.getString(1).getBytes(StandardCharsets.UTF_8));
      return lend(f, a.getString(2));
    }
    if (name.equals("link")) { link(a.getString(0)); return true; }
    if (name.equals("attach")) { startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true), PICK); return true; }
    if (name.equals("detach")) { wipe(outgoing(a.getString(0)).getParentFile()); return true; }
    if (name.equals("draft")) { synchronized (Keep.class) { Keep.state(this).put("draft", a.isNull(0) ? new JSONObject() : a.getJSONObject(0)); Keep.save(this); } return true; }
    if (name.equals("askNotify")) { if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, NOTIFY); return true; }

    String id = a.getString(0);
    JSONObject kept = Keep.account(this, id);
    if (kept == null) throw new Engine.Fail("That account is not on this phone.");
    if (name.equals("remove")) { Keep.remove(this, id); Check.plan(this); engine(id).close(); return true; }
    JSONObject conf = kept.getJSONObject("conf");
    String password = kept.getString("password");
    Engine e = engine(id);
    if (name.equals("folders")) return e.folders(conf, password);
    if (name.equals("list")) return e.list(conf, password, a.getString(1), a.getInt(2), a.getJSONObject(3));
    if (name.equals("get")) return e.get(conf, password, a.getString(1), a.getLong(2), a.getLong(3));
    if (name.equals("change")) return e.change(conf, password, a.getString(1), a.getLong(2), a.getJSONArray(3), a.getString(4));
    if (name.equals("file")) return lend(e.attachment(conf, password, a.getString(1), a.getLong(2), a.getLong(3), a.getString(4), Lend.box(this)), a.getString(5));
    if (name.equals("send")) {
      JSONArray tokens = a.getJSONArray(2);
      List<File> files = new ArrayList<File>();
      for (int i = 0; i < tokens.length(); i++) files.add(outgoing(tokens.getString(i)));
      JSONObject done = e.send(conf, password, a.getJSONObject(1), files);
      for (File f : files) wipe(f.getParentFile());
      return done;
    }
    throw new Engine.Fail("Unknown call.");
  }

  private JSONObject info() throws IOException, JSONException {
    JSONObject out = new JSONObject().put("version", "1.0.0").put("accounts", Keep.shown(this)).put("draft", new JSONObject(String.valueOf(Keep.state(this).optJSONObject("draft") == null ? "{}" : Keep.state(this).getJSONObject("draft"))));
    synchronized (this) { if (start != null) out.put("start", start); start = null; }
    return out;
  }
  private JSONObject save(JSONObject typed, String password) throws IOException, JSONException {
    JSONObject conf = Engine.clean(typed), old = Keep.account(this, conf.getString("id"));
    if (password.isEmpty()) {
      if (old == null) throw new Engine.Fail("Type the password for this account.");
      // The saved password only ever goes to the server it was typed for.
      if (!Engine.target(old.getJSONObject("conf")).equals(Engine.target(conf))) throw new Engine.Fail("The connection changed, so type the password again.");
      password = old.getString("password");
    }
    engine(conf.getString("id")).tryOut(conf, password);
    Keep.put(this, conf, password);
    Check.plan(this);
    return conf;
  }

  // ---------- links and attachments ----------
  private void link(String url) throws IOException {
    Uri u = Uri.parse(url);
    if (!"https".equalsIgnoreCase(u.getScheme()) && !"http".equalsIgnoreCase(u.getScheme())) throw new Engine.Fail("Only web links can be opened.");
    try { startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE)); } catch (ActivityNotFoundException e) { throw new Engine.Fail("There is no browser on this phone."); }
  }
  private String lend(File f, String how) throws IOException {
    if (how.equals("read")) try { return text(new FileInputStream(f)); } finally { wipe(f.getParentFile()); }
    String type = Lend.type(f.getName());
    if (how.equals("save")) {
      ContentValues v = new ContentValues();
      v.put(MediaStore.MediaColumns.DISPLAY_NAME, f.getName());
      v.put(MediaStore.MediaColumns.MIME_TYPE, type);
      v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Mail and Calendar");
      v.put(MediaStore.MediaColumns.IS_PENDING, 1);
      Uri to = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
      if (to == null) throw new Engine.Fail("The phone did not make room in Downloads.");
      try {
        OutputStream out = getContentResolver().openOutputStream(to);
        try { Files.copy(f.toPath(), out); } finally { out.close(); }
        ContentValues done = new ContentValues();
        done.put(MediaStore.MediaColumns.IS_PENDING, 0);
        getContentResolver().update(to, done, null, null);
      } catch (IOException e) { getContentResolver().delete(to, null, null); throw new Engine.Fail("The file could not be saved: " + e.getMessage()); }
      wipe(f.getParentFile());
      return "Saved in Downloads, in the folder Mail and Calendar.";
    }
    if (type.equals("application/vnd.android.package-archive")) throw new Engine.Fail("This is an app. Save it, then install it from Android's own Files app if you trust the sender.");
    Uri link = Lend.link(f);
    if (how.equals("share")) {
      Intent send = new Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_STREAM, link).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
      send.setClipData(ClipData.newRawUri("", link));
      startActivity(Intent.createChooser(send, null));
      return "";
    }
    try { startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(link, type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)); }
    catch (ActivityNotFoundException e) { throw new Engine.Fail("No app on this phone opens this kind of file. You can save it instead."); }
    return "";
  }

  // ---------- what goes out ----------
  private File outbox() { return new File(getCacheDir(), "out"); }
  private File outgoing(String token) throws IOException {
    File[] in = token.matches("[0-9a-f-]{36}") ? new File(outbox(), token).listFiles() : null;
    if (in == null || in.length != 1) throw new Engine.Fail("An attachment is not there any more. Add it again.");
    return in[0];
  }
  private void take(final List<Uri> links) {
    mail.execute(new Runnable() { @Override public void run() {
      JSONArray files = new JSONArray();
      String problem = "";
      for (Uri u : links) try { files.put(copy(u)); } catch (IOException | JSONException | SecurityException e) { problem = e instanceof Engine.Fail ? e.getMessage() : "A file could not be read."; }
      try { event("attached", new JSONObject().put("files", files).put("problem", problem)); } catch (JSONException e) { throw new IllegalStateException(e); }
    } });
  }
  private JSONObject copy(Uri u) throws IOException, JSONException {
    // Another app must not be able to make this one send its own private files.
    if (!"content".equals(u.getScheme()) || String.valueOf(u.getAuthority()).endsWith(Lend.HERE)) throw new Engine.Fail("That file can't be attached.");
    String name = null;
    Cursor c = getContentResolver().query(u, new String[] {OpenableColumns.DISPLAY_NAME}, null, null, null);
    if (c != null) try { if (c.moveToFirst()) name = c.getString(0); } finally { c.close(); }
    String type = String.valueOf(getContentResolver().getType(u)), token = UUID.randomUUID().toString();
    File dir = new File(outbox(), token);
    if (!dir.mkdirs()) throw new Engine.Fail("There is no room for the attachment.");
    File f = new File(dir, Engine.safeName(name, type));
    InputStream in = getContentResolver().openInputStream(u);
    if (in == null) throw new Engine.Fail("That file could not be read.");
    long size = 0;
    try {
      OutputStream out = new FileOutputStream(f);
      try { byte[] b = new byte[65536]; for (int n; (n = in.read(b)) > 0; ) { size += n; if (size > MOST) throw new Engine.Fail("“" + f.getName() + "” is larger than 20 MB."); out.write(b, 0, n); } } finally { out.close(); }
    } catch (IOException e) { wipe(dir); throw e; }
    finally { in.close(); }
    return new JSONObject().put("token", token).put("name", f.getName()).put("size", size);
  }
  @Override protected void onActivityResult(int code, int result, Intent data) {
    super.onActivityResult(code, result, data);
    if (code == ICS && result == RESULT_OK && data != null && data.getData() != null) calendar(data.getData());
    if (code != PICK || result != RESULT_OK || data == null) return;
    List<Uri> links = new ArrayList<Uri>();
    if (data.getClipData() != null) for (int i = 0; i < data.getClipData().getItemCount(); i++) links.add(data.getClipData().getItemAt(i).getUri());
    else if (data.getData() != null) links.add(data.getData());
    take(links);
  }
  @Override public void onRequestPermissionsResult(int code, String[] asked, int[] given) {
    try { if (code == NOTIFY) event("notify", new JSONObject().put("ok", given.length > 0 && given[0] == 0)); } catch (JSONException e) { throw new IllegalStateException(e); }
  }

  /** Opened from a mailto link, another app's Share button or a new-mail notice. It only fills in a new message; it never sends one. */
  private void arrive(Intent i) {
    String action = String.valueOf(i.getAction());
    JSONObject s = new JSONObject();
    List<Uri> links = new ArrayList<Uri>();
    try {
      if (i.getStringExtra("day") != null) s.put("day", i.getStringExtra("day"));
      else if (action.equals(Intent.ACTION_VIEW) && i.getData() != null && "content".equals(i.getData().getScheme())) { calendar(i.getData()); return; }
      else if (i.getStringExtra("account") != null) s.put("account", i.getStringExtra("account"));
      else if ((action.equals(Intent.ACTION_VIEW) || action.equals(Intent.ACTION_SENDTO)) && i.getData() != null && "mailto".equalsIgnoreCase(i.getData().getScheme())) s.put("mailto", i.getDataString());
      else if (action.equals(Intent.ACTION_SEND) || action.equals(Intent.ACTION_SEND_MULTIPLE)) {
        s.put("write", true).put("subject", String.valueOf(i.getStringExtra(Intent.EXTRA_SUBJECT) == null ? "" : i.getStringExtra(Intent.EXTRA_SUBJECT))).put("body", i.getCharSequenceExtra(Intent.EXTRA_TEXT) == null ? "" : i.getCharSequenceExtra(Intent.EXTRA_TEXT).toString());
        if (action.equals(Intent.ACTION_SEND)) { Uri one = i.getParcelableExtra(Intent.EXTRA_STREAM); if (one != null) links.add(one); }
        else { ArrayList<Uri> many = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM); if (many != null) links.addAll(many); }
      } else return;
      s.put("files", links.size());
    } catch (JSONException e) { throw new IllegalStateException(e); }
    synchronized (this) { start = s; }
    event("arrived", null);
    waiting = links;
  }
  private List<Uri> waiting = new ArrayList<Uri>();
  /** The page calls this once its new message is open. */
  @JavascriptInterface public void ready() { runOnUiThread(new Runnable() { @Override public void run() { if (!waiting.isEmpty()) take(waiting); waiting = new ArrayList<Uri>(); } }); }

  /** Hands an .ics file to the page, which shows what is in it and asks before it adds anything. */
  private void calendar(final Uri u) {
    mail.execute(new Runnable() { @Override public void run() {
      try {
        JSONObject s = new JSONObject();
        try {
          if (!"content".equals(u.getScheme()) || String.valueOf(u.getAuthority()).endsWith(Lend.HERE)) throw new Engine.Fail("That file can't be opened here.");
          InputStream in = getContentResolver().openInputStream(u);
          if (in == null) throw new Engine.Fail("That file could not be read.");
          s.put("ics", text(in));
        } catch (IOException | SecurityException e) { s.put("problem", e instanceof Engine.Fail ? e.getMessage() : "That file could not be read."); }
        synchronized (MainActivity.this) { start = s; }
        event("arrived", null);
      } catch (JSONException e) { throw new IllegalStateException(e); }
    } });
  }
  private static String text(InputStream in) throws IOException {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    try { byte[] b = new byte[65536]; for (int n; (n = in.read(b)) > 0; ) { if (out.size() + n > 5 << 20) throw new Engine.Fail("That calendar file is larger than 5 MB."); out.write(b, 0, n); } } finally { in.close(); }
    return new String(out.toByteArray(), StandardCharsets.UTF_8);
  }

  private static void wipe(File dir) { File[] in = dir.listFiles(); if (in != null) for (File f : in) f.delete(); dir.delete(); }
  private static void tidy(File box, int days) { File[] in = box.listFiles(); if (in != null) for (File d : in) if (System.currentTimeMillis() - d.lastModified() > days * 86400000L) wipe(d); }
}
