package os.symbiote.sorter;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The sorting engine for the phone: the same rules as desktop/src/engine.js. shared/cases.json tests both.
 * Plain Java, so the tests run without Android.
 */
final class Engine {
  static final String[] VAULTS = {"os", "colony", "work"};
  static final long DAY = 86400000L;
  static final long SETTLE = 120000L;
  static final int MAX_FILES = 20000;
  static final int MAX_DEPTH = 24;
  private static final Set<String> UNFINISHED = new HashSet<String>(Arrays.asList("part", "partial", "crdownload", "download", "tmp"));
  private static final String[] SYSTEM = {"/bin", "/boot", "/dev", "/etc", "/lib", "/lib64", "/opt", "/proc", "/root", "/run", "/sbin", "/sys", "/usr", "/var"};

  final Map<String, Set<String>> kinds = new LinkedHashMap<String, Set<String>>();
  /** On the phone only shared storage is sorted, and the Symbiote OS vault stays away. */
  final boolean phone;

  Engine(JSONObject kindLists, boolean phone) throws JSONException {
    this.phone = phone;
    for (Iterator<String> it = kindLists.keys(); it.hasNext();) { String k = it.next(); kinds.put(k, new HashSet<String>(strings(kindLists.getJSONArray(k)))); }
  }

  static String vaultName(String v) { return v.equals("os") ? "Symbiote OS" : v.equals("colony") ? "Symbiote Colony" : "Work/Personal"; }
  static String newId() { return UUID.randomUUID().toString().replace("-", "").substring(0, 12); }
  static List<String> strings(JSONArray a) {
    List<String> out = new ArrayList<String>();
    for (int i = 0; a != null && i < a.length(); i++) if (a.opt(i) instanceof String) out.add(a.optString(i));
    return out;
  }

  // ---------- names ----------
  static boolean wild(String pattern, String name) {
    int[] p = pattern.toLowerCase(Locale.ROOT).codePoints().toArray();
    int[] n = name.toLowerCase(Locale.ROOT).codePoints().toArray();
    int i = 0, j = 0, star = -1, mark = 0;
    while (j < n.length) {
      if (i < p.length && p[i] == '*') { star = i++; mark = j; }
      else if (i < p.length && (p[i] == '?' || p[i] == n[j])) { i++; j++; }
      else if (star >= 0) { i = star + 1; j = ++mark; }
      else return false;
    }
    while (i < p.length && p[i] == '*') i++;
    return i == p.length;
  }

  static String extension(String name) {
    int dot = name.lastIndexOf('.');
    return dot > 0 && dot < name.length() - 1 ? name.substring(dot + 1).toLowerCase(Locale.ROOT) : "";
  }

  String kindOf(String name) {
    String ext = extension(name);
    for (Map.Entry<String, Set<String>> k : kinds.entrySet()) if (k.getValue().contains(ext)) return k.getKey();
    return "other";
  }

  static String numbered(String name, int n) {
    int cut = extension(name).isEmpty() ? name.length() : name.lastIndexOf('.');
    return name.substring(0, cut) + " (" + n + ")" + name.substring(cut);
  }

  // ---------- vaults and the Membrane ----------
  static boolean inside(String path, String folder) {
    return !folder.isEmpty() && (path.equals(folder) || path.startsWith(folder.endsWith("/") ? folder : folder + "/"));
  }
  static String real(String path) {
    try { return new File(path).getCanonicalPath(); } catch (IOException e) { return path; }
  }
  static String ownerOf(String path, JSONObject vaults) {
    String best = "";
    int length = -1;
    for (String v : VAULTS) {
      String folder = vaults.optString(v);
      if (folder.isEmpty()) continue;
      folder = real(folder);
      if (inside(path, folder) && folder.length() > length) { best = v; length = folder.length(); }
    }
    return best;
  }
  static JSONArray crossings(JSONObject rule, JSONObject vaults) throws JSONException {
    JSONArray out = new JSONArray();
    for (String path : folders(rule)) {
      String owner = ownerOf(real(path), vaults);
      if (!owner.isEmpty() && !owner.equals(rule.getString("vault"))) out.put(new JSONObject().put("path", path).put("vault", owner));
    }
    return out;
  }
  private static List<String> folders(JSONObject rule) {
    List<String> all = strings(rule.optJSONArray("from"));
    if (!rule.optString("action").equals("bin") && !rule.optString("to").isEmpty()) all.add(rule.optString("to"));
    return all;
  }

  // ---------- rules ----------
  private static String text(Object v, int max) { String s = v instanceof String ? ((String) v).trim() : ""; return s.length() > max ? s.substring(0, max) : s; }
  private static List<String> list(JSONArray a, int max) {
    Set<String> out = new LinkedHashSet<String>();
    for (String s : strings(a)) { String t = text(s, 4096); if (!t.isEmpty() && out.size() < max) out.add(t); }
    return new ArrayList<String>(out);
  }
  private static long whole(JSONObject o, String key) { double d = o.optDouble(key, 0); return d > 0 && d < 9e15 ? (long) d : 0; }
  private static String oneOf(String v, String... options) { return Arrays.asList(options).contains(v) ? v : options[0]; }
  private static String tidy(String p) { while (p.length() > 1 && p.endsWith("/")) p = p.substring(0, p.length() - 1); return p; }

  static JSONObject cleanRule(JSONObject raw) throws JSONException {
    JSONObject s = raw.optJSONObject("schedule");
    if (s == null) s = new JSONObject();
    JSONArray from = new JSONArray(), types = new JSONArray(), days = new JSONArray();
    for (String f : list(raw.optJSONArray("from"), 20)) from.put(tidy(f));
    for (String t : list(raw.optJSONArray("types"), 100)) { t = t.replaceFirst("^\\*?\\.", "").toLowerCase(Locale.ROOT); if (!t.isEmpty()) types.put(t); }
    Set<Integer> picked = new LinkedHashSet<Integer>();
    JSONArray given = s.optJSONArray("days");
    for (int i = 0; given != null && i < given.length(); i++) { int d = given.optInt(i, -1); if (d >= 0 && d <= 6 && picked.add(d)) days.put(d); }
    String id = raw.optString("id"), time = s.optString("time");
    long hours = whole(s, "hours");
    return new JSONObject()
        .put("id", id.matches("[a-f0-9]{12}") ? id : newId())
        .put("name", text(raw.opt("name"), 80))
        .put("vault", oneOf(raw.optString("vault"), VAULTS))
        .put("from", from).put("to", tidy(text(raw.opt("to"), 4096)))
        .put("kinds", new JSONArray(list(raw.optJSONArray("kinds"), 10))).put("types", types)
        .put("only", new JSONArray(list(raw.optJSONArray("only"), 100))).put("skip", new JSONArray(list(raw.optJSONArray("skip"), 100)))
        .put("minSize", whole(raw, "minSize")).put("maxSize", whole(raw, "maxSize"))
        .put("olderDays", whole(raw, "olderDays")).put("newerDays", whole(raw, "newerDays"))
        .put("deep", raw.optBoolean("deep")).put("hidden", raw.optBoolean("hidden"))
        .put("action", oneOf(raw.optString("action"), "move", "copy", "bin"))
        .put("clash", oneOf(raw.optString("clash"), "both", "skip", "replace"))
        .put("layout", oneOf(raw.optString("layout"), "flat", "keep", "month", "kind"))
        .put("schedule", new JSONObject().put("every", oneOf(s.optString("every"), "off", "hours", "day", "week")).put("hours", Math.min(hours == 0 ? 6 : hours, 168))
            .put("time", time.matches("([01]\\d|2[0-3]):[0-5]\\d") ? time : "09:00").put("days", days))
        .put("since", whole(raw, "since"));
  }

  private boolean forbidden(String path) {
    if (phone) return !path.startsWith("/storage/") || path.matches("/storage/(emulated|self)?/?") || path.matches("/storage/(emulated/\\d+|[^/]+)/Android(/.*)?");
    if (path.equals("/") || path.equals("/home")) return true;
    for (String s : SYSTEM) if (inside(path, s)) return true;
    return false;
  }

  List<String> problems(JSONObject rule) throws JSONException {
    List<String> out = new ArrayList<String>();
    List<String> from = strings(rule.getJSONArray("from")), chosen = strings(rule.getJSONArray("kinds"));
    String to = rule.getString("to"), layout = rule.getString("layout");
    boolean bin = rule.getString("action").equals("bin");
    if (phone && rule.getString("vault").equals("os")) out.add("Symbiote OS stays on the computer. Use another vault on the phone.");
    if (rule.getString("name").isEmpty()) out.add("Give the rule a name.");
    if (from.isEmpty()) out.add("Choose at least one folder to look in.");
    if (!bin && to.isEmpty()) out.add("Choose where the files go.");
    if (chosen.isEmpty() && rule.getJSONArray("types").length() == 0) out.add("Choose at least one kind of file.");
    for (String k : chosen) if (!k.equals("any") && !k.equals("none") && !kinds.containsKey(k)) { out.add("One kind of file is not known."); break; }
    for (String f : folders(rule)) {
      if (!f.startsWith("/")) out.add("Use a full folder path, not \"" + f + "\".");
      else if (forbidden(real(f))) out.add(f + " is a system folder, so it is not sorted.");
    }
    if (!bin && !to.isEmpty() && (layout.equals("flat") || layout.equals("keep"))) for (String f : from) if (real(f).equals(real(to))) { out.add("The files would stay where they are. Choose a different destination, or sort into subfolders."); break; }
    if (rule.getLong("maxSize") > 0 && rule.getLong("minSize") > rule.getLong("maxSize")) out.add("The smallest size is larger than the largest size.");
    if (rule.getLong("newerDays") > 0 && rule.getLong("olderDays") >= rule.getLong("newerDays")) out.add("No file can be that old and that new. Check the two ages.");
    JSONObject s = rule.getJSONObject("schedule");
    if (s.getString("every").equals("week") && s.getJSONArray("days").length() == 0) out.add("Choose at least one day of the week.");
    return out;
  }

  /** A rule with its lists taken out of the JSON once, for scanning. */
  static final class Filter {
    final List<String> kinds, types, only, skip;
    final long min, max;
    final double older, newer;
    final boolean hidden;
    Filter(JSONObject r) {
      kinds = strings(r.optJSONArray("kinds")); types = strings(r.optJSONArray("types")); only = strings(r.optJSONArray("only")); skip = strings(r.optJSONArray("skip"));
      min = r.optLong("minSize"); max = r.optLong("maxSize"); older = r.optLong("olderDays"); newer = r.optLong("newerDays"); hidden = r.optBoolean("hidden");
    }
  }

  boolean wanted(Filter f, String name, long size, long mtime, long now) {
    String ext = extension(name);
    if (UNFINISHED.contains(ext) || (!f.hidden && name.startsWith("."))) return false;
    boolean fits = !ext.isEmpty() && f.types.contains(ext);
    for (String k : f.kinds) fits = fits || k.equals("any") || (k.equals("none") ? ext.isEmpty() : kinds.containsKey(k) && kinds.get(k).contains(ext));
    if (!fits) return false;
    boolean named = f.only.isEmpty();
    for (String p : f.only) named = named || wild(p, name);
    if (!named) return false;
    for (String p : f.skip) if (!p.endsWith("/") && wild(p, name)) return false;
    if (size < f.min || (f.max > 0 && size > f.max)) return false;
    double days = (now - mtime) / (double) DAY;
    return !(f.older > 0 && days < f.older) && !(f.newer > 0 && days > f.newer);
  }

  static boolean skipsFolder(List<String> skip, String relative) {
    String name = relative.substring(relative.lastIndexOf('/') + 1);
    for (String p : skip) {
      if (!p.endsWith("/")) continue;
      String body = p.replaceAll("^/+|/+$", "");
      if (!body.isEmpty() && wild(body, p.startsWith("/") || body.contains("/") ? relative : name)) return true;
    }
    return false;
  }

  // ---------- schedule ----------
  static boolean isDue(JSONObject rule, long last, long now) throws JSONException {
    JSONObject s = rule.getJSONObject("schedule");
    String every = s.getString("every");
    long from = Math.max(last, rule.getLong("since"));
    if (every.equals("off")) return false;
    if (every.equals("hours")) return now - from >= s.getLong("hours") * 3600000L;
    String[] time = s.getString("time").split(":");
    Set<Integer> days = new HashSet<Integer>();
    for (int i = 0; i < s.getJSONArray("days").length(); i++) days.add(s.getJSONArray("days").getInt(i));
    for (int back = 0; back < 8; back++) {
      Calendar at = Calendar.getInstance();
      at.setTimeInMillis(now);
      at.add(Calendar.DAY_OF_MONTH, -back);
      at.set(Calendar.HOUR_OF_DAY, Integer.parseInt(time[0])); at.set(Calendar.MINUTE, Integer.parseInt(time[1])); at.set(Calendar.SECOND, 0); at.set(Calendar.MILLISECOND, 0);
      if (at.getTimeInMillis() > now || (every.equals("week") && !days.contains(at.get(Calendar.DAY_OF_WEEK) - 1))) continue;
      return at.getTimeInMillis() > from;
    }
    return false;
  }

  // ---------- plan ----------
  static final class Item { String from, to = "", note = ""; long size, mtime; boolean go = true; }
  static final class Plan { JSONObject rule; final List<Item> files = new ArrayList<Item>(); final List<String> notes = new ArrayList<String>(); JSONArray crossings; boolean scheduled; }

  static boolean exists(String path) { return Files.exists(new File(path).toPath(), java.nio.file.LinkOption.NOFOLLOW_LINKS); }

  Plan plan(JSONObject rule, JSONObject vaults, String own, long now, boolean scheduled) throws JSONException {
    Plan plan = new Plan();
    plan.rule = rule;
    plan.scheduled = scheduled;
    plan.crossings = crossings(rule, vaults);
    Scan scan = new Scan(plan, rule, vaults, own, now);
    for (String source : strings(rule.getJSONArray("from"))) {
      String root = real(source);
      if (!new File(root).isDirectory()) { plan.notes.add(source + " was not found."); continue; }
      scan.walk(root, root, 0);
    }
    if (plan.files.size() >= MAX_FILES) plan.notes.add("Stopped at " + MAX_FILES + " files. Run the rule again for the rest.");
    return plan;
  }

  private final class Scan {
    final Plan plan; final JSONObject vaults; final Filter filter; final long now;
    final String vault, to, action, clash, layout, own;
    final boolean deep;
    final Set<String> taken = new HashSet<String>(), seen = new HashSet<String>(), roots = new HashSet<String>();
    final Map<String, Boolean> free = new HashMap<String, Boolean>();

    Scan(Plan plan, JSONObject r, JSONObject vaults, String own, long now) throws JSONException {
      this.plan = plan; this.vaults = vaults; this.now = now; this.own = own.isEmpty() ? "" : real(own);
      filter = new Filter(r); vault = r.getString("vault"); action = r.getString("action"); clash = r.getString("clash"); layout = r.getString("layout"); deep = r.getBoolean("deep");
      to = action.equals("bin") ? "" : real(r.getString("to"));
      for (String v : VAULTS) if (!vaults.optString(v).isEmpty()) roots.add(real(vaults.optString(v)));
    }

    boolean mayEnter(String folder) {
      Boolean known = free.get(folder);
      if (known != null) return known;
      String owner = ownerOf(real(folder), vaults);
      boolean ok = owner.isEmpty() || owner.equals(vault) || owner.equals(ownerOf(to, vaults));
      free.put(folder, ok);
      return ok;
    }

    void walk(String root, String folder, int depth) {
      File[] entries = new File(folder).listFiles();
      if (entries == null) { plan.notes.add("Could not open " + folder + "."); return; }
      Arrays.sort(entries);
      for (File entry : entries) {
        if (plan.files.size() >= MAX_FILES) return;
        String name = entry.getName(), path = entry.getPath();
        if (Files.isSymbolicLink(entry.toPath())) continue;
        if (entry.isDirectory()) {
          if (!deep || depth >= MAX_DEPTH || (!filter.hidden && name.startsWith("."))) continue;
          if (skipsFolder(filter.skip, path.substring(root.length() + 1))) continue;
          if (path.equals(to) || path.equals(own) || exists(path + "/.git")) continue;
          if (phone && forbidden(path)) continue; // Android/data and the like
          if (roots.contains(path)) {
            String owner = ownerOf(path, vaults);
            if (!owner.equals(vault)) { plan.notes.add("Stopped at the Membrane: " + path + " is the " + vaultName(owner) + " vault."); continue; }
          }
          walk(root, path, depth + 1);
        } else if (entry.isFile()) {
          long size = entry.length(), mtime = entry.lastModified();
          if (plan.scheduled && now - mtime < SETTLE) continue;
          if (wanted(filter, name, size, mtime, now)) add(root, folder, name, size, mtime);
        }
      }
    }

    void add(String root, String folder, String name, long size, long mtime) {
      Item f = new Item();
      f.from = folder + "/" + name; f.size = size; f.mtime = mtime;
      if (!seen.add(f.from)) return;
      if (!action.equals("bin")) {
        String target = to;
        if (layout.equals("keep")) target += folder.substring(root.length());
        else if (layout.equals("kind")) target += "/" + kindOf(name);
        else if (layout.equals("month")) { Calendar c = Calendar.getInstance(); c.setTimeInMillis(mtime); target += String.format(Locale.ROOT, "/%d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1); }
        f.to = target + "/" + name;
        if (f.to.equals(f.from)) return;
        boolean planned = taken.contains(f.to);
        if (!mayEnter(target)) { f.go = false; f.note = "Stopped at the Membrane"; }
        else if (planned || exists(f.to)) {
          if (clash.equals("skip") || (clash.equals("replace") && planned)) { f.go = false; f.note = "Same name is already there"; }
          else if (clash.equals("replace")) f.note = "Replaces a file; the old one goes to the bin";
          else {
            int n = 2;
            while (taken.contains(target + "/" + numbered(name, n)) || exists(target + "/" + numbered(name, n))) n++;
            f.to = target + "/" + numbered(name, n);
            f.note = "Renamed, same name is already there";
          }
        }
        if (f.go) taken.add(f.to);
      }
      plan.files.add(f);
    }
  }

  // ---------- moving files ----------
  private static void copyInto(String from, String to) throws IOException {
    File source = new File(from), part = new File(new File(to).getParentFile(), "." + newId() + ".sorter-part");
    boolean done = false;
    try {
      InputStream in = new FileInputStream(source);
      try {
        FileOutputStream out = new FileOutputStream(part);
        try {
          byte[] buffer = new byte[1 << 17];
          for (int n; (n = in.read(buffer)) > 0;) out.write(buffer, 0, n);
          out.getFD().sync();
        } finally { out.close(); }
      } finally { in.close(); }
      if (part.length() != source.length()) throw new IOException("The copy is not complete.");
      part.setLastModified(source.lastModified());
      if (exists(to)) throw new IOException("Same name is already there");
      Files.move(part.toPath(), new File(to).toPath(), StandardCopyOption.ATOMIC_MOVE);
      done = true;
    } finally { if (!done) part.delete(); }
  }

  static void moveFile(String from, String to) throws IOException {
    if (exists(to)) throw new IOException("Same name is already there");
    folder(to);
    try { Files.move(new File(from).toPath(), new File(to).toPath(), StandardCopyOption.ATOMIC_MOVE); }
    catch (AtomicMoveNotSupportedException otherDrive) { copyInto(from, to); Files.delete(new File(from).toPath()); }
  }
  private static void folder(String file) throws IOException { Files.createDirectories(new File(file).getParentFile().toPath()); }

  private static String why(Exception e) {
    if (e instanceof java.nio.file.NoSuchFileException) return "File is gone";
    if (e instanceof java.nio.file.AccessDeniedException) return "No permission";
    return e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage().contains("ENOSPC") ? "The phone is full" : e.getMessage();
  }

  /** Sort one planned file and return its line for the record. */
  static JSONObject carryOut(Item f, JSONObject rule, String runBin, int index) throws JSONException {
    JSONObject line = new JSONObject().put("from", f.from).put("to", f.to).put("size", f.size).put("mtime", f.mtime).put("status", "skipped").put("note", f.note);
    if (!f.go) return line;
    String saved = "", action = rule.getString("action"), name = new File(f.from).getName();
    try {
      File file = new File(f.from);
      if (!exists(f.from)) throw new IOException("File is gone");
      if (Files.isSymbolicLink(file.toPath()) || !file.isFile() || file.length() != f.size || file.lastModified() != f.mtime) throw new IOException("Changed since the preview, left alone");
      if (action.equals("bin")) {
        line.put("to", runBin + "/" + index + "-" + name);
        moveFile(f.from, line.getString("to"));
        return line.put("status", "binned");
      }
      if (rule.getString("clash").equals("replace") && exists(f.to)) {
        if (!new File(f.to).isFile()) throw new IOException("A folder with this name is already there");
        String keep = runBin + "/" + index + "-old-" + new File(f.to).getName();
        moveFile(f.to, keep);
        saved = keep;
      }
      if (action.equals("move")) moveFile(f.from, f.to); else { folder(f.to); copyInto(f.from, f.to); }
      line.put("status", action.equals("move") ? "moved" : "copied");
      if (!saved.isEmpty()) line.put("saved", saved);
    } catch (IOException | RuntimeException e) {
      if (!saved.isEmpty() && !exists(f.to)) try { moveFile(saved, f.to); } catch (IOException left) { line.put("saved", saved); }
      line.put("status", "failed").put("note", why(e));
    }
    return line;
  }

  static boolean canPutBack(JSONObject line) {
    String s = line.optString("status");
    return (s.equals("moved") || s.equals("copied") || s.equals("binned")) && !line.optBoolean("undone");
  }

  static String putBack(JSONObject line, String runBin, int index) {
    String from = line.optString("from"), to = line.optString("to"), saved = line.optString("saved"), status = line.optString("status");
    try {
      if (!exists(to)) return status.equals("binned") ? "No longer in the bin" : "File is gone";
      if (status.equals("copied")) {
        File copy = new File(to);
        if (copy.length() != line.optLong("size") || Math.abs(copy.lastModified() - line.optLong("mtime")) > 2100) return "The copy was changed, so it was kept";
        moveFile(to, runBin + "/" + index + "-copy-" + copy.getName());
      } else {
        if (exists(from)) return "Another file has its old name now";
        moveFile(to, from);
      }
      if (!saved.isEmpty() && exists(saved) && !exists(to)) moveFile(saved, to);
      return "";
    } catch (IOException | RuntimeException e) { return why(e); }
  }
}
