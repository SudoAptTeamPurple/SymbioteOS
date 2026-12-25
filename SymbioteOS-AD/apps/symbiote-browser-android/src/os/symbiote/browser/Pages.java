package os.symbiote.browser;

import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.List;

/** The app's own pages, drawn by the app and never inside the web engine. */
final class Pages {
  private final MainActivity a;
  Pages(MainActivity a) { this.a = a; }

  private ScrollView page(LinearLayout all, Vault v) {
    ScrollView s = new ScrollView(a);
    s.setBackgroundColor(v.black);
    s.setFillViewport(true);
    Ui.pad(all, 20, 24);
    s.addView(all);
    return s;
  }

  View start(Tab tab) {
    Vault v = tab.vault;
    LinearLayout all = Ui.column(a);
    all.addView(Ui.text(a, "SYMBIOTE ORBWEAVER", 12, v.soft, Ui.mono));
    TextView h = Ui.text(a, v.title, 34, Ui.INK, Ui.title);
    h.setAccessibilityHeading(true);
    all.addView(h, Ui.gap(a, Ui.FULL, Ui.WRAP, 0, 4, 0, 20));

    LinearLayout search = Ui.row(a);
    search.setBackground(Ui.tap(a, Ui.SURFACE, v.bright, 16)); Ui.pad(search, 14, 4);
    search.setMinimumHeight(Ui.dp(a, 56));
    search.addView(Ui.icon(a, R.drawable.i_search, v.soft), Ui.gap(a, Ui.dp(a, 24), Ui.dp(a, 24), 0, 0, 12, 0));
    search.addView(Ui.line(Ui.text(a, "Search or type an address", 17, Ui.MUTED, Ui.body)), Ui.grow());
    search.setOnClickListener(x -> a.address(""));
    all.addView(search);

    boolean vpn = a.vpn();
    LinearLayout net = card(v);
    LinearLayout state = Ui.row(a);
    View dot = new View(a);
    dot.setBackground(Ui.box(a, vpn ? Ui.ONLINE : 0, vpn ? 0 : Ui.MUTED, 5));
    state.addView(dot, Ui.gap(a, Ui.dp(a, 10), Ui.dp(a, 10), 0, 0, 10, 0));
    state.addView(Ui.text(a, vpn ? "A VPN is connected" : "No VPN is connected", 16, Ui.INK, Ui.bold));
    net.addView(state);
    net.addView(Ui.text(a, vpn ? "Tailscale on its own only carries tailnet addresses, unless you use an exit node." : "Turn on Tailscale or Proton VPN before you open your own devices or browse anything private.", 14, Ui.MUTED, Ui.body), Ui.gap(a, Ui.FULL, Ui.WRAP, 0, 6, 0, 0));
    all.addView(net, Ui.gap(a, Ui.FULL, Ui.WRAP, 0, 16, 0, 0));

    if (Engine.old()) {
      LinearLayout c = card(v);
      c.addView(Ui.text(a, "Time for an update", 16, Ui.INK, Ui.bold));
      c.addView(Ui.text(a, "The engine in this app is " + Engine.weeksOld() + " weeks old, and newer ones fix security holes. Install the latest Symbiote Orbweaver over this one; nothing is lost.", 14, Ui.MUTED, Ui.body), Ui.gap(a, Ui.FULL, Ui.WRAP, 0, 6, 0, 0));
      all.addView(c, Ui.gap(a, Ui.FULL, Ui.WRAP, 0, 12, 0, 0));
    }
    if (!v.keeps()) {
      LinearLayout c = card(v);
      c.addView(Ui.text(a, "Nothing stays here", 16, Ui.INK, Ui.bold));
      c.addView(Ui.text(a, "Close the last private tab and its history, sign-ins and site data are gone. Files you download stay. Your network and the sites you open can still see you.", 14, Ui.MUTED, Ui.body), Ui.gap(a, Ui.FULL, Ui.WRAP, 0, 6, 0, 0));
      all.addView(c, Ui.gap(a, Ui.FULL, Ui.WRAP, 0, 12, 0, 0));
      return page(all, v);
    }
    TextView sub = Ui.text(a, "Bookmarks", 20, Ui.INK, Ui.title);
    sub.setAccessibilityHeading(true);
    all.addView(sub, Ui.gap(a, Ui.FULL, Ui.WRAP, 0, 28, 0, 10));
    List<Store.Item> marks = a.store.bookmarks(v, "");
    if (marks.isEmpty()) all.addView(Ui.text(a, "Open a page, then choose Bookmark in the menu.", 15, Ui.MUTED, Ui.body));
    LinearLayout row = null;
    for (int i = 0; i < marks.size(); i++) {
      if (i % 2 == 0) { row = Ui.row(a); all.addView(row, Ui.gap(a, Ui.FULL, Ui.WRAP, 0, 0, 0, 8)); }
      Store.Item m = marks.get(i);
      LinearLayout tile = Ui.row(a);
      tile.setBackground(Ui.tap(a, Ui.SURFACE, v.deep, 14)); Ui.pad(tile, 10, 10);
      tile.setMinimumHeight(Ui.dp(a, 56));
      TextView letter = Ui.text(a, m.name().isEmpty() ? "?" : m.name().substring(0, m.name().offsetByCodePoints(0, 1)).toUpperCase(), 15, v.soft, Ui.bold);
      letter.setGravity(Gravity.CENTER); letter.setBackground(Ui.box(a, v.deep, 0, 9));
      letter.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
      tile.addView(letter, Ui.gap(a, Ui.dp(a, 32), Ui.dp(a, 32), 0, 0, 10, 0));
      tile.addView(Ui.line(Ui.text(a, m.name(), 15, Ui.INK, Ui.body)), Ui.grow());
      tile.setOnClickListener(x -> a.open(tab, m.url));
      tile.setOnLongClickListener(x -> { a.panels.link(tab, m.url, m); return true; });
      row.addView(tile, new LinearLayout.LayoutParams(0, Ui.WRAP, 1));
      if (i % 2 == 0) ((LinearLayout.LayoutParams) tile.getLayoutParams()).setMarginEnd(Ui.dp(a, 8));
    }
    if (marks.size() % 2 == 1) row.addView(new View(a), new LinearLayout.LayoutParams(0, 1, 1));
    return page(all, v);
  }
  private LinearLayout card(Vault v) {
    LinearLayout c = Ui.column(a);
    c.setBackground(Ui.box(a, Ui.SURFACE, v.deep, 16)); Ui.pad(c, 16, 14);
    return c;
  }

  View problem(Tab tab) {
    Tab.Problem p = tab.problem;
    Vault v = tab.vault;
    LinearLayout all = Ui.column(a);
    all.setGravity(Gravity.CENTER_VERTICAL);
    all.addView(Ui.icon(a, R.drawable.i_warn, v.soft), Ui.size(Ui.dp(a, 40), Ui.dp(a, 40)));
    TextView h = Ui.text(a, p.title, 28, Ui.INK, Ui.title);
    h.setAccessibilityHeading(true);
    all.addView(h, Ui.gap(a, Ui.FULL, Ui.WRAP, 0, 12, 0, 8));
    all.addView(Ui.text(a, p.text, 16, Ui.MUTED, Ui.body));
    TextView at = Ui.text(a, p.httpUrl != null ? p.httpUrl : p.url, 13, v.soft, Ui.mono);
    at.setMaxLines(3); at.setEllipsize(android.text.TextUtils.TruncateAt.END);
    all.addView(at, Ui.gap(a, Ui.FULL, Ui.WRAP, 0, 14, 0, 22));
    all.addView(Ui.button(a, "Try again", v.bright, 0, Ui.VOID, a::reload), Ui.size(Ui.FULL, Ui.WRAP));
    if (p.httpUrl != null) all.addView(Ui.button(a, "Open without encryption", 0, v.deep, Ui.INK, () -> a.allowPlain(tab, p.httpUrl)), Ui.gap(a, Ui.FULL, Ui.WRAP, 0, 10, 0, 0));
    return page(all, v);
  }
}
