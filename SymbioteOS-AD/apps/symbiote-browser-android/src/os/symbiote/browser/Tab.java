package os.symbiote.browser;

import org.mozilla.geckoview.GeckoSession;
import org.mozilla.geckoview.GeckoSession.PermissionDelegate.ContentPermission;
import org.mozilla.geckoview.GeckoSession.ProgressDelegate.SecurityInformation;

/** One tab. The engine session exists only while the tab is in use; an idle tab keeps its address and back list. */
final class Tab {
  final Vault vault;
  /** Empty means the start page. */
  String url = "", title = "";
  /** The last page the engine really showed. */
  String shown = "";
  GeckoSession session;
  GeckoSession.SessionState state;
  SecurityInformation security;
  /** The engine's own switch for tracking protection on this site. */
  ContentPermission tracking;
  /** The http address that was swapped for https and has not loaded yet. */
  String upgradedFrom;
  /** What went wrong instead of a page, or null. */
  Problem problem;
  boolean desktop, popup, canBack, canForward, fullscreen;
  int progress = 100, blocked;
  long used = System.currentTimeMillis();

  Tab(Vault vault) { this.vault = vault; }
  String name() { return url.isEmpty() ? "New tab" : title == null || title.isEmpty() ? Address.host(url) : title; }

  static final class Problem {
    final String title, text, url, httpUrl;
    Problem(String title, String text, String url, String httpUrl) { this.title = title; this.text = text; this.url = url; this.httpUrl = httpUrl; }
  }
}
