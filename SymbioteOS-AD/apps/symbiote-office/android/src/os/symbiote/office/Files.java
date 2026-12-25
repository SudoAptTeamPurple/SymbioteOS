package os.symbiote.office;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.provider.OpenableColumns;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.zip.CRC32;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The phone's side of the library. Android hands out folders and files one by one after someone picks
 * them; the ids of files are the addresses it gives. The Symbiote OS vault stays off the phone.
 */
class Files {
  static final List<String> VAULTS = Arrays.asList("colony", "work"), NAMES = Arrays.asList("Symbiote Colony", "Work/Personal");
  static final List<String> TYPES = Arrays.asList("docx", "md", "markdown", "txt", "html", "htm", "xlsx", "xlsm", "csv", "tsv", "pdf");
  private static final int MOST = 3000, DEEP = 8, LARGEST = 100000000;
  private static final int BOTH = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
  private final Context context;
  private final ContentResolver resolver;
  private final SharedPreferences prefs;
  private final File drafts;
  private final Set<String> granted = new HashSet<String>(), fresh = new HashSet<String>();

  Files(Context c) {
    context = c;
    resolver = c.getContentResolver();
    prefs = c.getSharedPreferences("library", Context.MODE_PRIVATE);
    drafts = new File(c.getFilesDir(), "unsaved");
    drafts.mkdirs();
  }

  static String type(String name) { int dot = name.lastIndexOf('.'); return dot < 0 ? "" : name.substring(dot + 1).toLowerCase(Locale.ROOT); }
  static boolean known(String name) { return !name.startsWith(".") && !name.startsWith("~$") && TYPES.contains(type(name)); }

  // ---------- vaults ----------
  private Uri folder(String vault) {
    String kept = prefs.getString("folder." + vault, null);
    if (kept == null) return null;
    for (UriPermission p : resolver.getPersistedUriPermissions()) if (p.getUri().toString().equals(kept) && p.isReadPermission()) return p.getUri();
    return null; // Android took the folder back
  }
  JSONArray vaults() throws JSONException {
    JSONArray out = new JSONArray();
    for (int i = 0; i < VAULTS.size(); i++) { Uri f = folder(VAULTS.get(i)); out.put(new JSONObject().put("id", VAULTS.get(i)).put("name", NAMES.get(i)).put("folder", f != null).put("label", f == null ? "" : label(f))); }
    return out;
  }
  private static String label(Uri tree) { String id = DocumentsContract.getTreeDocumentId(tree); return id.startsWith("primary:") ? "Phone/" + id.substring(8) : id.substring(id.indexOf(':') + 1); }
  void setFolder(String vault, Uri tree) throws IOException {
    if (!VAULTS.contains(vault)) throw new IOException("Unknown vault.");
    for (String other : VAULTS) if (!other.equals(vault) && tree.equals(folder(other))) throw new IOException("That folder already belongs to " + NAMES.get(VAULTS.indexOf(other)) + ". Each vault needs its own.");
    resolver.takePersistableUriPermission(tree, BOTH);
    Uri old = folder(vault);
    prefs.edit().putString("folder." + vault, tree.toString()).apply();
    if (old != null && !old.equals(tree)) try { resolver.releasePersistableUriPermission(old, BOTH); } catch (SecurityException e) { /* already gone */ }
  }
  /** The vault whose folder holds the file; the deepest one when folders lie in each other. */
  String vaultOf(Uri file) {
    if (!DocumentsContract.isDocumentUri(context, file)) return null;
    String id = DocumentsContract.getDocumentId(file), best = null;
    int length = -1;
    for (String v : VAULTS) {
      Uri tree = folder(v);
      if (tree == null || !tree.getAuthority().equals(file.getAuthority())) continue;
      String top = DocumentsContract.getTreeDocumentId(tree);
      if ((id.equals(top) || id.startsWith(top.endsWith(":") || top.endsWith("/") ? top : top + "/")) && top.length() > length) { best = v; length = top.length(); }
    }
    return best;
  }

  // ---------- the list ----------
  JSONObject list(String vault) throws IOException, JSONException {
    Uri tree = folder(vault);
    JSONArray files = new JSONArray();
    JSONObject out = new JSONObject().put("files", files).put("more", false);
    if (tree == null) return out;
    Set<String> skip = new HashSet<String>();
    for (String v : VAULTS) if (!v.equals(vault) && folder(v) != null) skip.add(DocumentsContract.getTreeDocumentId(folder(v)));
    try { walk(tree, DocumentsContract.getTreeDocumentId(tree), "", 0, skip, stars(), out); }
    catch (RuntimeException e) { throw new IOException("The folder can’t be read any more. Choose it again."); }
    return out;
  }
  private void walk(Uri tree, String id, String path, int deep, Set<String> skip, Set<String> stars, JSONObject out) throws JSONException {
    JSONArray files = out.getJSONArray("files");
    java.util.ArrayList<String[]> folders = new java.util.ArrayList<String[]>();
    Cursor c = resolver.query(DocumentsContract.buildChildDocumentsUriUsingTree(tree, id), new String[] {Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE, Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED}, null, null, null);
    if (c == null) return;
    try {
      while (c.moveToNext()) {
        String child = c.getString(0), name = c.getString(1);
        if (name == null || name.startsWith(".")) continue;
        if (Document.MIME_TYPE_DIR.equals(c.getString(2))) { if (deep < DEEP && !skip.contains(child)) folders.add(new String[] {child, name}); continue; }
        if (!known(name)) continue;
        if (files.length() >= MOST) { out.put("more", true); return; }
        String uri = DocumentsContract.buildDocumentUriUsingTree(tree, child).toString();
        files.put(new JSONObject().put("id", uri).put("name", name).put("size", c.getLong(3)).put("time", c.getLong(4)).put("folder", path).put("star", stars.contains(uri)));
      }
    } finally { c.close(); }
    for (String[] f : folders) walk(tree, f[0], path.isEmpty() ? f[1] : path + "/" + f[1], deep + 1, skip, stars, out);
  }

  // ---------- recent files and favorites ----------
  private JSONArray kept(String key) { try { return new JSONArray(prefs.getString(key, "[]")); } catch (JSONException e) { return new JSONArray(); } }
  private Set<String> stars() { Set<String> out = new HashSet<String>(); JSONArray a = kept("stars"); for (int i = 0; i < a.length(); i++) out.add(a.optString(i)); return out; }
  void star(String id, boolean on) { Set<String> s = stars(); if (on) s.add(id); else s.remove(id); prefs.edit().putString("stars", new JSONArray(s).toString()).apply(); }
  private void touch(Uri file, String name) throws JSONException {
    String id = file.toString();
    if (!lasting(file)) return;
    JSONArray old = kept("recent"), now = new JSONArray().put(new JSONObject().put("id", id).put("name", name).put("time", System.currentTimeMillis()));
    for (int i = 0; i < old.length() && now.length() < 60; i++) if (!id.equals(old.getJSONObject(i).optString("id"))) now.put(old.get(i));
    prefs.edit().putString("recent", now.toString()).apply();
  }
  JSONArray recent() throws JSONException {
    JSONArray out = new JSONArray(), all = kept("recent");
    Set<String> stars = stars();
    for (int i = 0; i < all.length(); i++) {
      JSONObject r = all.getJSONObject(i);
      Uri file = Uri.parse(r.getString("id"));
      String name = lasting(file) ? name(file) : null;
      if (name != null) out.put(new JSONObject(r.toString()).put("name", name).put("vault", vaultOf(file)).put("folder", "").put("star", stars.contains(r.getString("id"))));
    }
    return out;
  }

  // ---------- which files the page may reach ----------
  /** Someone picked this file, or another app handed it over. */
  String grant(Uri file, int flags) throws IOException {
    if (!"content".equals(file.getScheme()) || file.getAuthority() == null || (file.getAuthority() + ".").startsWith(context.getPackageName() + ".")) throw new IOException("This file can’t be opened from there.");
    if ((flags & Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION) != 0) try { resolver.takePersistableUriPermission(file, flags & BOTH); } catch (SecurityException e) { /* only for now */ }
    granted.add(file.toString());
    return file.toString();
  }
  /** A new file from Android's save window: until it is written it may be taken back. */
  JSONObject target(Uri file, int flags) throws IOException, JSONException { String id = grant(file, flags); fresh.add(id); return new JSONObject().put("id", id).put("name", name(file)).put("vault", vaultOf(file)); }
  void untarget(String id) { if (fresh.remove(id)) try { Uri file = Uri.parse(id); if (size(file) == 0) DocumentsContract.deleteDocument(resolver, file); } catch (Exception e) { /* an empty file stays */ } }
  private boolean lasting(Uri file) {
    if (vaultOf(file) != null && file.getPathSegments().contains("tree")) return true;
    for (UriPermission p : resolver.getPersistedUriPermissions()) if (p.getUri().equals(file)) return true;
    return false;
  }
  private Uri allowed(String id) throws IOException { Uri file = Uri.parse(id); if (!granted.contains(id) && !lasting(file)) throw new IOException("Open this file with “Open a file” first."); return file; }
  private String name(Uri file) {
    try {
      Cursor c = resolver.query(file, new String[] {OpenableColumns.DISPLAY_NAME}, null, null, null);
      if (c == null) return null;
      try { return c.moveToFirst() ? c.getString(0) : null; } finally { c.close(); }
    } catch (RuntimeException e) { return null; }
  }
  private long size(Uri file) throws IOException { ParcelFileDescriptor f = resolver.openFileDescriptor(file, "r"); if (f == null) return -1; try { return f.getStatSize(); } finally { f.close(); } }
  private boolean writable(Uri file) {
    if (context.checkCallingOrSelfUriPermission(file, Intent.FLAG_GRANT_WRITE_URI_PERMISSION) != PackageManager.PERMISSION_GRANTED) return false;
    if (!DocumentsContract.isDocumentUri(context, file)) return true;
    try {
      Cursor c = resolver.query(file, new String[] {Document.COLUMN_FLAGS}, null, null, null);
      if (c == null) return false;
      try { return c.moveToFirst() && (c.getInt(0) & Document.FLAG_SUPPORTS_WRITE) != 0; } finally { c.close(); }
    } catch (RuntimeException e) { return false; }
  }

  // ---------- reading and saving ----------
  static byte[] all(InputStream in) throws IOException {
    if (in == null) throw new IOException("The file could not be opened.");
    try {
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      byte[] part = new byte[65536];
      for (int n; (n = in.read(part)) > 0;) { out.write(part, 0, n); if (out.size() > LARGEST) throw new IOException("This file is too large to open on the phone."); }
      return out.toByteArray();
    } finally { in.close(); }
  }
  private byte[] bytes(Uri file) throws IOException { try { return all(resolver.openInputStream(file)); } catch (FileNotFoundException e) { throw new IOException("This file is no longer there."); } catch (SecurityException e) { throw new IOException("Android no longer lets this app open the file. Open it again with “Open a file”."); } }
  static String stamp(byte[] b) { CRC32 c = new CRC32(); c.update(b); return Long.toHexString(c.getValue()) + "-" + b.length; }

  /** @param got one place for the bytes, which go to the page on their own */
  JSONObject read(String id, byte[][] got) throws IOException, JSONException {
    Uri file = allowed(id);
    String name = name(file);
    if (name == null) name = String.valueOf(file.getLastPathSegment());
    if (!TYPES.contains(type(name))) name = withType(name, resolver.getType(file));
    if (!TYPES.contains(type(name))) throw new IOException("This app can’t open this kind of file.");
    got[0] = bytes(file);
    touch(file, name);
    return new JSONObject().put("name", name).put("vault", vaultOf(file)).put("stamp", stamp(got[0])).put("readonly", !writable(file));
  }
  /** Other apps sometimes hand over files without the end of their name. */
  static String withType(String name, String mime) {
    String[][] ends = {{"application/pdf", ".pdf"}, {"text/csv", ".csv"}, {"text/comma-separated-values", ".csv"}, {"text/tab-separated-values", ".tsv"}, {"text/markdown", ".md"}, {"text/html", ".html"}, {"text/plain", ".txt"}, {"application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".docx"}, {"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ".xlsx"}};
    for (String[] e : ends) if (e[0].equals(mime)) return name + e[1];
    return name;
  }
  JSONObject write(String id, byte[] bytes, String stamp) throws IOException, JSONException {
    Uri file = allowed(id);
    if (stamp != null && !stamp.equals(stamp(bytes(file)))) return new JSONObject().put("changed", true);
    put(file, bytes);
    fresh.remove(id);
    String name = name(file);
    if (name != null) touch(file, name);
    return new JSONObject().put("stamp", stamp(bytes));
  }
  private void put(Uri file, byte[] bytes) throws IOException {
    try {
      OutputStream out = resolver.openOutputStream(file, "wt");
      if (out == null) throw new IOException("The file could not be saved.");
      try { out.write(bytes); } finally { out.close(); }
    } catch (SecurityException e) { throw new IOException("Android does not let this app change the file. Save a copy instead."); }
    catch (FileNotFoundException e) { throw new IOException("This file is no longer there. Save a copy instead."); }
    if (!Arrays.equals(bytes, bytes(file))) throw new IOException("The file was not written completely. Your changes are still open here: save a copy.");
  }
  JSONObject create(String vault, String name, byte[] bytes) throws IOException, JSONException {
    Uri tree = folder(vault);
    if (tree == null) throw new IOException("Choose the vault’s folder first.");
    if (!known(name) || name.contains("/") || name.contains("\\")) throw new IOException("Use another name.");
    String top = DocumentsContract.getTreeDocumentId(tree), stem = name.substring(0, name.lastIndexOf('.')), end = name.substring(name.lastIndexOf('.'));
    Set<String> there = new HashSet<String>();
    try {
      Cursor c = resolver.query(DocumentsContract.buildChildDocumentsUriUsingTree(tree, top), new String[] {Document.COLUMN_DISPLAY_NAME}, null, null, null);
      if (c != null) try { while (c.moveToNext()) if (c.getString(0) != null) there.add(c.getString(0).toLowerCase(Locale.ROOT)); } finally { c.close(); }
      String free = name;
      for (int n = 2; there.contains(free.toLowerCase(Locale.ROOT)); n++) free = stem + " (" + n + ")" + end;
      // This general type keeps Android from adding an ending of its own.
      Uri file = DocumentsContract.createDocument(resolver, DocumentsContract.buildDocumentUriUsingTree(tree, top), "application/octet-stream", free);
      if (file == null) throw new IOException("The file could not be made in that folder.");
      put(file, bytes);
      String now = name(file);
      touch(file, now == null ? free : now);
      return new JSONObject().put("id", file.toString()).put("name", now == null ? free : now).put("stamp", stamp(bytes));
    } catch (SecurityException e) { throw new IOException("Android no longer lets this app use the folder. Choose it again."); }
    catch (FileNotFoundException e) { throw new IOException("The folder is no longer there. Choose it again."); }
  }

  // ---------- unsaved work ----------
  private File draft(String key, String end) throws IOException { if (!key.matches("[\\w-]{5,40}")) throw new IOException("Unknown draft."); return new File(drafts, key + end); }
  private static void keep(File to, byte[] bytes) throws IOException {
    File part = new File(to.getPath() + ".part");
    FileOutputStream out = new FileOutputStream(part);
    try { out.write(bytes); out.getFD().sync(); } finally { out.close(); }
    if (!part.renameTo(to)) throw new IOException("The change could not be kept.");
  }
  JSONArray draftList() throws JSONException {
    JSONArray out = new JSONArray();
    File[] all = drafts.listFiles();
    if (all != null) for (File f : all) if (f.getName().endsWith(".json")) try { JSONObject m = new JSONObject(new String(all(new FileInputStream(f)), "UTF-8")); out.put(new JSONObject().put("key", f.getName().substring(0, f.getName().length() - 5)).put("name", m.getString("name")).put("time", m.getLong("time"))); } catch (Exception e) { /* half written: skip */ }
    return out;
  }
  void saveDraft(String key, JSONObject meta, byte[] bytes) throws IOException, JSONException { keep(draft(key, ".bin"), bytes); keep(draft(key, ".json"), meta.put("time", System.currentTimeMillis()).toString().getBytes("UTF-8")); }
  JSONObject readDraft(String key, byte[][] got) throws IOException, JSONException {
    JSONObject meta = new JSONObject(new String(all(new FileInputStream(draft(key, ".json"))), "UTF-8"));
    got[0] = all(new FileInputStream(draft(key, ".bin")));
    if (meta.isNull("id") || name(Uri.parse(meta.getString("id"))) == null) meta.put("id", JSONObject.NULL);
    return new JSONObject().put("meta", meta);
  }
  void dropDraft(String key) throws IOException { draft(key, ".json").delete(); draft(key, ".bin").delete(); }
  Uri shared(String id) throws IOException { return allowed(id); }
}
