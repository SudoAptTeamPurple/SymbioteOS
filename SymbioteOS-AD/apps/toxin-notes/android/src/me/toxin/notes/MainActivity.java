package me.toxin.notes;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;

/**
 * Toxin Notes for Android: the Toxin Notes web app in a WebView, plus a small bridge for
 * the vault folder (picked once with the system folder picker), feeds, the phone's own voice,
 * and the home-screen launcher (installed apps, open app, home settings).
 * The app asks for no permissions except INTERNET, which feeds need.
 */
public class MainActivity extends Activity {
    static final String ORIGIN = "https://toxin.local/";
    static final int PICK_VAULT = 41, PICK_FILE = 42;
    WebView web;
    SharedPreferences prefs;
    TextToSpeech tts;
    boolean ttsOk = false;
    ValueCallback<Uri[]> fileCb;
    String startView = "";
    boolean single = false;

    String meta(String k) {
        try {
            ApplicationInfo ai = getPackageManager().getApplicationInfo(getPackageName(), PackageManager.GET_META_DATA);
            if (ai.metaData != null && ai.metaData.getString(k) != null) return ai.metaData.getString(k);
        } catch (Exception e) { }
        return "";
    }
    final HashMap<String, String> idCache = new HashMap<String, String>();

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = getSharedPreferences("toxin", MODE_PRIVATE);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().setStatusBarColor(Color.parseColor("#2a0f33"));
        getWindow().setNavigationBarColor(Color.parseColor("#130a1c"));
        String mv = meta("toxin.view");
        single = mv.length() > 0;
        startView = single ? mv : viewFor(getIntent());
        takeFile(getIntent());
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportMultipleWindows(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.addJavascriptInterface(new Bridge(), "ToxinAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, String url) { return asset(url); }
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return asset(r.getUrl().toString()); }
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                if (url.startsWith(ORIGIN)) return false;
                openExternal(url);
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(Intent.createChooser(i, "Choose a file"), PICK_FILE); }
                catch (ActivityNotFoundException e) { fileCb = null; return false; }
                return true;
            }
        });
        tts = new TextToSpeech(this, new TextToSpeech.OnInitListener() {
            public void onInit(int status) {
                ttsOk = status == TextToSpeech.SUCCESS;
                if (ttsOk) {
                    tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        public void onStart(String id) {}
                        public void onDone(String id) { js("window.__toxinSpoke&&__toxinSpoke(" + JSONObject.quote(id) + ",'')"); }
                        public void onError(String id) { js("window.__toxinSpoke&&__toxinSpoke(" + JSONObject.quote(id) + ",'error')"); }
                    });
                }
            }
        });
        if (b != null) web.restoreState(b);
        else web.loadUrl(ORIGIN + "index.html" + (startView.length() > 0 ? "#" + startView : ""));
    }

    static String viewFor(Intent i) {
        if (i == null || i.getComponent() == null) return "";
        String c = i.getComponent().getClassName();
        int dot = c.lastIndexOf('.');
        String n = dot >= 0 ? c.substring(dot + 1) : c;
        if (n.startsWith("Open")) return n.substring(4).toLowerCase(Locale.ROOT);
        return "";
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        if (takeFile(i)) { js("window.__toxinPending&&__toxinPending()"); return; }
        if (single) return;
        String v = viewFor(i);
        boolean home = i.hasCategory(Intent.CATEGORY_HOME);
        js("window.__toxinOpen&&__toxinOpen(" + JSONObject.quote(home && v.length() == 0 ? "home" : v) + ")");
    }

    @Override
    protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }

    @Override
    protected void onResume() { super.onResume(); packTried = false; js("window.__toxinResume&&__toxinResume()"); }

    @Override
    protected void onPause() { js("window.__toxinPause&&__toxinPause()"); super.onPause(); }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.__toxinBack?__toxinBack():'no'", new ValueCallback<String>() {
            public void onReceiveValue(String r) {
                if (r != null && r.contains("yes")) return;
                // As the home screen there is nowhere to go back to; otherwise leave normally.
                if (single || !isHomeDefault()) MainActivity.super.onBackPressed();
            }
        });
    }

    boolean isHomeDefault() {
        Intent h = new Intent(Intent.ACTION_MAIN); h.addCategory(Intent.CATEGORY_HOME);
        ResolveInfo r = getPackageManager().resolveActivity(h, PackageManager.MATCH_DEFAULT_ONLY);
        return r != null && r.activityInfo != null && getPackageName().equals(r.activityInfo.packageName);
    }

    @Override
    protected void onDestroy() { if (tts != null) tts.shutdown(); super.onDestroy(); }

    void js(final String code) {
        runOnUiThread(new Runnable() { public void run() { if (web != null) web.evaluateJavascript(code, null); } });
    }

    void openExternal(String url) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception e) { js("window.__toxinToast&&__toxinToast('No app can open that link')"); }
    }

    /* ---------- bundled web files served on a private https origin ---------- */
    WebResourceResponse asset(String url) {
        if (!url.startsWith(ORIGIN)) return null;
        String path = url.substring(ORIGIN.length());
        int q = path.indexOf('?'); if (q >= 0) path = path.substring(0, q);
        int h = path.indexOf('#'); if (h >= 0) path = path.substring(0, h);
        if (path.length() == 0) path = "index.html";
        if (path.contains("..")) return null;
        try {
            InputStream in = getAssets().open("www/" + path);
            WebResourceResponse r = new WebResourceResponse(mime(path), mime(path).startsWith("text/") || path.endsWith(".js") ? "utf-8" : null, in);
            HashMap<String, String> hd = new HashMap<String, String>();
            hd.put("Access-Control-Allow-Origin", ORIGIN.substring(0, ORIGIN.length() - 1));
            hd.put("Cache-Control", "no-cache");
            r.setResponseHeaders(hd);
            return r;
        } catch (Exception e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, new java.io.ByteArrayInputStream(new byte[0]));
        }
    }

    static String mime(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == PICK_FILE) {
            Uri[] out = null;
            if (res == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    out = new Uri[data.getClipData().getItemCount()];
                    for (int i = 0; i < out.length; i++) out[i] = data.getClipData().getItemAt(i).getUri();
                } else if (data.getData() != null) out = new Uri[]{data.getData()};
            }
            if (fileCb != null) fileCb.onReceiveValue(out);
            fileCb = null;
            return;
        }
        if (req == PICK_VAULT) {
            if (res == RESULT_OK && data != null && data.getData() != null) {
                Uri tree = data.getData();
                try { getContentResolver().takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION); } catch (Exception e) { }
                prefs.edit().putString("vault", tree.toString()).apply();
                synchronized (idCache) { idCache.clear(); }
                js("window.__toxinVault&&__toxinVault(" + JSONObject.quote(vaultName()) + ")");
            } else js("window.__toxinVault&&__toxinVault('')");
        }
    }

    /* ---------- vault folder through the Storage Access Framework ---------- */
    Uri tree() { String t = prefs.getString("vault", ""); return t.length() == 0 ? null : Uri.parse(t); }

    String vaultName() {
        Uri t = tree(); if (t == null) return "";
        String id = DocumentsContract.getTreeDocumentId(t);
        int c = id.indexOf(':');
        return c >= 0 ? id.substring(c + 1) : id;
    }

    /** Document id for a vault-relative path ("" is the vault itself), or null if missing. */
    String docId(String rel) {
        Uri t = tree(); if (t == null) return null;
        String root = DocumentsContract.getTreeDocumentId(t);
        if (rel == null || rel.length() == 0) return root;
        synchronized (idCache) { if (idCache.containsKey(rel)) return idCache.get(rel); }
        int slash = rel.lastIndexOf('/');
        String parent = slash < 0 ? "" : rel.substring(0, slash), name = rel.substring(slash + 1);
        String pid = docId(parent); if (pid == null) return null;
        Cursor c = null;
        try {
            c = getContentResolver().query(DocumentsContract.buildChildDocumentsUriUsingTree(t, pid),
                    new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null);
            String found = null;
            while (c != null && c.moveToNext()) {
                String n = c.getString(1);
                synchronized (idCache) { idCache.put(parent.length() == 0 ? n : parent + "/" + n, c.getString(0)); }
                if (name.equals(n)) found = c.getString(0);
            }
            return found;
        } catch (Exception e) { return null; } finally { if (c != null) c.close(); }
    }

    Uri docUri(String id) { return DocumentsContract.buildDocumentUriUsingTree(tree(), id); }

    String ensureDir(String rel) throws Exception {
        if (rel == null || rel.length() == 0) return docId("");
        String id = docId(rel); if (id != null) return id;
        int slash = rel.lastIndexOf('/');
        String parent = slash < 0 ? "" : rel.substring(0, slash), name = rel.substring(slash + 1);
        String pid = ensureDir(parent);
        Uri u = DocumentsContract.createDocument(getContentResolver(), docUri(pid), DocumentsContract.Document.MIME_TYPE_DIR, name);
        if (u == null) throw new Exception("could not create folder " + rel);
        String nid = DocumentsContract.getDocumentId(u);
        synchronized (idCache) { idCache.put(rel, nid); }
        return nid;
    }

    class Bridge {
        @JavascriptInterface public String version() { return "1"; }
        @JavascriptInterface public String startView() { return startView; }
        @JavascriptInterface public boolean single() { return single; }
        /** Opens another Toxin app if it is installed (e.g. me.toxin.calendar). */
        @JavascriptInterface public boolean openToxinApp(String pkg) {
            Intent i = getPackageManager().getLaunchIntentForPackage(pkg);
            if (i == null || !pkg.startsWith("me.toxin.")) return false;
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); return true;
        }
        @JavascriptInterface public boolean isHome() { return isHomeDefault(); }
        @JavascriptInterface public void homeSettings() {
            try { Intent i = new Intent(Settings.ACTION_HOME_SETTINGS); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); }
            catch (Exception e) { startActivity(new Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
        }
        /** Opens a Google Maps link or geo: URI in Toxin's private map view (maps and launcher APKs). */
        @JavascriptInterface public boolean openMap(String url) {
            try {
                Intent i = new Intent(MainActivity.this, MapActivity.class); i.putExtra("url", url);
                if (getPackageManager().resolveActivity(i, 0) == null) return false;
                startActivity(i); return true;
            } catch (Exception e) { return false; }
        }
        /** Opens an obsidian:// link in the Obsidian app. */
        @JavascriptInterface public boolean openObsidian(String url) {
            if (url == null || !url.startsWith("obsidian://")) return false;
            try { Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url)); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); return true; } catch (Exception e) { return false; }
        }
        @JavascriptInterface public void openUrl(String url) {
            if (url != null && (url.startsWith("https://") || url.startsWith("http://") || url.startsWith("geo:") || url.startsWith("google.navigation:"))) openExternal(url);
        }

        /* vault */
        @JavascriptInterface public String vaultName() { return MainActivity.this.vaultName(); }
        @JavascriptInterface public void pickVault() {
            runOnUiThread(new Runnable() { public void run() {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                try { startActivityForResult(i, PICK_VAULT); } catch (Exception e) { js("window.__toxinVault&&__toxinVault('')"); }
            } });
        }
        @JavascriptInterface public void forget() { synchronized (idCache) { idCache.clear(); } }
        /** JSON array of {name, dir, mtime, size} for a vault-relative folder, or "null" if it is missing. */
        @JavascriptInterface public String list(String rel) {
            String id = docId(rel); if (id == null) return "null";
            Cursor c = null;
            try {
                c = getContentResolver().query(DocumentsContract.buildChildDocumentsUriUsingTree(tree(), id),
                        new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME, DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_LAST_MODIFIED, DocumentsContract.Document.COLUMN_SIZE}, null, null, null);
                JSONArray a = new JSONArray();
                while (c != null && c.moveToNext()) {
                    String n = c.getString(1);
                    synchronized (idCache) { idCache.put(rel.length() == 0 ? n : rel + "/" + n, c.getString(0)); }
                    JSONObject o = new JSONObject();
                    o.put("name", n);
                    o.put("dir", DocumentsContract.Document.MIME_TYPE_DIR.equals(c.getString(2)));
                    o.put("mtime", c.isNull(3) ? 0 : c.getLong(3));
                    o.put("size", c.isNull(4) ? 0 : c.getLong(4));
                    a.put(o);
                }
                return a.toString();
            } catch (Exception e) { return "null"; } finally { if (c != null) c.close(); }
        }
        @JavascriptInterface public String stat(String rel) {
            String id = docId(rel); if (id == null) return "null";
            Cursor c = null;
            try {
                c = getContentResolver().query(docUri(id), new String[]{DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_LAST_MODIFIED, DocumentsContract.Document.COLUMN_SIZE}, null, null, null);
                if (c == null || !c.moveToFirst()) return "null";
                JSONObject o = new JSONObject();
                o.put("dir", DocumentsContract.Document.MIME_TYPE_DIR.equals(c.getString(0)));
                o.put("mtime", c.isNull(1) ? 0 : c.getLong(1));
                o.put("size", c.isNull(2) ? 0 : c.getLong(2));
                return o.toString();
            } catch (Exception e) { return "null"; } finally { if (c != null) c.close(); }
        }
        /** File text, or null if missing. */
        @JavascriptInterface public String read(String rel) {
            String id = docId(rel); if (id == null) return null;
            try {
                InputStream in = getContentResolver().openInputStream(docUri(id));
                ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] buf = new byte[16384]; int n;
                while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
                in.close();
                return o.toString("UTF-8");
            } catch (Exception e) { return null; }
        }
        /** File bytes as base64, or null if missing (PDF, Word and other documents). */
        @JavascriptInterface public String readB64(String rel) {
            String id = docId(rel); if (id == null) return null;
            try {
                InputStream in = getContentResolver().openInputStream(docUri(id));
                byte[] d = readAll(in, 40 * 1024 * 1024); in.close();
                return d == null ? null : Base64.encodeToString(d, Base64.NO_WRAP);
            } catch (Exception e) { return null; }
        }
        /** A document another app shared or opened with Toxin, once: {"name","b64"} or "". */
        @JavascriptInterface public String pendingFile() {
            if (pendingB64 == null) return "";
            try { JSONObject o = new JSONObject(); o.put("name", pendingName); o.put("b64", pendingB64); pendingB64 = null; return o.toString(); } catch (Exception e) { return ""; }
        }
        /** Writes a Markdown, CSV or text file (creating folders). Returns "" or an error message. */
        @JavascriptInterface public String write(String rel, String text) {
            String lo = rel == null ? "" : rel.toLowerCase(Locale.ROOT);
            if (rel == null || !(lo.endsWith(".md") || lo.endsWith(".csv") || lo.endsWith(".txt")) || rel.contains("..")) return "only Markdown, CSV and text files can be written";
            String mime = lo.endsWith(".csv") ? "text/csv" : lo.endsWith(".txt") ? "text/plain" : "text/markdown";
            try {
                String id = docId(rel);
                if (id == null) {
                    int slash = rel.lastIndexOf('/');
                    String pid = ensureDir(slash < 0 ? "" : rel.substring(0, slash));
                    Uri u = DocumentsContract.createDocument(getContentResolver(), docUri(pid), mime, rel.substring(slash + 1));
                    if (u == null) return "could not create " + rel;
                    id = DocumentsContract.getDocumentId(u);
                    synchronized (idCache) { idCache.put(rel, id); }
                    // Some providers add ".md" again or rename; read back the real name.
                    String nm = null; Cursor c = getContentResolver().query(u, new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null);
                    if (c != null) { if (c.moveToFirst()) nm = c.getString(0); c.close(); }
                    if (nm != null && !nm.equals(rel.substring(slash + 1))) return "saved as " + nm + " (the folder renamed it)";
                }
                OutputStream o = getContentResolver().openOutputStream(docUri(id), "wt");
                o.write(text.getBytes("UTF-8")); o.close();
                return "";
            } catch (Exception e) { return String.valueOf(e.getMessage()); }
        }
        @JavascriptInterface public String mkdirs(String rel) { try { ensureDir(rel); return ""; } catch (Exception e) { return String.valueOf(e.getMessage()); } }
        /** Moves a note to a new path (rename in place, or copy then delete the old copy when the folder changes). */
        @JavascriptInterface public String rename(String from, String to) {
            try {
                String id = docId(from); if (id == null) return "missing " + from;
                if (docId(to) != null) return "exists " + to;
                int a = from.lastIndexOf('/'), b = to.lastIndexOf('/');
                String fd = a < 0 ? "" : from.substring(0, a), td = b < 0 ? "" : to.substring(0, b);
                if (fd.equals(td)) {
                    Uri u = DocumentsContract.renameDocument(getContentResolver(), docUri(id), to.substring(b + 1));
                    synchronized (idCache) { idCache.remove(from); if (u != null) idCache.put(to, DocumentsContract.getDocumentId(u)); }
                    return "";
                }
                String text = read(from); if (text == null) return "could not read " + from;
                String w = write(to, text); if (w.length() > 0) return w;
                DocumentsContract.deleteDocument(getContentResolver(), docUri(id));
                synchronized (idCache) { idCache.remove(from); }
                return "";
            } catch (Exception e) { return String.valueOf(e.getMessage()); }
        }

        /* feeds: plain GET, http(s) only, 25 s timeout, 8 MB cap */
        @JavascriptInterface public String httpGet(String url) {
            if (url == null || !(url.startsWith("https://") || url.startsWith("http://"))) return "!only web addresses";
            HttpURLConnection h = null;
            try {
                h = (HttpURLConnection) new URL(url).openConnection();
                h.setConnectTimeout(15000); h.setReadTimeout(25000); h.setInstanceFollowRedirects(true);
                h.setRequestProperty("User-Agent", "ToxinNotes/1.0 (feed reader)");
                int code = h.getResponseCode();
                if (code >= 400) return "!HTTP " + code;
                InputStream in = h.getInputStream();
                ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] buf = new byte[16384]; int n;
                while ((n = in.read(buf)) > 0) { o.write(buf, 0, n); if (o.size() > 8000000) return "!feed is too big"; }
                in.close();
                return o.toString("UTF-8");
            } catch (Exception e) { return "!" + e.getMessage(); } finally { if (h != null) h.disconnect(); }
        }

        /** Same as httpGet but off the page's thread; answers with __toxinHttp(id, text). Text starting with "!" is an error. */
        @JavascriptInterface public void httpGetAsync(final String url, final String id) {
            new Thread(new Runnable() { public void run() {
                String r = httpGet(url);
                js("window.__toxinHttp&&__toxinHttp(" + JSONObject.quote(id) + "," + JSONObject.quote(r) + ")");
            } }).start();
        }

        /* voice: the phone's own text-to-speech */
        @JavascriptInterface public boolean ttsReady() { return ttsOk; }
        @JavascriptInterface public void speak(String text, float rate, String id) {
            if (!ttsOk) { js("window.__toxinSpoke&&__toxinSpoke(" + JSONObject.quote(id) + ",'no voice')"); return; }
            tts.setSpeechRate(rate);
            Bundle p = new Bundle();
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, p, id);
        }
        @JavascriptInterface public void stopSpeaking() { if (ttsOk) tts.stop(); }

        /* launcher */
        @JavascriptInterface public String apps() {
            PackageManager pm = getPackageManager();
            Intent m = new Intent(Intent.ACTION_MAIN); m.addCategory(Intent.CATEGORY_LAUNCHER);
            List<ResolveInfo> rs = pm.queryIntentActivities(m, 0);
            JSONArray a = new JSONArray();
            try {
                for (ResolveInfo r : rs) {
                    if (getPackageName().equals(r.activityInfo.packageName)) continue;
                    JSONObject o = new JSONObject();
                    o.put("label", String.valueOf(r.loadLabel(pm)));
                    o.put("pkg", r.activityInfo.packageName);
                    o.put("cls", r.activityInfo.name);
                    a.put(o);
                }
            } catch (Exception e) { }
            return a.toString();
        }
        /** Sets the bundled Toxin wallpaper: which = "home", "lock" or "both". Returns "" or an error. */
        @JavascriptInterface public String setWallpaper(String which) {
            try {
                android.app.WallpaperManager wm = android.app.WallpaperManager.getInstance(MainActivity.this);
                boolean home = !"lock".equals(which), lock = !"home".equals(which);
                if (Build.VERSION.SDK_INT >= 24) {
                    /* setStream(InputStream, Rect, boolean, int) is API 24; built against API 23, so by reflection. FLAG_SYSTEM = 1, FLAG_LOCK = 2. */
                    java.lang.reflect.Method m = android.app.WallpaperManager.class.getMethod("setStream", InputStream.class, android.graphics.Rect.class, boolean.class, int.class);
                    if (home) { InputStream in = getAssets().open("wall/home.jpg"); m.invoke(wm, in, null, true, 1); in.close(); }
                    if (lock) { InputStream in = getAssets().open("wall/lock.jpg"); m.invoke(wm, in, null, true, 2); in.close(); }
                } else { InputStream in = getAssets().open("wall/home.jpg"); wm.setStream(in); in.close(); }
                return "";
            } catch (Exception e) { return String.valueOf(e.getMessage()); }
        }
        @JavascriptInterface public boolean hasWallpapers() { try { getAssets().open("wall/home.jpg").close(); return true; } catch (Exception e) { return false; } }
        @JavascriptInterface public boolean iconPack() { loadPack(); return packRes != null; }
        @JavascriptInterface public String icon(String pkg, String cls) {
            try {
                PackageManager pm = getPackageManager();
                ComponentName cn = new ComponentName(pkg, cls);
                Drawable d = null; boolean themed = false;
                loadPack();
                if (packRes != null) {
                    String name = packMap.get("c:" + pkg + "/" + cls);
                    if (name == null) name = packMap.get("p:" + pkg);
                    if (name == null) { try { name = packMap.get("l:" + String.valueOf(pm.getActivityInfo(cn, 0).loadLabel(pm)).trim().toLowerCase(Locale.ROOT)); } catch (Exception e) { } }
                    if (name != null) { int id = packRes.getIdentifier(name, "drawable", PACK); if (id != 0) d = packRes.getDrawable(id, null); }
                    themed = d == null;
                }
                if (d == null) d = pm.getActivityIcon(cn);
                Bitmap bm = Bitmap.createBitmap(96, 96, Bitmap.Config.ARGB_8888);
                Canvas cv = new Canvas(bm);
                if (themed) {
                    /* apps without a pack icon: original icon, smaller, on the orchid plate */
                    int bid = packRes.getIdentifier("iconback", "drawable", PACK);
                    if (bid != 0) { Drawable bk = packRes.getDrawable(bid, null); bk.setBounds(0, 0, 96, 96); bk.draw(cv); }
                    d.setBounds(26, 26, 70, 70); d.draw(cv);
                } else { d.setBounds(0, 0, 96, 96); d.draw(cv); }
                ByteArrayOutputStream o = new ByteArrayOutputStream();
                bm.compress(Bitmap.CompressFormat.PNG, 100, o);
                return "data:image/png;base64," + Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP);
            } catch (Exception e) { return ""; }
        }
        @JavascriptInterface public void launch(String pkg, String cls) {
            try {
                Intent i = new Intent(Intent.ACTION_MAIN); i.addCategory(Intent.CATEGORY_LAUNCHER);
                i.setComponent(new ComponentName(pkg, cls));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
                startActivity(i);
            } catch (Exception e) { js("window.__toxinToast&&__toxinToast('Could not open that app')"); }
        }
        @JavascriptInterface public void appInfo(String pkg) {
            try { Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg)); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); } catch (Exception e) { }
        }
    }

    /* Toxin OS icon pack (me.toxin.icons): assets/toxin-icons.txt maps c:component, p:package or l:label to a drawable */
    static final String PACK = "me.toxin.icons";
    android.content.res.Resources packRes; HashMap<String, String> packMap; boolean packTried;
    synchronized void loadPack() {
        if (packTried) return; packTried = true;
        try {
            android.content.Context c = createPackageContext(PACK, 0);
            HashMap<String, String> m = new HashMap<String, String>();
            java.io.BufferedReader r = new java.io.BufferedReader(new java.io.InputStreamReader(c.getAssets().open("toxin-icons.txt"), "UTF-8"));
            String line; while ((line = r.readLine()) != null) { int t = line.indexOf('\t'); if (t > 0) m.put(line.substring(0, t), line.substring(t + 1)); }
            r.close(); packMap = m; packRes = c.getResources();
        } catch (Exception e) { packRes = null; }
    }

    /* documents opened or shared from other apps (Docs & Sheets) */
    String pendingName, pendingB64;
    static byte[] readAll(InputStream in, int cap) throws java.io.IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] buf = new byte[65536]; int n, t = 0;
        while ((n = in.read(buf)) > 0) { t += n; if (t > cap) return null; o.write(buf, 0, n); }
        return o.toByteArray();
    }
    boolean takeFile(Intent i) {
        if (i == null) return false;
        Uri u = null;
        if (Intent.ACTION_VIEW.equals(i.getAction())) u = i.getData();
        else if (Intent.ACTION_SEND.equals(i.getAction())) u = (Uri) i.getParcelableExtra(Intent.EXTRA_STREAM);
        if (u == null || !("content".equals(u.getScheme()) || "file".equals(u.getScheme()))) return false;
        try {
            String name = u.getLastPathSegment();
            Cursor c = getContentResolver().query(u, new String[]{android.provider.OpenableColumns.DISPLAY_NAME}, null, null, null);
            if (c != null) { if (c.moveToFirst() && !c.isNull(0)) name = c.getString(0); c.close(); }
            InputStream in = getContentResolver().openInputStream(u);
            byte[] d = readAll(in, 40 * 1024 * 1024); in.close();
            if (d == null) { js("window.__toxinToast&&__toxinToast('That file is too big (over 40 MB)')"); return false; }
            pendingName = name == null ? "document" : name; pendingB64 = Base64.encodeToString(d, Base64.NO_WRAP);
            return true;
        } catch (Exception e) { return false; }
    }
}
