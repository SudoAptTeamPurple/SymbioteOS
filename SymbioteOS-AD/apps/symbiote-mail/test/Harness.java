package os.symbiote.mail;

import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONObject;

/** Answers the page like MainActivity does, with the real engine, but over standard input and output. Only for page.test.mjs. */
public class Harness {
  static final Map<String, JSONObject> accounts = new HashMap<>();
  static final Map<String, String> passwords = new HashMap<>();
  static final Map<String, Engine> engines = new HashMap<>();
  static JSONArray diary = new JSONArray();
  static File box;
  static String ca;
  public static void main(String[] a) throws Exception {
    PrintStream out = new PrintStream(System.out, true, "UTF-8");
    System.setOut(System.err);
    ca = a[0]; box = new File(a[1]);
    BufferedReader in = new BufferedReader(new InputStreamReader(System.in, "UTF-8"));
    for (String line; (line = in.readLine()) != null; ) {
      JSONObject ask = new JSONObject(line);
      new Thread(() -> {
        JSONObject reply = new JSONObject().put("n", ask.getInt("n"));
        try { Object v = answer(ask.getString("name"), ask.getJSONArray("args")); reply.put("value", v == null ? JSONObject.NULL : v); } catch (Throwable e) { reply.put("error", String.valueOf(e.getMessage() == null ? e : e.getMessage())); }
        synchronized (out) { out.println(reply); }
      }).start();
    }
    System.exit(0);
  }
  static File file(String name) { File d = new File(box, UUID.randomUUID().toString()); d.mkdirs(); return new File(d, name); }
  static Object answer(String name, JSONArray a) throws Exception {
    if (name.equals("info")) return new JSONObject().put("version", "test").put("accounts", new JSONArray(accounts.values())).put("draft", new JSONObject());
    if (name.equals("diary")) return diary;
    if (name.equals("keepDiary")) { diary = a.getJSONArray(0); return true; }
    if (name.equals("look")) return new TestEngine(ca).look(Engine.clean(a.getJSONObject(0)));
    if (name.equals("save")) {
      JSONObject conf = Engine.clean(a.getJSONObject(0));
      String id = conf.getString("id"), password = a.optString(1).isEmpty() ? passwords.get(id) : a.getString(1);
      if (!engines.containsKey(id)) engines.put(id, new TestEngine(ca));
      engines.get(id).tryOut(conf, password);
      accounts.put(id, conf); passwords.put(id, password);
      return conf;
    }
    if (name.equals("stage")) { File f = file(a.getString(0)); Files.writeString(f.toPath(), a.getString(1)); return new JSONObject().put("token", f.getPath()).put("name", f.getName()).put("size", f.length()); }
    String id = a.getString(0), password = passwords.get(id);
    JSONObject conf = accounts.get(id);
    Engine e = engines.get(id);
    if (name.equals("folders")) return e.folders(conf, password);
    if (name.equals("list")) return e.list(conf, password, a.getString(1), a.getInt(2), a.getJSONObject(3));
    if (name.equals("get")) return e.get(conf, password, a.getString(1), a.getLong(2), a.getLong(3));
    if (name.equals("change")) return e.change(conf, password, a.getString(1), a.getLong(2), a.getJSONArray(3), a.getString(4));
    if (name.equals("file")) { File f = e.attachment(conf, password, a.getString(1), a.getLong(2), a.getLong(3), a.getString(4), box); return a.getString(5).equals("read") ? Files.readString(f.toPath()) : "Saved " + f.getName(); }
    if (name.equals("send")) { List<File> files = new ArrayList<>(); for (Object t : a.getJSONArray(2)) files.add(new File(String.valueOf(t))); return e.send(conf, password, a.getJSONObject(1), files); }
    return true;
  }
}
