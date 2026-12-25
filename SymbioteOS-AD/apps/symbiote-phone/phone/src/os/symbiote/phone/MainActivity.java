/*
 * Symbiote Phone: keypad, recent calls and contacts to call. Becomes the phone app when you choose it.
 * Copyright (C) 2026 the SymbioteOS authors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.phone;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.CallLog;
import android.provider.Settings;
import android.telecom.Call;
import android.provider.ContactsContract;
import android.telecom.TelecomManager;
import android.text.Editable;
import android.text.TextWatcher;
import android.text.format.DateUtils;
import android.view.Gravity;
import android.view.View;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import os.symbiote.base.Icon;
import os.symbiote.base.Symbiote;
import os.symbiote.base.SymbioteViews;
import os.symbiote.base.SymbioteViews.TabBar;

public class MainActivity extends Activity {
    private static final int MATCH = SymbioteViews.MATCH, WRAP = SymbioteViews.WRAP;
    private static final int TAB_KEYPAD = 0, TAB_RECENTS = 1, TAB_CONTACTS = 2, ASK = 7, ROLE = 8;
    private FrameLayout page;
    private TabBar tabs;
    private int tab;
    private final StringBuilder number = new StringBuilder();
    private TextView numberView;
    private String pendingCall, contactQuery = "";
    private boolean askedBefore; // a permission was refused for good: "Allow" opens the app's settings instead

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        LinearLayout root = SymbioteViews.column(this);
        root.setBackgroundColor(Symbiote.VOID);
        page = new FrameLayout(this);
        root.addView(page, new LinearLayout.LayoutParams(MATCH, 0, 1));
        tabs = new TabBar(this, new String[]{"Keypad", "Recents", "Contacts"},
                new int[]{Icon.DIALPAD, Icon.CLOCK, Icon.PERSON}, new int[]{Symbiote.COLONY, Symbiote.GOLD, Symbiote.WORK});
        tabs.setListener(new TabBar.Listener() { @Override public void picked(int i) { show(i); } });
        root.addView(tabs, new LinearLayout.LayoutParams(MATCH, WRAP));
        setContentView(root);
        handle(getIntent());
    }

    @Override protected void onNewIntent(Intent in) { super.onNewIntent(in); handle(in); }

    private void handle(Intent in) {
        int want = getSharedPreferences("symbiote_phone", MODE_PRIVATE).getInt("tab", TAB_KEYPAD);
        // A tapped tel: link arrives as VIEW or DIAL; both put the number on the keypad.
        boolean telLink = in != null && Intent.ACTION_VIEW.equals(in.getAction()) && in.getData() != null && "tel".equals(in.getData().getScheme());
        if (in != null && (Intent.ACTION_DIAL.equals(in.getAction()) || telLink)) {
            want = TAB_KEYPAD;
            number.setLength(0);
            if (in.getData() != null && "tel".equals(in.getData().getScheme())) {
                String n = in.getData().getSchemeSpecificPart();
                if (n != null) number.append(n);
            }
        }
        if (in != null && Intent.ACTION_VIEW.equals(in.getAction()) && in.getType() != null && in.getType().contains("calls")) want = TAB_RECENTS;
        tabs.select(want, false);
        show(want);
    }

    @Override protected void onResume() {
        super.onResume();
        show(tab);
        // Only jump to the call screen for a call that is ringing; otherwise the keypad, recents and
        // contacts stay reachable during a call and a bar leads back to it.
        Call c = Calls.main();
        if (c != null && c.getState() == Call.STATE_RINGING) startActivity(new Intent(this, CallActivity.class));
    }

    private void show(int i) {
        tab = i;
        getSharedPreferences("symbiote_phone", MODE_PRIVATE).edit().putInt("tab", i).apply();
        page.removeAllViews();
        View v = i == TAB_RECENTS ? recents() : i == TAB_CONTACTS ? contacts() : keypad();
        Call c = Calls.main();
        if (c != null && c.getState() != Call.STATE_DISCONNECTED) {
            LinearLayout wrap = SymbioteViews.column(this);
            TextView back = SymbioteViews.button(this, "Back to call", true, Symbiote.COLONY);
            back.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View x) { startActivity(new Intent(MainActivity.this, CallActivity.class)); }
            });
            wrap.addView(back, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 16, 10, 16, 0));
            wrap.addView(v, new LinearLayout.LayoutParams(MATCH, 0, 1));
            v = wrap;
        }
        page.addView(v, new FrameLayout.LayoutParams(MATCH, MATCH));
    }

    /** After a refusal with "Don't ask again", Android stays silent, so say so and offer the app's settings. */
    private boolean refusedForGood(String[] perms) {
        for (String p : perms) if (!has(p) && !shouldShowRequestPermissionRationale(p)) return true;
        return false;
    }

    private void openAppSettings() {
        try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null))); }
        catch (Throwable ignored) {}
    }

    // ------------------------------------------------------------------ default phone app
    private boolean isDefault() {
        try {
            TelecomManager tm = (TelecomManager) getSystemService(TELECOM_SERVICE);
            return getPackageName().equals(tm.getDefaultDialerPackage());
        } catch (Throwable t) { return false; }
    }

    private void askDefault() {
        Intent i = null;
        if (Build.VERSION.SDK_INT >= 29) {
            try {
                Object rm = getSystemService("role");
                i = (Intent) rm.getClass().getMethod("createRequestRoleIntent", String.class).invoke(rm, "android.app.role.DIALER");
            } catch (Throwable ignored) {}
        }
        if (i == null) i = new Intent(TelecomManager.ACTION_CHANGE_DEFAULT_DIALER)
                .putExtra(TelecomManager.EXTRA_CHANGE_DEFAULT_DIALER_PACKAGE_NAME, getPackageName());
        try { startActivityForResult(i, ROLE); } catch (Throwable t) {
            Toast.makeText(this, "Choose Symbiote Phone in Settings > Apps > Default apps > Phone", Toast.LENGTH_LONG).show();
        }
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == ROLE) show(tab);
    }

    private View defaultBanner() {
        if (isDefault()) return null;
        LinearLayout c = SymbioteViews.card(this);
        c.setBackground(Symbiote.round(this, Symbiote.GOLD_BLACK, 20, Symbiote.GOLD));
        c.addView(SymbioteViews.text(this, "Symbiote Phone isn't your phone app yet, so calls still open in the old one. "
                + "You can switch back any time in Settings > Default apps.", 14, Symbiote.GOLD_SOFT, Symbiote.BODY));
        TextView b = SymbioteViews.button(this, "Make it my phone app", true, Symbiote.GOLD);
        b.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { askDefault(); } });
        c.addView(b, SymbioteViews.margins(this, SymbioteViews.lp(WRAP, WRAP), 0, 10, 0, 0));
        c.setLayoutParams(SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 16, 12, 16, 0));
        return c;
    }

    // ------------------------------------------------------------------ calling
    private boolean has(String perm) { return checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED; }

    void call(String n) {
        n = n == null ? "" : n.trim();
        if (n.isEmpty()) {
            // empty keypad: put back the last number dialed
            String last = lastDialed();
            if (last != null) { number.setLength(0); number.append(last); refreshNumber(); }
            return;
        }
        if (!has(Manifest.permission.CALL_PHONE)) {
            pendingCall = n;
            requestPermissions(new String[]{Manifest.permission.CALL_PHONE}, ASK);
            return;
        }
        try {
            TelecomManager tm = (TelecomManager) getSystemService(TELECOM_SERVICE);
            tm.placeCall(Uri.fromParts("tel", n, null), null);
        } catch (SecurityException e) {
            Toast.makeText(this, "Android didn't let Symbiote Phone place the call", Toast.LENGTH_LONG).show();
        }
    }

    private String lastDialed() {
        if (!has(Manifest.permission.READ_CALL_LOG)) return null;
        try {
            Cursor c = getContentResolver().query(CallLog.Calls.CONTENT_URI, new String[]{CallLog.Calls.NUMBER},
                    CallLog.Calls.TYPE + "=" + CallLog.Calls.OUTGOING_TYPE, null, CallLog.Calls.DATE + " DESC");
            if (c == null) return null;
            try { return c.moveToFirst() ? c.getString(0) : null; } finally { c.close(); }
        } catch (Throwable t) { return null; }
    }

    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        if (code == ASK && pendingCall != null && has(Manifest.permission.CALL_PHONE)) { String n = pendingCall; pendingCall = null; call(n); return; }
        if (code == ASK) {
            pendingCall = null;
            if (refusedForGood(new String[]{Manifest.permission.CALL_PHONE})) {
                Toast.makeText(this, "To place calls, allow Phone for Symbiote Phone in its settings", Toast.LENGTH_LONG).show();
                openAppSettings();
            } else {
                Toast.makeText(this, "Symbiote Phone needs the Phone permission to place calls", Toast.LENGTH_LONG).show();
            }
        }
        if (code == 9 && perms != null && perms.length > 0 && refusedForGood(perms)) askedBefore = true;
        show(tab);
    }

    private void text(String n) {
        try { startActivity(new Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + Uri.encode(n)))); }
        catch (Throwable t) { Toast.makeText(this, "No messages app found", Toast.LENGTH_SHORT).show(); }
    }

    // ------------------------------------------------------------------ keypad
    private View keypad() {
        LinearLayout col = SymbioteViews.column(this);
        View banner = defaultBanner();
        if (banner != null) col.addView(banner);
        numberView = SymbioteViews.text(this, "", 36, Symbiote.INK, Symbiote.NUMERALS);
        numberView.setGravity(Gravity.CENTER);
        numberView.setSingleLine(true);
        numberView.setPadding(Symbiote.dp(this, 16), Symbiote.dp(this, 28), Symbiote.dp(this, 16), Symbiote.dp(this, 6));
        col.addView(numberView, SymbioteViews.lp(MATCH, WRAP));
        final TextView match = SymbioteViews.text(this, "", 15, Symbiote.COLONY, Symbiote.BODY_BOLD);
        match.setGravity(Gravity.CENTER);
        col.addView(match, SymbioteViews.lp(MATCH, WRAP));
        numberView.setTag(match);
        col.addView(new View(this), new LinearLayout.LayoutParams(1, 0, 1));

        String[][] keys = {{"1", ""}, {"2", "ABC"}, {"3", "DEF"}, {"4", "GHI"}, {"5", "JKL"}, {"6", "MNO"},
                {"7", "PQRS"}, {"8", "TUV"}, {"9", "WXYZ"}, {"*", ""}, {"0", "+"}, {"#", ""}};
        LinearLayout pad = SymbioteViews.column(this);
        pad.setPadding(Symbiote.dp(this, 28), 0, Symbiote.dp(this, 28), 0);
        for (int r = 0; r < 4; r++) {
            LinearLayout row = SymbioteViews.row(this);
            for (int c = 0; c < 3; c++) {
                final String[] k = keys[r * 3 + c];
                LinearLayout key = SymbioteViews.column(this);
                key.setGravity(Gravity.CENTER);
                key.setBackground(Symbiote.press(this, Symbiote.round(this, Symbiote.SURFACE, 999, Symbiote.LINE), Symbiote.COLONY, 999));
                key.addView(SymbioteViews.text(this, k[0], 28, Symbiote.INK, Symbiote.NUMERALS));
                TextView sub = SymbioteViews.text(this, k[1], 10, Symbiote.MUTED, Symbiote.BODY_BOLD);
                sub.setLetterSpacing(0.15f);
                key.addView(sub);
                key.setClickable(true);
                key.setContentDescription(k[0]);
                key.setOnClickListener(new View.OnClickListener() {
                    @Override public void onClick(View v) { number.append(k[0]); refreshNumber(); }
                });
                if (k[0].equals("0")) key.setOnLongClickListener(new View.OnLongClickListener() {
                    @Override public boolean onLongClick(View v) { number.append('+'); refreshNumber(); return true; }
                });
                row.addView(key, SymbioteViews.margins(this, new LinearLayout.LayoutParams(0, Symbiote.dp(this, 68), 1), 8, 6, 8, 6));
            }
            pad.addView(row, SymbioteViews.lp(MATCH, WRAP));
        }
        col.addView(pad);

        LinearLayout bottom = SymbioteViews.row(this);
        bottom.setPadding(Symbiote.dp(this, 36), Symbiote.dp(this, 10), Symbiote.dp(this, 36), Symbiote.dp(this, 18));
        TextView msg = SymbioteViews.text(this, "Text", 15, Symbiote.WORK, Symbiote.BODY_BOLD);
        msg.setGravity(Gravity.CENTER);
        msg.setClickable(true);
        msg.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { if (number.length() > 0) text(number.toString()); } });
        bottom.addView(msg, new LinearLayout.LayoutParams(0, Symbiote.dp(this, 56), 1));
        TextView call = SymbioteViews.button(this, "Call", true, Symbiote.COLONY);
        call.setTextSize(19);
        call.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { call(number.toString()); } });
        bottom.addView(call, new LinearLayout.LayoutParams(0, Symbiote.dp(this, 64), 1.4f));
        TextView del = SymbioteViews.text(this, "⌫", 24, Symbiote.MUTED, Symbiote.BODY);
        del.setGravity(Gravity.CENTER);
        del.setClickable(true);
        del.setContentDescription("Delete");
        del.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { if (number.length() > 0) { number.setLength(number.length() - 1); refreshNumber(); } }
        });
        del.setOnLongClickListener(new View.OnLongClickListener() {
            @Override public boolean onLongClick(View v) { number.setLength(0); refreshNumber(); return true; }
        });
        bottom.addView(del, new LinearLayout.LayoutParams(0, Symbiote.dp(this, 56), 1));
        col.addView(bottom);
        refreshNumber();
        return col;
    }

    private void refreshNumber() {
        if (numberView == null) return;
        numberView.setText(number);
        numberView.setTextSize(number.length() > 13 ? 26 : 36);
        TextView match = (TextView) numberView.getTag();
        String name = number.length() >= 3 && has(Manifest.permission.READ_CONTACTS) ? Calls.name(this, number.toString()) : "";
        match.setText(name);
    }

    // ------------------------------------------------------------------ recents
    private View recents() {
        LinearLayout col = SymbioteViews.column(this);
        col.addView(SymbioteViews.header(this, "Recents", null));
        if (!has(Manifest.permission.READ_CALL_LOG)) return askCard(col, "To show your recent calls, Symbiote Phone needs access to the call log.",
                new String[]{Manifest.permission.READ_CALL_LOG, Manifest.permission.READ_CONTACTS});
        LinearLayout list = SymbioteViews.column(this);
        Cursor c = null;
        try {
            c = getContentResolver().query(CallLog.Calls.CONTENT_URI, new String[]{CallLog.Calls.NUMBER, CallLog.Calls.CACHED_NAME,
                    CallLog.Calls.TYPE, CallLog.Calls.DATE, CallLog.Calls.DURATION}, null, null, CallLog.Calls.DATE + " DESC");
        } catch (Throwable ignored) {}
        int n = 0;
        if (c != null) {
            try {
                while (c.moveToNext() && n < 300) {
                    n++;
                    final String num = c.getString(0) == null ? "" : c.getString(0);
                    String name = c.getString(1);
                    int type = c.getInt(2);
                    long date = c.getLong(3);
                    boolean missed = type == CallLog.Calls.MISSED_TYPE || type == 5 /* rejected */;
                    boolean out = type == CallLog.Calls.OUTGOING_TYPE;
                    int color = missed ? Symbiote.WORK : out ? Symbiote.GOLD : Symbiote.COLONY;
                    String kind = missed ? (type == 5 ? "Declined" : "Missed") : out ? "Outgoing" : "Incoming";
                    LinearLayout row = SymbioteViews.row(this);
                    row.setPadding(Symbiote.dp(this, 20), Symbiote.dp(this, 10), Symbiote.dp(this, 14), Symbiote.dp(this, 10));
                    row.setBackground(Symbiote.press(this, new android.graphics.drawable.ColorDrawable(0), Symbiote.COLONY, 0));
                    View dot = new View(this);
                    dot.setBackground(Symbiote.circle(color, 0, 0));
                    row.addView(dot, SymbioteViews.margins(this, new LinearLayout.LayoutParams(Symbiote.dp(this, 10), Symbiote.dp(this, 10)), 0, 0, 14, 0));
                    LinearLayout mid = SymbioteViews.column(this);
                    String who = name != null && !name.isEmpty() ? name : num.isEmpty() ? "Unknown number" : num;
                    mid.addView(SymbioteViews.text(this, who, 17, missed ? Symbiote.WORK : Symbiote.INK, Symbiote.BODY));
                    TextView sub = SymbioteViews.text(this, kind + ", " + DateUtils.getRelativeTimeSpanString(date, System.currentTimeMillis(),
                            DateUtils.MINUTE_IN_MILLIS), 13, Symbiote.MUTED, Symbiote.BODY);
                    sub.setPadding(0, Symbiote.dp(this, 3), 0, 0);
                    mid.addView(sub);
                    row.addView(mid, new LinearLayout.LayoutParams(0, WRAP, 1));
                    if (!num.isEmpty()) {
                        TextView t = SymbioteViews.chip(this, "Text", false, Symbiote.WORK);
                        t.setMinHeight(Symbiote.dp(this, 48));
                        t.setContentDescription("Text " + who);
                        t.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { text(num); } });
                        row.addView(t);
                        row.setClickable(true);
                        row.setContentDescription("Call " + who);
                        row.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { call(num); } });
                    }
                    list.addView(row, SymbioteViews.lp(MATCH, WRAP));
                }
            } finally { c.close(); }
        }
        if (n == 0) {
            TextView t = SymbioteViews.text(this, "No calls yet.", 16, Symbiote.MUTED, Symbiote.BODY);
            t.setPadding(Symbiote.dp(this, 22), Symbiote.dp(this, 8), 0, 0);
            list.addView(t);
        }
        ScrollView sv = new ScrollView(this);
        sv.addView(list);
        col.addView(sv, new LinearLayout.LayoutParams(MATCH, 0, 1));
        return col;
    }

    private View askCard(LinearLayout col, String why, final String[] perms) {
        LinearLayout c = SymbioteViews.card(this);
        c.addView(SymbioteViews.text(this, why + " It stays on the phone; Symbiote Phone has no internet access.", 15, Symbiote.MUTED, Symbiote.BODY));
        TextView b = SymbioteViews.button(this, "Allow", true, Symbiote.COLONY);
        b.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { if (askedBefore) openAppSettings(); else requestPermissions(perms, 9); }
        });
        c.addView(b, SymbioteViews.margins(this, SymbioteViews.lp(WRAP, WRAP), 0, 12, 0, 0));
        col.addView(c, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 16, 0, 16, 0));
        return col;
    }

    // ------------------------------------------------------------------ contacts
    private View contacts() {
        LinearLayout col = SymbioteViews.column(this);
        col.addView(SymbioteViews.header(this, "Contacts", null));
        if (!has(Manifest.permission.READ_CONTACTS)) return askCard(col, "To call people by name, Symbiote Phone needs access to your contacts.",
                new String[]{Manifest.permission.READ_CONTACTS});
        final EditText search = SymbioteViews.field(this, "Search", contactQuery);
        col.addView(search, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 16, 0, 16, 8));
        final List<String[]> all = new ArrayList<String[]>();
        Cursor c = null;
        try {
            c = getContentResolver().query(ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                    new String[]{ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, ContactsContract.CommonDataKinds.Phone.NUMBER},
                    null, null, ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " COLLATE LOCALIZED ASC");
        } catch (Throwable ignored) {}
        Set<String> seen = new HashSet<String>();
        if (c != null) {
            try {
                while (c.moveToNext()) {
                    String name = c.getString(0) == null ? "" : c.getString(0), num = c.getString(1) == null ? "" : c.getString(1);
                    if (num.isEmpty() || !seen.add(name + "|" + num.replaceAll("[^0-9+]", ""))) continue;
                    all.add(new String[]{name, num});
                }
            } finally { c.close(); }
        }
        final LinearLayout list = SymbioteViews.column(this);
        ScrollView sv = new ScrollView(this);
        sv.addView(list);
        col.addView(sv, new LinearLayout.LayoutParams(MATCH, 0, 1));
        final Runnable fill = new Runnable() {
            @Override public void run() {
                list.removeAllViews();
                String q = contactQuery.trim().toLowerCase(Locale.getDefault()), qd = q.replaceAll("[^0-9]", "");
                int shown = 0;
                for (final String[] p : all) {
                    if (!q.isEmpty() && !p[0].toLowerCase(Locale.getDefault()).contains(q)
                            && !(qd.length() > 1 && p[1].replaceAll("[^0-9]", "").contains(qd))) continue;
                    if (++shown > 800) break;
                    LinearLayout row = SymbioteViews.row(this0());
                    row.setPadding(Symbiote.dp(this0(), 20), Symbiote.dp(this0(), 10), Symbiote.dp(this0(), 14), Symbiote.dp(this0(), 10));
                    row.setBackground(Symbiote.press(this0(), new android.graphics.drawable.ColorDrawable(0), Symbiote.COLONY, 0));
                    LinearLayout mid = SymbioteViews.column(this0());
                    mid.addView(SymbioteViews.text(this0(), p[0].isEmpty() ? p[1] : p[0], 17, Symbiote.INK, Symbiote.BODY));
                    TextView sub = SymbioteViews.text(this0(), p[1], 13, Symbiote.MUTED, Symbiote.BODY);
                    sub.setPadding(0, Symbiote.dp(this0(), 3), 0, 0);
                    mid.addView(sub);
                    row.addView(mid, new LinearLayout.LayoutParams(0, WRAP, 1));
                    String who = p[0].isEmpty() ? p[1] : p[0];
                    TextView t = SymbioteViews.chip(this0(), "Text", false, Symbiote.WORK);
                    t.setMinHeight(Symbiote.dp(this0(), 48));
                    t.setContentDescription("Text " + who);
                    t.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { text(p[1]); } });
                    row.addView(t);
                    row.setClickable(true);
                    row.setContentDescription("Call " + who);
                    row.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { call(p[1]); } });
                    list.addView(row, SymbioteViews.lp(MATCH, WRAP));
                }
                if (shown == 0) {
                    TextView e = SymbioteViews.text(this0(), all.isEmpty() ? "No contacts with phone numbers." : "No one by that name.", 16, Symbiote.MUTED, Symbiote.BODY);
                    e.setPadding(Symbiote.dp(this0(), 22), Symbiote.dp(this0(), 8), 0, 0);
                    list.addView(e);
                }
            }
        };
        search.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b, int x) {}
            @Override public void onTextChanged(CharSequence s, int a, int b, int x) {}
            @Override public void afterTextChanged(Editable e) { contactQuery = e.toString(); fill.run(); }
        });
        fill.run();
        return col;
    }

    private MainActivity this0() { return this; }
}
