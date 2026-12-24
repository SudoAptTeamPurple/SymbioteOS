/*
 * Symbiote Calculator: everyday and scientific calculator for Remora.
 * Copyright (C) 2026 the SymbioteOS authors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.calculator;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.math.BigDecimal;
import org.json.JSONArray;
import os.symbiote.base.Symbiote;
import os.symbiote.base.SymbioteViews;
import os.symbiote.base.SymbioteViews.Sheet;

public class MainActivity extends Activity {
    private static final int MATCH = SymbioteViews.MATCH, WRAP = SymbioteViews.WRAP;
    private final StringBuilder expr = new StringBuilder();
    private TextView exprView, resultView, degView;
    private HorizontalScrollView exprScroll;
    private LinearLayout sciRows;
    private boolean degrees = true, justEvaluated;
    private SharedPreferences prefs;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = getSharedPreferences("sym_calc", MODE_PRIVATE);
        degrees = prefs.getBoolean("deg", true);
        expr.append(prefs.getString("expr", ""));

        LinearLayout root = SymbioteViews.column(this);
        root.setBackgroundColor(Symbiote.VOID);

        // top bar: history and degrees/radians
        LinearLayout top = SymbioteViews.row(this);
        top.setPadding(Symbiote.dp(this, 16), Symbiote.dp(this, 12), Symbiote.dp(this, 16), 0);
        TextView hist = SymbioteViews.chip(this, "History", false, Symbiote.COLONY);
        hist.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { history(); } });
        top.addView(hist);
        top.addView(new View(this), new LinearLayout.LayoutParams(0, 1, 1));
        degView = SymbioteViews.chip(this, "", true, Symbiote.GOLD);
        degView.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                degrees = !degrees;
                prefs.edit().putBoolean("deg", degrees).apply();
                refresh();
            }
        });
        top.addView(degView);
        root.addView(top);

        // display
        LinearLayout disp = SymbioteViews.column(this);
        disp.setGravity(Gravity.BOTTOM | Gravity.END);
        disp.setPadding(Symbiote.dp(this, 22), 0, Symbiote.dp(this, 22), Symbiote.dp(this, 14));
        exprScroll = new HorizontalScrollView(this);
        exprScroll.setHorizontalScrollBarEnabled(false);
        exprView = SymbioteViews.text(this, "", 44, Symbiote.INK, Symbiote.NUMERALS);
        exprView.setSingleLine(true);
        exprView.setGravity(Gravity.END);
        exprScroll.addView(exprView);
        disp.addView(exprScroll, new LinearLayout.LayoutParams(WRAP, WRAP));
        resultView = SymbioteViews.text(this, "", 26, Symbiote.MUTED, Symbiote.NUMERALS);
        resultView.setGravity(Gravity.END);
        resultView.setPadding(0, Symbiote.dp(this, 10), 0, 0);
        resultView.setOnLongClickListener(new View.OnLongClickListener() {
            @Override public boolean onLongClick(View v) { copy(resultView.getText().toString()); return true; }
        });
        exprView.setOnLongClickListener(new View.OnLongClickListener() {
            @Override public boolean onLongClick(View v) { copy(exprView.getText().toString()); return true; }
        });
        disp.addView(resultView, new LinearLayout.LayoutParams(MATCH, WRAP));
        root.addView(disp, new LinearLayout.LayoutParams(MATCH, 0, 1));

        // keypad
        LinearLayout pad = SymbioteViews.column(this);
        pad.setBackground(Symbiote.round(this, Symbiote.SURFACE, 28, Symbiote.LINE));
        pad.setPadding(Symbiote.dp(this, 10), Symbiote.dp(this, 10), Symbiote.dp(this, 10), Symbiote.dp(this, 14));
        sciRows = SymbioteViews.column(this);
        String[][] sci = {{"sin", "cos", "tan", "π", "e"}, {"ln", "log", "√", "^", "!"}};
        for (String[] r : sci) sciRows.addView(keyRow(r, true));
        sciRows.setVisibility(prefs.getBoolean("sci", false) ? View.VISIBLE : View.GONE);
        pad.addView(sciRows);
        String[][] keys = {{"AC", "( )", "%", "÷"}, {"7", "8", "9", "×"}, {"4", "5", "6", "−"},
                {"1", "2", "3", "+"}, {"f(x)", "0", ".", "⌫"}};
        for (String[] r : keys) pad.addView(keyRow(r, false));
        TextView eq = key("=");
        eq.setTextColor(Symbiote.VOID);
        eq.setBackground(Symbiote.press(this, Symbiote.round(this, Symbiote.COLONY, 22, 0), Symbiote.INK, 22));
        pad.addView(eq, SymbioteViews.margins(this, new LinearLayout.LayoutParams(MATCH, Symbiote.dp(this, 60)), 4, 4, 4, 0));
        root.addView(pad, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 8, 0, 8, 8));
        setContentView(root);
        refresh();
    }

    private LinearLayout keyRow(String[] labels, boolean small) {
        LinearLayout row = SymbioteViews.row(this);
        for (String l : labels) {
            TextView k = key(l);
            if (small) { k.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17); k.setTextColor(Symbiote.GOLD); }
            row.addView(k, SymbioteViews.margins(this, new LinearLayout.LayoutParams(0, Symbiote.dp(this, small ? 46 : 64), 1), 4, 4, 4, 4));
        }
        return row;
    }

    private TextView key(final String label) {
        boolean op = "÷×−+%( )".contains(label) && label.length() <= 3;
        boolean fnKey = label.equals("AC") || label.equals("⌫") || label.equals("f(x)");
        TextView k = SymbioteViews.text(this, label, 26, op ? Symbiote.COLONY : fnKey ? Symbiote.WORK : Symbiote.INK,
                op || fnKey ? Symbiote.BODY_BOLD : Symbiote.NUMERALS);
        if (fnKey || op) k.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
        k.setGravity(Gravity.CENTER);
        k.setBackground(Symbiote.press(this, Symbiote.round(this, op ? Symbiote.COLONY_BLACK : Symbiote.RAISED, 22, 0),
                op ? Symbiote.COLONY : Symbiote.INK, 22));
        k.setClickable(true);
        k.setFocusable(true);
        k.setContentDescription(describe(label));
        k.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { v.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY); press(label); }
        });
        if (label.equals("⌫")) k.setOnLongClickListener(new View.OnLongClickListener() {
            @Override public boolean onLongClick(View v) { press("AC"); return true; }
        });
        return k;
    }

    private static String describe(String l) {
        switch (l) {
            case "AC": return "Clear";
            case "⌫": return "Delete";
            case "( )": return "Brackets";
            case "f(x)": return "Scientific keys";
            case "÷": return "Divide";
            case "×": return "Times";
            case "−": return "Minus";
            case "+": return "Plus";
            case "√": return "Square root";
            case "^": return "Power";
            case "!": return "Factorial";
            case "π": return "Pi";
            default: return l;
        }
    }

    private static boolean isOp(char c) { return c == '+' || c == '−' || c == '×' || c == '÷' || c == '^'; }

    void press(String k) {
        char last = expr.length() == 0 ? 0 : expr.charAt(expr.length() - 1);
        switch (k) {
            case "AC": expr.setLength(0); break;
            case "⌫":
                if (expr.length() > 0) {
                    // remove a whole function name like "sin(" at once
                    String e = expr.toString();
                    String[] fns = {"asin(", "acos(", "atan(", "sin(", "cos(", "tan(", "ln(", "log("};
                    boolean done = false;
                    for (String f : fns) if (e.endsWith(f)) { expr.setLength(e.length() - f.length()); done = true; break; }
                    if (!done) expr.setLength(e.length() - 1);
                }
                break;
            case "f(x)":
                boolean show = sciRows.getVisibility() != View.VISIBLE;
                sciRows.setVisibility(show ? View.VISIBLE : View.GONE);
                prefs.edit().putBoolean("sci", show).apply();
                return;
            case "=": equals(); return;
            case "( )": {
                int open = 0;
                for (int i = 0; i < expr.length(); i++) { if (expr.charAt(i) == '(') open++; else if (expr.charAt(i) == ')') open--; }
                boolean close = open > 0 && (Character.isDigit(last) || last == ')' || last == '%' || last == '!' || last == 'π' || last == 'e' || last == '.');
                expr.append(close ? ")" : "(");
                break;
            }
            case "sin": case "cos": case "tan": case "ln": case "log": expr.append(k).append('('); break;
            case "÷": case "×": case "+": case "^":
                if (expr.length() == 0) { if (k.equals("+")) break; expr.append(lastAnswer()); }
                // Replace every trailing operator, so 5×− then ÷ gives 5÷, not 5×÷.
                while (expr.length() > 0 && isOp(expr.charAt(expr.length() - 1))) expr.setLength(expr.length() - 1);
                last = expr.length() == 0 ? 0 : expr.charAt(expr.length() - 1);
                if (last == '(' && !k.equals("^")) break;
                expr.append(k);
                break;
            case "−":
                if (last == '−') break;
                if (last == '+') expr.setLength(expr.length() - 1);
                expr.append(k);
                break;
            case ".": {
                // A point right after = starts a new number, like a digit does.
                if (justEvaluated) { expr.setLength(0); last = 0; }
                // only one point per number
                int i = expr.length() - 1;
                while (i >= 0 && Character.isDigit(expr.charAt(i))) i--;
                if (i >= 0 && expr.charAt(i) == '.') break;
                if (!Character.isDigit(last)) expr.append('0');
                expr.append('.');
                break;
            }
            default:
                if (justEvaluated && Character.isDigit(k.charAt(0))) expr.setLength(0);
                expr.append(k);
        }
        justEvaluated = false;
        refresh();
    }

    private String lastAnswer() {
        String a = prefs.getString("ans", "");
        return a.isEmpty() ? "0" : a;
    }

    private void equals() {
        if (expr.length() == 0) return;
        try {
            BigDecimal v = Calc.eval(expr.toString(), degrees);
            String r = minus(Calc.format(v));
            addHistory(expr + " = " + r);
            prefs.edit().putString("ans", r).apply();
            expr.setLength(0);
            expr.append(r);
            justEvaluated = true;
            refresh();
            resultView.setText("");
        } catch (Calc.Error e) {
            resultView.setText(e.getMessage());
            resultView.setTextColor(Symbiote.GOLD);
        } catch (Throwable t) {
            resultView.setText("Check the expression");
            resultView.setTextColor(Symbiote.GOLD);
        }
    }

    private void refresh() {
        degView.setText(degrees ? "DEG" : "RAD");
        String e = expr.toString();
        exprView.setText(e.isEmpty() ? "0" : group(e));
        exprView.setTextColor(e.isEmpty() ? Symbiote.FAINT : Symbiote.INK);
        float sp = e.length() > 16 ? 30 : e.length() > 11 ? 36 : 44;
        exprView.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        exprScroll.post(new Runnable() { @Override public void run() { exprScroll.fullScroll(View.FOCUS_RIGHT); } });
        prefs.edit().putString("expr", e).apply();
        resultView.setTextColor(Symbiote.MUTED);
        // live preview of the answer while typing
        boolean hasOp = false;
        for (char c : e.toCharArray()) if (isOp(c) || c == '(' || c == '%' || c == '!' || c == '√' || Character.isLetter(c)) { hasOp = true; break; }
        if (!hasOp || justEvaluated) { resultView.setText(""); return; }
        try {
            resultView.setText("= " + group(minus(Calc.format(Calc.eval(e, degrees)))));
        } catch (Throwable t) {
            resultView.setText("");
        }
    }

    /** Shows a leading minus as the − sign the keypad types. */
    static String minus(String r) { return r.startsWith("-") ? "−" + r.substring(1) : r; }

    /** Puts thousands separators in each number (display only). */
    static String group(String e) {
        StringBuilder out = new StringBuilder();
        int i = 0;
        while (i < e.length()) {
            char c = e.charAt(i);
            if (Character.isDigit(c)) {
                int st = i;
                while (i < e.length() && Character.isDigit(e.charAt(i))) i++;
                String digits = e.substring(st, i);
                boolean afterPoint = st > 0 && e.charAt(st - 1) == '.';
                boolean afterE = st > 0 && (e.charAt(st - 1) == 'E' || (st > 1 && e.charAt(st - 2) == 'E'));
                if (afterPoint || afterE || digits.length() <= 4) { out.append(digits); continue; }
                int first = digits.length() % 3;
                if (first > 0) out.append(digits, 0, first);
                for (int k = first; k < digits.length(); k += 3) {
                    if (k > 0) out.append(',');
                    out.append(digits, k, k + 3);
                }
            } else { out.append(c); i++; }
        }
        return out.toString();
    }

    private void copy(String text) {
        if (text.isEmpty()) return;
        String plain = text.replace(",", "").replace("= ", "");
        ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("Result", plain));
        Toast.makeText(this, "Copied " + plain, Toast.LENGTH_SHORT).show();
    }

    // ---- history (last 50, kept only on the phone)
    private JSONArray historyList() {
        try { return new JSONArray(prefs.getString("history", "[]")); } catch (Throwable t) { return new JSONArray(); }
    }

    private void addHistory(String line) {
        JSONArray h = historyList(), out = new JSONArray();
        out.put(line);
        for (int i = 0; i < h.length() && out.length() < 50; i++) out.put(h.optString(i));
        prefs.edit().putString("history", out.toString()).apply();
    }

    private void history() {
        final Sheet sh = new Sheet(this);
        sh.body.addView(SymbioteViews.text(this, "History", 22, Symbiote.INK, Symbiote.HEAD));
        JSONArray h = historyList();
        if (h.length() == 0) {
            TextView t = SymbioteViews.text(this, "Your answers show here.", 15, Symbiote.MUTED, Symbiote.BODY);
            t.setPadding(0, Symbiote.dp(this, 14), 0, Symbiote.dp(this, 10));
            sh.body.addView(t);
        }
        for (int i = 0; i < h.length(); i++) {
            final String line = h.optString(i);
            int eq = line.lastIndexOf(" = ");
            final String q = eq > 0 ? line.substring(0, eq) : line, a = eq > 0 ? line.substring(eq + 3) : "";
            LinearLayout r = SymbioteViews.column(this);
            r.setGravity(Gravity.END);
            r.setPadding(Symbiote.dp(this, 8), Symbiote.dp(this, 10), Symbiote.dp(this, 8), Symbiote.dp(this, 10));
            r.setBackground(Symbiote.press(this, new android.graphics.drawable.ColorDrawable(0), Symbiote.COLONY, 12));
            TextView tq = SymbioteViews.text(this, group(q), 15, Symbiote.MUTED, Symbiote.NUMERALS);
            TextView ta = SymbioteViews.text(this, "= " + group(a), 22, Symbiote.INK, Symbiote.NUMERALS);
            ta.setPadding(0, Symbiote.dp(this, 4), 0, 0);
            r.addView(tq);
            r.addView(ta);
            r.setClickable(true);
            r.setContentDescription(q + " equals " + a + ". Use this answer");
            r.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) {
                    char last = expr.length() == 0 ? 0 : expr.charAt(expr.length() - 1);
                    if (justEvaluated || expr.length() == 0) { expr.setLength(0); expr.append(a); }
                    else if (isOp(last) || last == '(') expr.append(a);
                    else { expr.setLength(0); expr.append(a); }
                    justEvaluated = false;
                    sh.dismiss();
                    refresh();
                }
            });
            sh.body.addView(r, SymbioteViews.lp(MATCH, WRAP));
        }
        LinearLayout btns = SymbioteViews.row(this);
        btns.setPadding(0, Symbiote.dp(this, 14), 0, 0);
        if (h.length() > 0) {
            TextView clear = SymbioteViews.button(this, "Clear history", false, Symbiote.WORK);
            clear.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) { prefs.edit().putString("history", "[]").apply(); sh.dismiss(); }
            });
            btns.addView(clear);
        }
        btns.addView(new View(this), new LinearLayout.LayoutParams(0, 1, 1));
        TextView done = SymbioteViews.button(this, "Done", true, Symbiote.COLONY);
        done.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { sh.dismiss(); } });
        btns.addView(done);
        sh.body.addView(btns, SymbioteViews.lp(MATCH, WRAP));
        sh.show();
    }
}
