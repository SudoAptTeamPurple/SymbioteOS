package os.symbiote.files;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** Runs shared/cases.json and the file tests on plain Java. Started by test/run.sh. */
public class EngineTest {
  static int checks = 0;
  static File shared;
  static void same(Object want, Object got, String what) { checks++; if (!String.valueOf(want).equals(String.valueOf(got))) throw new AssertionError(what + ": wanted " + want + ", got " + got); }
  static JSONObject json(String name) throws Exception { return new JSONObject(Engine.read(new File(shared, name))); }
  interface Try { void go() throws Exception; }
  static void refuses(String why, Try t) throws Exception { checks++; try { t.go(); } catch (IOException e) { if (e.getMessage().contains(why)) return; throw e; } throw new AssertionError("not refused: " + why); }

  static class Room {
    final String r;
    final List<String> roots = new ArrayList<String>();
    Engine e;
    Room() throws Exception { r = Files.createTempDirectory("files").toRealPath().toString(); new File(r, "sd").mkdir(); roots.add(r + "/sd"); again(); }
    void again() throws Exception { e = new Engine(new File(r, "app"), json("kinds.json"), json("folders.json"), new Engine.Place() { public List<String> roots() { return roots; } }); }
    String at(String p) { return r + "/sd/" + p; }
    JSONArray all(String... p) { JSONArray a = new JSONArray(); for (String x : p) a.put(at(x)); return a; }
    void put(String p, String text) throws Exception { File f = new File(at(p)); f.getParentFile().mkdirs(); Files.write(f.toPath(), text.getBytes("UTF-8")); }
    void put(String p) throws Exception { put(p, p); }
    String read(String p) throws Exception { return Engine.read(new File(at(p))); }
    boolean has(String p) { return new File(at(p)).exists(); }
    String names(String p) { String[] n = new File(at(p)).list(); Arrays.sort(n); return Arrays.toString(n); }
    void vaults(JSONObject v) throws Exception { if (v != null) for (Iterator<String> it = v.keys(); it.hasNext();) { String k = it.next(); e.setVault(k, v.getString(k).replace("{R}", r + "/sd")); } }
    JSONObject transfer(String action, JSONArray paths, String dest, String options) throws Exception { return e.transfer(action, paths, at(dest), new JSONObject(options), Engine.QUIET); }
  }

  public static void main(String[] a) throws Exception {
    shared = new File(a[0]);
    JSONObject cases = json("cases.json");
    for (Object o : cases.getJSONArray("extension")) { JSONArray c = (JSONArray) o; same(c.get(1), Engine.extension(c.getString(0)), "extension " + c); }
    for (Object o : cases.getJSONArray("numbered")) { JSONArray c = (JSONArray) o; same(c.get(3), Engine.numbered(c.getString(0), c.getInt(1), c.getBoolean(2)), "numbered " + c); }
    for (Object o : cases.getJSONArray("nameOk")) { JSONArray c = (JSONArray) o; same(c.get(1), Engine.nameProblem(c.getString(0)).isEmpty(), "nameOk " + c); }
    for (Object o : cases.getJSONArray("matches")) { JSONArray c = (JSONArray) o; same(c.get(2), Engine.matches(c.getString(0), c.getString(1)), "matches " + c); }
    for (Object o : cases.getJSONArray("inside")) { JSONArray c = (JSONArray) o; same(c.get(2), Engine.inside(c.getString(0), c.getString(1)), "inside " + c); }
    for (Object o : cases.getJSONArray("encodePath")) { JSONArray c = (JSONArray) o; same(c.get(1), Engine.encodePath(c.getString(0)), "encode " + c); same(c.get(0), Engine.decodePath(c.getString(1)), "decode " + c); }
    for (Object o : cases.getJSONArray("tidy")) {
      JSONObject c = (JSONObject) o;
      Room t = new Room();
      for (String f : Engine.strings(c.getJSONArray("tree"))) t.put(f);
      t.vaults(c.optJSONObject("vaults"));
      JSONObject plan = t.e.previewTidy(t.r + "/sd", c.getString("by"));
      JSONArray go = new JSONArray(), stay = new JSONArray();
      for (Object f : plan.getJSONArray("files")) go.put(((JSONObject) f).getString("name") + " > " + ((JSONObject) f).getString("to"));
      for (Object f : plan.getJSONArray("stay")) stay.put(((JSONObject) f).getString("name"));
      same(c.get("expect"), go, c.getString("name")); same(c.get("stay"), stay, c.getString("name") + " stay");
    }
    for (Object o : cases.getJSONArray("check")) {
      JSONObject c = (JSONObject) o;
      Room t = new Room();
      for (String f : Engine.strings(c.getJSONArray("tree"))) t.put(f);
      t.vaults(c.optJSONObject("vaults"));
      JSONObject p = t.e.checkTransfer(c.getString("action"), t.all(Engine.strings(c.getJSONArray("paths")).toArray(new String[0])), t.at(c.getString("dest")));
      for (String k : new String[] {"items", "crossings", "clashes", "refused"}) same(c.get(k), p.getJSONArray(k).length(), c.getString("name") + ": " + k);
    }

    // Copy, clash, replace, undo.
    final Room t = new Room();
    t.put("in/a.txt", "new"); t.put("in/sub/b.txt"); t.put("out/a.txt", "old");
    new File(t.at("in/a.txt")).setLastModified(1000000000000L);
    JSONObject done = t.transfer("copy", t.all("in/a.txt", "in/sub"), "out", "{}");
    same("[a (2).txt, a.txt, sub]", t.names("out"), "kept both"); same(1000000000000L, new File(t.at("out/a (2).txt")).lastModified(), "time");
    t.e.undo(done.getString("id"), null, Engine.QUIET); same("[a.txt]", t.names("out"), "copies undone");
    done = t.transfer("move", t.all("in/a.txt"), "out", "{\"clash\":\"replace\"}");
    same("new", t.read("out/a.txt"), "replaced"); same(false, t.has("in/a.txt"), "moved");
    t.e.undo(done.getString("id"), null, Engine.QUIET); same("old", t.read("out/a.txt"), "old is back"); same("new", t.read("in/a.txt"), "new is back");
    same(1, t.transfer("move", t.all("in/a.txt"), "out", "{\"clash\":\"skip\"}").get("skipped"), "skipped");
    t.put("box/box/deep"); same(1, t.transfer("move", t.all("box/box"), ".", "{\"clash\":\"replace\"}").getJSONArray("failed").length(), "not into nothing"); same(true, t.has("box/box/deep"), "still there");

    // Undo one, then the rest.
    done = t.transfer("move", t.all("in/a.txt", "in/sub"), "box", "{}");
    t.e.undo(done.getString("id"), new JSONArray("[1]"), Engine.QUIET); same("[sub]", t.names("in"), "one back");
    t.put("in/a.txt", "other"); same(1, t.e.undo(done.getString("id"), null, Engine.QUIET).getJSONArray("failed").length(), "name taken"); same("other", t.read("in/a.txt"), "not overwritten");

    // The Membrane.
    final Room m = new Room();
    m.put("Work/a"); m.put("Colony/in/x"); m.put("Android/data/y");
    m.vaults(new JSONObject("{\"work\":\"{R}/Work\",\"colony\":\"{R}/Colony\"}"));
    refuses("stays on the computer", new Try() { public void go() throws Exception { m.e.setVault("os", m.at("Work")); } });
    refuses("already", new Try() { public void go() throws Exception { m.e.setVault("colony", m.at("Work")); } });
    refuses("whole drive", new Try() { public void go() throws Exception { m.e.setVault("colony", m.r + "/sd"); } });
    Files.createSymbolicLink(new File(m.at("door")).toPath(), new File(m.at("Colony/in")).toPath());
    refuses("Membrane", new Try() { public void go() throws Exception { m.transfer("copy", m.all("Work/a"), "door", "{}"); } });
    refuses("Membrane", new Try() { public void go() throws Exception { m.transfer("copy", m.all("Work/a"), "door", "{\"allowCrossing\":\"true\"}"); } });
    m.transfer("copy", m.all("Work/a"), "door", "{\"allowCrossing\":true}"); same(true, m.has("Colony/in/a"), "crossed"); same(true, m.e.history().getJSONObject(0).get("crossed"), "recorded");
    for (String p : new String[] {"Work", "Android", "."}) same(1, m.e.bin(m.all(p), Engine.QUIET).getJSONArray("failed").length(), "held " + p);
    refuses("stays here", new Try() { public void go() throws Exception { m.e.rename(m.at("Work"), "Other"); } });
    JSONObject found = (JSONObject) m.e.search(m.r + "/sd", "a", false);
    same(false, found.toString().contains("Work\\/a") || found.toString().contains("Work/a"), "search stays out"); same(2, found.getJSONArray("notes").length(), "and says so");
    same(1, ((JSONObject) m.e.search(m.at("Work"), "a", false)).getJSONArray("hits").length(), "search inside");
    same("colony", m.e.list(m.at("door")).get("vault"), "through a link"); same("", m.e.list(m.r + "/sd").get("up"), "top of the drive");

    // Nothing outside the phone's storage, also not through a link.
    refuses("phone's storage", new Try() { public void go() throws Exception { m.e.list("/etc"); } });
    Files.createSymbolicLink(new File(m.at("out")).toPath(), new File("/etc").toPath());
    refuses("phone's storage", new Try() { public void go() throws Exception { m.e.list(m.at("out")); } });
    refuses("phone's storage", new Try() { public void go() throws Exception { m.e.text(m.at("out/passwd")); } });
    refuses("phone's storage", new Try() { public void go() throws Exception { m.e.make(m.at("../app"), "x", true); } });

    // The bin.
    final Room b = new Room();
    b.put("d/50% ü&.txt", "one"); done = b.e.bin(b.all("d/50% ü&.txt"), Engine.QUIET);
    b.put("d/50% ü&.txt", "two"); b.e.bin(b.all("d/50% ü&.txt"), Engine.QUIET);
    same(2, b.e.binList().length(), "two in the bin"); same("50% ü&.txt", b.e.binList().getJSONObject(0).get("name"), "its name");
    b.e.undo(done.getString("id"), null, Engine.QUIET); same("one", b.read("d/50% ü&.txt"), "undone");
    b.e.empty(new JSONArray().put(b.e.binList().getJSONObject(0).get("id")), true, Engine.QUIET); same("two", b.read("d/50% ü& (2).txt"), "next to it");
    b.put("tree/x"); Files.createSymbolicLink(new File(b.at("tree/link")).toPath(), new File(b.at("d")).toPath());
    b.e.bin(b.all("tree"), Engine.QUIET);
    same(1, b.e.empty(b.all("d"), false, Engine.QUIET).getJSONArray("failed").length(), "only the bin"); same(1, b.e.empty(b.all(".symbiote-files/bin/files/.."), false, Engine.QUIET).getJSONArray("failed").length(), "no way out");
    b.e.empty(new JSONArray().put(b.e.binList().getJSONObject(0).get("id")), false, Engine.QUIET); same(0, b.e.binList().length(), "erased"); same(true, b.has("d/50% ü&.txt"), "the link's target stays");
    b.e.bin(b.all("d"), Engine.QUIET);
    b.e.cleanUp(System.currentTimeMillis() + 29 * Engine.DAY); same(1, b.e.binList().length(), "29 days"); b.e.cleanUp(System.currentTimeMillis() + 31 * Engine.DAY); same(0, b.e.binList().length(), "31 days");

    // Tidy, rename, make, text, details.
    b.put("dl/a.jpg"); b.put("dl/b.pdf"); b.put("dl/c.pdf");
    final String plan = b.e.previewTidy(b.at("dl"), "kind").getString("id");
    b.put("dl/c.pdf", "changed since"); done = b.e.tidy(plan, Engine.QUIET);
    same("[Documents, Pictures, c.pdf]", b.names("dl"), "tidied"); refuses("again", new Try() { public void go() throws Exception { b.e.tidy(plan, Engine.QUIET); } });
    b.e.undo(done.getString("id"), null, Engine.QUIET); same("[a.jpg, b.pdf, c.pdf]", b.names("dl"), "untidied");
    refuses("already there", new Try() { public void go() throws Exception { b.e.rename(b.at("dl/a.jpg"), "b.pdf"); } });
    refuses("cannot contain", new Try() { public void go() throws Exception { b.e.rename(b.at("dl/a.jpg"), "../x"); } });
    done = b.e.rename(b.at("dl/a.jpg"), "z.jpg"); same(true, b.has("dl/z.jpg"), "renamed"); b.e.undo(done.getString("id"), null, Engine.QUIET); same(true, b.has("dl/a.jpg"), "named back");
    done = b.e.make(b.at("dl"), "n", true); b.put("dl/n/x"); same(1, b.e.undo(done.getString("id"), null, Engine.QUIET).getJSONArray("failed").length(), "not empty");
    same("dl/b.pdf", b.e.text(b.at("dl/b.pdf")).get("text"), "text"); b.put("dl/bin", "a\0b"); refuses("not a text", new Try() { public void go() throws Exception { b.e.text(b.at("dl/bin")); } });
    same(5, b.e.details(b.all("dl")).get("files"), "files counted");

    // An SD card: copy, check, remove; its own bin; stop; cut off.
    File card = new File("/dev/shm/card-" + Engine.newId());
    if (card.mkdir()) try {
      final Room c = new Room();
      c.roots.add(card.getPath());
      c.put("in/a", "a"); Files.write(new File(c.at("in/big")).toPath(), new byte[5000000]);
      done = c.e.transfer("move", c.all("in"), card.getPath(), new JSONObject(), Engine.QUIET);
      same(false, c.has("in"), "moved to the card"); same(5000000, new File(card, "in/big").length(), "whole");
      c.e.bin(new JSONArray().put(card + "/in/a"), Engine.QUIET); same(true, new File(card, ".symbiote-files/bin/files/a").exists(), "the card's own bin");
      c.e.empty(new JSONArray().put(c.e.binList().getJSONObject(0).get("id")), true, Engine.QUIET);
      c.e.undo(done.getString("id"), null, Engine.QUIET); same("a", c.read("in/a"), "back from the card");
      Files.write(new File(c.at("in/big")).toPath(), new byte[300000000]);
      done = c.e.transfer("move", c.all("in"), card.getPath(), new JSONObject(), new Engine.Tell() { public void at(JSONObject p) { new Thread() { public void run() { try { Thread.sleep(20); } catch (InterruptedException e) { /* now, then */ } c.e.stop(); } }.start(); } });
      same(true, done.get("stopped"), "stopped"); same(300000000, new File(c.at("in/big")).length(), "original whole"); same("[.symbiote-files]", Arrays.toString(card.list()), "nothing half left");
      File part = new File(card, ".symbiote-part-0123456789ab"); part.mkdir();
      Files.write(new File(c.r, "app/job.json").toPath(), new JSONObject().put("part", part.getPath()).toString().getBytes("UTF-8")); c.again(); same(false, part.exists(), "half copy cleared");
      Files.write(new File(c.r, "app/job.json").toPath(), new JSONObject().put("part", c.at("in")).toString().getBytes("UTF-8")); c.again(); same(true, c.has("in/a"), "nothing else cleared");
    } finally { new ProcessBuilder("rm", "-rf", card.getPath()).start().waitFor(); }
    System.out.println("ok, " + checks + " checks");
  }
}
