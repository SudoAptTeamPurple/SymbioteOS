package os.symbiote.sorter;

import java.io.File;
import java.nio.file.Files;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** Runs shared/cases.json and the file tests on plain Java. Started by test/run.sh. */
public class EngineTest {
  static int checks = 0;
  static final Store.Watcher ALL = new Store.Watcher() { public boolean step(int done, JSONObject line) { return true; } };
  static void same(Object want, Object got, String what) { checks++; if (!String.valueOf(want).equals(String.valueOf(got))) throw new AssertionError(what + ": wanted " + want + ", got " + got); }
  static String read(File f) throws Exception { return new String(Files.readAllBytes(f.toPath()), "UTF-8"); }
  static void put(String root, String path, String text) throws Exception { File f = new File(root, path); f.getParentFile().mkdirs(); Files.write(f.toPath(), text.getBytes("UTF-8")); }
  static boolean has(String root, String path) { return new File(root, path).exists(); }
  static String room() throws Exception { return Files.createTempDirectory("sorter").toRealPath().toString(); }
  static long ms(String t) throws Exception { return t.isEmpty() ? 0 : new SimpleDateFormat("yyyy-MM-dd'T'HH:mm").parse(t).getTime(); }
  static JSONObject rule(String json, String r) throws Exception { return new JSONObject(json.replace('\'', '"').replace("{R}", r)); }
  interface Try { void go() throws Exception; }
  static void refuses(String why, Try t) throws Exception { checks++; try { t.go(); } catch (java.io.IOException e) { if (e.getMessage().contains(why)) return; throw e; } throw new AssertionError("not refused: " + why); }

  public static void main(String[] a) throws Exception {
    JSONObject cases = new JSONObject(read(new File(a[0], "cases.json"))), kinds = new JSONObject(read(new File(a[0], "kinds.json")));
    final Engine e = new Engine(kinds, false);
    JSONArray list = cases.getJSONArray("wild");
    for (int i = 0; i < list.length(); i++) { JSONArray c = list.getJSONArray(i); same(c.get(2), Engine.wild(c.getString(0), c.getString(1)), "wild " + c); }
    list = cases.getJSONArray("extension");
    for (int i = 0; i < list.length(); i++) { JSONArray c = list.getJSONArray(i); same(c.get(1), Engine.extension(c.getString(0)), "extension " + c); }
    list = cases.getJSONArray("numbered");
    for (int i = 0; i < list.length(); i++) { JSONArray c = list.getJSONArray(i); same(c.get(2), Engine.numbered(c.getString(0), c.getInt(1)), "numbered " + c); }
    list = cases.getJSONArray("wanted");
    long now = System.currentTimeMillis();
    for (int i = 0; i < list.length(); i++) { JSONArray c = list.getJSONArray(i); same(c.get(4), e.wanted(new Engine.Filter(Engine.cleanRule(c.getJSONObject(0))), c.getString(1), c.getLong(2), now - (long) (c.getDouble(3) * Engine.DAY), now), "wanted " + c); }
    list = cases.getJSONArray("skipsFolder");
    for (int i = 0; i < list.length(); i++) { JSONArray c = list.getJSONArray(i); same(c.get(2), Engine.skipsFolder(Engine.strings(c.getJSONArray(0)), c.getString(1)), "skipsFolder " + c); }
    list = cases.getJSONArray("isDue");
    for (int i = 0; i < list.length(); i++) { JSONArray c = list.getJSONArray(i); same(c.get(4), Engine.isDue(Engine.cleanRule(new JSONObject().put("schedule", c.get(0)).put("since", ms(c.getString(2)))), ms(c.getString(1)), ms(c.getString(3))), "isDue " + c); }
    list = cases.getJSONArray("problems");
    for (int i = 0; i < list.length(); i++) { JSONArray c = list.getJSONArray(i); same(c.get(1), e.problems(Engine.cleanRule(c.getJSONObject(0))).size(), "problems " + c); }
    list = cases.getJSONArray("plans");
    for (int i = 0; i < list.length(); i++) {
      String r = room();
      JSONObject c = new JSONObject(list.getJSONObject(i).toString().replace("{R}", r));
      for (String p : Engine.strings(c.getJSONArray("tree"))) put(r, p, p);
      JSONObject vaults = c.optJSONObject("vaults");
      Engine.Plan plan = e.plan(Engine.cleanRule(c.getJSONObject("rule")), vaults == null ? new JSONObject() : vaults, "", now, false);
      List<String> got = new ArrayList<String>(), want = new ArrayList<String>();
      for (Engine.Item f : plan.files) got.add(f.from.substring(r.length() + 1) + " > " + (f.go ? f.to.replace(r + "/", "") : "null"));
      for (int j = 0; j < c.getJSONArray("expect").length(); j++) { JSONArray x = c.getJSONArray("expect").getJSONArray(j); want.add(x.getString(0) + " > " + (x.isNull(1) ? "null" : x.getString(1))); }
      Collections.sort(got); Collections.sort(want);
      same(want, got, c.getString("name"));
      same(c.optInt("notes"), plan.notes.size(), c.getString("name") + " notes");
      same(c.optInt("crossings"), plan.crossings.length(), c.getString("name") + " crossings");
    }

    // Move, replace, undo.
    final String r = room();
    final Store s = new Store(new File(r, ".app"), new File(r, ".sorter/bin"), e);
    put(r, "in/a.txt", "new"); put(r, "in/b.txt", "b"); put(r, "out/a.txt", "old");
    JSONObject run = s.execute(s.plan(rule("{'name':'x','from':['{R}/in'],'to':'{R}/out','kinds':['any'],'clash':'replace'}", r), now, false), false, ALL);
    same(2, run.getJSONObject("count").get("moved"), "moved"); same("new", read(new File(r, "out/a.txt")), "replaced");
    same(1, s.undo(run.getString("id"), new JSONArray("[1]"), ALL).get("back"), "undo one"); same(false, has(r, "in/a.txt"), "other stays");
    same(1, s.undo(run.getString("id"), null, ALL).get("back"), "undo rest"); same("old", read(new File(r, "out/a.txt")), "old is back"); same("new", read(new File(r, "in/a.txt")), "new is back");

    // Copy keeps its time; an edited copy survives.
    new File(r, "in/a.txt").setLastModified(1000000000000L);
    run = s.execute(s.plan(rule("{'name':'x','from':['{R}/in'],'to':'{R}/copy','action':'copy','kinds':['any']}", r), now, false), false, ALL);
    same(1000000000000L, new File(r, "copy/a.txt").lastModified(), "time kept");
    put(r, "copy/b.txt", "edited");
    same(1, s.undo(run.getString("id"), null, ALL).get("back"), "one copy removed"); same("edited", read(new File(r, "copy/b.txt")), "edited copy kept");

    // Bin, clean-up, changed since preview, stop.
    JSONObject toBin = rule("{'name':'x','from':['{R}/in'],'action':'bin','kinds':['any']}", r);
    run = s.execute(s.plan(toBin, now, false), false, ALL); same(false, has(r, "in/a.txt"), "binned"); same(2, s.undo(run.getString("id"), null, ALL).get("back"), "unbinned");
    Engine.Plan stale = s.plan(toBin, now, false); put(r, "in/a.txt", "changed later");
    run = s.execute(stale, false, ALL); same(1, run.getJSONObject("count").get("failed"), "changed file left"); same(true, has(r, "in/a.txt"), "still there");
    s.cleanUp(now + 29 * Engine.DAY); same(true, has(r, ".sorter/bin/" + run.getString("id") + "/1-b.txt"), "kept 29 days");
    s.cleanUp(now + 31 * Engine.DAY); same(false, has(r, ".sorter/bin/" + run.getString("id")), "gone after 30 days");
    put(r, "in/c.txt", "c");
    run = s.execute(s.plan(toBin, now, false), false, new Store.Watcher() { public boolean step(int d, JSONObject l) { return false; } }); same(1, run.getJSONObject("count").get("binned"), "stopped");

    // The Membrane.
    put(r, "Work/a.txt", "a"); put(r, "Colony/x.txt", "x");
    s.setVault("work", r + "/Work"); s.setVault("colony", r + "/Colony");
    refuses("already", new Try() { public void go() throws Exception { s.setVault("os", r + "/Work"); } });
    Files.createSymbolicLink(new File(r, "link").toPath(), new File(r, "Colony").toPath());
    final JSONObject cross = rule("{'name':'x','vault':'work','from':['{R}/Work'],'to':'{R}/link/in','kinds':['any']}", r);
    refuses("Membrane", new Try() { public void go() throws Exception { s.execute(s.plan(cross, 0, false), false, ALL); } });
    refuses("Membrane", new Try() { public void go() throws Exception { s.saveRule(new JSONObject(cross.toString()).put("schedule", new JSONObject("{\"every\":\"day\"}"))); } });
    same(true, has(r, "Work/a.txt"), "not moved");
    s.setVault("colony", "");
    long since = s.saveRule(new JSONObject(cross.toString()).put("schedule", new JSONObject("{\"every\":\"hours\",\"hours\":1}"))).getLong("since");
    s.setVault("colony", r + "/Colony");
    same(true, s.runDue(since + 4000000L, ALL).get(0).contains("held"), "held"); same(true, has(r, "Work/a.txt"), "held file stays");
    run = s.execute(s.plan(cross, now, false), true, ALL); same(true, run.get("crossed"), "approved"); same(true, has(r, "Colony/in/a.txt"), "crossed");

    // The timer, and rules by file.
    put(r, "auto/a.txt", "a");
    since = s.saveRule(rule("{'name':'t','from':['{R}/auto'],'to':'{R}/done','kinds':['any'],'schedule':{'every':'hours','hours':1}}", r)).getLong("since");
    same("t: 1 sorted", s.runDue(since + 3600000L, ALL).get(1), "due"); same(1, s.runDue(since + 3601000L, ALL).size(), "only once");
    same(2, s.importRules(s.exportRules()), "import"); same("off", s.state().getJSONArray("rules").getJSONObject(3).getJSONObject("schedule").get("every"), "import is off");
    refuses("rules file", new Try() { public void go() throws Exception { s.importRules("[]"); } });
    refuses("Unknown run", new Try() { public void go() throws Exception { s.run("../rules"); } });

    // What only the phone refuses.
    Engine phone = new Engine(kinds, true);
    String[][] places = {{"/storage/emulated/0/Download", "0"}, {"/storage/emulated/0", "0"}, {"/storage/1A2B-3C4D/DCIM", "0"}, {"/storage/emulated/0/Android/data", "1"}, {"/storage/1A2B-3C4D/Android", "1"}, {"/data/data/x", "1"}, {"/storage", "1"}, {"/storage/emulated", "1"}};
    for (String[] p : places) same(p[1], phone.problems(Engine.cleanRule(rule("{'name':'x','vault':'work','from':['" + p[0] + "'],'action':'bin','kinds':['any']}", r))).size(), "phone " + p[0]);
    same(1, phone.problems(Engine.cleanRule(rule("{'name':'x','vault':'os','from':['/storage/emulated/0/Download'],'action':'bin','kinds':['any']}", r))).size(), "no OS vault on the phone");
    System.out.println("ok, " + checks + " checks");
  }
}
