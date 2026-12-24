package os.symbiote.office;

import static org.junit.Assert.*;

import android.content.ComponentName;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ProviderInfo;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import java.io.*;
import org.json.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowPackageManager;

/** A pretend phone storage: the same kind of ids and addresses as Android's own. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34, manifest = Config.NONE)
public class FilesTest {
  static final String HOST = "com.android.externalstorage.documents";
  static File root;
  /** Answers the same calls as Android's storage. (Robolectric can't run a DocumentsProvider itself.) */
  public static class Storage extends ContentProvider {
    static File at(String id) { return new File(root, id.substring("primary:".length())); }
    static String id(File f) { return "primary:" + root.toPath().relativize(f.toPath()); }
    static final String[] ALL = {Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE, Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED, Document.COLUMN_FLAGS};
    @Override public boolean onCreate() { return true; }
    @Override public Cursor query(Uri uri, String[] want, String a, String[] b, String c) {
      File f = at(DocumentsContract.getDocumentId(uri));
      MatrixCursor out = new MatrixCursor(want == null ? ALL : want);
      for (File x : uri.getLastPathSegment().equals("children") ? f.listFiles() : new File[] {f}) out.newRow().add(Document.COLUMN_DOCUMENT_ID, id(x)).add(Document.COLUMN_DISPLAY_NAME, x.getName()).add(Document.COLUMN_MIME_TYPE, x.isDirectory() ? Document.MIME_TYPE_DIR : "application/octet-stream").add(Document.COLUMN_SIZE, x.length()).add(Document.COLUMN_LAST_MODIFIED, x.lastModified()).add(Document.COLUMN_FLAGS, Document.FLAG_SUPPORTS_WRITE);
      return out;
    }
    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException { return ParcelFileDescriptor.open(at(DocumentsContract.getDocumentId(uri)), ParcelFileDescriptor.parseMode(mode)); }
    @Override public Bundle call(String method, String arg, Bundle in) {
      Uri uri = in.getParcelable("uri"); File f = at(DocumentsContract.getDocumentId(uri)); Bundle out = new Bundle();
      if (method.equals("android:deleteDocument")) f.delete();
      if (method.equals("android:createDocument")) try { File made = new File(f, in.getString(Document.COLUMN_DISPLAY_NAME)); if (!made.createNewFile()) throw new IllegalStateException("exists"); out.putParcelable("uri", DocumentsContract.buildDocumentUriUsingTree(uri, id(made))); } catch (IOException e) { throw new IllegalStateException(e); }
      return out;
    }
    @Override public String getType(Uri u) { return "application/octet-stream"; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String a, String[] b) { return 0; }
    @Override public int update(Uri u, ContentValues v, String a, String[] b) { return 0; }
  }

  Files files;
  android.content.Context app;
  static void put(String path, String text) throws IOException { File f = new File(root, path); f.getParentFile().mkdirs(); try (FileOutputStream o = new FileOutputStream(f)) { o.write(text.getBytes("UTF-8")); } }
  static String get(String path) throws IOException { return new String(Files.all(new FileInputStream(new File(root, path))), "UTF-8"); }
  static Uri tree(String path) { return DocumentsContract.buildTreeDocumentUri(HOST, "primary:" + path); }

  @Before public void start() throws Exception {
    root = java.nio.file.Files.createTempDirectory("phone").toFile();
    put("Work/plan.docx", "d"); put("Work/deep/list.csv", "a,b"); put("Work/photo.jpg", "x"); put("Work/.hidden.md", "x"); put("Colony/c.md", "c"); put("Elsewhere/e.txt", "e");
    app = RuntimeEnvironment.getApplication();
    ProviderInfo info = new ProviderInfo(); info.authority = HOST; info.exported = true; info.grantUriPermissions = true; info.packageName = "com.android.externalstorage"; info.name = Storage.class.getName();
    Robolectric.buildContentProvider(Storage.class).create(info);
    ShadowPackageManager pm = Shadows.shadowOf(app.getPackageManager()); pm.addOrUpdateProvider(info);
    pm.addIntentFilterForProvider(new ComponentName(info.packageName, info.name), new IntentFilter(DocumentsContract.PROVIDER_INTERFACE));
    files = new Files(app);
    files.setFolder("work", tree("Work")); files.setFolder("colony", tree("Colony"));
  }

  @Test public void listsOnlyWhatTheAppOpens() throws Exception {
    JSONArray l = files.list("work").getJSONArray("files");
    assertEquals(2, l.length());
    JSONObject deep = l.getJSONObject(0).getString("name").equals("list.csv") ? l.getJSONObject(0) : l.getJSONObject(1);
    assertEquals("deep", deep.getString("folder"));
    assertEquals("work", files.vaultOf(Uri.parse(deep.getString("id"))));
    assertEquals("Phone/Work", files.vaults().getJSONObject(1).getString("label"));
    files.star(deep.getString("id"), true); int stars = 0; l = files.list("work").getJSONArray("files"); for (int i = 0; i < 2; i++) if (l.getJSONObject(i).getBoolean("star")) stars++; assertEquals(1, stars);
  }
  @Test public void savesAndNoticesOtherChanges() throws Exception {
    byte[][] got = new byte[1][];
    String id = files.list("colony").getJSONArray("files").getJSONObject(0).getString("id");
    JSONObject f = files.read(id, got);
    assertEquals("c", new String(got[0])); assertEquals("colony", f.getString("vault"));
    String stamp = files.write(id, "longer text".getBytes(), f.getString("stamp")).getString("stamp");
    files.write(id, "x".getBytes(), stamp); assertEquals("x", get("Colony/c.md"));
    put("Colony/c.md", "other"); assertTrue(files.write(id, "y".getBytes(), stamp).getBoolean("changed")); assertEquals("other", get("Colony/c.md"));
    assertEquals(1, files.recent().length());
  }
  @Test public void newFilesNeverReplaceOld() throws Exception {
    assertEquals("plan (2).docx", files.create("work", "plan.docx", "n".getBytes()).getString("name")); assertEquals("d", get("Work/plan.docx")); assertEquals("n", get("Work/plan (2).docx"));
    for (String bad : new String[] {"../x.md", ".x.md", "x.sh"}) try { files.create("work", bad, new byte[0]); fail(bad); } catch (IOException e) { /* right */ }
  }
  @Test public void reachesOnlyWhatWasPicked() throws Exception {
    Uri other = DocumentsContract.buildDocumentUri(HOST, "primary:Elsewhere/e.txt");
    try { files.read(other.toString(), new byte[1][]); fail(); } catch (IOException e) { assertTrue(e.getMessage().contains("Open a file")); }
    byte[][] got = new byte[1][];
    JSONObject f = files.read(files.grant(other, Intent.FLAG_GRANT_READ_URI_PERMISSION), got); assertEquals("e", new String(got[0])); assertTrue(f.isNull("vault"));
    for (String bad : new String[] {"file:///data/data/os.symbiote.office/shared_prefs/library.xml", "content://" + app.getPackageName() + ".x/1"}) try { files.grant(Uri.parse(bad), 0); fail(bad); } catch (IOException e) { /* right */ }
    try { files.setFolder("work", tree("Colony")); fail(); } catch (IOException e) { assertTrue(e.getMessage().contains("already belongs")); }
  }
  @Test public void takesBackAnEmptyNewFile() throws Exception {
    put("Elsewhere/new.md", ""); String id = files.target(DocumentsContract.buildDocumentUri(HOST, "primary:Elsewhere/new.md"), 0).getString("id"); files.untarget(id); assertFalse(new File(root, "Elsewhere/new.md").exists());
    String kept = files.grant(DocumentsContract.buildDocumentUri(HOST, "primary:Elsewhere/e.txt"), 0); files.untarget(kept); assertTrue(new File(root, "Elsewhere/e.txt").exists());
  }
  @Test public void keepsUnsavedWork() throws Exception {
    files.saveDraft("key-12345", new JSONObject().put("id", JSONObject.NULL).put("name", "Untitled.md"), "draft".getBytes()); byte[][] got = new byte[1][];
    assertEquals("Untitled.md", new Files(app).draftList().getJSONObject(0).getString("name")); assertEquals("Untitled.md", files.readDraft("key-12345", got).getJSONObject("meta").getString("name")); assertEquals("draft", new String(got[0]));
    try { files.dropDraft("../../x"); fail(); } catch (IOException e) { /* right */ } files.dropDraft("key-12345"); assertEquals(0, files.draftList().length());
  }
  @Test public void servesOnlyItsOwnPage() throws Exception {
    MainActivity a = Robolectric.buildActivity(MainActivity.class).create().get();
    for (String bad : new String[] {"https://example.org/", "file:///etc/hosts", MainActivity.PAGE + "../x", MainActivity.PAGE + "bytes/none", MainActivity.PAGE + "nothing.js"}) assertEquals(bad, 404, a.page(Uri.parse(bad)).getStatusCode());
    assertEquals("text/javascript", MainActivity.mime("pdf/pdf.worker.mjs")); assertEquals("notes.pdf", Files.withType("notes", "application/pdf"));
    JSONObject info = (JSONObject) a.answer(1, "info", new JSONArray()); assertEquals(2, info.getJSONArray("vaults").length());
    try { a.answer(2, "link", new JSONArray().put("intent://x")); fail(); } catch (IOException e) { /* right */ }
  }
}
