package os.symbiote.browser;

import android.app.Dialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.PersistableBundle;
import android.provider.MediaStore;
import android.text.format.DateUtils;
import android.util.Base64;
import android.view.View;
import android.webkit.URLUtil;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;
import org.mozilla.geckoview.GeckoSession.ContentDelegate.ContextElement;
import org.mozilla.geckoview.GeckoSession.PermissionDelegate.ContentPermission;
import org.mozilla.geckoview.GeckoWebExecutor;
import org.mozilla.geckoview.WebRequest;
import org.mozilla.geckoview.WebResponse;

/** The sheets that come up from the bottom. Gold appears only where something crosses between vaults. */
final class Panels {
  private final MainActivity a;
  private Dialog open;
  Panels(MainActivity a) { this.a = a; }

  Dialog sheet(String name, View inside) {
    if (open != null && open.isShowing()) open.dismiss();
    Vault v = a.tab == null ? Vault.COLONY : a.tab.vault;
    return open = Ui.sheet(a, name, v.deep, v.keeps() ? v.black : Ui.SURFACE, inside);
  }
  void shut() { if (open != null) { open.dismiss(); open = null; } }
  private View row(int icon, String name, String under, Runnable go) { return Ui.item(a, icon, a.tab.vault.soft, name, under, null, () -> { shut(); go.run(); }); }
  private TextView note(String s) { TextView t = Ui.text(a, s, 14, Ui.MUTED, Ui.body); Ui.pad(t, 12, 8); return t; }
  private View main(String s, Runnable go) { Vault v = a.tab.vault; return Ui.button(a, s, v.bright, 0, Ui.VOID, () -> { shut(); go.run(); }); }
  private View second(String s, Runnable go) { return Ui.button(a, s, 0, a.tab.vault.deep, Ui.INK, () -> { shut(); go.run(); }); }
  private LinearLayout.LayoutParams wide() { return Ui.gap(a, Ui.FULL, Ui.WRAP, 8, 8, 8, 0); }

  // ---------- menu ----------
  void menu() {
    Tab t = a.tab;
    boolean page = !t.url.isEmpty();
    LinearLayout all = Ui.column(a), top = Ui.row(a);
    boolean forward = t.session != null && t.canForward;
    boolean marked = page && t.vault.keeps() && a.store.marked(t.vault, t.url);
    quick(top, R.drawable.i_back, "Back", true, () -> a.onBackPressed());
    quick(top, R.drawable.i_forward, "Forward", forward, () -> { t.problem = null; t.session.goForward(); });
    quick(top, R.drawable.i_reload, "Reload", page, a::reload);
    quick(top, R.drawable.i_share, "Share", page, () -> share(t.url));
    all.addView(top);
    all.addView(row(R.drawable.i_plus, "New tab", null, () -> a.newTab(t.vault, "")));
    all.addView(row(R.drawable.i_mask, "New private tab", null, () -> a.newTab(Vault.PRIVATE, "")));
    if (page && t.vault.keeps()) all.addView(row(R.drawable.i_star, marked ? "Remove bookmark" : "Bookmark", null, () -> { if (marked) a.store.unmark(t.vault, t.url); else a.store.mark(t.vault, t.url, t.title); a.say(marked ? "Bookmark removed." : "Bookmarked in " + t.vault.title + "."); }));
    if (t.vault.keeps()) all.addView(row(R.drawable.i_history, "History", null, () -> history("")));
    all.addView(row(R.drawable.i_download, "Downloads", null, this::downloads));
    if (page && t.problem == null) {
      all.addView(row(R.drawable.i_search, "Find in page", null, a::find));
      all.addView(row(R.drawable.i_desktop, t.desktop ? "Show the phone site" : "Show the desktop site", null, () -> a.desktop(t)));
      all.addView(row(R.drawable.i_cross, t.vault.keeps() ? "Open in " + t.vault.other().title : "Open in a vault", null, () -> cross(t.vault, t.url)));
    }
    all.addView(row(R.drawable.i_settings, "Settings", null, this::settings));
    sheet(null, all);
  }
  private void quick(LinearLayout to, int icon, String name, boolean on, Runnable go) {
    LinearLayout c = Ui.column(a);
    c.setGravity(android.view.Gravity.CENTER); Ui.pad(c, 4, 8);
    c.addView(Ui.icon(a, icon, on ? Ui.INK : Ui.LINE), Ui.size(Ui.dp(a, 28), Ui.dp(a, 28)));
    TextView t = Ui.text(a, name, 13, on ? Ui.MUTED : Ui.LINE, Ui.body);
    c.addView(t, Ui.size(Ui.WRAP, Ui.WRAP));
    c.setEnabled(on);
    if (on) { c.setBackground(Ui.tap(a, 0, 0, 12)); c.setOnClickListener(v -> { shut(); go.run(); }); }
    to.addView(c, Ui.grow());
  }

  // ---------- vaults and tabs ----------
  void vaults() {
    LinearLayout all = Ui.column(a);
    for (Vault v : Vault.values()) {
      long n = a.tabs.stream().filter(t -> t.vault == v && (!t.url.isEmpty())).count();
      View here = Ui.text(a, a.tab.vault == v ? "You’re here" : "", 13, v.soft, Ui.bold);
      all.addView(Ui.item(a, v.keeps() ? R.drawable.i_tab : R.drawable.i_mask, v.bright, v.title, v.keeps() ? (n == 1 ? "1 tab" : n + " tabs") : "Forgotten when you close it", here, () -> { shut(); a.enter(v); }), Ui.gap(a, Ui.FULL, Ui.WRAP, 0, 0, 0, 4));
    }
    all.addView(note("Each vault has its own tabs, bookmarks, history and sign-ins. Symbiote OS stays on the computer."));
    sheet("Vaults", all);
  }
  void tabs() {
    Vault v = a.tab.vault;
    LinearLayout all = Ui.column(a);
    all.addView(main("New tab", () -> a.newTab(v, "")), Ui.gap(a, Ui.FULL, Ui.WRAP, 8, 0, 8, 8));
    List<Tab> mine = new ArrayList<>();
    for (Tab t : a.tabs) if (t.vault == v) mine.add(t);
    for (Tab t : mine) {
      View close = Ui.iconButton(a, R.drawable.i_close, Ui.MUTED, "Close " + t.name(), () -> { shut(); boolean more = mine.size() > 1; a.close(t); if (more) tabs(); });
      View r = Ui.item(a, t.url.isEmpty() ? R.drawable.i_plus : R.drawable.i_globe, t == a.tab ? v.bright : Ui.MUTED, t.name(), Address.host(t.url), close, () -> { shut(); a.show(t); });
      if (t == a.tab) r.setBackground(Ui.tap(a, Ui.RAISED, v.deep, 12));
      all.addView(r);
    }
    if (mine.size() > 1) all.addView(second("Close all " + mine.size() + " tabs", () -> a.closeAll(v)), wide());
    sheet(v.keeps() ? v.title : "Private tabs", all);
  }

  /** The membrane: only the address goes across, and only when the person says so, each time. */
  void cross(Vault from, String url) {
    LinearLayout all = Ui.column(a);
    TextView t = Ui.text(a, url, 13, Ui.GOLD_SOFT, Ui.mono);
    t.setMaxLines(4); Ui.pad(t, 12, 4);
    all.addView(t);
    all.addView(note("Only this address goes across. Your sign-ins stay in " + from.title + ". The address itself can hold private details."));
    for (Vault to : Vault.values()) if (to.keeps() && to != from)
      all.addView(Ui.button(a, "Open in " + to.title, Ui.GOLD, 0, Ui.VOID, () -> { shut(); a.newTab(to, url); }), wide());
    all.addView(Ui.button(a, "Stay here", 0, Ui.GOLD, Ui.INK, this::shut), wide());
    shut();
    open = Ui.sheet(a, "Cross between vaults?", Ui.GOLD, Ui.GOLD_BLACK, all);
  }
  void incoming(String url) {
    LinearLayout all = Ui.column(a);
    TextView t = Ui.text(a, url, 13, Ui.MUTED, Ui.mono);
    t.setMaxLines(4); Ui.pad(t, 12, 4);
    all.addView(t);
    for (Vault v : Vault.values()) all.addView(Ui.button(a, v.title, v.keeps() ? v.bright : 0, v.keeps() ? 0 : v.bright, v.keeps() ? Ui.VOID : Ui.INK, () -> { shut(); a.newTab(v, url); }), wide());
    sheet("Where should this link open?", all);
  }

  // ---------- links ----------
  void held(Tab t, ContextElement e) {
    if (t != a.tab) return;
    boolean link = Address.web(e.linkUri);
    if (e.type == ContextElement.TYPE_IMAGE) picture(t, e.linkUri, e.srcUri);
    else if (link) link(t, e.linkUri, null);
  }
  void link(Tab t, String url, Store.Item bookmark) {
    LinearLayout all = Ui.column(a);
    linkRows(all, t, url);
    if (bookmark != null) all.addView(row(R.drawable.i_trash, "Remove bookmark", null, () -> { a.store.unmark(t.vault, url); a.changed(a.tab); }));
    sheet(bookmark != null ? bookmark.name() : Address.host(url), all);
  }
  private void linkRows(LinearLayout all, Tab t, String url) {
    all.addView(note(url.length() > 200 ? url.substring(0, 200) + "…" : url));
    all.addView(row(R.drawable.i_plus, "Open in a new tab", null, () -> a.newTab(t.vault, url)));
    if (t.vault.keeps()) all.addView(row(R.drawable.i_mask, "Open in a private tab", null, () -> a.newTab(Vault.PRIVATE, url)));
    all.addView(row(R.drawable.i_cross, t.vault.keeps() ? "Open in " + t.vault.other().title : "Open in a vault", null, () -> cross(t.vault, url)));
    all.addView(row(R.drawable.i_copy, "Copy link", null, () -> copy(url)));
    all.addView(row(R.drawable.i_share, "Share link", null, () -> share(url)));
  }
  private void picture(Tab t, String link, String picture) {
    LinearLayout all = Ui.column(a);
    if (Address.web(link)) linkRows(all, t, link);
    if (Address.web(picture) || picture != null && picture.startsWith("data:")) all.addView(row(R.drawable.i_download, "Save picture", null, () -> savePicture(t, picture)));
    if (all.getChildCount() > 0) sheet("Picture", all);
  }
  void copy(String url) {
    ClipData clip = ClipData.newPlainText("", url);
    if (!a.tab.vault.keeps()) { PersistableBundle b = new PersistableBundle(); b.putBoolean("android.content.extra.IS_SENSITIVE", true); clip.getDescription().setExtras(b); }
    a.getSystemService(ClipboardManager.class).setPrimaryClip(clip);
    if (Build.VERSION.SDK_INT < 33) a.say("Copied.");
  }
  private void share(String url) { a.startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType(ClipDescription.MIMETYPE_TEXT_PLAIN).putExtra(Intent.EXTRA_TEXT, url), null)); }

  void leave(Tab t, String url) {
    Intent go = Page.outside(url);
    if (go == null) { a.say("That link can’t be opened."); return; }
    LinearLayout all = Ui.column(a);
    all.addView(note(Address.host(t.shown) + " wants to open another app with this link:"));
    TextView at = Ui.text(a, go.getDataString().length() > 200 ? go.getDataString().substring(0, 200) + "…" : go.getDataString(), 13, Ui.INK, Ui.mono); Ui.pad(at, 12, 4);
    all.addView(at);
    all.addView(main("Open the app", () -> { try { a.startActivity(go); } catch (ActivityNotFoundException | SecurityException e) { a.say("No app on this phone opens that link."); } }), wide());
    all.addView(second("Stay here", () -> {}), wide());
    sheet("Leave Symbiote Orbweaver?", all);
  }

  // ---------- this site ----------
  void site(Tab t) {
    String host = Address.host(t.problem != null ? t.problem.url : t.url);
    LinearLayout all = Ui.column(a);
    boolean safe = MainActivity.secure(t);
    java.security.cert.X509Certificate cert = safe && t.security != null ? t.security.certificate : null;
    all.addView(Ui.item(a, safe ? R.drawable.i_lock : R.drawable.i_unlock, a.tab.vault.soft, safe ? "The connection is encrypted" : "The connection is not encrypted", cert != null ? "Checked by " + organisation(cert.getIssuerX500Principal().getName()) : safe ? "" : Address.home(host) ? "Normal for your own devices on the tailnet" : "Others on the network can read this page", null, null));
    boolean trusted = t.tracking != null && t.tracking.value == ContentPermission.VALUE_ALLOW;
    all.addView(Ui.item(a, R.drawable.i_shield, a.tab.vault.soft, trusted ? "Trackers may load on this site" : t.blocked == 1 ? "1 tracker request blocked" : t.blocked + " tracker requests blocked", a.blocking ? "" : "Blocking is off in Settings", null, null));
    if (a.blocking && t.tracking != null && t.problem == null) all.addView(second(trusted ? "Block trackers here again" : "Site broken? Allow its trackers", () -> a.trust(t, !trusted)), wide());
    all.addView(second("Copy address", () -> copy(t.url)), wide());
    sheet(host, all);
  }

  private static String organisation(String name) {
    java.util.regex.Matcher m = java.util.regex.Pattern.compile("(?:^|,)O=((?:\\\\.|[^,\\\\])+)").matcher(name);
    return m.find() ? m.group(1).replace("\\", "") : name;
  }

  // ---------- questions from pages ----------
  /** Yes only when the person presses Allow. */
  void allow(String title, String text, Consumer<Boolean> answer) {
    LinearLayout all = Ui.column(a);
    all.addView(note(text));
    boolean[] yes = {false};
    all.addView(main("Allow", () -> yes[0] = true), wide());
    all.addView(second("Don’t allow", () -> {}), wide());
    sheet(title, all).setOnDismissListener(d -> answer.accept(yes[0]));
  }

  // ---------- downloads ----------
  /** The engine has already asked for the file with this vault's sign-in, and hands over the open stream. */
  void download(Tab t, WebResponse r) {
    if (r.body == null) return;
    String type = header(r, "content-type"), length = header(r, "content-length");
    if (type != null) type = type.split(";")[0].trim();
    // The engine's own mark for "look at the name", used for files a page made itself.
    if (type != null && type.startsWith("application/x-vnd.mozilla")) type = null;
    long size = length != null && length.matches("\\d{1,15}") ? Long.parseLong(length) : -1;
    String name = Address.fileName(URLUtil.guessFileName(r.uri, header(r, "content-disposition"), type));
    LinearLayout all = Ui.column(a);
    String from = Address.host(r.uri.startsWith("blob:") ? r.uri.substring(5) : r.uri);
    all.addView(Ui.item(a, R.drawable.i_download, t.vault.soft, name, (size > 0 ? Downloads.size(size) + " from " : "From ") + (from.isEmpty() ? Address.host(t.shown) : from), null, null));
    if (name.toLowerCase(java.util.Locale.ROOT).matches(".*\\.(apk|apks|xapk|apkm)")) all.addView(note("This is an app. Only install it if you know who made it."));
    if (Address.upgradable(r.uri)) all.addView(note("The file comes over a connection that is not encrypted, so it could be changed on the way."));
    all.addView(note("Saved in " + Downloads.folder(t.vault) + "."));
    boolean[] yes = {false};
    Downloads.Job job = new Downloads.Job(t.vault, r.body, name, type, size);
    all.addView(main("Download", () -> { yes[0] = true; a.needNotes(() -> { Downloads.start(a, job); a.say("Downloading. See the notification for progress."); }); }), wide());
    all.addView(second("Cancel", () -> {}), wide());
    // Reading may wait on the network, so the stream is closed away from the window's thread.
    sheet("Download this file?", all).setOnDismissListener(d -> { if (!yes[0]) new Thread(() -> { try { r.body.close(); } catch (IOException e) { /* it was not wanted */ } }).start(); });
    // A link that opened a tab only to download leaves an empty tab behind.
    if (t.popup && t.shown.isEmpty()) a.close(t);
  }
  private static String header(WebResponse r, String name) {
    for (java.util.Map.Entry<String, String> h : r.headers.entrySet()) if (h.getKey().equalsIgnoreCase(name)) return h.getValue();
    return null;
  }
  /** Pictures are fetched again without any sign-in, so one that only shows to members can't be saved this way. */
  private void savePicture(Tab t, String url) {
    if (url.startsWith("data:")) { saveData(t, url); return; }
    new GeckoWebExecutor(a.engine).fetch(new WebRequest(url), GeckoWebExecutor.FETCH_FLAGS_ANONYMOUS | (t.vault.keeps() ? 0 : GeckoWebExecutor.FETCH_FLAGS_PRIVATE))
        .accept(r -> { if (r != null && r.statusCode == 200) download(t, r); else a.say("The site did not hand over the picture."); }, e -> a.say("The picture could not be fetched."));
  }
  private void saveData(Tab t, String data) {
    int comma = data.indexOf(',');
    if (comma < 0) { a.say("The picture could not be read."); return; }
    String head = data.substring(5, comma), type = head.split(";")[0];
    new Thread(() -> {
      String said;
      try {
        byte[] bytes = head.endsWith(";base64") ? Base64.decode(data.substring(comma + 1), Base64.DEFAULT) : Uri.decode(data.substring(comma + 1)).getBytes("UTF-8");
        Downloads.write(a, t.vault, "picture", type, bytes);
        said = "Saved in " + Downloads.folder(t.vault) + ".";
      } catch (IOException | RuntimeException e) { said = "The picture was not saved."; }
      String s = said;
      a.runOnUiThread(() -> a.say(s));
    }).start();
  }
  /** Only files this app saved: Android shows an app its own downloads without any storage permission. */
  void downloads() {
    LinearLayout all = Ui.column(a);
    Vault v = a.tab.vault;
    String[] want = {MediaStore.Downloads._ID, MediaStore.Downloads.DISPLAY_NAME, MediaStore.Downloads.SIZE, MediaStore.Downloads.DATE_ADDED, MediaStore.Downloads.MIME_TYPE};
    try (Cursor c = a.getContentResolver().query(MediaStore.Downloads.EXTERNAL_CONTENT_URI, want, MediaStore.Downloads.OWNER_PACKAGE_NAME + " = ? AND " + MediaStore.Downloads.RELATIVE_PATH + " = ?", new String[] {a.getPackageName(), Downloads.folder(v) + "/"}, MediaStore.Downloads.DATE_ADDED + " DESC")) {
      while (c != null && c.moveToNext() && all.getChildCount() < 200) {
        Uri file = Uri.withAppendedPath(MediaStore.Downloads.EXTERNAL_CONTENT_URI, c.getString(0));
        String type = c.getString(4);
        all.addView(row(R.drawable.i_download, c.getString(1), Downloads.size(c.getLong(2)) + ", " + DateUtils.getRelativeTimeSpanString(c.getLong(3) * 1000), () -> { try { a.startActivity(Downloads.view(file, type)); } catch (ActivityNotFoundException e) { a.say("No app on this phone opens this kind of file."); } }));
      }
    }
    if (all.getChildCount() == 0) all.addView(note("Nothing downloaded here yet."));
    all.addView(note("Files are in " + Downloads.folder(v) + " on this phone."));
    sheet("Downloads", all);
  }

  // ---------- history ----------
  void history(String words) {
    Vault v = a.tab.vault;
    LinearLayout all = Ui.column(a), list = Ui.column(a);
    EditText field = Ui.field(a, "Search history", v.deep);
    all.addView(field, Ui.gap(a, Ui.FULL, Ui.WRAP, 8, 0, 8, 8));
    all.addView(list);
    java.util.function.Consumer<String> fill = s -> {
      list.removeAllViews();
      for (Store.Item i : a.store.history(v, s, 100)) {
        View[] r = new View[1];
        r[0] = Ui.item(a, 0, 0, i.name(), Address.host(i.url) + ", " + DateUtils.getRelativeTimeSpanString(i.at), Ui.iconButton(a, R.drawable.i_close, Ui.MUTED, "Remove " + i.name(), () -> { a.store.forget(i.id); list.removeView(r[0]); }), () -> { shut(); a.open(a.tab, i.url); });
        list.addView(r[0]);
      }
      if (list.getChildCount() == 0) list.addView(note(s.isEmpty() ? "No history in this vault." : "Nothing found."));
    };
    field.addTextChangedListener(new MainActivity.Changed(fill));
    fill.accept(words);
    all.addView(second("Clear browsing data", this::clear), wide());
    sheet("History", all);
  }
  void clear() {
    Vault v = a.tab.vault;
    LinearLayout all = Ui.column(a);
    all.addView(note("This is for " + v.title + " only. The other vault is not touched."));
    if (v.keeps()) all.addView(second("Clear history", () -> { a.store.forgetAll(v); a.say("History cleared."); }), wide());
    all.addView(second("Sign out everywhere and clear site data", () -> a.wipe(v)), wide());
    all.addView(second("Cancel", () -> {}), wide());
    sheet("Clear browsing data", all);
  }

  // ---------- settings ----------
  void settings() {
    LinearLayout all = Ui.column(a);
    String engine = a.prefs.getString("search", "DuckDuckGo");
    all.addView(row(R.drawable.i_search, "Search with", engine, this::engines));
    all.addView(toggle(R.drawable.i_shield, "Block trackers", a.blocking, () -> a.setBlocking(!a.blocking)));
    boolean ask = a.prefs.getBoolean("vpn", false);
    all.addView(toggle(R.drawable.i_globe, "Warn when no VPN is on", ask, () -> a.prefs.edit().putBoolean("vpn", !ask).apply()));
    int size = a.prefs.getInt("text", 100);
    all.addView(Ui.item(a, R.drawable.i_text, a.tab.vault.soft, "Text size", size + "%", null, () -> { int next = size >= 175 ? 75 : size + 25; a.prefs.edit().putInt("text", next).apply(); Engine.textSize(a, a.prefs); settings(); }));
    if (!a.isDefault()) all.addView(row(R.drawable.i_tab, "Make this the default browser", "Links then ask which vault to use", a::askDefault));
    all.addView(row(R.drawable.i_trash, "Clear browsing data", null, this::clear));
    long weeks = Engine.weeksOld();
    all.addView(note("Symbiote Orbweaver " + BuildConfig.VERSION_NAME + "\nEngine: GeckoView " + Engine.VERSION + " by Mozilla, the engine of Firefox. Packed " + (weeks == 0 ? "this week" : weeks == 1 ? "a week ago" : weeks + " weeks ago") + "."));
    sheet("Settings", all);
  }
  private View toggle(int icon, String name, boolean on, Runnable flip) {
    View r = Ui.item(a, icon, a.tab.vault.soft, name, on ? "On" : "Off", null, () -> { flip.run(); settings(); });
    r.setStateDescription(on ? "On" : "Off");
    return r;
  }
  private void engines() {
    LinearLayout all = Ui.column(a);
    String now = a.prefs.getString("search", "DuckDuckGo");
    for (String name : Address.SEARCH.keySet()) all.addView(row(R.drawable.i_search, name, name.equals(now) ? "In use" : null, () -> { a.prefs.edit().putString("search", name).apply(); settings(); }));
    sheet("Search with", all);
  }
  void noVpn() {
    LinearLayout all = Ui.column(a);
    all.addView(note("Your traffic goes over the normal connection. Turn on Tailscale or Proton VPN first if you want it covered."));
    all.addView(main("VPN settings", () -> a.startActivity(new Intent(android.provider.Settings.ACTION_VPN_SETTINGS))), wide());
    all.addView(second("Browse anyway", () -> {}), wide());
    sheet("No VPN is connected", all);
  }
}
