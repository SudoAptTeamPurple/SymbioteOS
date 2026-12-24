/*
 * Symbiote Keyboard: a plain, private keyboard. It keeps nothing you type: no history, no suggestions,
 * no learning, no internet access.
 * Copyright (C) 2026 the SymbioteOS authors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.keyboard;

import android.inputmethodservice.InputMethodService;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import android.widget.LinearLayout;
import android.widget.TextView;
import os.symbiote.base.Symbiote;
import os.symbiote.base.SymbioteViews;

public class SymbioteIME extends InputMethodService {
    private static final String[][] LETTERS = {
            {"q", "w", "e", "r", "t", "y", "u", "i", "o", "p"},
            {"a", "s", "d", "f", "g", "h", "j", "k", "l"},
            {"SHIFT", "z", "x", "c", "v", "b", "n", "m", "DEL"},
            {"SYM", ",", "SPACE", ".", "ENTER"}};
    private static final String[][] SYMBOLS = {
            {"1", "2", "3", "4", "5", "6", "7", "8", "9", "0"},
            {"@", "#", "$", "_", "&", "-", "+", "(", ")", "/"},
            {"MORE", "*", "\"", "'", ":", ";", "!", "?", "DEL"},
            {"ABC", ",", "SPACE", ".", "ENTER"}};
    private static final String[][] MORE = {
            {"~", "`", "|", "•", "√", "π", "÷", "×", "¶", "∆"},
            {"£", "€", "¥", "^", "°", "=", "{", "}", "\\", "%"},
            {"SYM", "©", "®", "™", "[", "]", "<", ">", "DEL"},
            {"ABC", ",", "SPACE", ".", "ENTER"}};
    /** Long-press a top-row letter for its number, or these letters for accents. */
    private static final String HOLD_DIGITS = "qwertyuiop";
    private static final String[][] ACCENTS = {{"a", "à", "á", "â", "ä", "ã", "å"}, {"e", "è", "é", "ê", "ë"}, {"i", "ì", "í", "î", "ï"},
            {"o", "ò", "ó", "ô", "ö", "õ", "ø"}, {"u", "ù", "ú", "û", "ü"}, {"n", "ñ"}, {"c", "ç"}, {"s", "ß"}, {"y", "ÿ"}};

    private int page; // 0 letters, 1 symbols, 2 more
    private int shift; // 0 off, 1 once, 2 caps lock
    private long lastShift;
    private LinearLayout root;
    private final Handler h = new Handler(Looper.getMainLooper());
    private boolean deleting;

    @Override public View onCreateInputView() {
        root = SymbioteViews.column(this);
        root.setBackgroundColor(Symbiote.VOID);
        int p = Symbiote.dp(this, 4);
        root.setPadding(p, Symbiote.dp(this, 6), p, Symbiote.dp(this, 8));
        build();
        return root;
    }

    @Override public void onFinishInputView(boolean finishingInput) {
        super.onFinishInputView(finishingInput);
        deleting = false;
        h.removeCallbacks(repeat);
    }

    @Override public void onStartInputView(EditorInfo info, boolean restarting) {
        super.onStartInputView(info, restarting);
        int cls = info.inputType & InputType.TYPE_MASK_CLASS;
        page = cls == InputType.TYPE_CLASS_NUMBER || cls == InputType.TYPE_CLASS_PHONE ? 1 : 0;
        shift = 0;
        autoShift();
        build();
    }

    /** Capital letter at the start of a sentence, where the text box asks for it. */
    private void autoShift() {
        if (shift == 2 || page != 0) return;
        EditorInfo ei = getCurrentInputEditorInfo();
        InputConnection ic = getCurrentInputConnection();
        if (ei == null || ic == null) return;
        int caps = ic.getCursorCapsMode(ei.inputType);
        int before = shift;
        shift = caps != 0 ? 1 : 0;
        if (before != shift) build();
    }

    private void build() {
        if (root == null) return;
        root.removeAllViews();
        String[][] rows = page == 0 ? LETTERS : page == 1 ? SYMBOLS : MORE;
        for (int r = 0; r < rows.length; r++) {
            LinearLayout row = SymbioteViews.row(this);
            row.setGravity(Gravity.CENTER);
            if (page == 0 && r == 1) row.setPadding(Symbiote.dp(this, 16), 0, Symbiote.dp(this, 16), 0);
            for (String k : rows[r]) row.addView(key(k), new LinearLayout.LayoutParams(0, Symbiote.dp(this, 50), weight(k)));
            root.addView(row, new LinearLayout.LayoutParams(SymbioteViews.MATCH, SymbioteViews.WRAP));
        }
    }

    private static float weight(String k) {
        switch (k) {
            case "SPACE": return 4.5f;
            case "SHIFT": case "DEL": case "SYM": case "ABC": case "MORE": return 1.5f;
            case "ENTER": return 1.8f;
            default: return 1f;
        }
    }

    private String label(String k) {
        switch (k) {
            case "SHIFT": return shift == 2 ? "⇪" : "⇧";
            case "DEL": return "⌫";
            case "SYM": return page == 2 ? "?123" : "?123";
            case "ABC": return "ABC";
            case "MORE": return "=\\<";
            case "SPACE": return "Symbiote";
            case "ENTER": return enterLabel();
            default: return page == 0 && shift > 0 ? k.toUpperCase() : k;
        }
    }

    private String enterLabel() {
        EditorInfo ei = getCurrentInputEditorInfo();
        if (ei == null) return "↵";
        if ((ei.imeOptions & EditorInfo.IME_FLAG_NO_ENTER_ACTION) != 0) return "↵";
        switch (ei.imeOptions & EditorInfo.IME_MASK_ACTION) {
            case EditorInfo.IME_ACTION_GO: return "Go";
            case EditorInfo.IME_ACTION_SEARCH: return "Search";
            case EditorInfo.IME_ACTION_SEND: return "Send";
            case EditorInfo.IME_ACTION_NEXT: return "Next";
            case EditorInfo.IME_ACTION_DONE: return "Done";
            default: return "↵";
        }
    }

    private View key(final String k) {
        boolean special = k.length() > 1;
        TextView t = SymbioteViews.text(this, label(k), special ? 15 : 22, Symbiote.INK, special ? Symbiote.BODY_BOLD : Symbiote.BODY);
        t.setGravity(Gravity.CENTER);
        int fill = Symbiote.RAISED;
        int color = Symbiote.INK;
        if (k.equals("ENTER")) { fill = Symbiote.COLONY; color = Symbiote.VOID; }
        else if (k.equals("SHIFT") && shift > 0) { fill = shift == 2 ? Symbiote.GOLD : Symbiote.COLONY_BLACK; color = shift == 2 ? Symbiote.VOID : Symbiote.COLONY; }
        else if (special && !k.equals("SPACE")) { fill = Symbiote.SURFACE; color = Symbiote.COLONY; }
        else if (k.equals("SPACE")) { color = Symbiote.FAINT; t.setTextSize(13); }
        t.setTextColor(color);
        t.setBackground(Symbiote.press(this, Symbiote.round(this, fill, 10, 0), Symbiote.COLONY, 10));
        LinearLayout wrap = new LinearLayout(this);
        int g = Symbiote.dp(this, 3);
        wrap.setPadding(g, g, g, g);
        wrap.addView(t, new LinearLayout.LayoutParams(SymbioteViews.MATCH, SymbioteViews.MATCH));
        t.setContentDescription(describe(k));
        t.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                v.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
                press(k);
            }
        });
        if (k.equals("DEL")) {
            // Taps go through the touch listener below; this click is what TalkBack and switch access use.
            t.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) { deleteOne(); }
            });
            t.setOnTouchListener(new View.OnTouchListener() {
                @Override public boolean onTouch(View v, MotionEvent e) {
                    if (e.getAction() == MotionEvent.ACTION_DOWN) {
                        v.setPressed(true);
                        v.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
                        // Mark the hold first: while it lasts, deleteOne() doesn't rebuild the keys, so this key
                        // keeps getting touch events and the repeat always stops when the finger lifts.
                        deleting = true;
                        deleteOne();
                        h.postDelayed(repeat, 400);
                    } else if (e.getAction() == MotionEvent.ACTION_UP || e.getAction() == MotionEvent.ACTION_CANCEL) {
                        v.setPressed(false);
                        deleting = false;
                        h.removeCallbacks(repeat);
                        autoShift();
                    }
                    return true;
                }
            });
        } else if (k.length() == 1 && page == 0) {
            t.setOnLongClickListener(new View.OnLongClickListener() {
                @Override public boolean onLongClick(View v) { return hold(v, k); }
            });
        }
        return wrap;
    }

    private static String describe(String k) {
        switch (k) {
            case "SHIFT": return "Shift";
            case "DEL": return "Delete";
            case "SYM": return "Numbers and symbols";
            case "MORE": return "More symbols";
            case "ABC": return "Letters";
            case "SPACE": return "Space";
            case "ENTER": return "Enter";
            default: return k;
        }
    }

    private final Runnable repeat = new Runnable() {
        @Override public void run() { if (deleting) { deleteOne(); h.postDelayed(this, 60); } }
    };

    private boolean hold(View v, final String k) {
        int d = HOLD_DIGITS.indexOf(k);
        String[] found = null;
        for (String[] x : ACCENTS) if (x[0].equals(k)) found = x;
        if (found == null) {
            if (d >= 0) { commit(String.valueOf((d + 1) % 10)); return true; }
            return false;
        }
        // Top-row vowels (e, i, o, u, y) have both: the digit comes first in the popup, then the accents.
        final String[] a;
        if (d >= 0) {
            a = new String[found.length + 1];
            a[0] = found[0];
            a[1] = String.valueOf((d + 1) % 10);
            System.arraycopy(found, 1, a, 2, found.length - 1);
        } else a = found;
        {
            final android.widget.PopupWindow pop = new android.widget.PopupWindow(this);
            LinearLayout row = SymbioteViews.row(this);
            row.setBackground(Symbiote.round(this, Symbiote.SURFACE, 12, Symbiote.COLONY));
            row.setPadding(Symbiote.dp(this, 4), Symbiote.dp(this, 4), Symbiote.dp(this, 4), Symbiote.dp(this, 4));
            for (int i = 1; i < a.length; i++) {
                final String ch = shift > 0 ? a[i].toUpperCase() : a[i];
                TextView c = SymbioteViews.text(this, ch, 22, Symbiote.INK, Symbiote.BODY);
                c.setGravity(Gravity.CENTER);
                c.setBackground(Symbiote.press(this, Symbiote.round(this, Symbiote.RAISED, 8, 0), Symbiote.COLONY, 8));
                c.setOnClickListener(new View.OnClickListener() {
                    @Override public void onClick(View x) { commit(ch); pop.dismiss(); afterLetter(); }
                });
                row.addView(c, SymbioteViews.margins(this, new LinearLayout.LayoutParams(Symbiote.dp(this, 40), Symbiote.dp(this, 46)), 2, 0, 2, 0));
            }
            pop.setContentView(row);
            pop.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(0));
            pop.setOutsideTouchable(true);
            pop.setFocusable(false);
            pop.setWidth(SymbioteViews.WRAP);
            pop.setHeight(SymbioteViews.WRAP);
            pop.showAsDropDown(v, 0, -Symbiote.dp(this, 110));
            return true;
        }
    }

    private void press(String k) {
        switch (k) {
            case "SHIFT": {
                long now = System.currentTimeMillis();
                if (shift == 0) shift = 1;
                else if (shift == 1 && now - lastShift < 400) shift = 2;
                else shift = 0;
                lastShift = now;
                build();
                return;
            }
            case "SYM": page = 1; build(); return;
            case "MORE": page = 2; build(); return;
            case "ABC": page = 0; build(); autoShift(); return;
            case "SPACE": commit(" "); autoShift(); return;
            case "ENTER": enter(); autoShift(); return;
            default:
                commit(page == 0 && shift > 0 ? k.toUpperCase() : k);
                if (page == 0) afterLetter();
                else if (k.equals("'")) { page = 0; build(); }
        }
    }

    private void afterLetter() {
        if (shift == 1) { shift = 0; build(); }
        autoShift();
    }

    private void commit(String s) {
        InputConnection ic = getCurrentInputConnection();
        if (ic != null) ic.commitText(s, 1);
    }

    private void deleteOne() {
        InputConnection ic = getCurrentInputConnection();
        if (ic == null) return;
        CharSequence sel = ic.getSelectedText(0);
        if (sel != null && sel.length() > 0) ic.commitText("", 1);
        else {
            CharSequence before = ic.getTextBeforeCursor(2, 0);
            // delete a whole emoji or other surrogate pair at once
            int n = before != null && before.length() == 2 && Character.isSurrogatePair(before.charAt(0), before.charAt(1)) ? 2 : 1;
            EditorInfo ei = getCurrentInputEditorInfo();
            boolean raw = ei != null && ei.inputType == android.text.InputType.TYPE_NULL;
            // Terminals and other raw-key boxes don't edit text directly: send a Delete key instead.
            if (raw || before == null || before.length() == 0) sendDownUpKeyEvents(KeyEvent.KEYCODE_DEL);
            else ic.deleteSurroundingText(n, 0);
        }
        if (!deleting) autoShift();
    }

    private void enter() {
        InputConnection ic = getCurrentInputConnection();
        EditorInfo ei = getCurrentInputEditorInfo();
        if (ic == null) return;
        int action = ei == null ? EditorInfo.IME_ACTION_NONE : ei.imeOptions & EditorInfo.IME_MASK_ACTION;
        boolean noAction = ei == null || (ei.imeOptions & EditorInfo.IME_FLAG_NO_ENTER_ACTION) != 0;
        if (!noAction && action != EditorInfo.IME_ACTION_NONE && action != EditorInfo.IME_ACTION_UNSPECIFIED) ic.performEditorAction(action);
        else {
            sendDownUpKeyEvents(KeyEvent.KEYCODE_ENTER);
        }
    }
}
