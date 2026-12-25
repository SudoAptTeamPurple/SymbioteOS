package os.symbiote.browser;

import android.app.Activity;
import android.app.Dialog;
import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/** Brand kit pieces: Void base, one vault color at a time, gold only for the membrane. */
final class Ui {
  static final int VOID = 0xFF070709, SURFACE = 0xFF101014, RAISED = 0xFF1A1A21, LINE = 0xFF2A2A33, INK = 0xFFF3EFF8, MUTED = 0xFFA9A3B5, ONLINE = 0xFFB4F5B8;
  static final int GOLD = 0xFFF2C230, GOLD_SOFT = 0xFFFFE08A, GOLD_BLACK = 0xFF1A1404;
  static final int FULL = ViewGroup.LayoutParams.MATCH_PARENT, WRAP = ViewGroup.LayoutParams.WRAP_CONTENT;
  static Typeface title, body, bold, mono;

  private Ui() {}
  static void load(Context c) {
    if (title != null) return;
    title = Typeface.createFromAsset(c.getAssets(), "fonts/syne.ttf");
    body = Typeface.createFromAsset(c.getAssets(), "fonts/inter.ttf");
    bold = Typeface.createFromAsset(c.getAssets(), "fonts/inter-bold.ttf");
    mono = Typeface.createFromAsset(c.getAssets(), "fonts/mono.ttf");
  }
  static int dp(Context c, float v) { return Math.round(v * c.getResources().getDisplayMetrics().density); }

  static TextView text(Context c, String s, float sp, int color, Typeface face) {
    TextView t = new TextView(c);
    t.setText(s); t.setTextSize(sp); t.setTextColor(color); t.setTypeface(face);
    return t;
  }
  static TextView line(TextView t) { t.setSingleLine(true); t.setEllipsize(TextUtils.TruncateAt.END); return t; }
  static Drawable box(Context c, int fill, int stroke, float radius) {
    GradientDrawable g = new GradientDrawable();
    g.setColor(fill); g.setCornerRadius(dp(c, radius));
    if (stroke != 0) g.setStroke(dp(c, 1), stroke);
    return g;
  }
  static Drawable tap(Context c, int fill, int stroke, float radius) {
    return new RippleDrawable(ColorStateList.valueOf(0x33F3EFF8), box(c, fill, stroke, radius), box(c, 0xFFFFFFFF, 0, radius));
  }
  static LinearLayout row(Context c) { LinearLayout l = new LinearLayout(c); l.setGravity(Gravity.CENTER_VERTICAL); return l; }
  static LinearLayout column(Context c) { LinearLayout l = new LinearLayout(c); l.setOrientation(LinearLayout.VERTICAL); return l; }
  static LinearLayout.LayoutParams size(int w, int h) { return new LinearLayout.LayoutParams(w, h); }
  static LinearLayout.LayoutParams grow() { return new LinearLayout.LayoutParams(0, WRAP, 1); }
  static LinearLayout.LayoutParams gap(Context c, int w, int h, float left, float top, float right, float bottom) {
    LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(w, h);
    p.setMargins(dp(c, left), dp(c, top), dp(c, right), dp(c, bottom));
    return p;
  }
  static void pad(View v, float x, float y) { v.setPadding(dp(v.getContext(), x), dp(v.getContext(), y), dp(v.getContext(), x), dp(v.getContext(), y)); }

  static ImageView icon(Context c, int drawable, int color) {
    ImageView i = new ImageView(c);
    i.setImageResource(drawable); i.setImageTintList(ColorStateList.valueOf(color)); i.setScaleType(ImageView.ScaleType.CENTER);
    return i;
  }
  /** An icon that does something: 48 dp, with a spoken name. */
  static ImageView iconButton(Context c, int drawable, int color, String says, Runnable go) {
    ImageView i = icon(c, drawable, color);
    i.setBackground(tap(c, 0, 0, 24)); i.setContentDescription(says);
    i.setMinimumWidth(dp(c, 48)); i.setMinimumHeight(dp(c, 48));
    i.setOnClickListener(v -> go.run());
    return i;
  }
  static TextView button(Context c, String s, int fill, int stroke, int ink, Runnable go) {
    TextView b = text(c, s, 15, ink, bold);
    b.setGravity(Gravity.CENTER); b.setMinHeight(dp(c, 48)); pad(b, 20, 10);
    b.setBackground(tap(c, fill, stroke, 12));
    b.setFocusable(true); b.setOnClickListener(v -> go.run());
    b.setAccessibilityDelegate(new View.AccessibilityDelegate() {
      @Override public void onInitializeAccessibilityNodeInfo(View v, android.view.accessibility.AccessibilityNodeInfo n) { super.onInitializeAccessibilityNodeInfo(v, n); n.setClassName("android.widget.Button"); }
    });
    return b;
  }
  /** Icon, name, small line under it, and room for something at the end. */
  static LinearLayout item(Context c, int drawable, int color, String name, String under, View end, Runnable go) {
    LinearLayout r = row(c);
    r.setMinimumHeight(dp(c, 56)); pad(r, 12, 6);
    if (drawable != 0) r.addView(icon(c, drawable, color), gap(c, dp(c, 32), dp(c, 32), 0, 0, 12, 0));
    LinearLayout words = column(c);
    words.addView(line(text(c, name, 16, INK, body)));
    if (under != null && !under.isEmpty()) words.addView(line(text(c, under, 13, MUTED, body)));
    r.addView(words, grow());
    if (end != null) r.addView(end);
    if (go != null) { r.setBackground(tap(c, 0, 0, 12)); r.setOnClickListener(v -> go.run()); }
    return r;
  }
  static EditText field(Context c, String hint, int stroke) {
    EditText e = new EditText(c);
    e.setHint(hint); e.setHintTextColor(MUTED); e.setTextColor(INK); e.setTextSize(17); e.setTypeface(body); e.setSingleLine(true);
    e.setBackground(box(c, SURFACE, stroke, 16)); pad(e, 16, 12);
    return e;
  }

  /** A panel from the bottom edge. The view you give is scrolled when it is long. */
  static Dialog sheet(Activity a, String name, int edge, int fill, View inside) {
    Dialog d = new Dialog(a);
    d.requestWindowFeature(Window.FEATURE_NO_TITLE);
    LinearLayout all = column(a);
    GradientDrawable g = new GradientDrawable();
    float r = dp(a, 24);
    g.setColor(fill); g.setCornerRadii(new float[] {r, r, r, r, 0, 0, 0, 0}); g.setStroke(dp(a, 1), edge);
    all.setBackground(g); pad(all, 12, 16);
    if (name != null) { TextView t = text(a, name, 20, INK, title); t.setAccessibilityHeading(true); all.addView(t, gap(a, FULL, WRAP, 12, 0, 12, 10)); }
    ScrollView s = new ScrollView(a);
    s.addView(inside);
    all.addView(s, new LinearLayout.LayoutParams(FULL, WRAP, 1));
    d.setContentView(all);
    Window w = d.getWindow();
    w.setBackgroundDrawable(null); w.setGravity(Gravity.BOTTOM); w.setLayout(FULL, WRAP);
    w.setNavigationBarColor(fill);
    w.setWindowAnimations(android.R.style.Animation_InputMethod);
    w.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
    if ((a.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_SECURE) != 0) w.addFlags(WindowManager.LayoutParams.FLAG_SECURE);
    d.show();
    return d;
  }
}
