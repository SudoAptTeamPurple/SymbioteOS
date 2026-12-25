package os.symbiote.browser;

import android.content.Intent;
import java.util.List;
import org.mozilla.geckoview.AllowOrDeny;
import org.mozilla.geckoview.ContentBlocking;
import org.mozilla.geckoview.GeckoResult;
import org.mozilla.geckoview.GeckoSession;
import org.mozilla.geckoview.GeckoSession.PermissionDelegate.ContentPermission;
import org.mozilla.geckoview.GeckoSessionSettings;
import org.mozilla.geckoview.WebRequestError;
import org.mozilla.geckoview.WebResponse;

/** Listens to one tab's engine session. The app adds no scripts and gives pages no way to call it. */
final class Page implements GeckoSession.NavigationDelegate, GeckoSession.ProgressDelegate, GeckoSession.ContentDelegate, GeckoSession.HistoryDelegate, ContentBlocking.Delegate {
  private final MainActivity a;
  private final Tab tab;
  private Page(MainActivity a, Tab tab) { this.a = a; this.tab = tab; }

  /** A session that is not open yet. Which vault it belongs to can't be changed afterwards. */
  static GeckoSession make(MainActivity a, Tab tab) {
    GeckoSessionSettings.Builder b = new GeckoSessionSettings.Builder()
        .usePrivateMode(!tab.vault.keeps())
        .useTrackingProtection(a.blocking)
        .suspendMediaWhenInactive(true)
        .userAgentMode(tab.desktop ? GeckoSessionSettings.USER_AGENT_MODE_DESKTOP : GeckoSessionSettings.USER_AGENT_MODE_MOBILE)
        .viewportMode(tab.desktop ? GeckoSessionSettings.VIEWPORT_MODE_DESKTOP : GeckoSessionSettings.VIEWPORT_MODE_MOBILE);
    if (tab.vault.context() != null) b.contextId(tab.vault.context());
    GeckoSession s = new GeckoSession(b.build());
    Page p = new Page(a, tab);
    s.setNavigationDelegate(p); s.setProgressDelegate(p); s.setContentDelegate(p); s.setHistoryDelegate(p); s.setContentBlockingDelegate(p);
    Prompts q = new Prompts(a, tab);
    s.setPromptDelegate(q); s.setPermissionDelegate(q);
    return s;
  }
  /** Late calls from a session this tab no longer uses are ignored. */
  private boolean stale(GeckoSession s) { return tab.session != s; }

  // ---------- going places ----------
  @Override public GeckoResult<AllowOrDeny> onLoadRequest(GeckoSession s, LoadRequest r) {
    if (r.isDirectNavigation || stale(s)) return GeckoResult.allow();
    String url = r.uri;
    if (Address.web(url)) {
      if (!a.mustUpgrade(url)) return GeckoResult.allow();
      String host = Address.host(url);
      // The site itself sent us from https back to http: ask instead of going round in circles.
      boolean sentBack = r.isRedirect ? host.equals(Address.host(tab.upgradedFrom)) : !r.hasUserGesture && Address.secure(tab.shown) && host.equals(Address.host(tab.shown));
      if (sentBack) a.noEncryption(tab, url);
      else if (r.target == TARGET_WINDOW_NEW) { if (r.hasUserGesture) a.newTab(tab.vault, url); }
      else a.open(tab, url);
      return GeckoResult.deny();
    }
    if (url.startsWith("about:blank") || url.startsWith("about:srcdoc") || url.startsWith("blob:") || url.startsWith("javascript:")) return GeckoResult.allow();
    if (r.hasUserGesture) a.panels.leave(tab, url);
    return GeckoResult.deny();
  }
  @Override public GeckoResult<AllowOrDeny> onSubframeLoadRequest(GeckoSession s, LoadRequest r) {
    boolean inside = Address.web(r.uri) || r.uri.startsWith("about:") || r.uri.startsWith("blob:") || r.uri.startsWith("data:") || r.uri.startsWith("javascript:");
    return inside ? GeckoResult.allow() : GeckoResult.deny();
  }
  @Override public GeckoResult<GeckoSession> onNewSession(GeckoSession s, String url) {
    Tab made = a.add(tab.vault);
    made.popup = true;
    made.desktop = tab.desktop;
    made.url = Address.web(url) ? url : "about:blank";
    made.session = make(a, made);
    a.getWindow().getDecorView().post(() -> { if (a.tabs.contains(made)) a.show(made); });
    // The engine opens it, tied to the page that asked.
    return GeckoResult.fromValue(made.session);
  }
  @Override public void onLocationChange(GeckoSession s, String url, List<ContentPermission> permissions, Boolean gesture) {
    if (stale(s)) return;
    tab.tracking = null;
    for (ContentPermission p : permissions) if (p.permission == GeckoSession.PermissionDelegate.PERMISSION_TRACKING) tab.tracking = p;
    // A new session starts on an empty page before the real one arrives.
    if (url == null || url.equals("about:blank") && !tab.popup) return;
    if (!url.equals(tab.shown)) tab.title = "";
    tab.shown = tab.url = url;
    tab.problem = null;
    tab.upgradedFrom = null;
    a.changed(tab);
  }
  @Override public void onCanGoBack(GeckoSession s, boolean can) { if (!stale(s)) tab.canBack = can; }
  @Override public void onCanGoForward(GeckoSession s, boolean can) { if (!stale(s)) tab.canForward = can; }

  @Override public GeckoResult<String> onLoadError(GeckoSession s, String url, WebRequestError e) {
    if (stale(s)) return null;
    boolean listed = e.category == WebRequestError.ERROR_CATEGORY_SAFEBROWSING;
    // A name that does not exist, or a phone without internet, is no better off without encryption.
    boolean nowhere = e.code == WebRequestError.ERROR_UNKNOWN_HOST || e.code == WebRequestError.ERROR_OFFLINE;
    if (!listed && !nowhere && tab.upgradedFrom != null && Address.host(url).equals(Address.host(tab.upgradedFrom))) { a.noEncryption(tab, tab.upgradedFrom); return null; }
    String title = "Can’t open this page", why;
    if (listed) { title = "This site is dangerous"; why = "Safe Browsing lists this address for " + (e.code == WebRequestError.ERROR_SAFEBROWSING_PHISHING_URI ? "stealing passwords" : "harmful software") + ". The page was not opened."; }
    // Never passed over, not even on request: a wrong certificate is how a login gets stolen.
    else if (e.category == WebRequestError.ERROR_CATEGORY_SECURITY) { title = "This connection isn’t safe"; why = "The certificate for " + Address.host(url) + " can’t be trusted: it may be out of date, for another site, or home-made. Someone may be reading along, so the page was not opened."; }
    else if (e.code == WebRequestError.ERROR_UNKNOWN_HOST) why = "No site was found at this address. Check the spelling and your connection. Tailnet names only work while Tailscale is connected.";
    else if (e.code == WebRequestError.ERROR_CONNECTION_REFUSED || e.code == WebRequestError.ERROR_NET_TIMEOUT || e.code == WebRequestError.ERROR_NET_RESET || e.code == WebRequestError.ERROR_NET_INTERRUPT) why = "The site did not answer. If it is one of your own devices, check that it is on and that Tailscale is connected.";
    else if (e.code == WebRequestError.ERROR_OFFLINE) why = "This phone has no internet connection right now.";
    else if (e.code == WebRequestError.ERROR_REDIRECT_LOOP) why = "The site keeps sending the browser round in circles.";
    else why = "The page did not load (engine code " + e.category + "-" + e.code + ").";
    a.fail(tab, new Tab.Problem(title, why, url, null));
    return null;
  }

  // ---------- loading ----------
  @Override public void onPageStart(GeckoSession s, String url) { if (stale(s)) return; tab.blocked = 0; tab.progress = 5; a.progress(tab); }
  @Override public void onPageStop(GeckoSession s, boolean ok) { if (stale(s)) return; tab.progress = 100; a.progress(tab); a.store.saveTabs(a.tabs); }
  @Override public void onProgressChange(GeckoSession s, int p) { if (stale(s)) return; tab.progress = p; a.progress(tab); }
  @Override public void onSecurityChange(GeckoSession s, SecurityInformation i) { if (stale(s)) return; tab.security = i; a.changed(tab); }
  @Override public void onSessionStateChange(GeckoSession s, GeckoSession.SessionState state) { if (!stale(s)) tab.state = state; }
  @Override public void onContentBlocked(GeckoSession s, ContentBlocking.BlockEvent e) { if (!stale(s) && e.isBlocking()) tab.blocked++; }

  // ---------- the page itself ----------
  @Override public void onTitleChange(GeckoSession s, String title) {
    if (stale(s) || !Address.web(tab.shown) || title == null || tab.shown.contains(title)) return;
    tab.title = title;
    a.store.title(tab.vault, tab.shown, title);
  }
  @Override public GeckoResult<Boolean> onVisited(GeckoSession s, String url, String last, int flags) {
    boolean page = (flags & VISIT_TOP_LEVEL) != 0 && (flags & (VISIT_UNRECOVERABLE_ERROR | VISIT_REDIRECT_SOURCE | VISIT_REDIRECT_SOURCE_PERMANENT)) == 0;
    if (page) a.store.visit(tab.vault, url);
    return GeckoResult.fromValue(page && tab.vault.keeps());
  }
  @Override public void onCloseRequest(GeckoSession s) { if (!stale(s) && tab.popup) a.close(tab); }
  @Override public void onFullScreen(GeckoSession s, boolean on) { if (!stale(s)) a.fullscreen(tab, on); }
  @Override public void onContextMenu(GeckoSession s, int x, int y, ContextElement e) { if (!stale(s)) a.panels.held(tab, e); }
  @Override public void onExternalResponse(GeckoSession s, WebResponse r) { a.panels.download(tab, r); }
  @Override public void onCrash(GeckoSession s) { a.lost(tab, s, true); }
  @Override public void onKill(GeckoSession s) { a.lost(tab, s, false); }

  /** Hands an address to another app, without letting the page aim at a part of that app that is not meant for links. */
  static Intent outside(String url) {
    try {
      Intent i = Intent.parseUri(url, url.startsWith("intent:") ? Intent.URI_INTENT_SCHEME : 0);
      if (i.getData() == null || Address.web(i.getDataString()) && i.getPackage() == null) return null;
      String scheme = String.valueOf(i.getScheme());
      if (scheme.equals("file") || scheme.equals("content") || scheme.equals("javascript") || scheme.equals("data") || scheme.equals("about") || scheme.equals("resource") || scheme.equals("chrome") || scheme.equals("moz-extension")) return null;
      String action = scheme.equals("mailto") || scheme.equals("sms") || scheme.equals("smsto") ? Intent.ACTION_SENDTO : scheme.equals("tel") ? Intent.ACTION_DIAL : Intent.ACTION_VIEW;
      Intent clean = new Intent(action, i.getData()).setPackage(i.getPackage()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      return action.equals(Intent.ACTION_VIEW) ? clean.addCategory(Intent.CATEGORY_BROWSABLE) : clean;
    } catch (java.net.URISyntaxException e) { return null; }
  }
}
