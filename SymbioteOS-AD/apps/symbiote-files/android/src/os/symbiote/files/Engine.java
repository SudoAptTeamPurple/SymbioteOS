package os.symbiote.files;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.AccessDeniedException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.DirectoryNotEmptyException;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.FileSystemException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.BasicFileAttributes;
import java.nio.file.attribute.FileTime;
import java.text.Normalizer;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The file engine for the phone: the same rules as desktop/src/engine.js. shared/cases.json tests both.
 * Plain Java, so the tests run without Android.
 */
final class Engine {
  static final String[] VAULTS = {"os", "colony", "work"};
  static final long DAY = 86400000L;
  private static final int MAX_HITS = 500, MAX_DEPTH = 40, MAX_TEXT = 256 * 1024, MAX_HISTORY = 200, MAX_TIDY = 5000;
  private static final List<String> SIDECARS = Arrays.asList("xmp", "aae", "srt", "vtt", "nfo");
  private static final List<String> UNFINISHED = Arrays.asList("part", "partial", "crdownload", "download", "tmp");
  private static final Pattern PART = Pattern.compile("\\.symbiote-part-[a-f0-9]{12}");
  private static final Pattern RECORD = Pattern.compile("\\d{13}-[a-f0-9]{12}");

  /** The drives of this phone. Each has its own bin, so binning a large file never copies it across. */
  interface Place { List<String> roots(); }
  /** Told how far a job is. */
  interface Tell { void at(JSONObject progress); }
  static final Tell QUIET = new Tell() { @Override public void at(JSONObject p) {} };
  private static final class Stopped extends IOException { Stopped() { super("Stopped"); } }

  private final File folder, stateFile, jobFile, historyDir;
  private final Map<String, Set<String>> kinds = new LinkedHashMap<String, Set<String>>();
  private final JSONObject folders;
  private final Place place;

  Engine(File folder, JSONObject kindLists, JSONObject folders, Place place) throws IOException, JSONException {
    this.folder = folder;
    this.folders = folders;
    this.place = place;
    stateFile = new File(folder, "state.json");
    jobFile = new File(folder, "job.json");
    historyDir = new File(folder, "history");
    historyDir.mkdirs();
    for (Iterator<String> it = kindLists.keys(); it.hasNext();) { String k = it.next(); kinds.put(k, new LinkedHashSet<String>(strings(kindLists.getJSONArray(k)))); }
    clearPart();
  }

  // ---------- names and paths ----------
  static String newId() { return UUID.randomUUID().toString().replace("-", "").substring(0, 12); }
  static List<String> strings(JSONArray a) {
    List<String> out = new ArrayList<String>();
    for (int i = 0; a != null && i < a.length(); i++) if (a.opt(i) instanceof String) out.add(a.optString(i));
    return out;
  }
  static String vaultName(String v) { return v.equals("os") ? "Symbiote OS" : v.equals("colony") ? "Symbiote Colony" : "Work/Personal"; }
  static String extension(String name) {
    int dot = name.lastIndexOf('.');
    return dot > 0 && dot < name.length() - 1 ? name.substring(dot + 1).toLowerCase(Locale.ROOT) : "";
  }
  String kindOf(String name) {
    String ext = extension(name);
    for (Map.Entry<String, Set<String>> k : kinds.entrySet()) if (k.getValue().contains(ext)) return k.getKey();
    return "other";
  }
  JSONObject kindLists() throws JSONException { JSONObject out = new JSONObject(); for (Map.Entry<String, Set<String>> k : kinds.entrySet()) out.put(k.getKey(), new JSONArray(k.getValue())); return out; }
  static String numbered(String name, int n, boolean dir) {
    int cut = dir || extension(name).isEmpty() ? name.length() : name.lastIndexOf('.');
    return name.substring(0, cut) + " (" + n + ")" + name.substring(cut);
  }
  private static int bytes(String s) { return s.getBytes(StandardCharsets.UTF_8).length; }
  static String nameProblem(String name) {
    if (name.trim().isEmpty()) return "Type a name.";
    if (name.equals(".") || name.equals("..")) return "That name is reserved.";
    if (name.indexOf('/') >= 0 || name.indexOf('\0') >= 0) return "A name cannot contain /.";
    return bytes(name) > 255 ? "That name is too long." : "";
  }
  static boolean inside(String path, String folder) { return !folder.isEmpty() && (path.equals(folder) || path.startsWith(folder.endsWith("/") ? folder : folder + "/")); }
  private static String fold(String s) { return Normalizer.normalize(s, Normalizer.Form.NFC).toLowerCase(Locale.ROOT); }
  static boolean matches(String name, String words) {
    String n = fold(name), w = fold(words).trim();
    if (w.isEmpty()) return false;
    for (String x : w.split("\\s+")) if (!n.contains(x)) return false;
    return true;
  }
  /** The same as encodeURIComponent on every part of a path. */
  static String encodePath(String p) {
    StringBuilder out = new StringBuilder();
    for (byte b : p.getBytes(StandardCharsets.UTF_8)) {
      char c = (char) (b & 0xff);
      if (c < 128 && (Character.isLetterOrDigit(c) || "-_.!~*'()/".indexOf(c) >= 0)) out.append(c); else out.append(String.format(Locale.ROOT, "%%%02X", b & 0xff));
    }
    return out.toString();
  }
  static String decodePath(String p) {
    byte[] in = p.getBytes(StandardCharsets.UTF_8), out = new byte[in.length];
    int n = 0;
    for (int i = 0; i < in.length; i++) {
      int high = in[i] == '%' && i + 2 < in.length ? Character.digit(in[i + 1], 16) : -1, low = high >= 0 ? Character.digit(in[i + 2], 16) : -1;
      if (low >= 0) { out[n++] = (byte) (high * 16 + low); i += 2; } else out[n++] = in[i];
    }
    return new String(out, 0, n, StandardCharsets.UTF_8);
  }
  static String leaf(String p) { return p.substring(p.lastIndexOf('/') + 1); }
  static String parent(String p) { int cut = p.lastIndexOf('/'); return cut <= 0 ? "/" : p.substring(0, cut); }
  static String join(String dir, String name) { return dir.endsWith("/") ? dir + name : dir + "/" + name; }
  /** The real path, also when the last parts do not exist yet, so a link cannot hide where a folder is. */
  static String real(String path) {
    String head = path, tail = "";
    for (;;) {
      try { String r = path(head).toRealPath().toString(); return tail.isEmpty() ? r : join(r, tail); } catch (IOException e) { /* go up one */ }
      String up = parent(head);
      if (up.equals(head)) return path;
      tail = tail.isEmpty() ? leaf(head) : leaf(head) + "/" + tail;
      head = up;
    }
  }
  /** Where an item itself lies: links above it are followed, the item is not. */
  static String spot(String path) { return path.equals("/") ? "/" : join(real(parent(path)), leaf(path)); }
  static String ownerOf(String path, JSONObject vaults) {
    String best = "";
    int length = -1;
    for (String v : VAULTS) {
      String f = vaults.optString(v);
      if (f.isEmpty()) continue;
      f = real(f);
      if (inside(path, f) && f.length() > length) { best = v; length = f.length(); }
    }
    return best;
  }

  private static Path path(String p) { return new File(p).toPath(); }
  private static BasicFileAttributes attributes(String p) throws IOException { return Files.readAttributes(path(p), BasicFileAttributes.class, LinkOption.NOFOLLOW_LINKS); }
  private static BasicFileAttributes lstat(String p) { try { return attributes(p); } catch (IOException e) { return null; } }
  private static boolean exists(String p) { return lstat(p) != null; }
  private static boolean isFolder(String p) { return Files.isDirectory(path(p)); }
  private static String[] names(String dir) throws IOException {
    String[] names = new File(dir).list();
    if (names == null) throw exists(dir) ? new AccessDeniedException(dir) : new NoSuchFileException(dir);
    Arrays.sort(names);
    return names;
  }
  private static String month(long ms) { return new SimpleDateFormat("yyyy-MM", Locale.ROOT).format(new Date(ms)); }
  private static SimpleDateFormat stamp() { return new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.ROOT); }
  static String why(Exception e) {
    if (e instanceof NoSuchFileException) return "It is gone";
    if (e instanceof AccessDeniedException) return "No permission";
    if (e instanceof DirectoryNotEmptyException) return "The folder is not empty";
    if (e instanceof FileAlreadyExistsException) return "Same name is already there";
    String m = e.getMessage() == null ? e.toString() : e.getMessage();
    if (e instanceof FileSystemException && ((FileSystemException) e).getReason() != null) m = ((FileSystemException) e).getReason();
    if (m.contains("ENOSPC") || m.contains("No space left")) return "The drive is full";
    if (m.contains("EPERM") || m.contains("EACCES") || m.contains("not permitted")) return "No permission";
    if (m.contains("Invalid argument")) return "This drive does not allow that name";
    return m;
  }
  private static IOException say(Exception e) { return new IOException(why(e) + "."); }

  // ---------- state ----------
  static String read(File f) throws IOException { return new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8); }
  private static JSONObject readJson(File f) { try { return new JSONObject(read(f)); } catch (IOException | JSONException e) { return null; } }
  private static void writeJson(File f, JSONObject value) throws IOException {
    File fresh = new File(f.getPath() + ".new");
    try (FileOutputStream out = new FileOutputStream(fresh)) { out.write(value.toString().getBytes(StandardCharsets.UTF_8)); out.getFD().sync(); }
    Files.move(fresh.toPath(), f.toPath(), StandardCopyOption.ATOMIC_MOVE);
  }
  synchronized JSONObject state() throws JSONException {
    JSONObject s = readJson(stateFile);
    if (s == null) s = new JSONObject();
    JSONObject v = s.optJSONObject("vaults"), view = s.optJSONObject("view"), vaults = new JSONObject();
    if (v == null) v = new JSONObject();
    if (view == null) view = new JSONObject();
    vaults.put("os", "").put("colony", v.optString("colony")).put("work", v.optString("work"));
    String sort = view.optString("sort");
    JSONArray stars = new JSONArray();
    for (String x : strings(s.optJSONArray("stars"))) if (stars.length() < 50) stars.put(x);
    return new JSONObject().put("vaults", vaults).put("stars", stars)
        .put("view", new JSONObject().put("grid", view.optBoolean("grid")).put("hidden", view.optBoolean("hidden")).put("sort", Arrays.asList("date", "size", "kind").contains(sort) ? sort : "name").put("down", view.optBoolean("down")));
  }
  private JSONObject vaults() throws JSONException { return state().getJSONObject("vaults"); }
  synchronized void setView(JSONObject change) throws IOException, JSONException {
    JSONObject s = state();
    for (String k : new String[] {"grid", "hidden", "sort", "down"}) if (change.has(k)) s.getJSONObject("view").put(k, change.get(k));
    writeJson(stateFile, s);
  }
  synchronized void star(String path, boolean on) throws IOException, JSONException {
    allowed(path);
    JSONObject s = state();
    JSONArray stars = new JSONArray();
    for (String x : strings(s.getJSONArray("stars"))) if (!x.equals(path)) stars.put(x);
    if (on) stars.put(path);
    writeJson(stateFile, s.put("stars", stars));
  }
  synchronized void setVault(String vault, String path) throws IOException, JSONException {
    if (vault.equals("os")) throw new IOException("The Symbiote OS vault stays on the computer.");
    if (!vault.equals("colony") && !vault.equals("work")) throw new IOException("Unknown vault.");
    JSONObject s = state(), vaults = s.getJSONObject("vaults");
    String target = "";
    if (!path.isEmpty()) {
      target = real(allowed(path));
      if (!isFolder(target)) throw new IOException("Choose a folder.");
      for (String r : place.roots()) if (real(r).equals(target)) throw new IOException("Choose a folder, not the whole drive.");
      for (String v : VAULTS) if (!v.equals(vault) && !vaults.optString(v).isEmpty() && real(vaults.optString(v)).equals(target)) throw new IOException("That folder is already the " + vaultName(v) + " vault.");
    }
    vaults.put(vault, target);
    writeJson(stateFile, s);
  }

  // ---------- checks ----------
  String allowed(String path) throws IOException {
    if (!path.startsWith("/") || path.indexOf('\0') >= 0) throw new IOException("That is not a full path.");
    String at = real(path);
    for (String r : place.roots()) if (inside(at, real(r))) return path;
    throw new IOException("That is not in the phone's storage.");
  }
  private List<String> several(JSONArray paths) throws IOException {
    Set<String> out = new LinkedHashSet<String>();
    for (String p : strings(paths)) out.add(spot(allowed(p)));
    if (out.isEmpty()) throw new IOException("Choose something first.");
    return new ArrayList<String>(out);
  }
  private static String goodName(String name) throws IOException { String wrong = nameProblem(name); if (!wrong.isEmpty()) throw new IOException(wrong); return name; }
  /** Drives and vault folders are not moved, renamed or binned, and neither is a folder around one. */
  private String held(String at) throws JSONException {
    JSONObject v = vaults();
    for (String id : VAULTS) {
      if (v.optString(id).isEmpty()) continue;
      String f = real(v.optString(id));
      if (inside(f, at)) return at.equals(f) ? "This is the " + vaultName(id) + " vault, so it stays here" : "The " + vaultName(id) + " vault is in here, so it stays";
    }
    for (String r : place.roots()) for (String k : new String[] {r, join(r, "Android"), join(r, ".symbiote-files/bin")}) if (inside(real(k), at)) return "The system needs this folder, so it stays";
    return "";
  }
  private Set<String> touched(String at, JSONObject v) {
    Set<String> out = new LinkedHashSet<String>();
    String owner = ownerOf(at, v);
    if (!owner.isEmpty()) out.add(owner);
    for (String id : VAULTS) if (!v.optString(id).isEmpty() && inside(real(v.optString(id)), at)) out.add(id);
    return out;
  }

  // ---------- one job at a time ----------
  private static final class Job {
    volatile boolean stop;
    int done, total;
    long bytes, all, shown;
    String name = "";
    Tell tell = QUIET;
    void tell(boolean force) throws IOException {
      if (!force && System.currentTimeMillis() - shown < 100) return;
      shown = System.currentTimeMillis();
      try { tell.at(new JSONObject().put("done", done).put("total", total).put("bytes", bytes).put("all", all).put("name", name)); } catch (JSONException e) { throw new IOException(e); }
    }
    void check() throws Stopped { if (stop) throw new Stopped(); }
  }
  private Job busy;
  private synchronized Job begin(int total, Tell tell) throws IOException {
    if (busy != null) throw new IOException("Wait until the other job is done, or stop it.");
    busy = new Job();
    busy.total = total;
    busy.tell = tell;
    return busy;
  }
  private synchronized void end() { busy = null; }
  synchronized void stop() { if (busy != null) busy.stop = true; }
  synchronized boolean isBusy() { return busy != null; }

  /** A copy grows under a hidden name. Its path is written down first, so a cut-off copy can be cleared away later. */
  private void clearPart() {
    JSONObject j = readJson(jobFile);
    String left = j == null ? "" : j.optString("part");
    if (PART.matcher(leaf(left)).matches()) wipe(left);
    jobFile.delete();
  }
  /** Deletes for good. Never follows a link. Returns false when something was left. */
  private static boolean wipe(String at) {
    BasicFileAttributes st = lstat(at);
    if (st == null) return true;
    if (st.isDirectory()) { String[] in = new File(at).list(); if (in != null) for (String n : in) wipe(join(at, n)); }
    try { Files.delete(path(at)); return true; } catch (IOException e) { return false; }
  }
  private void weigh(String at, Job b) throws IOException {
    b.check();
    BasicFileAttributes st = lstat(at);
    if (st == null) return;
    if (st.isRegularFile()) b.all += st.size();
    if (st.isDirectory()) { String[] in = new File(at).list(); if (in != null) for (String n : in) weigh(join(at, n), b); }
  }

  private static final class Copied { final String path; final boolean dir; final long size, mtime; Copied(String p, BasicFileAttributes st) { path = p; dir = st.isDirectory(); size = st.size(); mtime = st.lastModifiedTime().toMillis(); } }
  private static void setTime(String to, FileTime time) { try { Files.setLastModifiedTime(path(to), time); } catch (IOException e) { /* some cards keep no times */ } }

  private void copyTree(String from, String to, Job b, List<Copied> list) throws IOException {
    b.check();
    BasicFileAttributes st = attributes(from);
    if (st.isSymbolicLink()) Files.createSymbolicLink(path(to), Files.readSymbolicLink(path(from)));
    else if (st.isDirectory()) {
      Files.createDirectory(path(to));
      for (String n : names(from)) copyTree(join(from, n), join(to, n), b, list);
      setTime(to, st.lastModifiedTime());
    } else if (st.isRegularFile()) {
      try (InputStream in = new FileInputStream(from); FileOutputStream out = new FileOutputStream(to)) {
        byte[] buffer = new byte[1 << 18];
        for (int n; (n = in.read(buffer)) > 0;) { b.check(); out.write(buffer, 0, n); b.bytes += n; b.tell(false); }
        out.getFD().sync();
      }
      BasicFileAttributes after = attributes(from);
      if (after.size() != st.size() || !after.lastModifiedTime().equals(st.lastModifiedTime())) throw new IOException(leaf(from) + " changed while it was copied");
      if (attributes(to).size() != st.size()) throw new IOException("The copy of " + leaf(from) + " is not complete");
      setTime(to, st.lastModifiedTime());
    } else throw new IOException(leaf(from) + " is a device or socket, not a file");
    list.add(new Copied(from, st));
  }
  private List<Copied> copyItem(String from, String to, Job b) throws IOException, JSONException {
    if (exists(to)) throw new FileAlreadyExistsException(to);
    String part = join(parent(to), ".symbiote-part-" + newId());
    List<Copied> list = new ArrayList<Copied>();
    writeJson(jobFile, new JSONObject().put("part", part));
    boolean ok = false;
    try {
      copyTree(from, part, b, list);
      if (exists(to)) throw new FileAlreadyExistsException(to);
      Files.move(path(part), path(to), StandardCopyOption.ATOMIC_MOVE);
      ok = true;
    } finally { if (!ok) wipe(part); jobFile.delete(); }
    return list;
  }
  /** Moves by name where possible. To another drive: copy, check, then remove exactly what was copied. */
  private String moveItem(String from, String to, Job b) throws IOException, JSONException {
    if (exists(to)) throw new FileAlreadyExistsException(to);
    try { Files.move(path(from), path(to), StandardCopyOption.ATOMIC_MOVE); return ""; } catch (AtomicMoveNotSupportedException e) { /* another drive */ }
    weigh(from, b);
    int left = 0;
    for (Copied x : copyItem(from, to, b)) {
      try {
        BasicFileAttributes st = attributes(x.path);
        if (!x.dir && (st.size() != x.size || st.lastModifiedTime().toMillis() != x.mtime)) left++; else Files.delete(path(x.path));
      } catch (IOException e) { left++; }
    }
    return left > 0 ? "Copied, but part of the original could not be removed" : "";
  }
  private static String free(String path, boolean dir) {
    String to = path;
    for (int n = 2; exists(to); n++) to = join(parent(path), numbered(leaf(path), n, dir));
    return to;
  }

  // ---------- the bin, one on every drive ----------
  private static String binOf(String root) { return join(real(root), ".symbiote-files/bin"); }
  private String binItem(String at, Job b, String[] note) throws IOException, JSONException {
    String hold = held(at);
    if (!hold.isEmpty()) throw new IOException(hold);
    if (!exists(at)) throw new NoSuchFileException(at);
    String top = "";
    for (String r : place.roots()) if (inside(at, real(r)) && real(r).length() > top.length()) top = real(r);
    if (top.isEmpty()) throw new IOException("That is not in the phone's storage.");
    String bin = binOf(top);
    if (inside(at, bin)) throw new IOException("It is in the bin already");
    for (String d : new String[] {"files", "info"}) Files.createDirectories(path(join(bin, d)));
    String base = bytes(leaf(at)) > 200 ? newId() : leaf(at), name = base;
    String info = "[Trash Info]\nPath=" + encodePath(at.substring(top.length() + 1)) + "\nDeletionDate=" + stamp().format(new Date()) + "\n";
    for (int n = 2; ; n++) {
      if (!exists(join(bin, "files/" + name))) try { Files.write(path(join(bin, "info/" + name + ".trashinfo")), info.getBytes(StandardCharsets.UTF_8), StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE); break; } catch (FileAlreadyExistsException e) { /* next number */ }
      name = numbered(base, n, false);
    }
    String to = join(bin, "files/" + name);
    boolean ok = false;
    try { note[0] = moveItem(at, to, b); ok = true; } finally { if (!ok) new File(bin, "info/" + name + ".trashinfo").delete(); }
    return to;
  }
  private static final class Binned { String name, from = ""; File info; long when; }
  private Binned binned(String id) throws IOException {
    for (String r : place.roots()) {
      String bin = binOf(r), name = leaf(id);
      if (!parent(id).equals(join(bin, "files")) || !nameProblem(name).isEmpty()) continue;
      Binned x = new Binned();
      x.name = name;
      x.info = new File(bin, "info/" + name + ".trashinfo");
      try {
        String text = read(x.info);
        Matcher p = Pattern.compile("^Path=(.*)$", Pattern.MULTILINE).matcher(text), d = Pattern.compile("^DeletionDate=(.*)$", Pattern.MULTILINE).matcher(text);
        if (p.find()) { String at = decodePath(p.group(1)); x.from = at.startsWith("/") ? at : join(real(r), at); }
        if (d.find()) x.when = stamp().parse(d.group(1)).getTime();
      } catch (IOException | ParseException e) { /* its record is damaged */ }
      return x;
    }
    throw new IOException("That is not in the bin.");
  }
  private String unbin(String id, Job b) throws IOException, JSONException {
    Binned x = binned(id);
    if (x.from.isEmpty()) throw new IOException("Its old place is not known");
    allowed(x.from);
    BasicFileAttributes st = lstat(id);
    if (st == null) throw new IOException("No longer in the bin");
    Files.createDirectories(path(parent(x.from)));
    String to = free(x.from, st.isDirectory());
    moveItem(id, to, b);
    x.info.delete();
    return to;
  }

  // ---------- history ----------
  private File recordFile(String id) throws IOException { if (!RECORD.matcher(id).matches()) throw new IOException("Unknown entry."); return new File(historyDir, id + ".json"); }
  private List<String> recordIds() {
    List<String> out = new ArrayList<String>();
    String[] all = historyDir.list();
    if (all != null) for (String f : all) if (f.endsWith(".json") && RECORD.matcher(f.substring(0, f.length() - 5)).matches()) out.add(f.substring(0, f.length() - 5));
    Collections.sort(out, Collections.reverseOrder());
    return out;
  }
  /** Written while it runs, so a job that is cut off can still be undone. */
  private final class Record {
    final JSONObject data;
    final JSONArray done = new JSONArray(), failed = new JSONArray();
    final String action, id = System.currentTimeMillis() + "-" + newId();
    int skipped;
    private long saved;
    Record(String action, String dest, boolean crossed) throws JSONException { this.action = action; data = new JSONObject().put("id", id).put("action", action).put("at", System.currentTimeMillis()).put("dest", dest).put("crossed", crossed).put("done", done); }
    void add(JSONObject line) throws IOException { done.put(line); if (System.currentTimeMillis() - saved > 1000 || done.length() < 20) { writeJson(recordFile(id), data); saved = System.currentTimeMillis(); } }
    void fail(String path, Exception e) throws JSONException { failed.put(new JSONObject().put("path", path).put("note", why(e))); }
    void close() throws IOException {
      if (done.length() > 0) writeJson(recordFile(id), data);
      List<String> all = recordIds();
      for (int i = MAX_HISTORY; i < all.size(); i++) recordFile(all.get(i)).delete();
    }
    JSONObject result(boolean stopped) throws JSONException {
      JSONArray notes = new JSONArray();
      for (int i = 0; i < done.length(); i++) { JSONObject d = done.getJSONObject(i); if (!d.optString("note").isEmpty()) notes.put(new JSONObject().put("path", d.getString("to")).put("note", d.getString("note"))); }
      return new JSONObject().put("id", done.length() > 0 ? id : "").put("action", action).put("done", done.length()).put("skipped", skipped).put("failed", failed).put("stopped", stopped).put("notes", notes);
    }
  }
  private static JSONObject line(String from, String to) throws JSONException { return new JSONObject().put("from", from).put("to", to); }
  private static JSONObject plain(String action, int done, JSONArray failed, boolean stopped) throws JSONException {
    return new JSONObject().put("id", "").put("action", action).put("done", done).put("skipped", 0).put("failed", failed).put("stopped", stopped).put("notes", new JSONArray());
  }
  JSONArray history() throws IOException, JSONException {
    JSONArray out = new JSONArray();
    for (String id : recordIds()) {
      JSONObject r = readJson(recordFile(id));
      JSONArray done = r == null ? null : r.optJSONArray("done");
      if (done == null) continue;
      int undone = 0;
      for (int i = 0; i < done.length(); i++) if (done.getJSONObject(i).optBoolean("undone")) undone++;
      JSONObject first = done.optJSONObject(0);
      out.put(new JSONObject().put("id", id).put("action", r.optString("action")).put("at", r.optLong("at")).put("dest", r.optString("dest")).put("crossed", r.optBoolean("crossed")).put("count", done.length()).put("undone", undone).put("open", undone < done.length())
          .put("first", first == null ? "" : first.optString("from").isEmpty() ? first.optString("to") : first.optString("from")));
    }
    return out;
  }
  JSONArray record(String id) throws IOException, JSONException {
    JSONObject r = readJson(recordFile(id));
    JSONArray out = new JSONArray();
    for (int i = 0; r != null && i < r.getJSONArray("done").length(); i++) { JSONObject d = r.getJSONArray("done").getJSONObject(i); out.put(line(d.optString("from"), d.optString("to")).put("undone", d.optBoolean("undone")).put("note", d.optString("note"))); }
    return out;
  }

  // ---------- copy and move ----------
  JSONObject checkTransfer(String action, JSONArray paths, String dest) throws IOException, JSONException {
    if (!action.equals("copy") && !action.equals("move")) throw new IOException("Unknown action.");
    boolean move = action.equals("move");
    String target = real(allowed(dest));
    if (!isFolder(target)) throw new IOException("That folder is not there any more.");
    for (String r : place.roots()) if (inside(target, binOf(r))) throw new IOException("Use the bin button to put something in the bin.");
    JSONObject v = vaults();
    String to = ownerOf(target, v);
    JSONArray items = new JSONArray(), crossings = new JSONArray(), clashes = new JSONArray(), refused = new JSONArray();
    Set<String> names = new HashSet<String>();
    for (String at : several(paths)) {
      String name = leaf(at), no = "";
      BasicFileAttributes st = lstat(at);
      boolean here = parent(at).equals(target);
      if (st == null) no = "It is gone";
      else if (st.isDirectory() && inside(target, at)) no = "A folder cannot go into itself";
      else if (move && here) no = "It is here already";
      else if (move) no = held(at);
      if (!no.isEmpty()) { refused.put(new JSONObject().put("path", at).put("note", no)); continue; }
      JSONArray from = new JSONArray();
      if (!to.isEmpty()) for (String x : touched(at, v)) if (!x.equals(to)) from.put(x);
      if (from.length() > 0) crossings.put(new JSONObject().put("path", at).put("from", from).put("to", to));
      if (!here && (exists(join(target, name)) || names.contains(name))) clashes.put(name);
      names.add(name);
      items.put(line(at, join(target, name)).put("dir", st.isDirectory()).put("here", here));
    }
    return new JSONObject().put("action", action).put("dest", target).put("to", to).put("items", items).put("crossings", crossings).put("clashes", clashes).put("refused", refused);
  }

  JSONObject transfer(String action, JSONArray paths, String dest, JSONObject options, Tell tell) throws IOException, JSONException {
    JSONObject plan = checkTransfer(action, paths, dest);
    boolean crossing = plan.getJSONArray("crossings").length() > 0;
    if (crossing && !Boolean.TRUE.equals(options.opt("allowCrossing"))) throw new IOException("This crosses the Membrane. Approve the crossing first.");
    String clash = options.optString("clash", "both");
    if (!Arrays.asList("both", "skip", "replace").contains(clash)) throw new IOException("Unknown choice.");
    JSONArray items = plan.getJSONArray("items");
    Job b = begin(items.length(), tell);
    try {
      Record record = new Record(action, plan.getString("dest"), crossing);
      for (int i = 0; i < plan.getJSONArray("refused").length(); i++) record.failed.put(plan.getJSONArray("refused").get(i));
      try {
        if (action.equals("copy")) for (int i = 0; i < items.length(); i++) weigh(items.getJSONObject(i).getString("from"), b);
        for (int i = 0; i < items.length(); i++) {
          b.check();
          JSONObject item = items.getJSONObject(i);
          String from = item.getString("from"), wanted = item.getString("to"), to = wanted, saved = "";
          b.name = leaf(from);
          b.tell(true);
          try {
            if (exists(wanted)) {
              if (item.getBoolean("here") || clash.equals("both")) to = free(wanted, item.getBoolean("dir"));
              else if (clash.equals("skip")) { record.skipped++; b.done++; continue; }
              else {
                if (inside(from, wanted)) throw new IOException("It is inside the folder it would replace");
                saved = binItem(wanted, b, new String[1]);
              }
            }
            JSONObject line = line(from, to);
            if (action.equals("copy")) copyItem(from, to, b); else line.put("note", moveItem(from, to, b));
            if (!saved.isEmpty()) line.put("saved", saved);
            record.add(line);
          } catch (IOException e) {
            if (!saved.isEmpty() && !exists(wanted)) try { unbin(saved, new Job()); } catch (IOException x) { /* it is still in the bin */ }
            if (e instanceof Stopped) throw e;
            record.fail(from, e);
          }
          b.done++;
        }
      } catch (Stopped e) { /* what was done is in the record */ } finally { record.close(); }
      return record.result(b.stop);
    } finally { end(); }
  }

  // ---------- tidy ----------
  private static final class Tidy { String id, dir; List<String[]> files = new ArrayList<String[]>(); }
  private Tidy planned;
  private String goes(String name, String by, Map<String, BasicFileAttributes> files) { return by.equals("month") ? month(files.get(name).lastModifiedTime().toMillis()) : folders.optString(kindOf(name)); }
  private static String stem(String name) { int dot = name.lastIndexOf('.'); return (dot < 0 ? name : name.substring(0, dot)).toLowerCase(Locale.ROOT); }

  JSONObject previewTidy(String dir, String by) throws IOException, JSONException {
    String root = real(allowed(dir));
    if (!by.equals("kind") && !by.equals("month")) throw new IOException("Unknown choice.");
    if (exists(join(root, ".git"))) throw new IOException("This folder is a Git project, so it stays in one piece.");
    JSONObject v = vaults();
    String owner = ownerOf(root, v);
    Map<String, BasicFileAttributes> files = new LinkedHashMap<String, BasicFileAttributes>();
    for (String name : names(root)) {
      BasicFileAttributes st = lstat(join(root, name));
      if (st != null && st.isRegularFile() && !name.startsWith(".") && !UNFINISHED.contains(extension(name))) files.put(name, st);
    }
    Tidy t = new Tidy();
    t.id = newId();
    t.dir = root;
    JSONArray go = new JSONArray(), stay = new JSONArray();
    int seen = 0;
    for (Map.Entry<String, BasicFileAttributes> f : files.entrySet()) {
      if (++seen > MAX_TIDY) break;
      String name = f.getKey(), to = goes(name, by, files), no = "";
      if (SIDECARS.contains(extension(name))) { // a sidecar follows its photo or video, or stays when two of them part
        Set<String> targets = new HashSet<String>();
        for (String m : files.keySet()) if (!SIDECARS.contains(extension(m)) && Arrays.asList("pictures", "video").contains(kindOf(m)) && (m.toLowerCase(Locale.ROOT).equals(stem(name)) || stem(m).equals(stem(name)))) targets.add(goes(m, by, files));
        if (targets.size() > 1) no = "Belongs to two files that part here";
        if (targets.size() == 1) to = targets.iterator().next();
      }
      if (no.isEmpty() && to.isEmpty()) no = "Kind not known";
      if (no.isEmpty() && exists(join(root, to)) && !attributes(join(root, to)).isDirectory()) no = to + " is not a folder";
      if (no.isEmpty() && !ownerOf(join(root, to), v).equals(owner)) no = "Stopped at the Membrane";
      if (!no.isEmpty()) { stay.put(new JSONObject().put("name", name).put("note", no)); continue; }
      long size = f.getValue().size(), mtime = f.getValue().lastModifiedTime().toMillis();
      t.files.add(new String[] {name, to, size + "/" + mtime});
      go.put(new JSONObject().put("name", name).put("to", to).put("size", size).put("mtime", mtime));
    }
    planned = t;
    return new JSONObject().put("id", t.id).put("dir", root).put("by", by).put("files", go).put("stay", stay).put("more", files.size() > MAX_TIDY);
  }
  JSONObject tidy(String id, Tell tell) throws IOException, JSONException {
    Tidy t = planned;
    if (t == null || !t.id.equals(id)) throw new IOException("Look at the list again first.");
    planned = null; // a run does exactly what was shown, once
    Job b = begin(t.files.size(), tell);
    try {
      Record record = new Record("tidy", t.dir, false);
      try {
        for (String[] f : t.files) {
          if (b.stop) break;
          String from = join(t.dir, f[0]), folderAt = join(t.dir, f[1]);
          b.name = f[0];
          b.tell(false);
          try {
            BasicFileAttributes st = attributes(from);
            if (!(st.size() + "/" + st.lastModifiedTime().toMillis()).equals(f[2])) throw new IOException("Changed since the list was made, left alone");
            boolean made = !exists(folderAt);
            if (made) Files.createDirectory(path(folderAt));
            String to = free(join(folderAt, f[0]), false);
            moveItem(from, to, b);
            JSONObject line = line(from, to);
            record.add(made ? line.put("made", folderAt) : line);
          } catch (Stopped e) { break; } catch (IOException e) { record.fail(from, e); }
          b.done++;
        }
      } finally { record.close(); }
      return record.result(b.stop);
    } finally { end(); }
  }

  // ---------- undo ----------
  private void undoLine(String action, JSONObject d, Job b) throws IOException, JSONException {
    String from = d.optString("from"), to = d.getString("to"), saved = d.optString("saved");
    BasicFileAttributes there = lstat(to);
    if (action.equals("make")) {
      if (there == null) return;
      if (there.isDirectory() ? names(to).length > 0 : there.size() > 0) throw new IOException("It is not empty any more, so it stays");
      Files.delete(path(to));
      return;
    }
    if (action.equals("bin")) { unbin(to, b); return; }
    if (action.equals("copy")) { if (there != null) binItem(to, b, new String[1]); }
    else {
      if (there == null) throw new IOException("It is not there any more");
      String hold = held(to);
      if (!hold.isEmpty()) throw new IOException(hold);
      boolean same = exists(from) && Files.isSameFile(path(from), path(to));
      if (exists(from) && !same) throw new IOException("Another item has its old name now");
      Files.createDirectories(path(parent(from)));
      if (same) Files.move(path(to), path(from), StandardCopyOption.ATOMIC_MOVE); else moveItem(to, from, b);
    }
    if (!saved.isEmpty() && exists(saved)) unbin(saved, b);
  }
  JSONObject undo(String id, JSONArray only, Tell tell) throws IOException, JSONException {
    File file = recordFile(id);
    JSONObject r = readJson(file);
    if (r == null) throw new IOException("That entry is gone.");
    JSONArray lines = r.getJSONArray("done"), failed = new JSONArray();
    Set<Integer> wanted = new HashSet<Integer>();
    for (int i = 0; only != null && i < only.length(); i++) wanted.add(only.optInt(i, -1));
    List<Integer> picked = new ArrayList<Integer>();
    for (int i = lines.length() - 1; i >= 0; i--) if (!lines.getJSONObject(i).optBoolean("undone") && (only == null || wanted.contains(i))) picked.add(i);
    Job b = begin(picked.size(), tell);
    int done = 0;
    try {
      try {
        for (int i : picked) {
          if (b.stop) break;
          JSONObject d = lines.getJSONObject(i);
          b.name = leaf(d.optString("from").isEmpty() ? d.getString("to") : d.getString("from"));
          b.tell(false);
          try { undoLine(r.getString("action"), d, b); d.put("undone", true); done++; } catch (Stopped e) { break; } catch (IOException e) { failed.put(new JSONObject().put("path", d.getString("to")).put("note", why(e))); }
          b.done++;
        }
        for (int i = 0; i < lines.length(); i++) { JSONObject d = lines.getJSONObject(i); if (d.optBoolean("undone") && !d.optString("made").isEmpty()) new File(d.getString("made")).delete(); } // only when empty
      } finally { writeJson(file, r); }
      return plain("undo", done, failed, b.stop);
    } finally { end(); }
  }

  // ---------- small changes ----------
  JSONObject make(String dir, String name, boolean isFolder) throws IOException, JSONException {
    String to = join(real(allowed(dir)), goodName(name));
    if (exists(to)) throw new IOException("Same name is already there.");
    try { if (isFolder) Files.createDirectory(path(to)); else Files.createFile(path(to)); } catch (IOException e) { throw say(e); }
    Record record = new Record("make", "", false);
    record.add(line("", to));
    return record.result(false).put("path", join(dir, name));
  }
  JSONObject rename(String at, String name) throws IOException, JSONException {
    String from = spot(allowed(at)), to = join(parent(from), goodName(name)), hold = held(from);
    if (to.equals(from)) return plain("rename", 0, new JSONArray(), false);
    if (!hold.isEmpty()) throw new IOException(hold + ".");
    if (!exists(from)) throw new IOException("It is gone.");
    // Phone storage ignores capitals, so photo.JPG and photo.jpg can be the same file.
    if (exists(to) && !(fold(name).equals(fold(leaf(from))) && Files.isSameFile(path(from), path(to)))) throw new IOException("Same name is already there.");
    try { Files.move(path(from), path(to), StandardCopyOption.ATOMIC_MOVE); } catch (IOException e) { throw say(e); }
    Record record = new Record("rename", "", false);
    record.add(line(from, to));
    return record.result(false);
  }
  JSONObject bin(JSONArray paths, Tell tell) throws IOException, JSONException {
    List<String> items = several(paths);
    Job b = begin(items.size(), tell);
    try {
      Record record = new Record("bin", "", false);
      try {
        for (String at : items) {
          if (b.stop) break;
          b.name = leaf(at);
          b.tell(false);
          try { String[] note = {""}; String to = binItem(at, b, note); record.add(line(at, to).put("note", note[0])); } catch (Stopped e) { break; } catch (IOException e) { record.fail(at, e); }
          b.done++;
        }
      } finally { record.close(); }
      return record.result(b.stop);
    } finally { end(); }
  }
  /** Puts back what is in the bin, or deletes it for good. */
  JSONObject empty(JSONArray ids, boolean back, Tell tell) throws IOException, JSONException {
    JSONArray failed = new JSONArray();
    int done = 0;
    Job b = begin(ids.length(), tell);
    try {
      for (String id : strings(ids)) {
        if (b.stop) break;
        b.name = leaf(id);
        b.tell(false);
        try {
          if (back) unbin(id, b); else { Binned x = binned(id); if (!wipe(id)) throw new IOException("Part of it could not be deleted"); x.info.delete(); }
          done++;
        } catch (Stopped e) { break; } catch (IOException e) { failed.put(new JSONObject().put("path", id).put("note", why(e))); }
        b.done++;
      }
      return plain(back ? "restore" : "erase", done, failed, b.stop);
    } finally { end(); }
  }
  JSONArray binList() throws IOException, JSONException {
    JSONObject v = vaults();
    List<JSONObject> out = new ArrayList<JSONObject>();
    for (String r : place.roots()) {
      String files = join(binOf(r), "files");
      String[] all = new File(files).list();
      for (int i = 0; all != null && i < all.length; i++) {
        JSONObject e = entry(files, all[i]);
        if (e == null) continue;
        Binned x = binned(e.getString("path"));
        out.add(e.put("id", e.getString("path")).put("name", x.from.isEmpty() ? all[i] : leaf(x.from)).put("from", x.from).put("mtime", x.when).put("vault", x.from.isEmpty() ? "" : ownerOf(spot(x.from), v)));
      }
    }
    Collections.sort(out, new Comparator<JSONObject>() { @Override public int compare(JSONObject a, JSONObject b) { return Long.compare(b.optLong("mtime"), a.optLong("mtime")); } });
    return new JSONArray(out);
  }
  /** The phone has no system bin that empties itself, so the app does it after 30 days. */
  void cleanUp(long now) throws IOException {
    for (String r : place.roots()) {
      String files = join(binOf(r), "files");
      String[] all = new File(files).list();
      for (int i = 0; all != null && i < all.length; i++) { Binned x = binned(join(files, all[i])); if (x.when > 0 && now - x.when > 30 * DAY && wipe(join(files, all[i]))) x.info.delete(); }
    }
  }

  // ---------- looking ----------
  private static JSONObject entry(String dir, String name) throws JSONException {
    String at = join(dir, name);
    BasicFileAttributes st = lstat(at);
    if (st == null) return null; // gone since the folder was read
    JSONObject e = new JSONObject().put("name", name).put("path", at).put("dir", st.isDirectory()).put("size", st.size()).put("mtime", st.lastModifiedTime().toMillis());
    if (st.isSymbolicLink()) {
      e.put("link", true);
      try { BasicFileAttributes t = Files.readAttributes(path(at), BasicFileAttributes.class); e.put("dir", t.isDirectory()).put("size", t.size()); } catch (IOException x) { e.put("broken", true); }
    } else if (st.isOther()) e.put("special", true);
    return e;
  }
  JSONObject list(String dir) throws IOException, JSONException {
    allowed(dir);
    String at = dir.length() > 1 ? dir.replaceAll("/+$", "") : dir, there = real(at);
    JSONObject v = vaults();
    Map<String, String> vaultAt = new LinkedHashMap<String, String>();
    for (String id : VAULTS) if (!v.optString(id).isEmpty()) vaultAt.put(real(v.optString(id)), id);
    String[] names;
    try { names = names(at); } catch (IOException e) { throw say(e); }
    JSONArray entries = new JSONArray();
    for (String n : names) { JSONObject e = entry(at, n); if (e == null) continue; if (vaultAt.containsKey(join(there, n))) e.put("vault", vaultAt.get(join(there, n))); entries.put(e); }
    boolean top = false;
    for (String r : place.roots()) if (real(r).equals(there)) top = true;
    return new JSONObject().put("path", at).put("up", top ? "" : parent(at)).put("vault", ownerOf(there, v)).put("writable", new File(at).canWrite()).put("entries", entries);
  }

  private volatile int searching;
  void stopSearch() { searching++; }
  private final class Search { int id, closed; String owner, words; boolean hidden; JSONObject vaults; final List<JSONObject> hits = new ArrayList<JSONObject>(); final Collection<String> notes = new LinkedHashSet<String>(); }
  /** Looks for names below a folder. Stays in the vault it starts in, and out of links. A new search ends the last one. */
  Object search(String dir, String words, boolean hidden) throws IOException, JSONException {
    Search s = new Search();
    s.id = ++searching;
    s.words = words;
    s.hidden = hidden;
    s.vaults = vaults();
    String root = real(allowed(dir));
    s.owner = ownerOf(root, s.vaults);
    look(s, root, dir, 0);
    if (s.id != searching) return null;
    if (s.hits.size() >= MAX_HITS) s.notes.add("Showing the first " + MAX_HITS + ".");
    if (s.closed > 0) s.notes.add(s.closed + (s.closed == 1 ? " folder" : " folders") + " could not be opened.");
    return new JSONObject().put("hits", new JSONArray(s.hits)).put("notes", new JSONArray(s.notes));
  }
  private void look(Search s, String at, String shown, int depth) throws JSONException {
    String[] names = new File(at).list();
    if (names == null) { s.closed++; return; }
    for (String n : names) {
      if (s.id != searching || s.hits.size() >= MAX_HITS) return;
      if (!s.hidden && n.startsWith(".")) continue;
      String p = join(at, n), crossing = "";
      BasicFileAttributes st = lstat(p);
      if (st == null) continue;
      if (st.isDirectory()) for (String id : VAULTS) if (!id.equals(s.owner) && !s.vaults.optString(id).isEmpty() && real(s.vaults.optString(id)).equals(p)) crossing = id;
      if (matches(n, s.words)) { JSONObject e = entry(shown, n); if (e != null) s.hits.add(crossing.isEmpty() ? e : e.put("vault", crossing)); }
      if (!st.isDirectory()) continue;
      if (!crossing.isEmpty()) s.notes.add("Did not look inside the " + vaultName(crossing) + " vault.");
      else if (depth < MAX_DEPTH) look(s, p, join(shown, n), depth + 1);
    }
  }

  JSONObject details(JSONArray paths) throws IOException, JSONException {
    List<String> items = several(paths);
    long[] sum = new long[5]; // files, folders, bytes, closed, cut
    long until = System.currentTimeMillis() + 20000;
    for (String p : items) count(p, items.size() == 1, sum, until);
    JSONObject out = new JSONObject().put("files", sum[0]).put("folders", sum[1]).put("bytes", sum[2]).put("closed", sum[3]).put("cut", sum[4] > 0);
    if (items.size() > 1) return out;
    BasicFileAttributes st = lstat(items.get(0));
    if (st == null) throw new IOException("It is gone.");
    if (st.isSymbolicLink()) out.put("target", Files.readSymbolicLink(path(items.get(0))).toString());
    return out.put("path", items.get(0)).put("name", leaf(items.get(0))).put("dir", st.isDirectory()).put("mtime", st.lastModifiedTime().toMillis()).put("vault", ownerOf(items.get(0), vaults()));
  }
  private static void count(String at, boolean top, long[] sum, long until) {
    BasicFileAttributes st = lstat(at);
    if (st == null) { sum[3]++; return; }
    if (!st.isDirectory()) { sum[0]++; sum[2] += st.size(); return; }
    if (!top) sum[1]++;
    if (System.currentTimeMillis() > until) { sum[4]++; return; }
    String[] in = new File(at).list();
    if (in == null) { sum[3]++; return; }
    for (String n : in) count(join(at, n), false, sum, until);
  }
  JSONObject text(String at) throws IOException, JSONException {
    File f = new File(allowed(at));
    if (!f.isFile()) throw new IOException("That is not a file.");
    byte[] buffer = new byte[(int) Math.min(f.length(), MAX_TEXT)];
    int n = 0;
    try (InputStream in = new FileInputStream(f)) { for (int r; n < buffer.length && (r = in.read(buffer, n, buffer.length - n)) > 0;) n += r; } catch (IOException e) { throw say(e); }
    for (int i = 0; i < n; i++) if (buffer[i] == 0) throw new IOException("This is not a text file.");
    return new JSONObject().put("text", new String(buffer, 0, n, StandardCharsets.UTF_8)).put("cut", f.length() > MAX_TEXT);
  }

  /** The calls from the page that need nothing from Android itself. Returns `this` for a call it does not know. */
  Object answer(String name, JSONArray a, Tell tell) throws IOException, JSONException {
    if (name.equals("state")) return state();
    if (name.equals("view")) { setView(a.getJSONObject(0)); return true; }
    if (name.equals("star")) { star(a.getString(0), a.optBoolean(1)); return true; }
    if (name.equals("vault")) { setVault(a.getString(0), a.getString(1)); return true; }
    if (name.equals("list")) return list(a.getString(0));
    if (name.equals("search")) return search(a.getString(0), a.getString(1), a.optBoolean(2));
    if (name.equals("stopSearch")) { stopSearch(); return true; }
    if (name.equals("details")) return details(a.getJSONArray(0));
    if (name.equals("text")) return text(a.getString(0));
    if (name.equals("make")) return make(a.getString(0), a.getString(1), a.optBoolean(2));
    if (name.equals("rename")) return rename(a.getString(0), a.getString(1));
    if (name.equals("check")) return checkTransfer(a.getString(0), a.getJSONArray(1), a.getString(2));
    if (name.equals("transfer")) return transfer(a.getString(0), a.getJSONArray(1), a.getString(2), a.getJSONObject(3), tell);
    if (name.equals("tidyList")) return previewTidy(a.getString(0), a.getString(1));
    if (name.equals("tidy")) return tidy(a.getString(0), tell);
    if (name.equals("bin")) return bin(a.getJSONArray(0), tell);
    if (name.equals("binList")) return binList();
    if (name.equals("restore")) return empty(a.getJSONArray(0), true, tell);
    if (name.equals("erase")) return empty(a.getJSONArray(0), false, tell);
    if (name.equals("history")) return history();
    if (name.equals("record")) return record(a.getString(0));
    if (name.equals("undo")) return undo(a.getString(0), a.optJSONArray(1), tell);
    return this;
  }
  /** Jobs that can take long run apart, so the person can keep browsing and press Stop. */
  static boolean isJob(String name) { return Arrays.asList("transfer", "tidy", "bin", "restore", "erase", "undo").contains(name); }
}
