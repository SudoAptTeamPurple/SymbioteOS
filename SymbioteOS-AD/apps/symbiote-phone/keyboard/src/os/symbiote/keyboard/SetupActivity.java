/*
 * Symbiote Keyboard: the steps to turn it on, voice typing, autofill, and a box to try it.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.keyboard;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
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
    /** Set by the keyboard when the microphone key is tapped before the microphone is allowed. */
    static final String ASK_MIC = "ask_mic";

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (b == null) askIfTold(getIntent());
    }

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        askIfTold(i);
    }

    private void askIfTold(Intent i) { if (i.getBooleanExtra(ASK_MIC, false) && !micAllowed()) askMic(); }

    private boolean micAllowed() { return checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED; }

    private void askMic() { requestPermissions(new String[] {Manifest.permission.RECORD_AUDIO}, 1); }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        // After "Don't ask again" Android refuses without showing anything, so open the app's settings instead.
        if (results.length > 0 && results[0] != PackageManager.PERMISSION_GRANTED && !shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)) {
            if (refused) startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
            refused = true;
        }
    }

    private boolean refused;

    @Override protected void onResume() {
        super.onResume();
        LinearLayout col = SymbioteViews.column(this);
        col.setBackgroundColor(Symbiote.VOID);
        col.addView(SymbioteViews.header(this, "Symbiote Keyboard", "Private by design: it keeps nothing you type or say, and can't go online."));
        boolean enabled = enabled(), current = current();
        col.addView(step("1. Turn it on", enabled ? "Done" : "Switch on Symbiote Keyboard in the keyboard list. Android shows a warning that "
                + "a keyboard can see what you type; Symbiote Keyboard keeps none of it.", enabled, new View.OnClickListener() {
            @Override public void onClick(View v) { startActivity(new Intent(Settings.ACTION_INPUT_METHOD_SETTINGS)); }
        }));
        col.addView(step("2. Choose it", current ? "Done" : "Pick Symbiote Keyboard as the one you type with.", current, new View.OnClickListener() {
            @Override public void onClick(View v) { ((InputMethodManager) getSystemService(INPUT_METHOD_SERVICE)).showInputMethodPicker(); }
        }));
        boolean mic = micAllowed();
        col.addView(step("3. Voice typing (optional)", mic ? "Done. Tap the microphone above the keys and talk." : "Lets the keyboard hear you while the microphone key "
                + "is lit. Speech is turned into text on this phone, without Google or any other service. No sound is saved or sent.", mic, new View.OnClickListener() {
            @Override public void onClick(View v) { askMic(); }
        }));
        col.addView(step("4. Fill in passwords (optional)", Build.VERSION.SDK_INT >= 30
                ? "Logins from your password manager show up above the keys. Choose the manager in Android's settings: search for \"autofill\". "
                + "It needs a manager that supports keyboard suggestions. The keyboard never sees the password."
                : "This needs Android 11 or later. On this phone, your password manager shows its own pop-up instead.", Build.VERSION.SDK_INT < 30, new View.OnClickListener() {
            @Override public void onClick(View v) { startActivity(new Intent(Settings.ACTION_SETTINGS)); }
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
