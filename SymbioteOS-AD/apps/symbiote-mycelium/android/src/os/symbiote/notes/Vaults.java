package os.symbiote.notes;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The phone's vault folders and everything the page may do in them. Every path is checked here, as in desktop/vaults.js. */
final class Vaults {
  static final int MAX_NOTE = 4 << 20, MAX_PICTURE = 16 << 20, MAX_FILES = 20000;
  private static final Map<String, String> PICTURE = new HashMap<String, String>();
  static { for (String p : "png image/png,jpg image/jpeg,jpeg image/jpeg,gif image/gif,webp image/webp,svg image/svg+xml,avif image/avif".split(",")) PICTURE.put(p.split(" ")[0], p.split(" ")[1]); }
  /** Vault id to folder. The Symbiote OS vault is never in here. */
  private final Map<String, String> roots;
  Vaults(Map<String, String> roots) { this.roots = roots; }

  static String name(String v) throws IOException {
    if ("colony".equals(v)) return "Symbiote Colony";
    if ("work".equals(v)) return "Work/Personal";
    throw new IOException("Symbiote OS notes stay on the computer.");
  }
  private static String ext(String path) { return path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT); }
  static String kind(String path) { String e = ext(path); return e.equals("md") || e.equals("base") ? "note" : PICTURE.containsKey(e) ? "picture" : ""; }
  static boolean inside(String path, String root) { return path.equals(root) || path.startsWith(root + "/"); }
  static String rev(File f) { return f.lastModified() + "-" + f.length(); }

  String root(String v) throws IOException {
    String name = name(v), r = roots.get(v);
    if (r == null) throw new IOException("Choose a folder for " + name + " first.");
    return new File(r).getCanonicalPath();
  }
  private List<String> nested(String v, String root) throws IOException {
    List<String> out = new ArrayList<String>();
    for (Map.Entry<String, String> o : roots.entrySet()) { String r = new File(o.getValue()).getCanonicalPath(); if (!o.getKey().equals(v) && !r.equals(root) && inside(r, root)) out.add(r); }
    return out;
  }
  File check(String v, String path) throws IOException {
    String root = root(v);
    if (path.isEmpty() || path.indexOf('\0') >= 0) throw new IOException("That is not a place in this vault.");
    for (String p : path.split("/", -1)) if (p.isEmpty() || p.startsWith(".")) throw new IOException("That is not a place in this vault.");
    File f = new File(root, path).getCanonicalFile();
    if (!inside(f.getPath(), root) || f.getPath().equals(root)) throw new IOException("That is not a place in this vault.");
    if (f.getPath().substring(root.length()).contains("/.")) throw new IOException("Hidden files are not part of the vault.");
    for (String other : nested(v, root)) if (inside(f.getPath(), other)) throw new IOException("That folder belongs to another vault.");
    return f;
  }
  private File checkNote(String v, String path) throws IOException { if (!kind(path).equals("note")) throw new IOException("Only notes can be opened here."); return check(v, path); }

  // ---------- reading ----------
  interface Each { void file(String path, File f) throws JSONException; void folder(String path); }
  void walk(String v, Each each) throws IOException, JSONException {
    File root = new File(root(v));
    if (!root.isDirectory()) throw new IOException("The folder of this vault is missing.");
    walk(root, "", 0, nested(v, root.getPath()), each, new int[1]);
  }
  private void walk(File dir, String rel, int depth, List<String> skip, Each each, int[] count) throws IOException, JSONException {
    File[] files = dir.listFiles();
    if (files == null || depth > 20) return;
    for (File f : files) {
      if (f.getName().startsWith(".") || Files.isSymbolicLink(f.toPath())) continue;
      String path = rel.isEmpty() ? f.getName() : rel + "/" + f.getName();
      if (f.isDirectory()) { if (skip.contains(f.getPath())) continue; each.folder(path); walk(f, path, depth + 1, skip, each, count); }
      else if (!kind(path).isEmpty() && count[0]++ < MAX_FILES) each.file(path, f);
    }
  }
  JSONObject list(String v) throws IOException, JSONException {
    final JSONArray files = new JSONArray(), folders = new JSONArray();
    walk(v, new Each() {
      @Override public void file(String path, File f) throws JSONException { files.put(new JSONObject().put("path", path).put("rev", rev(f)).put("time", f.lastModified()).put("size", f.length())); }
      @Override public void folder(String path) { folders.put(path); }
    });
    return new JSONObject().put("files", files).put("folders", folders);
  }
  static byte[] bytes(InputStream in, int max) throws IOException {
    try {
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      byte[] b = new byte[32768];
      for (int n; (n = in.read(b)) > 0;) { out.write(b, 0, n); if (out.size() > max) throw new IOException("That file is too large."); }
      return out.toByteArray();
    } finally { in.close(); }
  }
  static String text(File f) throws IOException { return new String(bytes(new FileInputStream(f), MAX_NOTE), "UTF-8"); }
  JSONObject read(String v, JSONArray paths) throws JSONException {
    JSONObject out = new JSONObject();
    for (int i = 0; i < paths.length(); i++) {
      String path = paths.getString(i);
      try { File f = checkNote(v, path); if (f.isFile() && f.length() <= MAX_NOTE) { String rev = rev(f); out.put(path, new JSONObject().put("text", text(f)).put("rev", rev)); } } catch (IOException gone) { /* deleted since it was listed */ }
    }
    return out;
  }
  /** The type and the bytes of a picture. */
  Object[] picture(String v, String path) throws IOException {
    File f = check(v, path);
    String type = PICTURE.get(ext(path));
    if (type == null) throw new IOException("That picture cannot be shown.");
    return new Object[] {type, bytes(new FileInputStream(f), MAX_PICTURE)};
  }

  // ---------- writing ----------
  private static void parent(File f) throws IOException { File p = f.getParentFile(); if (!p.isDirectory() && !p.mkdirs() && !p.isDirectory()) throw new IOException("The folder could not be made."); }
  private static String put(File target, byte[] data) throws IOException {
    parent(target);
    File temp = new File(target.getParentFile(), "." + Long.toString(System.nanoTime(), 36) + ".tmp");
    try {
      FileOutputStream out = new FileOutputStream(temp);
      try { out.write(data); out.getFD().sync(); } finally { out.close(); }
      Files.move(temp.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE); // the old note or the new one, never half
    } finally { temp.delete(); }
    return rev(target);
  }
  /** `rev` is the version the page last saw, or null for a new note. A newer file is never written over. */
  synchronized JSONObject write(String v, String path, String text, String rev) throws IOException, JSONException {
    File f = checkNote(v, path);
    byte[] data = text.getBytes("UTF-8");
    if (data.length > MAX_NOTE) throw new IOException("This note is too large to save.");
    if (rev == null && f.exists()) throw new IOException("A note with that name is already there.");
    if (rev != null && f.exists() && !rev(f).equals(rev)) return new JSONObject().put("changed", true).put("text", text(f)).put("rev", rev(f));
    return new JSONObject().put("rev", put(f, data));
  }
  synchronized String addPicture(String v, String path, byte[] data) throws IOException {
    File f = check(v, path);
    if (!kind(path).equals("picture") || ext(path).equals("svg") || data.length > MAX_PICTURE) throw new IOException("That picture cannot be added.");
    if (f.exists()) throw new IOException("A picture with that name is already there.");
    return put(f, data);
  }
  boolean folder(String v, String path) throws IOException { File f = check(v, path); if (!f.isDirectory() && !f.mkdirs()) throw new IOException("The folder could not be made."); return true; }
  synchronized boolean move(String v, String from, String to) throws IOException {
    File a = check(v, from), b = check(v, to);
    if (!a.exists()) throw new IOException("That note is not here any more.");
    if (a.isFile() && !kind(from).equals(kind(to))) throw new IOException("The end of the file name has to stay the same.");
    if (inside(b.getPath(), a.getPath()) && !a.equals(b)) throw new IOException("A folder cannot move into itself.");
    // The phone's storage does not tell a from A, so a new name can find the note itself.
    if (b.exists() && !Files.isSameFile(a.toPath(), b.toPath())) throw new IOException("Something with that name is already there.");
    parent(b);
    Files.move(a.toPath(), b.toPath(), StandardCopyOption.ATOMIC_MOVE);
    return true;
  }
  /** Mark a note's reminder done. false when the note has none (any more). */
  synchronized boolean done(String v, String path, long now) throws IOException {
    File f = checkNote(v, path);
    if (!f.isFile()) return false;
    String text = text(f), next = Remind.done(text, now);
    if (next.equals(text)) return false;
    put(f, next.getBytes("UTF-8"));
    return true;
  }

  // ---------- the bin: <vault>/.trash/<time>/<name>, with the old place in .path ----------
  synchronized boolean trash(String v, String path) throws IOException {
    File f = check(v, path), bin = new File(root(v), ".trash");
    if (!f.exists()) throw new IOException("That note is not here any more.");
    long id = System.currentTimeMillis();
    while (new File(bin, String.valueOf(id)).exists()) id++;
    File slot = new File(bin, String.valueOf(id));
    put(new File(slot, ".path"), path.getBytes("UTF-8"));
    Files.move(f.toPath(), new File(slot, f.getName()).toPath(), StandardCopyOption.ATOMIC_MOVE);
    return true;
  }
  private static File content(File slot) { File[] in = slot.listFiles(); if (in != null) for (File f : in) if (!f.getName().equals(".path")) return f; return null; }
  JSONArray bin(String v) throws IOException, JSONException {
    File[] slots = new File(root(v), ".trash").listFiles();
    List<JSONObject> list = new ArrayList<JSONObject>();
    if (slots != null) {
      java.util.Arrays.sort(slots, java.util.Collections.reverseOrder());
      for (File s : slots) { File f = s.getName().matches("\\d+") ? content(s) : null; if (f != null) list.add(new JSONObject().put("id", s.getName()).put("name", f.getName().replaceFirst("(?i)\\.md$", "")).put("time", Long.parseLong(s.getName()))); }
    }
    return new JSONArray(list);
  }
  synchronized String restore(String v, String id) throws IOException {
    if (!id.matches("\\d+")) throw new IOException("That is not in the bin.");
    File slot = new File(root(v), ".trash/" + id), f = content(slot);
    if (f == null) throw new IOException("That is not in the bin any more.");
    String path = text(new File(slot, ".path")), name = path;
    int dot = f.isFile() ? path.lastIndexOf('.') : path.length();
    for (int n = 2; check(v, name).exists(); n++) name = path.substring(0, dot) + " " + n + path.substring(dot);
    File to = check(v, name);
    parent(to);
    Files.move(f.toPath(), to.toPath(), StandardCopyOption.ATOMIC_MOVE);
    delete(slot);
    return name;
  }
  synchronized boolean emptyBin(String v) throws IOException { delete(new File(root(v), ".trash")); return true; }
  private static void delete(File f) throws IOException {
    if (Files.isDirectory(f.toPath(), LinkOption.NOFOLLOW_LINKS)) { File[] in = f.listFiles(); if (in != null) for (File c : in) delete(c); }
    Files.deleteIfExists(f.toPath());
  }

  /** Every note reminder in one vault, straight from the files, for when another app changed them. */
  JSONArray reminders(final String v) throws IOException, JSONException {
    final JSONArray out = new JSONArray();
    walk(v, new Each() {
      @Override public void folder(String path) {}
      @Override public void file(String path, File f) throws JSONException {
        if (!ext(path).equals("md") || path.matches("(?i)(\\d+\\.\\s*)?templates/.*")) return;
        try {
          byte[] b = new byte[16384]; // properties are at the top
          FileInputStream in = new FileInputStream(f);
          int n = 0, r;
          try { while (n < b.length && (r = in.read(b, n, b.length - n)) > 0) n += r; } finally { in.close(); }
          Remind m = Remind.of(new String(b, 0, n, "UTF-8"));
          if (m != null) out.put(new JSONObject().put("v", v).put("path", path).put("title", f.getName().replaceFirst("(?i)\\.md$", "")).put("at", m.at.getTimeInMillis()).put("repeat", m.repeat));
        } catch (IOException skip) { /* cannot be read now */ }
      }
    });
    return out;
  }
}
