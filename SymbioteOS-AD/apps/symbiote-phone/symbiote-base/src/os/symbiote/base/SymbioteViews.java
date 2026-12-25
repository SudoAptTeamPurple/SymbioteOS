/*
 * Symbiote base: shared building blocks (text, cards, buttons, chips, toggles, tab bar, sheets).
 * Plain Android views, no support libraries, so every Symbiote phone app builds the same simple way.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.base;

import android.app.Dialog;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

public final class SymbioteViews {
    private SymbioteViews() {}

    public static final int MATCH = ViewGroup.LayoutParams.MATCH_PARENT, WRAP = ViewGroup.LayoutParams.WRAP_CONTENT;

    public static TextView text(Context c, CharSequence s, float sp, int color, Typeface tf) {
        TextView t = new TextView(c);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        t.setTypeface(tf);
        t.setIncludeFontPadding(false);
        return t;
    }

    public static LinearLayout column(Context c) {
        LinearLayout l = new LinearLayout(c);
        l.setOrientation(LinearLayout.VERTICAL);
        return l;
    }

    public static LinearLayout row(Context c) {
        LinearLayout l = new LinearLayout(c);
        l.setOrientation(LinearLayout.HORIZONTAL);
        l.setGravity(Gravity.CENTER_VERTICAL);
        return l;
    }

    public static LinearLayout.LayoutParams lp(int w, int h) { return new LinearLayout.LayoutParams(w, h); }

    public static LinearLayout.LayoutParams lp(int w, int h, float weight) { return new LinearLayout.LayoutParams(w, h, weight); }

    public static LinearLayout.LayoutParams margins(Context c, LinearLayout.LayoutParams p, float l, float t, float r, float b) {
        p.setMargins(Symbiote.dp(c, l), Symbiote.dp(c, t), Symbiote.dp(c, r), Symbiote.dp(c, b));
        return p;
    }

    public static View space(Context c, float dp) {
        View v = new View(c);
        v.setLayoutParams(new LinearLayout.LayoutParams(Symbiote.dp(c, dp), Symbiote.dp(c, dp)));
        return v;
    }

    /** Big screen title in the brand display face with an optional muted line under it. */
    public static LinearLayout header(Context c, String title, String sub) {
        LinearLayout h = column(c);
        int p = Symbiote.dp(c, 20);
        h.setPadding(p, Symbiote.dp(c, 18), p, Symbiote.dp(c, 10));
        TextView t = text(c, title, 30, Symbiote.INK, Symbiote.DISPLAY);
        h.addView(t);
        if (sub != null) {
            TextView s = text(c, sub, 14, Symbiote.MUTED, Symbiote.BODY);
            s.setPadding(0, Symbiote.dp(c, 6), 0, 0);
            h.addView(s);
        }
        return h;
    }

    /** A surface card with the brand's thin line border. */
    public static LinearLayout card(Context c) {
        LinearLayout l = column(c);
        l.setBackground(Symbiote.round(c, Symbiote.SURFACE, 20, Symbiote.LINE));
        int p = Symbiote.dp(c, 16);
        l.setPadding(p, p, p, p);
        return l;
    }

    /** Filled button in the accent color (primary) or raised with a line (secondary). */
    public static TextView button(Context c, String label, boolean primary, int accent) {
        TextView b = text(c, label, 16, primary ? Symbiote.VOID : Symbiote.INK, Symbiote.BODY_BOLD);
        b.setGravity(Gravity.CENTER);
        b.setMinHeight(Symbiote.dp(c, 48));
        b.setMinWidth(Symbiote.dp(c, 48));
        int p = Symbiote.dp(c, 18);
        b.setPadding(p, 0, p, 0);
        b.setBackground(Symbiote.press(c, Symbiote.round(c, primary ? accent : Symbiote.RAISED, 16, primary ? 0 : Symbiote.LINE),
                primary ? Symbiote.INK : accent, 16));
        b.setClickable(true);
        b.setFocusable(true);
        return b;
    }

    /** Pill chip; selected chips take the accent's black variant and a colored border. */
    public static TextView chip(Context c, String label, boolean selected, int accent) {
        TextView t = text(c, label, 14, selected ? accent : Symbiote.MUTED, Symbiote.BODY_BOLD);
        t.setGravity(Gravity.CENTER);
        t.setMinHeight(Symbiote.dp(c, 40));
        t.setMinWidth(Symbiote.dp(c, 40));
        int p = Symbiote.dp(c, 14);
        t.setPadding(p, 0, p, 0);
        styleChip(c, t, selected, accent);
        t.setClickable(true);
        return t;
    }

    public static void styleChip(Context c, TextView t, boolean selected, int accent) {
        t.setTextColor(selected ? accent : Symbiote.MUTED);
        int fill = selected ? (accent == Symbiote.WORK ? Symbiote.WORK_BLACK : accent == Symbiote.GOLD ? Symbiote.GOLD_BLACK : Symbiote.COLONY_BLACK) : Symbiote.RAISED;
        t.setBackground(Symbiote.press(c, Symbiote.round(c, fill, 999, selected ? accent : Symbiote.LINE), accent, 999));
        t.setSelected(selected);
    }

    /** Single-line text box in the brand look. */
    public static EditText field(Context c, String hint, String value) {
        EditText e = new EditText(c);
        e.setHint(hint);
        e.setText(value);
        e.setSingleLine(true);
        e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        e.setTextColor(Symbiote.INK);
        e.setHintTextColor(Symbiote.FAINT);
        e.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        int p = Symbiote.dp(c, 14);
        e.setPadding(p, p, p, p);
        e.setBackground(Symbiote.round(c, Symbiote.RAISED, 14, Symbiote.LINE));
        return e;
    }

    /** On/off switch drawn in the accent color. */
    public static class Toggle extends View {
        private boolean on;
        private int accent = Symbiote.COLONY;
        private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final RectF r = new RectF();
        public interface Listener { void changed(boolean on); }
        private Listener listener;

        public Toggle(Context c) {
            super(c);
            setClickable(true);
            setFocusable(true);
            setOnClickListener(new OnClickListener() {
                @Override public void onClick(View v) { setOn(!on, true); }
            });
        }

        public void setAccent(int a) { accent = a; invalidate(); }
        public void setListener(Listener l) { listener = l; }
        public boolean isOn() { return on; }

        public void setOn(boolean v, boolean notify) {
            if (on == v) return;
            on = v;
            setContentDescription(on ? "On" : "Off");
            invalidate();
            if (notify && listener != null) listener.changed(on);
        }

        @Override protected void onMeasure(int w, int h) {
            setMeasuredDimension(Symbiote.dp(getContext(), 56), Symbiote.dp(getContext(), 48));
        }

        @Override protected void onDraw(Canvas cv) {
            float w = getWidth(), h = getHeight(), th = Symbiote.dp(getContext(), 30);
            float top = (h - th) / 2f;
            r.set(Symbiote.dp(getContext(), 2), top, w - Symbiote.dp(getContext(), 2), top + th);
            p.setStyle(Paint.Style.FILL);
            p.setColor(on ? accent : Symbiote.RAISED);
            cv.drawRoundRect(r, th / 2f, th / 2f, p);
            p.setStyle(Paint.Style.STROKE);
            p.setStrokeWidth(Symbiote.dp(getContext(), 1));
            p.setColor(on ? accent : Symbiote.LINE);
            cv.drawRoundRect(r, th / 2f, th / 2f, p);
            p.setStyle(Paint.Style.FILL);
            p.setColor(on ? Symbiote.VOID : Symbiote.MUTED);
            float rad = th / 2f - Symbiote.dp(getContext(), 5);
            float cx = on ? r.right - th / 2f : r.left + th / 2f;
            cv.drawCircle(cx, h / 2f, rad, p);
        }
    }

    /** Bottom tab bar: one icon and label per tab, the selected tab in its accent. */
    public static class TabBar extends LinearLayout {
        public interface Listener { void picked(int index); }
        private final String[] labels;
        private final int[] icons, accents;
        private final LinearLayout[] tabs;
        private int selected = -1;
        private Listener listener;

        public TabBar(Context c, String[] labels, int[] icons, int[] accents) {
            super(c);
            this.labels = labels;
            this.icons = icons;
            this.accents = accents;
            setOrientation(HORIZONTAL);
            setBackgroundColor(Symbiote.SURFACE);
            int pad = Symbiote.dp(c, 6);
            setPadding(pad, pad, pad, pad);
            tabs = new LinearLayout[labels.length];
            for (int i = 0; i < labels.length; i++) {
                final int idx = i;
                LinearLayout t = column(c);
                t.setGravity(Gravity.CENTER);
                t.setMinimumHeight(Symbiote.dp(c, 60));
                t.setClickable(true);
                t.setFocusable(true);
                t.setContentDescription(labels[i]);
                Icon ic = new Icon(c, icons[i], Symbiote.MUTED);
                t.addView(ic, new LayoutParams(Symbiote.dp(c, 26), Symbiote.dp(c, 26)));
                TextView l = text(c, labels[i], 12, Symbiote.MUTED, Symbiote.BODY_BOLD);
                l.setPadding(0, Symbiote.dp(c, 4), 0, 0);
                t.addView(l);
                t.setOnClickListener(new OnClickListener() {
                    @Override public void onClick(View v) { select(idx, true); }
                });
                tabs[i] = t;
                addView(t, new LayoutParams(0, WRAP, 1));
            }
        }

        public void setListener(Listener l) { listener = l; }
        public int selected() { return selected; }

        public void select(int i, boolean notify) {
            selected = i;
            for (int k = 0; k < tabs.length; k++) {
                boolean on = k == i;
                int col = on ? accents[k] : Symbiote.MUTED;
                ((Icon) tabs[k].getChildAt(0)).setColor(col);
                ((TextView) tabs[k].getChildAt(1)).setTextColor(col);
                tabs[k].setBackground(on ? Symbiote.round(getContext(), Symbiote.RAISED, 18, 0)
                        : Symbiote.press(getContext(), new ColorDrawable(0), accents[k], 18));
                tabs[k].setSelected(on);
            }
            if (notify && listener != null) listener.picked(i);
        }
    }

    /** A bottom sheet dialog in the brand look; add content to {@link #body}. */
    public static class Sheet extends Dialog {
        public final LinearLayout body;

        public Sheet(Context c) {
            super(c, android.R.style.Theme_Material_Dialog_NoActionBar);
            requestWindowFeature(Window.FEATURE_NO_TITLE);
            FrameLayout outer = new FrameLayout(c);
            body = column(c);
            int p = Symbiote.dp(c, 20);
            body.setPadding(p, Symbiote.dp(c, 12), p, p);
            body.setBackground(Symbiote.round(c, Symbiote.SURFACE, 28, Symbiote.LINE));
            View grip = new View(c);
            grip.setBackground(Symbiote.round(c, Symbiote.LINE, 999, 0));
            LinearLayout.LayoutParams gp = new LinearLayout.LayoutParams(Symbiote.dp(c, 44), Symbiote.dp(c, 5));
            gp.gravity = Gravity.CENTER_HORIZONTAL;
            gp.bottomMargin = Symbiote.dp(c, 14);
            body.addView(grip, gp);
            android.widget.ScrollView sv = new android.widget.ScrollView(c);
            sv.addView(body);
            outer.addView(sv);
            setContentView(outer);
            Window w = getWindow();
            if (w != null) {
                w.setBackgroundDrawable(new ColorDrawable(0));
                w.setLayout(MATCH, WRAP);
                w.setGravity(Gravity.BOTTOM);
                w.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
                w.setDimAmount(0.6f);
            }
        }
    }
}
