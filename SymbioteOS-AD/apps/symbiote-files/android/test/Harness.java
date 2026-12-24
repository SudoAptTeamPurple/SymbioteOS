package os.symbiote.files;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpServer;
import java.io.File;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/** Serves the phone's page from the built app, with the phone's real engine behind it. Only for page.test.mjs, on this computer. */
public class Harness {
  public static void main(String[] a) throws Exception {
    final File ui = new File(a[0]);
    final String phone = new File(a[1]).getCanonicalPath(), card = new File(a[2]).getCanonicalPath();
    final Engine e = new Engine(new File(a[3]), new JSONObject(Engine.read(new File(ui, "kinds.json"))), new JSONObject(Engine.read(new File(ui, "folders.json"))), new Engine.Place() { public List<String> roots() { return Arrays.asList(phone, card); } });
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.setExecutor(Executors.newCachedThreadPool());
    server.createContext("/call/", new HttpHandler() { public void handle(HttpExchange x) throws IOException {
      JSONObject out = new JSONObject();
      try {
        String name = x.getRequestURI().getPath().substring(6);
        JSONArray args = new JSONArray(new String(x.getRequestBody().readAllBytes(), "UTF-8"));
        Object value;
        if (name.equals("info")) value = new JSONObject().put("phone", true).put("access", true).put("openVaults", new JSONArray("[\"colony\",\"work\"]")).put("kinds", e.kindLists()).put("sorter", true).put("start", "").put("binDays", 30);
        else if (name.equals("places")) value = new JSONObject().put("folders", new JSONArray().put(place("home", "Phone storage", phone)).put(place("downloads", "Downloads", phone + "/Download")).put(place("pictures", "Pictures", phone + "/Pictures")))
            .put("drives", new JSONArray().put(place("", "Phone storage", phone).put("free", 61000000000L).put("all", 128000000000L)).put(place("", "SD card", card).put("free", 20000000000L).put("all", 64000000000L)));
        else if (name.equals("picture")) value = Base64.getEncoder().encodeToString(Files.readAllBytes(new File(e.viewable(args.getString(0))).toPath()));
        else if (name.equals("stop")) { e.stop(); value = true; }
        else if (name.equals("share") || name.equals("open") || name.equals("exit")) value = true;
        else value = e.answer(name, args, Engine.QUIET);
        out.put("value", value == null ? JSONObject.NULL : value);
      } catch (Exception wrong) { out.put("error", String.valueOf(wrong.getMessage())); }
      send(x, "application/json", out.toString().getBytes("UTF-8"));
    } });
    server.createContext("/", new HttpHandler() { public void handle(HttpExchange x) throws IOException {
      File f = new File(ui, x.getRequestURI().getPath().substring(1));
      if (!f.getCanonicalPath().startsWith(ui.getCanonicalPath() + "/") || !f.isFile()) { x.sendResponseHeaders(404, -1); return; }
      String n = f.getName();
      send(x, n.endsWith(".html") ? "text/html" : n.endsWith(".css") ? "text/css" : n.endsWith(".js") ? "text/javascript" : n.endsWith(".svg") ? "image/svg+xml" : "font/woff2", Files.readAllBytes(f.toPath()));
    } });
    server.start();
    System.out.println("http://127.0.0.1:" + server.getAddress().getPort() + "/index.html");
  }
  static JSONObject place(String key, String name, String path) { return new JSONObject().put("key", key).put("name", name).put("path", path); }
  static void send(HttpExchange x, String type, byte[] body) throws IOException {
    x.getResponseHeaders().set("Content-Type", type);
    x.sendResponseHeaders(200, body.length);
    x.getResponseBody().write(body);
    x.close();
  }
}
