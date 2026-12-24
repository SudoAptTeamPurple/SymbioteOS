package os.symbiote.files;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.apache.commons.compress.archivers.tar.TarArchiveEntry;
import org.apache.commons.compress.archivers.tar.TarArchiveOutputStream;
import org.apache.commons.compress.archivers.tar.TarConstants;
import org.json.JSONArray;
import org.json.JSONObject;

/** Makes, opens and attacks archives on plain Java. Started by test/run.sh, which also gives it the 7z program to compare with. */
public class ArchiveTest extends EngineTest {
  static JSONObject open(Room t, String at, String password) throws Exception { return (JSONObject) t.e.archive(t.at(at), password); }
  static String listed(JSONObject a) throws Exception {
    String[] n = new String[a.getJSONArray("entries").length()];
    for (int i = 0; i < n.length; i++) n[i] = a.getJSONArray("entries").getJSONObject(i).getString("name");
    Arrays.sort(n);
    return Arrays.toString(n);
  }
  static JSONObject unpack(Room t, String at, String names, String dest, String options) throws Exception { return t.e.unpack(t.at(at), names == null ? null : new JSONArray(names), t.at(dest), new JSONObject(options), Engine.QUIET); }
  static JSONObject pack(Room t, String name, String options, String... paths) throws Exception { return t.e.pack(t.all(paths), t.at("."), name, new JSONObject(options), Engine.QUIET); }
  static void zip(File to, String... namesAndTexts) throws Exception {
    try (ZipOutputStream z = new ZipOutputStream(new FileOutputStream(to))) { for (int i = 0; i < namesAndTexts.length; i += 2) { z.putNextEntry(new ZipEntry(namesAndTexts[i])); z.write(namesAndTexts[i + 1].getBytes("UTF-8")); z.closeEntry(); } }
  }
  static int run(File in, String... command) throws Exception { return new ProcessBuilder(command).directory(in).redirectErrorStream(true).redirectOutput(new File("/dev/null")).start().waitFor(); }
  static void clean(Room t, String dir) { for (String n : new File(t.at(dir)).list()) same(false, n.startsWith(".symbiote-part"), "nothing half left"); }
  static String notes(JSONObject r) throws Exception { return r.getJSONArray("failed").toString(); }

  public static void main(String[] a) throws Exception {
    shared = new File(a[0]);
    final String seven = a[1];
    same("a/b", Archives.clean("./a//b/"), "clean"); same("", Archives.clean("./"), "top"); same("a/b", Archives.clean("a\\b"), "Windows");
    for (String bad : new String[] {"../x", "a/../../x", "/etc/x", "C:\\x", "c:x", "..\\x", "a\0b", new String(new char[70]).replace("\0", "a/")}) same(null, Archives.clean(bad), "unsafe " + bad);
    same("other", Archives.type("x.part2.RAR"), "type"); same("tar", Archives.type("a.tar.xz"), "type"); same("one", Archives.type("a.txt.gz"), "type"); same("zip", Archives.type("a.zip.002"), "type"); same("", Archives.type("a.txt"), "type");
    same("photos", Archives.stem("photos.tar.gz"), "stem"); same("a.b", Archives.stem("a.b.part01.rar"), "stem"); same("a", Archives.stem("a.7z.001"), "stem");

    // Every format, with and without a password, there and back, and checked by 7z.
    for (String format : Archives.FORMATS) for (String password : Archives.takesPassword(format) ? new String[] {"", "pässword 1"} : new String[] {""}) for (String level : new String[] {"fast", "best"}) {
      String what = format + " " + level + (password.isEmpty() ? "" : " with password");
      Room t = new Room();
      t.put("in/a ü.txt", "hello"); t.put("in/deep/er/b.txt", "deep"); t.put("in/none", ""); new File(t.at("in/empty")).mkdir(); t.put("c.txt", "sea");
      byte[] much = new byte[3000000]; new java.util.Random(1).nextBytes(much); Files.write(new File(t.at("in/much")).toPath(), much);
      new File(t.at("c.txt")).setLastModified(1000000000000L);
      Files.createSymbolicLink(new File(t.at("in/link")).toPath(), new File("/etc/passwd").toPath());
      JSONObject r = pack(t, "it", new JSONObject().put("format", format).put("level", level).put("password", password).toString(), "in", "c.txt");
      same(1, r.get("done"), what); same(5, r.get("files"), what + " files"); same(true, notes(r).contains("Links are left out"), what + " link");
      if (!seven.isEmpty() && !format.startsWith("tar.")) same(0, run(new File(t.at(".")), seven, "t", "-p" + password, "it." + format), what + " by 7z");
      JSONObject l = open(t, "it." + format, "");
      same("[c.txt, in, in/a ü.txt, in/deep, in/deep/er, in/deep/er/b.txt, in/empty, in/much, in/none]", listed(l), what + " listed");
      if (!password.isEmpty()) {
        same("password", unpack(t, "it." + format, null, ".", "{}").optString("ask"), what + " asks"); same("wrong", unpack(t, "it." + format, null, ".", "{\"password\":\"no\"}").optString("ask"), what + " wrong");
        same(false, t.has("it"), what + " nothing made");
      }
      JSONObject o = new JSONObject().put("password", password);
      r = unpack(t, "it." + format, null, ".", o.toString());
      same(5, r.get("files"), what + " extracted"); same("hello", t.read("it/in/a ü.txt"), what); same("deep", t.read("it/in/deep/er/b.txt"), what); same(true, new File(t.at("it/in/empty")).isDirectory(), what + " empty folder");
      same(true, Arrays.equals(much, Files.readAllBytes(new File(t.at("it/in/much")).toPath())), what + " same bytes"); same(1000000000000L, new File(t.at("it/c.txt")).lastModified(), what + " time");
      unpack(t, "it." + format, null, ".", o.toString()); same(true, t.has("it (2)/c.txt"), what + " numbered");
      t.e.undo(r.getString("id"), null, Engine.QUIET); same(false, t.has("it"), what + " undone"); same(true, t.has("it." + format), what + " archive stays");
      r = unpack(t, "it." + format, "[\"in/deep\",\"c.txt\"]", "in/empty", o.toString()); same("[c.txt, deep]", t.names("in/empty"), what + " chosen"); same("deep", t.read("in/empty/deep/er/b.txt"), what + " chosen");
      String seen = t.e.peek(t.at("it." + format), "in/a ü.txt", o, Engine.QUIET).getString("path"); same("hello", t.e.text(seen).get("text"), what + " looked at");
      for (File h : new File(t.r, "app/history").listFiles()) same(false, !password.isEmpty() && Engine.read(h).contains(password), "no password in the history");
      clean(t, "."); clean(t, "in/empty");
    }

    // Names, links and doubles that try to get out, or to write twice.
    final Room e = new Room();
    zip(new File(e.at("evil.zip")), "../out", "x", "/abs", "x", "..\\win", "x", "ok/../../up", "x", "ok/fine", "fine", "OK2", "1", ".symbiote-files/bin/files/x", "hidden");
    same(4, open(e, "evil.zip", "").get("unsafe"), "unsafe names told");
    JSONObject r = unpack(e, "evil.zip", null, ".", "{}");
    same(3, r.get("files"), "only the safe ones"); same(4, r.getJSONArray("failed").length(), "and says so"); same("fine", e.read("evil/ok/fine"), "safe one"); same("[app, sd]", Arrays.toString(sorted(new File(e.r).list())), "nothing outside");
    try (TarArchiveOutputStream t = new TarArchiveOutputStream(new FileOutputStream(e.at("evil.tar")))) {
      TarArchiveEntry x = new TarArchiveEntry("door", TarConstants.LF_SYMLINK); x.setLinkName(e.r); t.putArchiveEntry(x); t.closeArchiveEntry();
      x = new TarArchiveEntry("door/through"); x.setSize(1); t.putArchiveEntry(x); t.write('x'); t.closeArchiveEntry();
      x = new TarArchiveEntry("hard", TarConstants.LF_LINK); x.setLinkName("/etc/passwd"); t.putArchiveEntry(x); t.closeArchiveEntry();
      x = new TarArchiveEntry("twice"); x.setSize(1); t.putArchiveEntry(x); t.write('1'); t.closeArchiveEntry();
      x = new TarArchiveEntry("twice"); x.setSize(1); t.putArchiveEntry(x); t.write('2'); t.closeArchiveEntry();
      x = new TarArchiveEntry("twice/below"); x.setSize(1); t.putArchiveEntry(x); t.write('3'); t.closeArchiveEntry();
    }
    r = unpack(e, "evil.tar", null, ".", "{}");
    same("[door, twice, twice (2)]", e.names("evil (2)"), "links left out"); same(true, new File(e.at("evil (2)/door")).isDirectory() && !Files.isSymbolicLink(new File(e.at("evil (2)/door")).toPath()), "a real folder"); same(false, new File(e.r, "through").exists(), "not through the link"); same(3, r.getJSONArray("failed").length(), "told: " + notes(r));

    // Bombs and full drives.
    Files.write(new File(e.at("zeros")).toPath(), new byte[8000000]);
    for (String f : new String[] {"zip", "7z", "tar.gz", "tar.xz"}) {
      e.e.big = 1L << 30; e.e.reserve = 0; pack(e, "bomb", "{\"format\":\"" + f + "\"}", "zeros");
      e.e.big = 1000000; same("big", unpack(e, "bomb." + f, null, "evil", "{}").optString("ask"), f + " grows too much"); same("big", e.e.peek(e.at("bomb." + f), "zeros", new JSONObject(), Engine.QUIET).optString("ask"), f + " also to look at"); same(false, e.has("evil/zeros"), f + " nothing made"); clean(e, "evil");
      r = unpack(e, "bomb." + f, null, "evil", "{\"big\":true}"); same(1, r.get("files"), f + " after a yes"); e.e.undo(r.getString("id"), null, Engine.QUIET);
      e.e.reserve = new File(e.at(".")).getUsableSpace() - 1000000; final String g = f;
      refuses("drive", new Try() { public void go() throws Exception { unpack(e, "bomb." + g, null, "evil", "{\"big\":true}"); } }); clean(e, "evil");
    }
    e.e.big = 1L << 30; e.e.reserve = 0;
    r = e.e.unpack(e.at("bomb.tar.xz"), null, e.at("evil"), new JSONObject(), new Engine.Tell() { public void at(JSONObject p) { e.e.stop(); } }); same(true, r.get("stopped"), "stopped"); same(false, e.has("evil/zeros"), "nothing half made"); clean(e, "evil");
    r = e.e.pack(e.all("zeros"), e.at("evil"), "z", new JSONObject(), new Engine.Tell() { public void at(JSONObject p) { e.e.stop(); } }); same(true, r.get("stopped"), "packing stopped"); same(false, e.has("evil/z.zip"), "no half archive"); clean(e, "evil");

    // Damage: a zip gives what is whole, the others give nothing.
    final Room d = new Room();
    d.put("a", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaa1"); d.put("b", "bbbbbbbbbbbbbbbbbbbbbbbbb2");
    pack(d, "hurt", "{}", "a", "b"); byte[] bytes = Files.readAllBytes(new File(d.at("hurt.zip")).toPath()); bytes[36] ^= 0x55; Files.write(new File(d.at("hurt.zip")).toPath(), bytes);
    r = unpack(d, "hurt.zip", null, ".", "{}"); same(1, r.get("files"), "the whole one"); same(true, notes(r).contains("damaged"), "the damaged one told"); same(true, d.read("b (2)").endsWith("2"), "b");
    for (String f : new String[] {"7z", "tar.gz", "tar.xz", "zip"}) {
      pack(d, "cut", "{\"format\":\"" + f + "\"}", "a", "b"); final String at = "cut." + f;
      try (RandomAccessFile x = new RandomAccessFile(d.at(at), "rw")) { x.setLength(x.length() / 2); }
      refuses("damaged", new Try() { public void go() throws Exception { unpack(d, at, null, ".", "{}"); } }); same(false, d.has("cut"), f + " cut off"); clean(d, ".");
    }
    d.put("not.zip", "hello"); d.put("not.7z", "hello"); d.put("not.tar.xz", "hello"); d.put("x.txt", "x");
    for (final String n : new String[] {"not.zip", "not.7z", "not.tar.xz"}) refuses("damaged", new Try() { public void go() throws Exception { open(d, n, ""); } });
    refuses("not an archive", new Try() { public void go() throws Exception { open(d, "x.txt", ""); } }); refuses("storage", new Try() { public void go() throws Exception { d.e.archive("/etc/x.zip", ""); } });

    // The Membrane, for making, extracting and adding.
    final Room m = new Room();
    m.put("Work/a", "w"); m.put("Colony/c", "c"); m.put("free/f", "f");
    m.vaults(new JSONObject("{\"work\":\"{R}/Work\",\"colony\":\"{R}/Colony\"}"));
    m.e.pack(m.all("Work/a"), m.at("Work"), "w", new JSONObject(), Engine.QUIET);
    refuses("Membrane", new Try() { public void go() throws Exception { unpack(m, "Work/w.zip", null, "Colony", "{}"); } });
    refuses("Membrane", new Try() { public void go() throws Exception { unpack(m, "Work/w.zip", null, "Colony", "{\"allowCrossing\":\"true\"}"); } });
    refuses("Membrane", new Try() { public void go() throws Exception { m.e.pack(m.all("Work/a"), m.at("Colony"), "w", new JSONObject(), Engine.QUIET); } });
    m.e.pack(m.all("Colony/c"), m.at("Colony"), "c", new JSONObject(), Engine.QUIET);
    refuses("Membrane", new Try() { public void go() throws Exception { m.e.change(m.at("Colony/c.zip"), null, m.all("Work/a"), "", new JSONObject(), Engine.QUIET); } });
    same("[c, c.zip]", m.names("Colony"), "nothing crossed"); same(true, m.e.checkUnpack(m.at("Work/w.zip"), m.at("Colony")).get("crossing"), "the page is told"); same(false, m.e.checkUnpack(m.at("Work/w.zip"), m.at("free")).get("crossing"), "out of a vault, as with copy");
    unpack(m, "Work/w.zip", null, "Colony", "{\"allowCrossing\":true}"); same("w", m.read("Colony/a"), "approved"); same(true, m.e.history().getJSONObject(0).get("crossed"), "recorded");
    final String look = m.e.peek(m.at("Work/w.zip"), "a", new JSONObject(), Engine.QUIET).getString("path");
    refuses("storage", new Try() { public void go() throws Exception { m.e.transfer("copy", new JSONArray().put(look), m.at("Colony"), new JSONObject(), Engine.QUIET); } });
    refuses("storage", new Try() { public void go() throws Exception { m.e.viewable(look + "/../../../state.json"); } });

    // Changing a zip.
    final Room c = new Room();
    c.put("d/one", "1"); c.put("d/two", "2"); c.put("more/x", "x"); c.put("new", "n"); Files.createSymbolicLink(new File(c.at("more/link")).toPath(), new File("/etc/passwd").toPath());
    for (final String password : new String[] {"", "key"}) {
      final JSONObject o = new JSONObject().put("password", password); final String at = "z" + password + ".zip";
      pack(c, "z" + password, o.toString(), "d");
      if (!password.isEmpty()) { same("password", c.e.change(c.at(at), null, c.all("new"), "", new JSONObject(), Engine.QUIET).optString("ask"), "adding asks"); same("wrong", c.e.change(c.at(at), null, c.all("new"), "", new JSONObject().put("password", "no"), Engine.QUIET).optString("ask"), "and checks"); }
      same(1, c.e.change(c.at(at), null, c.all("more", "new"), "d", o, Engine.QUIET).get("done"), "added");
      same("[d, d/more, d/more/x, d/new, d/one, d/two]", listed(open(c, at, "")), "with them, no link"); if (!seven.isEmpty()) same(0, run(new File(c.at(".")), seven, "t", "-p" + password, at), "7z agrees");
      r = c.e.change(c.at(at), new JSONArray("[\"d/more\",\"d/one\"]"), null, "", o, Engine.QUIET); same("[d, d/new, d/two]", listed(open(c, at, "")), "taken out");
      c.e.undo(r.getString("id"), null, Engine.QUIET); same("[d, d/more, d/more/x, d/new, d/one, d/two]", listed(open(c, at, "")), "back as it was");
      unpack(c, at, "[\"d/new\"]", "more", o.toString()); same("n", c.read("more/new"), "reads"); c.e.bin(c.all("more/new"), Engine.QUIET);
      refuses("empty", new Try() { public void go() throws Exception { c.e.change(c.at(at), new JSONArray("[\"d\"]"), null, "", o, Engine.QUIET); } }); clean(c, ".");
    }
    refuses("into itself", new Try() { public void go() throws Exception { c.e.change(c.at("z.zip"), null, c.all("z.zip"), "", new JSONObject(), Engine.QUIET); } });

    // Archives another program made: hidden names, parts, single files.
    if (!seven.isEmpty()) {
      final Room o = new Room(); File sd = new File(o.at("."));
      byte[] noise = new byte[500000]; new java.util.Random(2).nextBytes(noise); Files.write(new File(o.at("big")).toPath(), noise); o.put("t.txt", "text"); o.put("s1", "one"); o.put("s2", "two");
      run(sd, seven, "a", "-mhe=on", "-ppw", "h.7z", "t.txt"); same("password", open(o, "h.7z", "").optString("ask"), "hidden names"); same("wrong", open(o, "h.7z", "no").optString("ask"), "hidden names, wrong"); same("[t.txt]", listed(open(o, "h.7z", "pw")), "hidden names, right");
      run(sd, seven, "a", "-v200k", "v.7z", "big"); run(sd, seven, "a", "-v200k", "v.zip", "big");
      for (String v : new String[] {"v.7z.001", "v.zip.002"}) { same("[big]", listed(open(o, v, "")), v); same(false, open(o, v, "").get("change"), "parts stay as they are"); JSONObject u = unpack(o, v, null, ".", "{}"); same(true, Arrays.equals(noise, Files.readAllBytes(new File(u.getJSONArray("made").getString(0)).toPath())), v + " whole"); }
      new File(o.at("v.7z.001")).delete(); refuses("first part", new Try() { public void go() throws Exception { open(o, "v.7z.002", ""); } });
      run(sd, seven, "a", "-ms=on", "solid.7z", "s1", "s2", "t.txt"); unpack(o, "solid.7z", "[\"s2\"]", ".", "{}"); same("two", o.read("s2 (2)"), "one from a solid 7z");
      run(sd, seven, "a", "-mem=ZipCrypto", "-ppw", "old.zip", "t.txt"); same("wrong", unpack(o, "old.zip", null, ".", "{\"password\":\"no\"}").optString("ask"), "old zip password"); same(1, unpack(o, "old.zip", null, ".", "{\"password\":\"pw\"}").get("files"), "old zip password");
      for (String x : new String[] {"gzip:t.txt.gz", "bzip2:t.txt.bz2", "xz:t.txt.xz"}) { String[] p = x.split(":"); run(sd, seven, "a", "-t" + p[0], p[1], "t.txt"); same("[t.txt]", listed(open(o, p[1], "")), p[1]); JSONObject u = unpack(o, p[1], null, ".", "{}"); same("text", Engine.read(new File(u.getJSONArray("made").getString(0))), p[1]); }
    }

    // RAR and the other kinds of libarchive, when its library for this computer is given.
    File samples = a.length > 2 && !a[2].isEmpty() ? new File(a[2]) : null;
    if (samples != null) {
      final Room n = new Room();
      int good = 0;
      for (File f : samples.listFiles()) {
        String name = f.getName(); Files.copy(f.toPath(), new File(n.at(name)).toPath());
      }
      for (File f : samples.listFiles()) {
        String name = f.getName(), dir = "x-" + name;
        if (name.matches(".*part0*([2-9]|1\\d).*")) continue;
        new File(n.at(dir)).mkdir();
        String said;
        try { JSONObject l = open(n, name, ""); JSONObject u = unpack(n, name, null, dir, "{}"); good++; said = l.getJSONArray("entries").length() + " listed, " + u.get("files") + " files, " + u.getJSONArray("failed").length() + " left out"; } catch (IOException x) { said = "refused: " + x.getMessage(); clean(n, dir); same("[]", n.names(dir), name + " nothing made"); }
        System.out.println("  " + name + ": " + said);
      }
      same(true, good > 0, "some opened");
    } else System.out.println("RAR and libarchive's other kinds: not tested, no library given");
    System.out.println("ok, " + checks + " checks");
  }
  static String[] sorted(String[] a) { Arrays.sort(a); return a; }
}
