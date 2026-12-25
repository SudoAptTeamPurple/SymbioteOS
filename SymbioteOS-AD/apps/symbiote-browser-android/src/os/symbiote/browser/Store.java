package os.symbiote.browser;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import java.util.ArrayList;
import java.util.List;
import org.mozilla.geckoview.GeckoSession;

/** Tabs, bookmarks and history, on this phone only. Every read and write names one vault. Private never reaches this class. */
final class Store extends SQLiteOpenHelper {
  static final class Item {
    final long id, at; final String url, title;
    Item(long id, String url, String title, long at) { this.id = id; this.url = url; this.title = title; this.at = at; }
    String name() { return title == null || title.isEmpty() ? Address.host(url) : title; }
  }
  private static final long YEAR = 365L * 24 * 3600 * 1000;

  Store(Context c) { super(c, "browser.sqlite", null, 1); }

  @Override public void onCreate(SQLiteDatabase db) {
    db.execSQL("CREATE TABLE tabs(id INTEGER PRIMARY KEY, vault TEXT NOT NULL, url TEXT NOT NULL, title TEXT, at INTEGER NOT NULL, state TEXT)");
    db.execSQL("CREATE TABLE bookmarks(id INTEGER PRIMARY KEY, vault TEXT NOT NULL, url TEXT NOT NULL, title TEXT, at INTEGER NOT NULL, UNIQUE(vault, url))");
    db.execSQL("CREATE TABLE history(id INTEGER PRIMARY KEY, vault TEXT NOT NULL, url TEXT NOT NULL, title TEXT, at INTEGER NOT NULL, UNIQUE(vault, url))");
    String[][] first = {
        {"COLONY", "Proton Drive", "https://drive.proton.me"}, {"COLONY", "Proton VPN", "https://account.protonvpn.com"}, {"COLONY", "GitHub", "https://github.com"}, {"COLONY", "Claude", "https://claude.ai"},
        {"WORK", "Proton Mail", "https://mail.proton.me"}, {"WORK", "Proton Calendar", "https://calendar.proton.me"}, {"WORK", "Proton Pass", "https://pass.proton.me"}, {"WORK", "Claude", "https://claude.ai"}};
    for (int i = 0; i < first.length; i++) db.insertOrThrow("bookmarks", null, row(Vault.of(first[i][0]), first[i][2], first[i][1], i));
  }
  @Override public void onUpgrade(SQLiteDatabase db, int from, int to) {}

  private static ContentValues row(Vault v, String url, String title, long at) {
    if (!v.keeps()) throw new IllegalArgumentException("Private is never stored.");
    ContentValues c = new ContentValues();
    c.put("vault", v.name()); c.put("url", url); c.put("title", title); c.put("at", at);
    return c;
  }
  private List<Item> list(String table, Vault v, String words, String order, int limit) {
    List<Item> out = new ArrayList<>();
    if (!v.keeps()) return out;
    String like = "%" + words.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
    try (Cursor c = getReadableDatabase().query(table, new String[] {"id", "url", "title", "at"}, "vault = ? AND (url LIKE ? ESCAPE '\\' OR title LIKE ? ESCAPE '\\')", new String[] {v.name(), like, like}, null, null, order, String.valueOf(limit))) {
      while (c.moveToNext()) out.add(new Item(c.getLong(0), c.getString(1), c.getString(2), c.getLong(3)));
    }
    return out;
  }

  List<Item> bookmarks(Vault v, String words) { return list("bookmarks", v, words, "at, id", 500); }
  boolean marked(Vault v, String url) { for (Item i : bookmarks(v, "")) if (i.url.equals(url)) return true; return false; }
  void mark(Vault v, String url, String title) { getWritableDatabase().insertWithOnConflict("bookmarks", null, row(v, url, title, System.currentTimeMillis()), SQLiteDatabase.CONFLICT_REPLACE); }
  void unmark(Vault v, String url) { getWritableDatabase().delete("bookmarks", "vault = ? AND url = ?", new String[] {v.name(), url}); }

  List<Item> history(Vault v, String words, int limit) { return list("history", v, words, "at DESC", limit); }
  void visit(Vault v, String url) {
    if (!v.keeps() || !Address.web(url)) return;
    long now = System.currentTimeMillis();
    SQLiteDatabase db = getWritableDatabase();
    ContentValues c = new ContentValues();
    c.put("at", now);
    if (db.update("history", c, "vault = ? AND url = ?", new String[] {v.name(), url}) == 0) db.insertOrThrow("history", null, row(v, url, "", now));
    db.delete("history", "at < ?", new String[] {String.valueOf(now - YEAR)});
  }
  void title(Vault v, String url, String title) {
    if (!v.keeps()) return;
    ContentValues c = new ContentValues();
    c.put("title", title);
    getWritableDatabase().update("history", c, "vault = ? AND url = ?", new String[] {v.name(), url});
  }
  void forget(long historyId) { getWritableDatabase().delete("history", "id = ?", new String[] {String.valueOf(historyId)}); }
  void forgetAll(Vault v) { getWritableDatabase().delete("history", "vault = ?", new String[] {v.name()}); }

  List<Tab> tabs() {
    List<Tab> out = new ArrayList<>();
    try (Cursor c = getReadableDatabase().query("tabs", new String[] {"vault", "url", "title", "at", "state"}, null, null, null, null, "id")) {
      while (c.moveToNext()) {
        Tab t = new Tab(Vault.of(c.getString(0)));
        t.url = c.getString(1); t.title = c.getString(2); t.used = c.getLong(3);
        t.state = c.isNull(4) ? null : GeckoSession.SessionState.fromString(c.getString(4));
        out.add(t);
      }
    }
    return out;
  }
  /** Replaces the saved tabs. Private tabs are left out here and refused by row(). */
  void saveTabs(List<Tab> tabs) {
    SQLiteDatabase db = getWritableDatabase();
    db.beginTransaction();
    try {
      db.delete("tabs", null, null);
      for (Tab t : tabs) {
        if (!t.vault.keeps() || t.url.isEmpty()) continue;
        ContentValues c = row(t.vault, t.url, t.title, t.used);
        String state = t.state == null ? null : t.state.toString();
        // Android reads a row in one 2 MB piece. A longer back list is dropped; the address is kept.
        if (state != null && state.length() < 400000) c.put("state", state);
        db.insertOrThrow("tabs", null, c);
      }
      db.setTransactionSuccessful();
    } finally { db.endTransaction(); }
  }
}
