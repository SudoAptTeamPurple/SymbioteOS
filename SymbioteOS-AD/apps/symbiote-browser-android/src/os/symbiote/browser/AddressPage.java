package os.symbiote.browser;

import android.text.InputType;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import java.util.LinkedHashSet;
import java.util.Set;

/** Typing an address. Suggestions come from this vault's bookmarks and history on the phone; nothing is sent while you type. */
final class AddressPage extends LinearLayout {
  private final MainActivity a;
  private final EditText field;
  private final LinearLayout list;

  AddressPage(MainActivity a, String text) {
    super(a);
    this.a = a;
    Vault v = a.tab.vault;
    setOrientation(VERTICAL); setBackgroundColor(v.black); setClickable(true);
    LinearLayout top = Ui.row(a);
    Ui.pad(top, 8, 8);
    field = Ui.field(a, "Search or type an address", v.bright);
    field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
    field.setTypeface(Ui.body);
    field.setImeOptions(EditorInfo.IME_ACTION_GO | EditorInfo.IME_FLAG_NO_EXTRACT_UI | (v.keeps() ? 0 : EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING));
    field.setText(text);
    field.setSelectAllOnFocus(true);
    field.setOnEditorActionListener((t, action, key) -> { if (key != null && key.getAction() != android.view.KeyEvent.ACTION_DOWN) return true; go(field.getText().toString()); return true; });
    top.addView(field, Ui.grow());
    top.addView(Ui.iconButton(a, R.drawable.i_close, Ui.INK, "Close", a::closeAddress));
    addView(top);
    ScrollView s = new ScrollView(a);
    list = Ui.column(a);
    Ui.pad(list, 4, 4);
    s.addView(list);
    addView(s, new LayoutParams(Ui.FULL, 0, 1));
    field.addTextChangedListener(new MainActivity.Changed(this::suggest));
    suggest(text);
  }
  void start() { field.requestFocus(); field.post(() -> a.getSystemService(InputMethodManager.class).showSoftInput(field, 0)); }
  private void go(String typed) { a.closeAddress(); a.go(typed); }

  private void suggest(String typed) {
    list.removeAllViews();
    Vault v = a.tab.vault;
    boolean untouched = typed.equals(a.tab.url);
    String words = untouched ? "" : typed.trim();
    if (!words.isEmpty()) {
      String url = Address.url(words);
      if (url != null) list.addView(Ui.item(a, R.drawable.i_globe, v.soft, url, "Open", null, () -> go(words)));
      String engine = a.prefs.getString("search", "DuckDuckGo");
      list.addView(Ui.item(a, R.drawable.i_search, v.soft, words, "Search with " + engine, null, () -> { a.closeAddress(); a.open(a.tab, Address.search(engine, words)); }));
    }
    Set<String> seen = new LinkedHashSet<>();
    for (Store.Item i : a.store.bookmarks(v, words)) if (seen.size() < 6 && seen.add(i.url)) add(i, R.drawable.i_star);
    for (Store.Item i : a.store.history(v, words, 20)) if (seen.size() < 14 && seen.add(i.url)) add(i, R.drawable.i_history);
    if (!v.keeps()) list.addView(Ui.text(a, "Private tabs don’t show or save history.", 14, Ui.MUTED, Ui.body), Ui.gap(a, Ui.FULL, Ui.WRAP, 16, 12, 16, 0));
  }
  private void add(Store.Item i, int icon) { list.addView(Ui.item(a, icon, Ui.MUTED, i.name(), i.url, null, () -> { a.closeAddress(); a.open(a.tab, i.url); })); }
}
