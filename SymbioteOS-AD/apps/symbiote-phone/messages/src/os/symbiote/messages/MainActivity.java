/*
 * Symbiote Messages: texts (SMS) in the Symbiote look.
 * Copyright (C) 2026 the SymbioteOS authors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.messages;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.provider.Telephony;
import android.text.Editable;
import android.text.InputType;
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
import java.util.List;
import java.util.TimeZone;
import os.symbiote.base.Compat;
import os.symbiote.base.Icon;
import os.symbiote.base.Symbiote;
import os.symbiote.base.SymbioteViews;

public class MainActivity extends Activity {
    private static final int MATCH = SymbioteViews.MATCH, WRAP = SymbioteViews.WRAP, ASK = 3, ROLE = 4;
    private static final String[] PERMS = {Manifest.permission.READ_SMS, Manifest.permission.SEND_SMS,
            Manifest.permission.RECEIVE_SMS, Manifest.permission.READ_CONTACTS};
    /** Contacts is asked for but optional: without it, numbers show instead of names. */
    private static final String[] NEEDED = {Manifest.permission.READ_SMS, Manifest.permission.SEND_SMS,
            Manifest.permission.RECEIVE_SMS};
    private static volatile MainActivity current;
    private final Handler h = new Handler(Looper.getMainLooper());
    private FrameLayout page;
    private long openThread = -1;
    private String openAddress = "";
    private String draftTo = "", draftBody = "";
    private boolean composing, asked;

    static void refreshOpen() {
        final MainActivity a = current;
        if (a == null) return;
        a.h.post(new Runnable() { @Override public void run() { a.render(); } });
    }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        page = new FrameLayout(this);
        page.setBackgroundColor(Symbiote.VOID);
        setContentView(page);
        // Create the channel while the app is open, so Android 13+ asks about notifications now, not never.
        Compat.channel(this, Sms.CH, "New messages", 4, false);
        if (b != null) {
            openThread = b.getLong("thread", -1);
            openAddress = Sms.nz(b.getString("address"));
            draftTo = Sms.nz(b.getString("draftTo"));
            draftBody = Sms.nz(b.getString("draftBody"));
            composing = b.getBoolean("composing");
            asked = b.getBoolean("asked");
            render();
        } else handle(getIntent());
    }

    @Override protected void onSaveInstanceState(Bundle o) {
        super.onSaveInstanceState(o);
        o.putLong("thread", openThread);
        o.putString("address", openAddress);
        o.putString("draftTo", draftTo);
        o.putString("draftBody", draftBody);
        o.putBoolean("composing", composing);
        o.putBoolean("asked", asked);
    }

    /** Keeps what's typed in a field, so a new text arriving (which redraws the page) doesn't wipe it. */
    private abstract static class Keep implements TextWatcher {
        @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) {}
        @Override public void onTextChanged(CharSequence s, int a, int b, int c) {}
    }

    private void open(long thread, String address) {
        if (thread != openThread) draftBody = "";
        openThread = thread;
        openAddress = Sms.nz(address);
    }

    @Override protected void onNewIntent(Intent in) { super.onNewIntent(in); handle(in); }

    private void handle(Intent in) {
        if (in != null) {
            String act = in.getAction();
            if (in.hasExtra(Sms.EXTRA_THREAD)) {
                open(in.getLongExtra(Sms.EXTRA_THREAD, -1), in.getStringExtra(Sms.EXTRA_ADDRESS));
                composing = false;
            } else if (Intent.ACTION_SENDTO.equals(act) || Intent.ACTION_SEND.equals(act) || Intent.ACTION_VIEW.equals(act)) {
                Uri u = in.getData();
                String to = "";
                if (u != null && u.getSchemeSpecificPart() != null) {
                    to = u.getSchemeSpecificPart();
                    int q = to.indexOf('?');
                    if (q >= 0) to = to.substring(0, q);
                }
                String body = in.getStringExtra("sms_body");
                if (body == null) body = in.getStringExtra(Intent.EXTRA_TEXT);
                draftBody = body == null ? "" : body;
                if (!to.isEmpty() && has(Manifest.permission.READ_SMS)) {
                    openAddress = to;
                    openThread = Sms.threadFor(this, to);
                    composing = false;
                } else { draftTo = to; composing = true; openThread = -1; }
            }
        }
        render();
    }

    @Override protected void onResume() { super.onResume(); current = this; render(); }

    @Override protected void onPause() { super.onPause(); if (current == this) current = null; }

    @Override public void onBackPressed() {
        if (openThread >= 0 || composing) { openThread = -1; composing = false; render(); } else super.onBackPressed();
    }

    private boolean has(String p) { return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }

    private boolean allowed() { for (String p : NEEDED) if (!has(p)) return false; return true; }

    /** True once Android won't show the permission prompt again ("Don't ask again"). */
    private boolean blocked() {
        if (!asked) return false;
        for (String p : NEEDED) if (!has(p) && !shouldShowRequestPermissionRationale(p)) return true;
        return false;
    }

    void render() {
        if (!allowed()) { askPage(); return; }
        if (composing) composePage();
        else if (openThread >= 0) conversation();
        else list();
    }

    // ------------------------------------------------------------------ permissions and default app
    private void askPage() {
        page.removeAllViews();
        LinearLayout c = SymbioteViews.column(this);
        c.setGravity(Gravity.CENTER);
        int p = Symbiote.dp(this, 28);
        c.setPadding(p, p, p, p);
        TextView t = SymbioteViews.text(this, "Symbiote Messages", 30, Symbiote.INK, Symbiote.DISPLAY);
        c.addView(t);
        TextView s = SymbioteViews.text(this, "To read and send your texts, Symbiote Messages needs access to SMS and contacts. "
                + "Texts stay on the phone; the app has no internet access.", 16, Symbiote.MUTED, Symbiote.BODY);
        s.setGravity(Gravity.CENTER);
        s.setPadding(0, Symbiote.dp(this, 14), 0, Symbiote.dp(this, 22));
        c.addView(s);
        final boolean blocked = blocked();
        if (blocked) {
            TextView n = SymbioteViews.text(this, "Android won't ask again. Turn on SMS in the app's Permissions page.",
                    14, Symbiote.GOLD_SOFT, Symbiote.BODY);
            n.setGravity(Gravity.CENTER);
            n.setPadding(0, 0, 0, Symbiote.dp(this, 14));
            c.addView(n);
        }
        TextView b = SymbioteViews.button(this, blocked ? "Open settings" : "Allow", true, Symbiote.WORK);
        b.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                if (!blocked) { requestPermissions(PERMS, ASK); return; }
                try {
                    startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null)));
                } catch (Throwable ignored) {}
            }
        });
        c.addView(b);
        page.addView(c, new FrameLayout.LayoutParams(MATCH, MATCH));
    }

    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] res) { asked = true; render(); }

    private void askDefault() {
        new AlertDialog.Builder(this)
                .setTitle("Make Symbiote Messages your SMS app?")
                .setMessage("Texts will arrive here. Picture and group messages (MMS) can't be opened in this version yet, "
                        + "so keep your current app as default if you get those often. You can switch back in Settings > Default apps.")
                .setNegativeButton("Not now", null)
                .setPositiveButton("Continue", new DialogInterface.OnClickListener() {
                    @Override public void onClick(DialogInterface d, int w) {
                        Intent i = null;
                        if (Build.VERSION.SDK_INT >= 29) {
                            try {
                                Object rm = getSystemService("role");
                                i = (Intent) rm.getClass().getMethod("createRequestRoleIntent", String.class).invoke(rm, "android.app.role.SMS");
                            } catch (Throwable ignored) {}
                        }
                        if (i == null) i = new Intent(Telephony.Sms.Intents.ACTION_CHANGE_DEFAULT)
                                .putExtra(Telephony.Sms.Intents.EXTRA_PACKAGE_NAME, getPackageName());
                        try { startActivityForResult(i, ROLE); } catch (Throwable t) {
                            Toast.makeText(MainActivity.this, "Choose it in Settings > Apps > Default apps > SMS app", Toast.LENGTH_LONG).show();
                        }
                    }
                }).show();
    }

    @Override protected void onActivityResult(int req, int res, Intent data) { super.onActivityResult(req, res, data); render(); }

    // ------------------------------------------------------------------ list
    private void list() {
        page.removeAllViews();
        LinearLayout col = SymbioteViews.column(this);
        LinearLayout head = SymbioteViews.row(this);
        head.addView(SymbioteViews.header(this, "Messages", null), new LinearLayout.LayoutParams(0, WRAP, 1));
        TextView neu = SymbioteViews.chip(this, "+ New", false, Symbiote.WORK);
        neu.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { composing = true; draftTo = ""; draftBody = ""; render(); }
        });
        head.addView(neu, SymbioteViews.margins(this, SymbioteViews.lp(WRAP, WRAP), 0, 0, 16, 0));
        col.addView(head);
        if (!Sms.isDefault(this)) {
            LinearLayout c = SymbioteViews.card(this);
            c.setBackground(Symbiote.round(this, Symbiote.GOLD_BLACK, 20, Symbiote.GOLD));
            c.addView(SymbioteViews.text(this, "Symbiote Messages can read and send texts now. Your old app is still the default, "
                    + "so new texts arrive there first.", 14, Symbiote.GOLD_SOFT, Symbiote.BODY));
            TextView b = SymbioteViews.chip(this, "Make it my SMS app", false, Symbiote.GOLD);
            b.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { askDefault(); } });
            c.addView(b, SymbioteViews.margins(this, SymbioteViews.lp(WRAP, WRAP), 0, 10, 0, 0));
            col.addView(c, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 16, 0, 16, 8));
        }
        LinearLayout list = SymbioteViews.column(this);
        List<Sms.Thread> threads = Sms.threads(this);
        if (threads.isEmpty()) {
            TextView t = SymbioteViews.text(this, "No texts yet. Tap + New to start one.", 16, Symbiote.MUTED, Symbiote.BODY);
            t.setPadding(Symbiote.dp(this, 22), Symbiote.dp(this, 12), 0, 0);
            list.addView(t);
        }
        for (final Sms.Thread t : threads) {
            LinearLayout row = SymbioteViews.row(this);
            row.setPadding(Symbiote.dp(this, 18), Symbiote.dp(this, 12), Symbiote.dp(this, 18), Symbiote.dp(this, 12));
            row.setBackground(Symbiote.press(this, new android.graphics.drawable.ColorDrawable(0), Symbiote.WORK, 0));
            View dot = new View(this);
            dot.setBackground(Symbiote.circle(t.unread ? Symbiote.WORK : 0, 0, 0));
            row.addView(dot, SymbioteViews.margins(this, new LinearLayout.LayoutParams(Symbiote.dp(this, 9), Symbiote.dp(this, 9)), 0, 0, 12, 0));
            LinearLayout mid = SymbioteViews.column(this);
            final String who = Sms.who(this, t.address);
            final CharSequence when = DateUtils.getRelativeTimeSpanString(t.date, System.currentTimeMillis(),
                    DateUtils.MINUTE_IN_MILLIS, DateUtils.FORMAT_ABBREV_RELATIVE);
            TextView n = SymbioteViews.text(this, who, 17, Symbiote.INK, t.unread ? Symbiote.BODY_BOLD : Symbiote.BODY);
            n.setSingleLine(true);
            mid.addView(n);
            TextView s = SymbioteViews.text(this, t.snippet, 14, t.unread ? Symbiote.INK : Symbiote.MUTED, Symbiote.BODY);
            s.setSingleLine(true);
            s.setEllipsize(android.text.TextUtils.TruncateAt.END);
            s.setPadding(0, Symbiote.dp(this, 3), 0, 0);
            mid.addView(s);
            row.addView(mid, new LinearLayout.LayoutParams(0, WRAP, 1));
            TextView d = SymbioteViews.text(this, when, 12, Symbiote.MUTED, Symbiote.BODY);
            d.setPadding(Symbiote.dp(this, 10), 0, 0, 0);
            row.addView(d);
            row.setClickable(true);
            row.setContentDescription("Conversation with " + who + (t.unread ? ", unread" : "") + ". " + t.snippet + ". " + when);
            row.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) { open(t.id, t.address); render(); }
            });
            list.addView(row, SymbioteViews.lp(MATCH, WRAP));
        }
        ScrollView sv = new ScrollView(this);
        sv.addView(list);
        col.addView(sv, new LinearLayout.LayoutParams(MATCH, 0, 1));
        page.addView(col, new FrameLayout.LayoutParams(MATCH, MATCH));
    }

    // ------------------------------------------------------------------ conversation
    private void conversation() {
        page.removeAllViews();
        Sms.markRead(this, openThread);
        LinearLayout col = SymbioteViews.column(this);
        LinearLayout top = SymbioteViews.row(this);
        top.setPadding(Symbiote.dp(this, 10), Symbiote.dp(this, 10), Symbiote.dp(this, 16), Symbiote.dp(this, 8));
        top.setBackgroundColor(Symbiote.SURFACE);
        FrameLayout back = new FrameLayout(this);
        back.setContentDescription("Back");
        back.setClickable(true);
        back.setBackground(Symbiote.press(this, Symbiote.circle(Symbiote.RAISED, 0, 0), Symbiote.WORK, 999));
        back.addView(new Icon(this, Icon.CLOSE, Symbiote.MUTED), new FrameLayout.LayoutParams(Symbiote.dp(this, 22), Symbiote.dp(this, 22), Gravity.CENTER));
        back.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { onBackPressed(); } });
        top.addView(back, new LinearLayout.LayoutParams(Symbiote.dp(this, 44), Symbiote.dp(this, 44)));
        LinearLayout who = SymbioteViews.column(this);
        who.setPadding(Symbiote.dp(this, 12), 0, 0, 0);
        String name = Sms.name(this, openAddress);
        final String them = name.isEmpty() ? Sms.who(this, openAddress) : name;
        who.addView(SymbioteViews.text(this, them, 19, Symbiote.INK, Symbiote.HEAD));
        if (!name.isEmpty()) who.addView(SymbioteViews.text(this, openAddress, 13, Symbiote.MUTED, Symbiote.BODY));
        top.addView(who, new LinearLayout.LayoutParams(0, WRAP, 1));
        TextView call = SymbioteViews.chip(this, "Call", false, Symbiote.COLONY);
        call.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                try { startActivity(new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(openAddress)))); } catch (Throwable ignored) {}
            }
        });
        top.addView(call);
        col.addView(top);

        final ScrollView sv = new ScrollView(this);
        LinearLayout msgs = SymbioteViews.column(this);
        msgs.setPadding(Symbiote.dp(this, 12), Symbiote.dp(this, 12), Symbiote.dp(this, 12), Symbiote.dp(this, 12));
        long lastDay = -1;
        for (Sms.Msg m : Sms.messages(this, openThread)) {
            long day = (m.date + TimeZone.getDefault().getOffset(m.date)) / 86_400_000L; // local days, not UTC
            if (day != lastDay) {
                TextView d = SymbioteViews.text(this, DateUtils.formatDateTime(this, m.date, DateUtils.FORMAT_SHOW_DATE | DateUtils.FORMAT_SHOW_WEEKDAY
                        | DateUtils.FORMAT_ABBREV_ALL), 12, Symbiote.MUTED, Symbiote.BODY_BOLD);
                d.setGravity(Gravity.CENTER);
                d.setPadding(0, Symbiote.dp(this, 10), 0, Symbiote.dp(this, 6));
                msgs.addView(d, SymbioteViews.lp(MATCH, WRAP));
                lastDay = day;
            }
            TextView bubble = SymbioteViews.text(this, m.body, 16, m.mine ? Symbiote.VOID : Symbiote.INK, Symbiote.BODY);
            bubble.setTextIsSelectable(true);
            bubble.setPadding(Symbiote.dp(this, 14), Symbiote.dp(this, 10), Symbiote.dp(this, 14), Symbiote.dp(this, 10));
            bubble.setBackground(Symbiote.round(this, m.failed ? Symbiote.GOLD : m.mine ? Symbiote.WORK : Symbiote.RAISED, 18, 0));
            bubble.setMaxWidth((int) (getResources().getDisplayMetrics().widthPixels * 0.78f));
            LinearLayout.LayoutParams lp = SymbioteViews.margins(this, SymbioteViews.lp(WRAP, WRAP), 0, 3, 0, 0);
            lp.gravity = m.mine ? Gravity.END : Gravity.START;
            msgs.addView(bubble, lp);
            String meta = android.text.format.DateFormat.getTimeFormat(this).format(new java.util.Date(m.date))
                    + (m.failed ? ", not sent" : m.pending ? ", sending" : "");
            TextView t = SymbioteViews.text(this, meta, 11, m.failed ? Symbiote.GOLD : Symbiote.FAINT, Symbiote.BODY);
            LinearLayout.LayoutParams tp = SymbioteViews.margins(this, SymbioteViews.lp(WRAP, WRAP), 6, 2, 6, 4);
            tp.gravity = m.mine ? Gravity.END : Gravity.START;
            msgs.addView(t, tp);
            bubble.setContentDescription((m.mine ? "You" : them) + ": " + m.body + ". " + meta);
            t.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        }
        sv.addView(msgs);
        col.addView(sv, new LinearLayout.LayoutParams(MATCH, 0, 1));
        sv.post(new Runnable() { @Override public void run() { sv.fullScroll(View.FOCUS_DOWN); } });
        col.addView(composer(openAddress));
        page.addView(col, new FrameLayout.LayoutParams(MATCH, MATCH));
    }

    private View composer(final String to) {
        LinearLayout bar = SymbioteViews.row(this);
        bar.setBackgroundColor(Symbiote.SURFACE);
        bar.setPadding(Symbiote.dp(this, 10), Symbiote.dp(this, 8), Symbiote.dp(this, 10), Symbiote.dp(this, 10));
        final EditText box = SymbioteViews.field(this, "Text message", draftBody);
        box.setSingleLine(false);
        box.setMaxLines(5);
        box.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        box.setSelection(box.getText().length());
        box.addTextChangedListener(new Keep() { @Override public void afterTextChanged(Editable e) { draftBody = e.toString(); } });
        bar.addView(box, new LinearLayout.LayoutParams(0, WRAP, 1));
        TextView send = SymbioteViews.button(this, "Send", true, Symbiote.WORK);
        send.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                String body = box.getText().toString().trim();
                String dest = to == null ? "" : to.trim();
                if (body.isEmpty() || dest.isEmpty()) return;
                try {
                    Sms.send(MainActivity.this, dest, body, Sms.subFor(MainActivity.this, openThread));
                    box.setText("");
                    draftBody = "";
                    h.postDelayed(new Runnable() { @Override public void run() { render(); } }, 400);
                } catch (Throwable t) {
                    Toast.makeText(MainActivity.this, "Couldn't send. Check that the phone has signal and a SIM.", Toast.LENGTH_LONG).show();
                }
            }
        });
        bar.addView(send, SymbioteViews.margins(this, SymbioteViews.lp(WRAP, WRAP), 8, 0, 0, 0));
        return bar;
    }

    // ------------------------------------------------------------------ new message
    private void composePage() {
        page.removeAllViews();
        LinearLayout col = SymbioteViews.column(this);
        col.addView(SymbioteViews.header(this, "New message", null));
        final EditText to = SymbioteViews.field(this, "To: phone number", draftTo);
        to.setInputType(InputType.TYPE_CLASS_PHONE);
        to.addTextChangedListener(new Keep() { @Override public void afterTextChanged(Editable e) { draftTo = e.toString(); } });
        col.addView(to, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 16, 0, 16, 8));
        col.addView(new View(this), new LinearLayout.LayoutParams(1, 0, 1));
        final EditText box = SymbioteViews.field(this, "Text message", draftBody);
        box.setSingleLine(false);
        box.setMaxLines(6);
        box.addTextChangedListener(new Keep() { @Override public void afterTextChanged(Editable e) { draftBody = e.toString(); } });
        col.addView(box, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 16, 0, 16, 8));
        LinearLayout btns = SymbioteViews.row(this);
        btns.setPadding(Symbiote.dp(this, 16), 0, Symbiote.dp(this, 16), Symbiote.dp(this, 16));
        TextView cancel = SymbioteViews.button(this, "Cancel", false, Symbiote.WORK);
        cancel.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { composing = false; render(); } });
        TextView send = SymbioteViews.button(this, "Send", true, Symbiote.WORK);
        send.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                String dest = to.getText().toString().trim(), body = box.getText().toString().trim();
                if (dest.isEmpty() || body.isEmpty()) { Toast.makeText(MainActivity.this, "Add a number and a message", Toast.LENGTH_SHORT).show(); return; }
                try {
                    Sms.send(MainActivity.this, dest, body);
                    composing = false;
                    draftBody = "";
                    draftTo = "";
                    openAddress = dest;
                    openThread = Sms.threadFor(MainActivity.this, dest);
                    h.postDelayed(new Runnable() { @Override public void run() { render(); } }, 400);
                } catch (Throwable t) {
                    Toast.makeText(MainActivity.this, "Couldn't send. Check that the phone has signal and a SIM.", Toast.LENGTH_LONG).show();
                }
            }
        });
        btns.addView(new View(this), new LinearLayout.LayoutParams(0, 1, 1));
        btns.addView(cancel);
        btns.addView(send, SymbioteViews.margins(this, SymbioteViews.lp(WRAP, WRAP), 8, 0, 0, 0));
        col.addView(btns);
        page.addView(col, new FrameLayout.LayoutParams(MATCH, MATCH));
    }
}
