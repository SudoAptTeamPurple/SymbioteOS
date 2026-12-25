package os.symbiote.browser;

import android.Manifest;
import android.app.Activity;
import android.app.role.RoleManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.function.Consumer;
import java.util.stream.Collectors;
import org.mozilla.geckoview.GeckoRuntime;
import org.mozilla.geckoview.GeckoSession;
import org.mozilla.geckoview.GeckoSessionSettings;
import org.mozilla.geckoview.GeckoView;
import org.mozilla.geckoview.StorageController;

/** The window: one page, a bar at the bottom, and the tabs behind it. */
public class MainActivity extends Activity {
  /** Idle tabs beyond this give their memory back and load again when opened. */
  private static final int AWAKE = 5;
  private static final int FILES = 1, PERMISSION = 2, ROLE = 3;

  SharedPreferences prefs;
  Store store;
  Panels panels;
  boolean blocking;
  GeckoRuntime engine;
  /** Public hosts the person opened over http, until the app closes. */
  private final Set<String> plain = new HashSet<>();
  final List<Tab> tabs = new ArrayList<>();
  Tab tab;

  /** One engine view shows the tab in front. The app's own pages lie on the cover above it. */
  private GeckoView view;
  private FrameLayout root, cover;
  private Object covered;
  private LinearLayout bar;
  private View progress, track, finder;
  private AddressPage address;
  private TextView place, count, vaultLetter, finds;
  private ImageView lock;
  private Consumer<Uri[]> files;
  private Runnable granted, refused;

  @Override protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    Ui.load(this);
    root = new FrameLayout(this);
    setContentView(root);
    prefs = getSharedPreferences("settings", MODE_PRIVATE);
    store = new Store(this);
    panels = new Panels(this);
    blocking = prefs.getBoolean("blocking", true);
    engine = Engine.get(this);
    Engine.textSize(this, prefs);
    build();
    tabs.addAll(store.tabs());
    enter(Vault.of(prefs.getString("vault", "COLONY")));
    link(getIntent());
  }
  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); link(i); }

  /** A link from another app belongs to no vault yet, so the person says where it goes. */
  private void link(Intent i) {
    String url = i != null && Intent.ACTION_VIEW.equals(i.getAction()) ? i.getDataString() : null;
    if (Address.web(url) && (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) panels.incoming(url);
    setIntent(new Intent());
  }

  // ---------- the bar ----------
  private void build() {
    LinearLayout all = Ui.column(this);
    root.addView(all, new FrameLayout.LayoutParams(Ui.FULL, Ui.FULL));
    FrameLayout content = new FrameLayout(this);
    view = new GeckoView(this);
    view.setAutofillEnabled(true);
    view.coverUntilFirstPaint(Ui.VOID);
    content.addView(view, new FrameLayout.LayoutParams(Ui.FULL, Ui.FULL));
    cover = new FrameLayout(this);
    cover.setClickable(true);
    content.addView(cover, new FrameLayout.LayoutParams(Ui.FULL, Ui.FULL));
    all.addView(content, new LinearLayout.LayoutParams(Ui.FULL, 0, 1));
    FrameLayout track = new FrameLayout(this);
    this.track = track;
    progress = new View(this);
    progress.setPivotX(0);
    track.addView(progress);
    all.addView(track, Ui.size(Ui.FULL, Ui.dp(this, 3)));
    bar = Ui.row(this);
    Ui.pad(bar, 4, 4);
    vaultLetter = Ui.text(this, "", 15, Ui.VOID, Ui.bold);
    vaultLetter.setGravity(Gravity.CENTER);
    FrameLayout vault = new FrameLayout(this);
    vault.addView(vaultLetter, new FrameLayout.LayoutParams(Ui.dp(this, 32), Ui.dp(this, 32), Gravity.CENTER));
    vault.setOnClickListener(v -> panels.vaults());
    vault.setBackground(Ui.tap(this, 0, 0, 24));
    bar.addView(vault, Ui.size(Ui.dp(this, 48), Ui.dp(this, 48)));
    LinearLayout pill = Ui.row(this);
    pill.setBackground(Ui.tap(this, Ui.RAISED, 0, 22));
    lock = Ui.icon(this, R.drawable.i_lock, Ui.MUTED);
    lock.setOnClickListener(v -> { if (tab.url.isEmpty()) address(""); else panels.site(tab); });
    pill.addView(lock, Ui.size(Ui.dp(this, 44), Ui.dp(this, 44)));
    place = Ui.line(Ui.text(this, "", 15, Ui.INK, Ui.body));
    place.setGravity(Gravity.CENTER_VERTICAL);
    pill.addView(place, new LinearLayout.LayoutParams(0, Ui.dp(this, 44), 1));
    pill.setOnClickListener(v -> address(tab.url));
    place.setOnClickListener(v -> address(tab.url));
    place.setOnLongClickListener(v -> { if (!tab.url.isEmpty()) panels.copy(tab.url); return true; });
    bar.addView(pill, Ui.grow());
    count = Ui.text(this, "1", 13, Ui.INK, Ui.bold);
    count.setGravity(Gravity.CENTER);
    FrameLayout holder = new FrameLayout(this);
    holder.addView(count, new FrameLayout.LayoutParams(Ui.dp(this, 26), Ui.dp(this, 26), Gravity.CENTER));
    count.setBackground(Ui.box(this, 0, Ui.INK, 7));
    holder.setBackground(Ui.tap(this, 0, 0, 24));
    holder.setOnClickListener(v -> panels.tabs());
    holder.setOnLongClickListener(v -> { newTab(tab.vault, ""); return true; });
    bar.addView(holder, Ui.size(Ui.dp(this, 48), Ui.dp(this, 48)));
    bar.addView(Ui.iconButton(this, R.drawable.i_menu, Ui.INK, "Menu", () -> panels.menu()), Ui.size(Ui.dp(this, 44), Ui.dp(this, 48)));
    all.addView(bar);
  }

  /** Draws the bar for the tab in front. */
  void changed(Tab t) {
    if (t != tab) return;
    Vault v = t.vault;
    getWindow().setStatusBarColor(v.black);
    getWindow().setNavigationBarColor(v.black);
    bar.setBackgroundColor(v.black);
    progress.setBackgroundColor(v.bright);
    // A letter as well as a color, so the vault does not depend on seeing red from orange.
    vaultLetter.setText(v.keeps() ? v.name().substring(0, 1) : "P");
    vaultLetter.setBackground(Ui.box(this, v.bright, 0, 16));
    ((View) vaultLetter.getParent()).setContentDescription(v.title + ". Change vault");
    long n = tabs.stream().filter(x -> x.vault == v).count();
    count.setText(n > 99 ? "99" : String.valueOf(n));
    ((View) count.getParent()).setContentDescription(n + (n == 1 ? " tab" : " tabs"));
    boolean start = t.url.isEmpty() && t.problem == null;
    String host = Address.host(t.problem != null ? t.problem.url : t.url);
    place.setText(start ? "Search or type an address" : host.isEmpty() ? t.url : host.startsWith("www.") ? host.substring(4) : host);
    place.setTextColor(start ? Ui.MUTED : Ui.INK);
    boolean safe = secure(t), home = Address.home(host) || host.indexOf('.') < 0;
    lock.setImageResource(start ? R.drawable.i_search : safe ? R.drawable.i_lock : t.problem != null || !home ? R.drawable.i_warn : R.drawable.i_unlock);
    lock.setContentDescription(start ? "Search" : safe ? "Encrypted connection. Site details" : "Not encrypted. Site details");
    if (v.keeps()) getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE); else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
    Object wanted = t.problem != null ? t.problem : start ? t : null;
    // The start page is drawn again each time, because bookmarks and the VPN may have changed.
    if (wanted == null) { cover.removeAllViews(); cover.setVisibility(View.GONE); }
    else if (wanted != covered || start) { cover.removeAllViews(); cover.addView(start ? new Pages(this).start(t) : new Pages(this).problem(t), new FrameLayout.LayoutParams(Ui.FULL, Ui.FULL)); cover.setVisibility(View.VISIBLE); }
    covered = wanted;
    progress(t);
  }
  static boolean secure(Tab t) { return t.problem == null && Address.secure(t.url) && (t.security == null || t.security.isSecure || t.progress < 100); }
  void progress(Tab t) {
    if (t != tab) return;
    boolean busy = t.progress < 100 && t.problem == null && !t.url.isEmpty();
    progress.setVisibility(busy ? View.VISIBLE : View.INVISIBLE);
    progress.setScaleX(Math.max(5, t.progress) / 100f);
  }

  // ---------- tabs ----------
  Tab add(Vault v) { Tab t = new Tab(v); tabs.add(tab != null && tab.vault == v ? tabs.indexOf(tab) + 1 : tabs.size(), t); return t; }
  void newTab(Vault v, String url) { Tab t = add(v); show(t); if (!url.isEmpty()) open(t, url); }

  void enter(Vault v) {
    Tab last = null;
    for (Tab t : tabs) if (t.vault == v && (last == null || t.used >= last.used)) last = t;
    show(last == null ? add(v) : last);
  }
  void show(Tab t) {
    if (finder != null) closeFind();
    if (fullscreenTab != null && fullscreenTab != t) leaveFullscreen();
    if (tab != null && tab != t && tab.session != null) { tab.session.setFocused(false); tab.session.setActive(false); }
    tab = t;
    t.used = System.currentTimeMillis();
    if (t.vault.keeps()) prefs.edit().putString("vault", t.vault.name()).apply();
    if (t.session == null && !t.url.isEmpty() && t.problem == null) {
      GeckoSession.SessionState state = t.state;
      if (state == null || state.isEmpty()) open(t, t.url); else { wake(t); t.session.restoreState(state); }
    }
    front(t);
    changed(t);
    rest(AWAKE);
  }
  /** Puts the tab's session in the engine view. */
  private void front(Tab t) {
    if (t != tab || view.getSession() == t.session) return;
    if (view.getSession() != null) view.releaseSession();
    if (t.session == null) return;
    view.setSession(t.session);
    t.session.setActive(started);
    t.session.setFocused(started);
  }
  private void wake(Tab t) {
    if (t.session == null) t.session = Page.make(this, t);
    if (!t.session.isOpen()) t.session.open(engine);
    front(t);
  }
  private void rest(int keep) {
    List<Tab> awake = tabs.stream().filter(t -> t.session != null && t != tab).sorted((x, y) -> Long.compare(y.used, x.used)).collect(Collectors.toList());
    // A private tab stays awake: its page may not be fetched again without the person asking.
    for (int i = Math.max(0, keep - 1); i < awake.size(); i++) if (awake.get(i).vault.keeps()) drop(awake.get(i));
  }
  /** Ends the engine session. The address and back list stay with the tab. */
  private void drop(Tab t) {
    GeckoSession s = t.session;
    if (s == null) return;
    t.session = null;
    if (view.getSession() == s) view.releaseSession();
    s.close();
    t.canBack = t.canForward = false;
    t.security = null;
  }
  @Override public void onTrimMemory(int level) { super.onTrimMemory(level); if (level >= TRIM_MEMORY_BACKGROUND && tab != null) rest(1); }

  void close(Tab t) {
    if (!tabs.contains(t)) return;
    int at = tabs.indexOf(t);
    tabs.remove(t);
    drop(t);
    if (t.vault == Vault.PRIVATE && tabs.stream().noneMatch(x -> x.vault == Vault.PRIVATE)) say("Private tabs closed and forgotten.");
    if (t != tab) { changed(tab); return; }
    tab = null;
    Tab near = null;
    for (int i = 0; i < tabs.size(); i++) if (tabs.get(i).vault == t.vault && (near == null || i < at)) near = tabs.get(i);
    if (near != null) show(near); else enter(t.vault.keeps() ? t.vault : Vault.of(prefs.getString("vault", "COLONY")));
  }
  void closeAll(Vault v) { for (Tab t : new ArrayList<>(tabs)) if (t.vault == v && t != tab) close(t); if (tab.vault == v) close(tab); }

  /** The engine process behind a tab ended. The tab stays; the page loads again when asked. */
  void lost(Tab t, GeckoSession s, boolean crashed) {
    if (t.session != s) return;
    drop(t);
    if (t == tab) fail(t, new Tab.Problem("This page stopped", crashed ? "The page crashed. Your other tabs are fine." : "Android needed the memory. Nothing is lost.", t.url, null));
  }
  /** Signs out of every site in the vault and forgets what sites stored. Private has nothing to clear but its open tabs. */
  void wipe(Vault v) {
    for (Tab t : tabs) if (t.vault == v) drop(t);
    if (v.context() != null) engine.getStorageController().clearDataForSessionContext(v.context());
    say("Signed out and cleared.");
    if (tab.vault == v) show(tab);
  }
  void setBlocking(boolean on) {
    blocking = on;
    prefs.edit().putBoolean("blocking", on).apply();
    for (Tab t : tabs) if (t.session != null) t.session.getSettings().setUseTrackingProtection(on);
  }
  /** The engine remembers this per site and per vault. */
  void trust(Tab t, boolean on) {
    if (t.tracking == null) return;
    StorageController c = engine.getStorageController();
    int value = on ? GeckoSession.PermissionDelegate.ContentPermission.VALUE_ALLOW : GeckoSession.PermissionDelegate.ContentPermission.VALUE_DENY;
    if (t.vault.keeps()) c.setPermission(t.tracking, value); else c.setPrivateBrowsingPermanentPermission(t.tracking, value);
    reload();
  }
  void desktop(Tab t) {
    t.desktop = !t.desktop;
    if (t.session == null) return;
    t.session.getSettings().setUserAgentMode(t.desktop ? GeckoSessionSettings.USER_AGENT_MODE_DESKTOP : GeckoSessionSettings.USER_AGENT_MODE_MOBILE);
    t.session.getSettings().setViewportMode(t.desktop ? GeckoSessionSettings.VIEWPORT_MODE_DESKTOP : GeckoSessionSettings.VIEWPORT_MODE_MOBILE);
    t.session.reload();
  }

  // ---------- going places ----------
  boolean mustUpgrade(String url) { return Address.upgradable(url) && !plain.contains(Address.host(url)); }

  /** Every address the app opens itself comes through here. */
  void open(Tab t, String url) {
    if (!Address.web(url)) return;
    t.problem = null;
    t.upgradedFrom = null;
    if (mustUpgrade(url)) { t.upgradedFrom = url; url = Address.upgrade(url); }
    if (!url.equals(t.url)) t.title = "";
    t.url = url;
    t.progress = 5;
    wake(t);
    t.session.loadUri(url);
    changed(t);
  }
  void go(String typed) {
    if (typed.trim().isEmpty()) return;
    String url = Address.url(typed);
    open(tab, url != null ? url : Address.search(prefs.getString("search", "DuckDuckGo"), typed));
  }
  void fail(Tab t, Tab.Problem p) { t.problem = p; t.progress = 100; changed(t); }
  void noEncryption(Tab t, String httpUrl) {
    t.upgradedFrom = null;
    String host = Address.host(httpUrl);
    fail(t, new Tab.Problem("No encrypted connection", host + " could not be opened over https. Without encryption, others on the same network can read and change what you see and type.", Address.upgrade(httpUrl), httpUrl));
  }
  void allowPlain(Tab t, String httpUrl) { plain.add(Address.host(httpUrl)); open(t, httpUrl); }
  void reload() {
    if (tab.problem != null) { String to = tab.problem.httpUrl != null ? tab.problem.httpUrl : tab.problem.url; open(tab, to); }
    else if (tab.session != null) tab.session.reload();
  }

  // ---------- address page ----------
  void address(String text) {
    if (address != null) return;
    address = new AddressPage(this, text);
    root.addView(address, new FrameLayout.LayoutParams(Ui.FULL, Ui.FULL));
    address.start();
  }
  boolean closeAddress() {
    if (address == null) return false;
    hideKeyboard(address);
    root.removeView(address);
    address = null;
    return true;
  }
  private void hideKeyboard(View v) { getSystemService(InputMethodManager.class).hideSoftInputFromWindow(v.getWindowToken(), 0); }

  // ---------- find in page ----------
  void find() {
    if (tab.session == null || finder != null) return;
    LinearLayout f = Ui.row(this);
    f.setBackgroundColor(tab.vault.black); Ui.pad(f, 8, 6);
    EditText words = Ui.field(this, "Find in page", tab.vault.deep);
    words.setImeOptions(EditorInfo.IME_ACTION_SEARCH | (tab.vault.keeps() ? 0 : EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING));
    words.addTextChangedListener(new Changed(s -> find(s, 0)));
    f.addView(words, Ui.grow());
    finds = Ui.text(this, "", 13, Ui.MUTED, Ui.mono); Ui.pad(finds, 8, 0);
    f.addView(finds);
    f.addView(Ui.iconButton(this, R.drawable.i_up, Ui.INK, "Previous", () -> find(null, GeckoSession.FINDER_FIND_BACKWARDS)));
    f.addView(Ui.iconButton(this, R.drawable.i_down, Ui.INK, "Next", () -> find(null, 0)));
    f.addView(Ui.iconButton(this, R.drawable.i_close, Ui.INK, "Close find", this::closeFind));
    finder = f;
    ((ViewGroup) bar.getParent()).addView(f);
    bar.setVisibility(View.GONE);
    words.requestFocus();
    words.post(() -> getSystemService(InputMethodManager.class).showSoftInput(words, 0));
  }
  /** Null looks for the same words again. */
  private void find(String words, int flags) {
    if (tab.session == null) return;
    if (words != null && words.isEmpty()) { tab.session.getFinder().clear(); finds.setText(""); return; }
    tab.session.getFinder().setDisplayFlags(GeckoSession.FINDER_DISPLAY_HIGHLIGHT_ALL);
    tab.session.getFinder().find(words, flags).accept(r -> { if (finds != null && r != null) finds.setText(r.found ? r.current + "/" + r.total : "0"); });
  }
  private void closeFind() {
    hideKeyboard(finder);
    if (tab.session != null) tab.session.getFinder().clear();
    ((ViewGroup) finder.getParent()).removeView(finder);
    finder = null; finds = null;
    bar.setVisibility(View.VISIBLE);
  }

  // ---------- video ----------
  private Tab fullscreenTab;
  void fullscreen(Tab t, boolean on) {
    if (t != tab) return;
    fullscreenTab = on ? t : null;
    bar.setVisibility(on || finder != null ? View.GONE : View.VISIBLE);
    track.setVisibility(on ? View.GONE : View.VISIBLE);
    WindowInsetsController c = getWindow().getInsetsController();
    if (c == null) return;
    c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    if (on) { c.hide(WindowInsets.Type.systemBars()); say(Address.host(t.url) + " is full screen. Go back to leave."); } else c.show(WindowInsets.Type.systemBars());
  }
  private void leaveFullscreen() {
    Tab t = fullscreenTab;
    fullscreen(tab, false);
    if (t.session != null) t.session.exitFullScreen();
  }

  // ---------- Android ----------
  @SuppressWarnings("deprecation")
  @Override public void onBackPressed() {
    if (fullscreenTab != null) { leaveFullscreen(); return; }
    if (closeAddress()) return;
    if (finder != null) { closeFind(); return; }
    // A page that did not open never replaced the one before it.
    if (tab.problem != null && tab.session != null && Address.web(tab.shown)) { tab.problem = null; tab.upgradedFrom = null; tab.url = tab.shown; tab.progress = 100; changed(tab); return; }
    if (tab.problem == null && tab.session != null && tab.canBack) { tab.session.goBack(); return; }
    if (tab.popup) { close(tab); return; }
    if (!tab.url.isEmpty() || tab.problem != null) { drop(tab); tab.url = ""; tab.shown = ""; tab.title = ""; tab.problem = null; tab.state = null; changed(tab); return; }
    moveTaskToBack(true);
  }
  private boolean started;
  @Override protected void onStart() {
    super.onStart();
    started = true;
    if (tab.session != null) { tab.session.setActive(true); tab.session.setFocused(true); }
    if (tab.url.isEmpty()) changed(tab);
    if (prefs.getBoolean("vpn", false) && !vpn()) panels.noVpn();
  }
  @Override protected void onStop() {
    super.onStop();
    started = false;
    if (tab.session != null) { tab.session.setFocused(false); tab.session.setActive(false); }
    store.saveTabs(tabs);
  }
  @Override protected void onDestroy() {
    for (Tab t : tabs) drop(t);
    store.close();
    super.onDestroy();
  }
  @Override public void onConfigurationChanged(android.content.res.Configuration c) { super.onConfigurationChanged(c); engine.configurationChanged(c); }

  boolean vpn() {
    ConnectivityManager net = getSystemService(ConnectivityManager.class);
    NetworkCapabilities now = net.getNetworkCapabilities(net.getActiveNetwork());
    return now != null && now.hasTransport(NetworkCapabilities.TRANSPORT_VPN);
  }
  boolean isDefault() { return getSystemService(RoleManager.class).isRoleHeld(RoleManager.ROLE_BROWSER); }
  @SuppressWarnings("deprecation")
  void askDefault() { startActivityForResult(getSystemService(RoleManager.class).createRequestRoleIntent(RoleManager.ROLE_BROWSER), ROLE); }

  @SuppressWarnings("deprecation")
  void pick(Intent i, Consumer<Uri[]> done) {
    if (files != null) files.accept(new Uri[0]);
    files = done;
    try { startActivityForResult(i, FILES); } catch (ActivityNotFoundException e) { files = null; say("No app on this phone can pick files."); done.accept(new Uri[0]); }
  }
  @Override protected void onActivityResult(int request, int result, Intent data) {
    if (request != FILES || files == null) return;
    List<Uri> picked = new ArrayList<>();
    if (result == RESULT_OK && data != null) {
      if (data.getClipData() != null) for (int i = 0; i < data.getClipData().getItemCount(); i++) picked.add(data.getClipData().getItemAt(i).getUri());
      else if (data.getData() != null) picked.add(data.getData());
    }
    // Another app could answer with a path into this app's own folder; only real document links are passed on.
    picked.removeIf(u -> !"content".equals(u.getScheme()));
    Consumer<Uri[]> done = files;
    files = null;
    done.accept(picked.toArray(new Uri[0]));
  }
  /** Asks Android for permissions this app does not have yet. */
  void need(String[] names, Runnable yes, Runnable no) {
    List<String> missing = new ArrayList<>();
    for (String n : names) if (checkSelfPermission(n) != PackageManager.PERMISSION_GRANTED) missing.add(n);
    if (missing.isEmpty()) { yes.run(); return; }
    granted = yes; refused = no;
    requestPermissions(missing.toArray(new String[0]), PERMISSION);
  }
  void needNotes(Runnable then) { if (Build.VERSION.SDK_INT >= 33) need(new String[] {Manifest.permission.POST_NOTIFICATIONS}, then, then); else then.run(); }
  @Override public void onRequestPermissionsResult(int request, String[] names, int[] answers) {
    if (request != PERMISSION || granted == null) return;
    boolean all = answers.length > 0;
    for (int a : answers) all &= a == PackageManager.PERMISSION_GRANTED;
    Runnable next = all ? granted : refused;
    granted = refused = null;
    next.run();
  }
  void say(String s) { Toast.makeText(getApplicationContext(), s, Toast.LENGTH_LONG).show(); }

  /** Text changes, without the two empty methods Android asks for. */
  static final class Changed implements android.text.TextWatcher {
    private final java.util.function.Consumer<String> go;
    Changed(java.util.function.Consumer<String> go) { this.go = go; }
    @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) {}
    @Override public void onTextChanged(CharSequence s, int a, int b, int c) {}
    @Override public void afterTextChanged(android.text.Editable e) { go.accept(e.toString()); }
  }
}
