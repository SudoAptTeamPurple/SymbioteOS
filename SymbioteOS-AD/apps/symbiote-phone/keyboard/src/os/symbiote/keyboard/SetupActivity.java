/*
 * Symbiote Keyboard: the two steps to turn it on, and a box to try it.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.keyboard;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.inputmethod.InputMethodInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import os.symbiote.base.Symbiote;
import os.symbiote.base.SymbioteViews;

public class SetupActivity extends Activity {
    @Override protected void onResume() {
        super.onResume();
        LinearLayout col = SymbioteViews.column(this);
        col.setBackgroundColor(Symbiote.VOID);
        col.addView(SymbioteViews.header(this, "Symbiote Keyboard", "Private by design: it keeps nothing you type and can't go online."));
        boolean enabled = enabled(), current = current();
        col.addView(step("1. Turn it on", enabled ? "Done" : "Switch on Symbiote Keyboard in the keyboard list. Android shows a warning that "
                + "a keyboard can see what you type; Symbiote Keyboard keeps none of it.", enabled, new View.OnClickListener() {
            @Override public void onClick(View v) { startActivity(new Intent(Settings.ACTION_INPUT_METHOD_SETTINGS)); }
        }));
        col.addView(step("2. Choose it", current ? "Done" : "Pick Symbiote Keyboard as the one you type with.", current, new View.OnClickListener() {
            @Override public void onClick(View v) { ((InputMethodManager) getSystemService(INPUT_METHOD_SERVICE)).showInputMethodPicker(); }
        }));
        TextView l = SymbioteViews.text(this, "Try it here", 13, Symbiote.MUTED, Symbiote.BODY_BOLD);
        l.setPadding(Symbiote.dp(this, 22), Symbiote.dp(this, 20), 0, Symbiote.dp(this, 8));
        col.addView(l);
        col.addView(SymbioteViews.field(this, "Type something", ""), SymbioteViews.margins(this, SymbioteViews.lp(SymbioteViews.MATCH, SymbioteViews.WRAP), 16, 0, 16, 16));
        ScrollView sv = new ScrollView(this);
        sv.addView(col);
        setContentView(sv);
    }

    private View step(String title, String text, boolean done, View.OnClickListener l) {
        LinearLayout c = SymbioteViews.card(this);
        c.addView(SymbioteViews.text(this, title, 18, done ? Symbiote.COLONY : Symbiote.INK, Symbiote.HEAD));
        TextView t = SymbioteViews.text(this, text, 15, Symbiote.MUTED, Symbiote.BODY);
        t.setPadding(0, Symbiote.dp(this, 6), 0, 0);
        c.addView(t);
        if (!done) {
            TextView b = SymbioteViews.button(this, "Open", true, Symbiote.COLONY);
            b.setOnClickListener(l);
            c.addView(b, SymbioteViews.margins(this, SymbioteViews.lp(SymbioteViews.WRAP, SymbioteViews.WRAP), 0, 12, 0, 0));
        }
        c.setLayoutParams(SymbioteViews.margins(this, SymbioteViews.lp(SymbioteViews.MATCH, SymbioteViews.WRAP), 16, 0, 16, 10));
        return c;
    }

    private boolean enabled() {
        for (InputMethodInfo i : ((InputMethodManager) getSystemService(INPUT_METHOD_SERVICE)).getEnabledInputMethodList())
            if (i.getPackageName().equals(getPackageName())) return true;
        return false;
    }

    private boolean current() {
        String id = Settings.Secure.getString(getContentResolver(), Settings.Secure.DEFAULT_INPUT_METHOD);
        return id != null && id.startsWith(getPackageName() + "/");
    }
}
