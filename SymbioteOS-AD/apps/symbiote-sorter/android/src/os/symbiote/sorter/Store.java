package os.symbiote.sorter;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Where the phone keeps rules, vault folders and the record of runs. Same files as desktop/src/store.js. */
final class Store {
  /** Told about every file; returns false to stop. */
  interface Watcher { boolean step(int done, JSONObject line); }

  private static final AtomicBoolean BUSY = new AtomicBoolean();
  private static final String RUN = "\\d{13}-[a-f0-9]{12}";
  final Engine engine;
  private final File folder, runs, bin;

  Store(File folder, File bin, Engine engine) { this.folder = folder; this.bin = bin; this.engine = engine; runs = new File(folder, "runs"); runs.mkdirs(); }

  private static String read(File f) throws IOException { return new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8); }
  private static void write(File f, String text, boolean append) throws IOException {
    FileOutputStream out = new FileOutputStream(f, append);
    try { out.write(text.getBytes(StandardCharsets.UTF_8)); if (!append) out.getFD().sync(); } finally { out.close(); }
  }
  private JSONObject readJson(String name) throws IOException {
    File f = new File(folder, name);
    if (!f.exists()) return new JSONObject();
    try { return new JSONObject(read(f)); } catch (JSONException damaged) { Files.copy(f.toPath(), new File(folder, name + ".damaged-" + System.currentTimeMillis()).toPath()); return new JSONObject(); }
  }
  private void writeJson(String name, JSONObject value) throws IOException {
    File next = new File(folder, name + ".new");
    write(next, value.toString(), false);
    Files.move(next.toPath(), new File(folder, name).toPath(), StandardCopyOption.ATOMIC_MOVE);
  }

  synchronized JSONObject state() throws IOException, JSONException {
    JSONObject s = readJson("rules.json"), given = s.optJSONObject("vaults"), vaults = new JSONObject();
    for (String v : Engine.VAULTS) vaults.put(v, given == null ? "" : given.optString(v));
    JSONArray rules = new JSONArray(), old = s.optJSONArray("rules");
    for (int i = 0; old != null && i < old.length(); i++) if (old.optJSONObject(i) != null) rules.put(Engine.cleanRule(old.getJSONObject(i)));
    return new JSONObject().put("app", "symbiote-sorter").put("version", 1).put("vaults", vaults).put("rules", rules);
  }

  JSONObject stateForPage() throws IOException, JSONException {
    JSONObject s = state();
    for (int i = 0; i < s.getJSONArray("rules").length(); i++) { JSONObject r = s.getJSONArray("rules").getJSONObject(i); r.put("crossings", Engine.crossings(r, s.getJSONObject("vaults"))); }
    return s;
  }

  synchronized JSONObject saveRule(JSONObject raw) throws IOException, JSONException {
    JSONObject s = state(), rule = Engine.cleanRule(raw);
    List<String> wrong = engine.problems(rule);
    if (!wrong.isEmpty()) throw new IOException(String.join(" ", wrong));
    boolean auto = !rule.getJSONObject("schedule").getString("every").equals("off");
    if (auto && Engine.crossings(rule, s.getJSONObject("vaults")).length() > 0) throw new IOException("A rule that crosses the Membrane cannot run by itself. Turn its schedule off, or keep it inside one vault.");
    JSONArray rules = s.getJSONArray("rules");
    int at = rules.length();
    for (int i = 0; i < rules.length(); i++) if (rules.getJSONObject(i).getString("id").equals(rule.getString("id"))) at = i;
    boolean same = at < rules.length() && rules.getJSONObject(at).getJSONObject("schedule").toString().equals(rule.getJSONObject("schedule").toString());
    rule.put("since", same ? rules.getJSONObject(at).getLong("since") : System.currentTimeMillis());
    rules.put(at, rule);
    writeJson("rules.json", s);
    return rule;
  }

  synchronized void deleteRule(String id) throws IOException, JSONException {
    JSONObject s = state();
    JSONArray keep = new JSONArray();
    for (int i = 0; i < s.getJSONArray("rules").length(); i++) if (!s.getJSONArray("rules").getJSONObject(i).getString("id").equals(id)) keep.put(s.getJSONArray("rules").get(i));
    writeJson("rules.json", s.put("rules", keep));
  }

  synchronized void setVault(String vault, String path) throws IOException, JSONException {
    if (!vault.equals("colony") && !vault.equals("work") && !(vault.equals("os") && !engine.phone)) throw new IOException("Symbiote OS stays on the computer.");
    JSONObject s = state(), vaults = s.getJSONObject("vaults");
    String target = path.isEmpty() ? "" : Engine.real(path);
    if (target.equals("/")) throw new IOException("Choose a folder, not the whole phone.");
    for (String v : Engine.VAULTS) if (!target.isEmpty() && !v.equals(vault) && !vaults.getString(v).isEmpty() && Engine.real(vaults.getString(v)).equals(target)) throw new IOException("That folder is already the " + Engine.vaultName(v) + " vault.");
    vaults.put(vault, target);
    writeJson("rules.json", s);
  }

  boolean anySchedule() throws IOException, JSONException {
    JSONArray rules = state().getJSONArray("rules");
    for (int i = 0; i < rules.length(); i++) if (!rules.getJSONObject(i).getJSONObject("schedule").getString("every").equals("off")) return true;
    return false;
  }

  Engine.Plan plan(JSONObject raw, long now, boolean scheduled) throws IOException, JSONException {
    JSONObject rule = Engine.cleanRule(raw);
    List<String> wrong = engine.problems(rule);
    if (!wrong.isEmpty()) throw new IOException(wrong.get(0));
    return engine.plan(rule, state().getJSONObject("vaults"), bin.getParent(), now, scheduled);
  }

  private File runFile(String id) throws IOException { if (!id.matches(RUN)) throw new IOException("Unknown run."); return new File(runs, id + ".jsonl"); }

  JSONObject run(String id) throws IOException, JSONException {
    JSONObject run = new JSONObject().put("id", id);
    JSONArray files = new JSONArray();
    for (String row : read(runFile(id)).split("\n")) {
      JSONObject x;
      try { x = new JSONObject(row); } catch (JSONException cutOff) { continue; }
      if (x.has("run")) { JSONObject head = x.getJSONObject("run"); for (java.util.Iterator<String> it = head.keys(); it.hasNext();) { String k = it.next(); run.put(k, head.get(k)); } }
      else if (x.has("file")) files.put(x.getJSONObject("file"));
      else if (x.has("undo") && files.optJSONObject(x.getInt("undo")) != null) { JSONObject f = files.getJSONObject(x.getInt("undo")); if (x.optString("note").isEmpty()) f.put("undone", true); else f.put("undoNote", x.getString("note")); }
    }
    return run.put("files", files);
  }

  JSONObject summary(String id) throws IOException, JSONException {
    JSONObject run = run(id), count = new JSONObject();
    for (String k : new String[] {"moved", "copied", "binned", "skipped", "failed", "undone", "open", "bytes"}) count.put(k, 0);
    JSONArray files = run.getJSONArray("files");
    for (int i = 0; i < files.length(); i++) {
      JSONObject f = files.getJSONObject(i);
      String status = f.getString("status");
      count.put(status, count.optInt(status) + 1);
      if (f.optBoolean("undone")) count.put("undone", count.getInt("undone") + 1);
      if (Engine.canPutBack(f)) count.put("open", count.getInt("open") + 1);
      if (!status.equals("skipped") && !status.equals("failed")) count.put("bytes", count.getLong("bytes") + f.getLong("size"));
    }
    run.remove("files");
    return run.put("count", count);
  }

  private List<String> runIds() {
    List<String> ids = new ArrayList<String>();
    String[] names = runs.list();
    if (names != null) for (String n : names) if (n.endsWith(".jsonl") && n.replace(".jsonl", "").matches(RUN)) ids.add(n.replace(".jsonl", ""));
    Collections.sort(ids, Collections.reverseOrder());
    return ids;
  }
  JSONArray history() throws IOException, JSONException {
    JSONArray out = new JSONArray();
    for (String id : runIds()) { if (out.length() >= 60) break; out.put(summary(id)); }
    return out;
  }

  private static void begin() throws IOException { if (!BUSY.compareAndSet(false, true)) throw new IOException("Another run is still going. Try again when it is done."); }

  JSONObject execute(Engine.Plan plan, boolean allowCrossing, Watcher watcher) throws IOException, JSONException {
    begin();
    try {
      JSONObject rule = plan.rule;
      boolean crossed = Engine.crossings(rule, state().getJSONObject("vaults")).length() > 0;
      if (crossed && (plan.scheduled || !allowCrossing)) throw new IOException("This rule crosses the Membrane. Open it and approve the crossing first.");
      String id = System.currentTimeMillis() + "-" + Engine.newId();
      File record = runFile(id);
      prepareBin();
      write(record, new JSONObject().put("run", new JSONObject().put("rule", rule.getString("id")).put("name", rule.getString("name")).put("vault", rule.getString("vault")).put("action", rule.getString("action")).put("started", System.currentTimeMillis()).put("auto", plan.scheduled).put("crossed", crossed)) + "\n", false);
      for (int i = 0; i < plan.files.size(); i++) {
        JSONObject line = Engine.carryOut(plan.files.get(i), rule, new File(bin, id).getPath(), i);
        write(record, new JSONObject().put("file", line) + "\n", true); // after every file, so a cut-off run can still be undone
        if (!watcher.step(i + 1, line)) break;
      }
      return summary(id);
    } finally { BUSY.set(false); }
  }

  /** The bin sits in shared storage, hidden from the gallery. */
  private void prepareBin() throws IOException { Files.createDirectories(bin.toPath()); new File(bin.getParentFile(), ".nomedia").createNewFile(); }

  JSONObject undo(String id, JSONArray only, Watcher watcher) throws IOException, JSONException {
    begin();
    try {
      JSONArray files = run(id).getJSONArray("files"), left = new JSONArray();
      List<Integer> chosen = null;
      if (only != null) { chosen = new ArrayList<Integer>(); for (int i = 0; i < only.length(); i++) chosen.add(only.getInt(i)); }
      int back = 0;
      for (int i = files.length() - 1; i >= 0; i--) {
        JSONObject f = files.getJSONObject(i);
        if (!Engine.canPutBack(f) || (chosen != null && !chosen.contains(i))) continue;
        String note = Engine.putBack(f, new File(bin, id).getPath(), i);
        write(runFile(id), new JSONObject().put("undo", i).put("note", note) + "\n", true);
        if (note.isEmpty()) { back++; watcher.step(back, f); } else left.put(new JSONObject().put("file", f.getString("from")).put("note", note));
      }
      return new JSONObject().put("back", back).put("left", left);
    } finally { BUSY.set(false); }
  }

  /** Binned files older than 30 days are deleted for good, and old records go too. */
  void cleanUp(long now) throws IOException {
    File[] old = bin.listFiles();
    if (old != null) for (File d : old) if (d.getName().matches(RUN) && now - Long.parseLong(d.getName().substring(0, 13)) > 30 * Engine.DAY) { File[] inside = d.listFiles(); if (inside != null) for (File f : inside) f.delete(); d.delete(); }
    List<String> ids = runIds();
    for (int i = 300; i < ids.size(); i++) if (!new File(bin, ids.get(i)).exists()) runFile(ids.get(i)).delete();
  }

  String exportRules() throws IOException, JSONException { return new JSONObject().put("app", "symbiote-sorter").put("version", 1).put("rules", state().getJSONArray("rules")).toString(2); }

  synchronized int importRules(String content) throws IOException, JSONException {
    JSONObject data;
    try { data = new JSONObject(content); } catch (JSONException e) { data = new JSONObject(); }
    JSONArray given = data.optJSONArray("rules");
    if (!data.optString("app").equals("symbiote-sorter") || given == null) throw new IOException("This is not a Symbiote Leafcutter rules file.");
    JSONObject s = state();
    int added = 0;
    for (int i = 0; i < given.length() && i < 200; i++) {
      if (given.optJSONObject(i) == null) continue;
      JSONObject rule = Engine.cleanRule(given.getJSONObject(i)).put("id", Engine.newId());
      if (rule.getString("name").isEmpty() || (engine.phone && rule.getString("vault").equals("os"))) continue;
      rule.getJSONObject("schedule").put("every", "off");
      s.getJSONArray("rules").put(rule);
      added++;
    }
    writeJson("rules.json", s);
    return added;
  }

  /** Run every rule that is due. Returns one sentence per rule that did something. */
  List<String> runDue(long now, Watcher watcher) throws IOException, JSONException {
    List<String> out = new ArrayList<String>();
    JSONObject last = readJson("auto.json"), s = state();
    JSONArray rules = s.getJSONArray("rules");
    for (int i = 0; i < rules.length(); i++) {
      JSONObject rule = rules.getJSONObject(i);
      String id = rule.getString("id"), name = rule.getString("name");
      if (!Engine.isDue(rule, last.optLong(id), now)) continue;
      if (Engine.crossings(rule, s.getJSONObject("vaults")).length() > 0) { out.add(name + ": held at the Membrane, open the app to approve it"); continue; }
      try {
        Engine.Plan plan = plan(rule, now, true);
        boolean work = false;
        for (Engine.Item f : plan.files) work = work || f.go;
        if (work) { JSONObject c = execute(plan, false, watcher).getJSONObject("count"); int failed = c.getInt("failed"); out.add(name + ": " + (c.getInt("moved") + c.getInt("copied") + c.getInt("binned")) + " sorted" + (failed > 0 ? ", " + failed + " failed" : "")); }
      } catch (IOException e) { out.add(name + ": " + e.getMessage()); if (BUSY.get()) continue; }
      writeJson("auto.json", last.put(id, now));
    }
    cleanUp(now);
    return out;
  }
}
