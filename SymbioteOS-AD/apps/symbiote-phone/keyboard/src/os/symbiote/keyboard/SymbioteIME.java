/*
 * Symbiote Keyboard: a plain, private keyboard. It keeps nothing you type or say: no history, no learning,
 * no internet access. Suggestions come from a fixed word list and speech is recognized on the phone.
 * Copyright (C) 2026 the SymbioteOS authors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.keyboard;

import android.Manifest;
import android.annotation.TargetApi;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.inputmethodservice.InputMethodService;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.text.SpannableString;
import android.text.style.ForegroundColorSpan;
import android.text.style.RelativeSizeSpan;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InlineSuggestionsRequest;
import android.view.inputmethod.InlineSuggestionsResponse;
import android.view.inputmethod.InputConnection;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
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
            {"ABC", "PAD", ",", "SPACE", ".", "ENTER"}};
    private static final String[][] MORE = {
            {"~", "`", "|", "•", "√", "π", "÷", "×", "¶", "∆"},
            {"£", "€", "¥", "^", "°", "=", "{", "}", "\\", "%"},
            {"SYM", "©", "®", "™", "[", "]", "<", ">", "DEL"},
            {"ABC", ",", "SPACE", ".", "ENTER"}};
    /** The dial pad for phone boxes: + - and the pause comma on the sides, * and # below. Hold 0 for +. */
    private static final String[][] DIAL = {
            {"+", "1", "2", "3", "DEL"},
            {"-", "4", "5", "6", "SPACE"},
            {"SYM", "7", "8", "9", ","},
            {"ABC", "*", "0", "#", "ENTER"}};
    /** The same pad for number, PIN, date and time boxes. */
    private static final String[][] NUMBERS = {
            {":", "1", "2", "3", "DEL"},
            {"-", "4", "5", "6", "SPACE"},
            {"SYM", "7", "8", "9", "/"},
            {"ABC", ",", "0", ".", "ENTER"}};
    private static final String[] DIAL_LETTERS = {"", "", "ABC", "DEF", "GHI", "JKL", "MNO", "PQRS", "TUV", "WXYZ"};
    /** Long-press a top-row letter for its number, or these letters for accents. */
    private static final String HOLD_DIGITS = "qwertyuiop";
    private static final String[][] ACCENTS = {{"a", "à", "á", "â", "ä", "ã", "å"}, {"e", "è", "é", "ê", "ë"}, {"i", "ì", "í", "î", "ï"},
            {"o", "ò", "ó", "ô", "ö", "õ", "ø"}, {"u", "ù", "ú", "û", "ü"}, {"n", "ñ"}, {"c", "ç"}, {"s", "ß"}, {"y", "ÿ"}};

    private int page; // 0 letters, 1 symbols, 2 more, 3 number pad
    private boolean dial; // the number pad is a phone dial pad
    private int shift; // 0 off, 1 once, 2 caps lock
    private long lastShift;
    private LinearLayout root;
    private Strip strip;
    /** The space after the last word came from tapping a suggestion, so a full stop or comma may replace it. */
    private boolean autoSpace;
    private volatile Words words;
    private boolean loadingWords;
    private Voice voice;
    /** Keys tapped while the last spoken words were still being worked out. */
    private final List<String> waiting = new ArrayList<>();
    private final Handler h = new Handler(Looper.getMainLooper());
    private boolean deleting;

    @Override public View onCreateInputView() {
        LinearLayout all = SymbioteViews.column(this);
        all.setBackgroundColor(Symbiote.VOID);
        strip = new Strip(this, new Strip.Listener() {
            @Override public void picked(String typed, String word) { pick(typed, word); }
            @Override public void mic() { toggleVoice(); }
        });
        all.addView(strip, new LinearLayout.LayoutParams(SymbioteViews.MATCH, Symbiote.dp(this, 46)));
        root = SymbioteViews.column(this);
        int p = Symbiote.dp(this, 4);
        root.setPadding(p, Symbiote.dp(this, 6), p, Symbiote.dp(this, 8));
        build();
        all.addView(root, new LinearLayout.LayoutParams(SymbioteViews.MATCH, SymbioteViews.WRAP));
        return all;
    }

    @Override public void onStartInput(EditorInfo info, boolean restarting) {
        super.onStartInput(info, restarting);
        if (!restarting) {
            dropVoice();
            if (strip != null) strip.clearAutofill();
        }
    }

    @Override public void onDestroy() {
        dropVoice();
        super.onDestroy();
    }

    @Override public void onUpdateSelection(int oldStart, int oldEnd, int newStart, int newEnd, int compStart, int compEnd) {
        super.onUpdateSelection(oldStart, oldEnd, newStart, newEnd, compStart, compEnd);
        refreshStrip();
    }

    /** Android 11+: a password manager asks what its suggestions should look like, then sends them. */
    @TargetApi(30) @Override public InlineSuggestionsRequest onCreateInlineSuggestionsRequest(Bundle uiExtras) {
        return Inline.request(this);
    }

    @TargetApi(30) @Override public boolean onInlineSuggestionsResponse(InlineSuggestionsResponse response) {
        if (strip == null) return false;
        Inline.show(this, response, strip);
        return true;
    }

    @Override public void onFinishInputView(boolean finishingInput) {
        super.onFinishInputView(finishingInput);
        dropVoice();
        deleting = false;
        h.removeCallbacks(repeat);
    }

    @Override public void onStartInputView(EditorInfo info, boolean restarting) {
        super.onStartInputView(info, restarting);
        int cls = info.inputType & InputType.TYPE_MASK_CLASS;
        dial = cls == InputType.TYPE_CLASS_PHONE;
        page = dial || cls == InputType.TYPE_CLASS_NUMBER || cls == InputType.TYPE_CLASS_DATETIME ? 3 : 0;
        shift = 0;
        autoSpace = false;
        autoShift();
        build();
        strip.setMic(Fields.voice(info));
        if (Fields.suggestions(info)) loadWords();
        refreshStrip();
    }

    private void loadWords() {
        if (words != null || loadingWords) return;
        loadingWords = true;
        new Thread(() -> {
            Words w = null;
            try (InputStream in = getAssets().open("words.txt")) { w = Words.read(in); } catch (IOException ignored) {}
            words = w;
            h.post(() -> { loadingWords = false; refreshStrip(); });
        }, "words").start();
    }

    /** Shows words for the one being typed. Password boxes, and boxes that ask for no suggestions, get none. */
    private void refreshStrip() {
        if (strip == null) return;
        String typed = "";
        InputConnection ic = getCurrentInputConnection();
        Words w = words;
        if (w != null && ic != null && page == 0 && Fields.suggestions(getCurrentInputEditorInfo())) typed = currentWord(ic);
        strip.setWords(typed, typed.isEmpty() ? Collections.<String>emptyList() : w.suggest(typed, 3));
    }

    /** The word up to the cursor, or "" when the cursor is inside a word or text is selected. */
    private static String currentWord(InputConnection ic) {
        CharSequence before = ic.getTextBeforeCursor(40, 0), after = ic.getTextAfterCursor(1, 0), sel = ic.getSelectedText(0);
        if (before == null || (sel != null && sel.length() > 0) || (after != null && after.length() > 0 && Character.isLetterOrDigit(after.charAt(0)))) return "";
        return Words.tail(before);
    }

    private void pick(String typed, String word) {
        InputConnection ic = getCurrentInputConnection();
        if (ic == null || !currentWord(ic).equals(typed)) return; // the text changed since the word was offered
        CharSequence after = ic.getTextAfterCursor(1, 0);
        boolean space = after == null || after.length() == 0 || !Character.isWhitespace(after.charAt(0));
        ic.beginBatchEdit();
        ic.deleteSurroundingText(typed.length(), 0);
        ic.commitText(space ? word + " " : word, 1);
        ic.endBatchEdit();
        autoSpace = space;
        if (shift == 1) { shift = 0; build(); }
        autoShift();
        refreshStrip();
    }

    private void toggleVoice() {
        if (voice != null) { voice.stop(); return; }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            // Only a screen can ask for a permission, so the setup screen does it.
            startActivity(new Intent(this, SetupActivity.class).putExtra(SetupActivity.ASK_MIC, true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return;
        }
        loadWords(); // for names and capitals
        strip.setVoice("Getting ready…", false);
        final Voice v = new Voice(this);
        voice = v;
        v.start(new Voice.Listener() {
            @Override public void ready() { if (voice == v) strip.setVoice("Listening…", true); }
            @Override public void partial(String text) { if (voice == v) strip.setVoice(text.isEmpty() ? "Listening…" : text, true); }
            @Override public void heard(String text) { if (voice == v) dictate(text); }
            @Override public void stopped(String problem) {
                if (voice != v) return;
                voice = null;
                strip.setVoice(null, false);
                if (problem != null) Toast.makeText(SymbioteIME.this, problem, Toast.LENGTH_LONG).show();
                refreshStrip();
                List<String> keys = new ArrayList<>(waiting);
                waiting.clear();
                for (String k : keys) if (k.equals("DEL")) deleteOne(); else press(k);
            }
        });
    }

    /** Typing ends dictation. The tapped key waits its turn, so it lands after what was said and not before it. */
    private void afterVoice(String k) {
        voice.stop();
        if (k.equals("DEL") && !waiting.isEmpty() && waiting.get(waiting.size() - 1).equals("DEL")) return; // a held Delete
        waiting.add(k);
    }

    /** Stops listening and throws away anything not written yet, so it can't land in another text box. */
    private void dropVoice() {
        waiting.clear();
        if (voice == null) return;
        voice.cancel();
        voice = null;
        if (strip != null) strip.setVoice(null, false);
    }

    private void dictate(String heard) {
        InputConnection ic = getCurrentInputConnection();
        EditorInfo ei = getCurrentInputEditorInfo();
        if (ic == null || ei == null) return;
        String s = Dictation.format(heard, ic.getTextBeforeCursor(2, 0), ic.getCursorCapsMode(ei.inputType) != 0, words);
        if ((ei.inputType & InputType.TYPE_TEXT_FLAG_MULTI_LINE) == 0) s = s.replaceAll("\\n+", " ");
        if (s.isEmpty()) return;
        autoSpace = false;
        ic.commitText(s, 1);
        autoShift();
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
        String[][] rows = page == 0 ? LETTERS : page == 1 ? SYMBOLS : page == 2 ? MORE : dial ? DIAL : NUMBERS;
        for (int r = 0; r < rows.length; r++) {
            LinearLayout row = SymbioteViews.row(this);
            row.setGravity(Gravity.CENTER);
            if (page == 0 && r == 1) row.setPadding(Symbiote.dp(this, 16), 0, Symbiote.dp(this, 16), 0);
            for (int c = 0; c < rows[r].length; c++) {
                String k = rows[r][c];
                float w = page != 3 ? weight(k) : c == 0 || c == rows[r].length - 1 ? 1.1f : 1.5f; // the pad keeps straight columns
                row.addView(key(k), new LinearLayout.LayoutParams(0, Symbiote.dp(this, 50), w));
            }
            root.addView(row, new LinearLayout.LayoutParams(SymbioteViews.MATCH, SymbioteViews.WRAP));
        }
    }

    private static float weight(String k) {
        switch (k) {
            case "SPACE": return 4.5f;
            case "PAD": return 1.2f;
            case "SHIFT": case "DEL": case "SYM": case "ABC": case "MORE": return 1.5f;
            case "ENTER": return 1.8f;
            default: return 1f;
        }
    }

    private CharSequence label(String k) {
        if (page == 3 && dial && k.length() == 1 && (k.equals("0") || Character.isDigit(k.charAt(0)) && !DIAL_LETTERS[k.charAt(0) - '0'].isEmpty())) {
            SpannableString s = new SpannableString(k + "\n" + (k.equals("0") ? "+" : DIAL_LETTERS[k.charAt(0) - '0']));
            s.setSpan(new RelativeSizeSpan(0.45f), 2, s.length(), 0);
            s.setSpan(new ForegroundColorSpan(Symbiote.MUTED), 2, s.length(), 0);
            return s;
        }
        switch (k) {
            case "SHIFT": return shift == 2 ? "⇪" : "⇧";
            case "DEL": return "⌫";
            case "SYM": return page == 3 ? "#+=" : "?123";
            case "PAD": return "12\n34";
            case "ABC": return "ABC";
            case "MORE": return "=\\<";
            case "SPACE": return page == 3 ? "␣" : "Symbiote";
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
        if (k.equals("PAD")) t.setTextSize(12);
        if (page == 3 && k.equals("SPACE")) t.setTextSize(20);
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
        } else if (page == 3 && dial && k.equals("0")) {
            t.setOnLongClickListener(new View.OnLongClickListener() {
                @Override public boolean onLongClick(View v) { press("+"); return true; }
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
            case "PAD": return "Number pad";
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
        if (voice != null) { voice.stop(); return true; }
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
        if (voice != null) { afterVoice(k); return; }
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
            case "SYM": page = 1; build(); refreshStrip(); return;
            case "PAD": page = 3; build(); refreshStrip(); return;
            case "MORE": page = 2; build(); return;
            case "ABC": page = 0; build(); autoShift(); refreshStrip(); return;
            case "SPACE": commit(" "); autoShift(); return;
            case "ENTER": enter(); autoShift(); return;
            default:
                commit(page == 0 && shift > 0 ? k.toUpperCase() : k);
                if (page == 0) afterLetter();
                else if (page != 3 && k.equals("'")) { page = 0; build(); }
        }
    }

    private void afterLetter() {
        if (shift == 1) { shift = 0; build(); }
        autoShift();
    }

    private void commit(String s) {
        InputConnection ic = getCurrentInputConnection();
        if (ic == null) return;
        if (autoSpace && s.length() == 1 && ".,!?;:)".contains(s) && " ".contentEquals(nonNull(ic.getTextBeforeCursor(1, 0)))) {
            ic.beginBatchEdit();
            ic.deleteSurroundingText(1, 0);
            ic.commitText(s, 1);
            ic.endBatchEdit();
        } else ic.commitText(s, 1);
        autoSpace = false;
        refreshStrip();
    }

    private static CharSequence nonNull(CharSequence s) { return s == null ? "" : s; }

    private void deleteOne() {
        if (voice != null) { afterVoice("DEL"); return; }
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
        autoSpace = false;
        if (!deleting) autoShift();
        refreshStrip();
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
