package os.symbiote.notes;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/** The phone's reminders and files on plain Java. Reminders run the same cases as the window. */
public class NotesTest {
  static int checks;
  static void same(Object want, Object got, String what) { checks++; if (!String.valueOf(want).equals(String.valueOf(got))) throw new AssertionError(what + "\nwant: " + want + "\ngot:  " + got); }
  interface Job { void run() throws Exception; }
  static void refused(String why, Job job) throws Exception { checks++; try { job.run(); } catch (java.io.IOException e) { if (e.getMessage().contains(why)) return; throw e; } throw new AssertionError("Not refused: " + why); }
  static String text(File f) throws Exception { return new String(Files.readAllBytes(f.toPath()), "UTF-8"); }
  static JSONObject item(String kind, String path, long at) { return new JSONObject().put("kind", kind).put("v", "colony").put("path", path).put("title", path).put("at", at); }

  public static void main(String[] args) throws Exception {
    JSONObject cases = new JSONObject(text(new File(args[0])));
    for (Object o : cases.getJSONArray("read")) {
      JSONObject c = (JSONObject) o; Remind r = Remind.of(c.getString("text"));
      same(c.getString("at"), r == null ? "" : Remind.stamp(r.at), "read " + c.getString("text"));
      same(c.getString("repeat"), r == null ? "" : r.repeat, "repeat " + c.getString("text"));
    }
    for (Object o : cases.getJSONArray("done")) { JSONObject c = (JSONObject) o; same(c.getString("want"), Remind.done(c.getString("text"), Remind.when(c.getString("now")).getTimeInMillis()), c.getString("why")); }

    Path home = Files.createTempDirectory("notes-phone").toRealPath();
    final File root = home.resolve("Colony").toFile();
    new File(root, "Work").mkdirs();
    Map<String, String> roots = new HashMap<String, String>();
    roots.put("colony", root.getPath()); roots.put("work", root + "/Work");
    final Vaults v = new Vaults(roots);
    Files.write(home.resolve("secret.md"), "secret".getBytes());
    Files.createSymbolicLink(root.toPath().resolve("out"), home);
    for (final String p : new String[] {"../secret.md", "/etc/x.md", "out/secret.md", ".git/x.md", "a//b.md", "", "a/./b.md"}) {
      refused("", new Job() { public void run() throws Exception { v.check("colony", p); } });
      same("{}", v.read("colony", new JSONArray().put(p)), "read " + p);
    }
    refused("another vault", new Job() { public void run() throws Exception { v.write("colony", "Work/a.md", "x", null); } });
    refused("stay on the computer", new Job() { public void run() throws Exception { v.list("os"); } });
    refused("Only notes", new Job() { public void run() throws Exception { v.write("colony", "a.sh", "x", null); } });

    String rev = v.write("colony", "New/a.md", "one", null).getString("rev");
    refused("already there", new Job() { public void run() throws Exception { v.write("colony", "New/a.md", "two", null); } });
    rev = v.write("colony", "New/a.md", "two!", rev).getString("rev");
    Files.write(new File(root, "New/a.md").toPath(), "from another app".getBytes());
    same("from another app", v.write("colony", "New/a.md", "three", rev).getString("text"), "conflict");
    same("from another app", text(new File(root, "New/a.md")), "newer file kept");
    v.write("colony", "New/b.md", "b", null);
    refused("already there", new Job() { public void run() throws Exception { v.move("colony", "New/b.md", "New/a.md"); } });
    refused("into itself", new Job() { public void run() throws Exception { v.move("colony", "New", "New/in"); } });
    v.move("colony", "New/b.md", "Else/c.md");
    same("b", text(new File(root, "Else/c.md")), "moved");

    v.trash("colony", "New/a.md");
    same(1, v.bin("colony").length(), "bin");
    same("a", v.bin("colony").getJSONObject(0).getString("name"), "bin name");
    v.write("colony", "New/a.md", "a new one", null);
    same("New/a 2.md", v.restore("colony", v.bin("colony").getJSONObject(0).getString("id")), "restored beside the new one");
    same("from another app", text(new File(root, "New/a 2.md")), "restored text");
    v.trash("colony", "New");
    same("New", v.restore("colony", v.bin("colony").getJSONObject(0).getString("id")), "a whole folder");
    same("a new one", text(new File(root, "New/a.md")), "with its notes");
    v.trash("colony", "Else"); v.emptyBin("colony");
    same(0, v.bin("colony").length(), "emptied");
    same("secret", new String(Files.readAllBytes(home.resolve("secret.md"))), "outside untouched");

    v.write("colony", "R.md", "---\nremind: 2026-12-25T09:00\nrepeat: daily\n---\nHi\n", null);
    v.write("colony", "6.Templates/T.md", "---\nremind: 2026-12-25T09:00\n---\n", null);
    v.write("work", "W.md", "---\nremind: 2026-12-25T09:00\n---\n", null);
    same(1, v.reminders("colony").length(), "only this vault's reminders, no templates");
    same(true, v.done("colony", "R.md", Remind.when("2026-12-25T10:00").getTimeInMillis()), "done");
    same("---\nremind: 2026-12-26T09:00\nrepeat: daily\n---\nHi\n", text(new File(root, "R.md")), "next day");

    long h = 3600000L, now = 1000 * h;
    JSONObject note = item("", "n.md", now - 30 * h), late = item("event", "old", now - 7 * h), soon = item("event", "soon", now + h), state = new JSONObject().put("list", new JSONArray().put(note).put(late).put(soon));
    Due d = Due.turn(state, now);
    same(1, d.show.size(), "a late note shows, a stale event does not"); same(now + h, d.next, "next alarm");
    same(0, Due.turn(state, now).show.size(), "shown once");
    state = new JSONObject(state.toString()); // as after the phone restarts
    d = Due.turn(state, now + h);
    same("soon", d.show.get(0).getString("title"), "the event on time"); same(Long.MAX_VALUE, d.next, "nothing left");
    Due.snooze(state, Due.key(note), now + 2 * h);
    same(now + 2 * h, Due.turn(state, now + h).next, "put off"); same("n.md", Due.turn(state, now + 2 * h).show.get(0).getString("title"), "and back");
    Due.replace(state, "colony", new JSONArray().put(item("", "n.md", now + 50 * h)));
    d = Due.turn(state, now + 3 * h);
    same(Due.key(note), d.gone.get(0), "the old notification goes when the note changed"); same(now + 50 * h, d.next, "the new time");
    System.out.println(checks + " checks passed");
  }
}
