/*
 * Symbiote Keyboard: the strip above the keys. It shows, in this order: what is being heard, logins from a
 * password manager, or word suggestions. The microphone key sits at its right end.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.keyboard;

import android.content.Context;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import os.symbiote.base.Icon;
import os.symbiote.base.Symbiote;
import os.symbiote.base.SymbioteViews;

final class Strip extends LinearLayout {
    interface Listener {
        void picked(String typed, String word);
        void mic();
    }

    private final Listener listener;
    private final LinearLayout wordRow, logins;
    private final HorizontalScrollView loginScroll;
    private final TextView[] cells = new TextView[3];
    private final TextView status;
    private final FrameLayout mic;
    private final Icon micIcon;
    private final List<Integer> places = new ArrayList<>();
    private boolean micAllowed, listening;
    private String typed = "";
    private List<String> shown = Collections.emptyList();

    Strip(Context c, Listener l) {
        super(c);
        listener = l;
        setGravity(Gravity.CENTER_VERTICAL);
        setPadding(Symbiote.dp(c, 6), 0, Symbiote.dp(c, 6), 0);
        FrameLayout middle = new FrameLayout(c);
        addView(middle, new LayoutParams(0, SymbioteViews.MATCH, 1));

        wordRow = SymbioteViews.row(c);
        middle.addView(wordRow, new FrameLayout.LayoutParams(SymbioteViews.MATCH, SymbioteViews.MATCH));
        for (int i = 0; i < cells.length; i++) {
            final int at = i;
            TextView t = SymbioteViews.text(c, "", 17, i == 0 ? Symbiote.INK : Symbiote.MUTED, Symbiote.BODY_BOLD);
            t.setGravity(Gravity.CENTER);
            t.setSingleLine(true);
            t.setEllipsize(TextUtils.TruncateAt.MIDDLE);
            t.setPadding(Symbiote.dp(c, 6), 0, Symbiote.dp(c, 6), 0);
            t.setBackground(Symbiote.press(c, new android.graphics.drawable.ColorDrawable(0), Symbiote.COLONY, 10));
            t.setOnClickListener(v -> {
                if (at >= shown.size()) return;
                v.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
                listener.picked(typed, shown.get(at));
            });
            cells[i] = t;
            wordRow.addView(t, new LayoutParams(0, SymbioteViews.MATCH, 1));
        }

        loginScroll = new HorizontalScrollView(c);
        loginScroll.setHorizontalScrollBarEnabled(false);
        logins = SymbioteViews.row(c);
        loginScroll.addView(logins, new FrameLayout.LayoutParams(SymbioteViews.WRAP, SymbioteViews.MATCH));
        middle.addView(loginScroll, new FrameLayout.LayoutParams(SymbioteViews.MATCH, SymbioteViews.MATCH));

        status = SymbioteViews.text(c, "", 16, Symbiote.COLONY_SOFT, Symbiote.BODY);
        status.setGravity(Gravity.CENTER_VERTICAL);
        status.setSingleLine(true);
        status.setEllipsize(TextUtils.TruncateAt.START); // the newest words stay visible
        status.setPadding(Symbiote.dp(c, 10), 0, Symbiote.dp(c, 10), 0);
        middle.addView(status, new FrameLayout.LayoutParams(SymbioteViews.MATCH, SymbioteViews.MATCH));

        mic = new FrameLayout(c);
        micIcon = new Icon(c, Icon.MIC, Symbiote.COLONY);
        mic.addView(micIcon, new FrameLayout.LayoutParams(Symbiote.dp(c, 24), Symbiote.dp(c, 24), Gravity.CENTER));
        mic.setOnClickListener(v -> {
            v.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
            listener.mic();
        });
        addView(mic, new LayoutParams(Symbiote.dp(c, 52), Symbiote.dp(c, 40)));
        update();
    }

    void setMic(boolean allowed) { micAllowed = allowed; update(); }

    void setWords(String typed, List<String> words) {
        this.typed = typed;
        shown = words;
        for (int i = 0; i < cells.length; i++) {
            boolean on = i < words.size();
            cells[i].setText(on ? words.get(i) : "");
            cells[i].setClickable(on);
            cells[i].setImportantForAccessibility(on ? IMPORTANT_FOR_ACCESSIBILITY_YES : IMPORTANT_FOR_ACCESSIBILITY_NO);
        }
    }

    /** What is being heard, or null when not listening. on: the microphone is open. */
    void setVoice(String text, boolean on) {
        listening = on;
        status.setText(text == null ? "" : text);
        status.setTag(text);
        update();
    }

    void clearAutofill() { logins.removeAllViews(); places.clear(); update(); }

    /** Logins can arrive in any order; order is the place the password manager gave this one. */
    void addAutofill(View v, int order) {
        int at = 0;
        while (at < places.size() && places.get(at) < order) at++;
        places.add(at, order);
        // Android sizes the view when it draws the login, so that size has to be kept.
        android.view.ViewGroup.LayoutParams p = v.getLayoutParams();
        logins.addView(v, at, SymbioteViews.margins(getContext(), p == null ? new LayoutParams(SymbioteViews.WRAP, SymbioteViews.WRAP)
                : new LayoutParams(p.width, p.height), 3, 0, 3, 0));
        update();
    }

    private void update() {
        boolean voice = status.getTag() != null, filled = !voice && logins.getChildCount() > 0;
        status.setVisibility(voice ? VISIBLE : GONE);
        loginScroll.setVisibility(filled ? VISIBLE : GONE);
        wordRow.setVisibility(voice || filled ? GONE : VISIBLE);
        // Logins are drawn by Android on top of everything, so they get the whole strip to themselves.
        mic.setVisibility(micAllowed && !filled ? VISIBLE : GONE);
        mic.setBackground(Symbiote.press(getContext(), Symbiote.round(getContext(), listening ? Symbiote.COLONY : Symbiote.SURFACE, 10, 0), Symbiote.COLONY, 10));
        micIcon.setColor(listening ? Symbiote.VOID : Symbiote.COLONY);
        mic.setContentDescription(voice ? "Stop voice typing" : "Voice typing");
    }
}
