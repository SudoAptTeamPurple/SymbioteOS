/*
 * Symbiote Contacts: the people on your phone, in the Symbiote look.
 * Copyright (C) 2026 the SymbioteOS authors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.contacts;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ContentUris;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.provider.ContactsContract;
import android.provider.Settings;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import os.symbiote.base.Icon;
import os.symbiote.base.Symbiote;
import os.symbiote.base.SymbioteViews;
import os.symbiote.base.SymbioteViews.Sheet;

public class MainActivity extends Activity {
    private static final int MATCH = SymbioteViews.MATCH, WRAP = SymbioteViews.WRAP, ASK = 1;
    private static final int[] BADGE = {Symbiote.COLONY, Symbiote.WORK, Symbiote.GOLD};
    private FrameLayout page;
    private long showing = -1; // contact on screen, or -1 for the list
    private String query = "";
    private Intent pending;
    private boolean external; // opened by another app for one person: back and close return to that app

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        page = new FrameLayout(this);
        page.setBackgroundColor(Symbiote.VOID);
        setContentView(page);
        if (b != null) {
            // recreated (for example after a font or language change): don't act on the starting intent twice
            showing = b.getLong("showing", -1);
            query = b.getString("query", "");
            external = b.getBoolean("external");
        } else {
            pending = getIntent();
        }
        start();
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putLong("showing", showing);
        out.putString("query", query);
        out.putBoolean("external", external);
    }

    @Override protected void onNewIntent(Intent in) {
        super.onNewIntent(in);
        pending = in;
        start();
    }

    private boolean allowed() {
        return checkSelfPermission(Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED
                && checkSelfPermission(Manifest.permission.WRITE_CONTACTS) == PackageManager.PERMISSION_GRANTED;
    }

    private void start() {
        if (!allowed()) { askPage(); return; }
        Intent in = pending;
        pending = null;
        String act = in == null ? null : in.getAction();
        if (Intent.ACTION_INSERT.equals(act) || Intent.ACTION_INSERT_OR_EDIT.equals(act)) {
            external = true;
            listPage();
            People.Detail d = new People.Detail();
            d.ownName.value = nzExtra(in, ContactsContract.Intents.Insert.NAME);
            d.org.value = nzExtra(in, ContactsContract.Intents.Insert.COMPANY);
            d.note.value = nzExtra(in, ContactsContract.Intents.Insert.NOTES);
            String ph = nzExtra(in, ContactsContract.Intents.Insert.PHONE);
            if (!ph.isEmpty()) d.phones.add(new People.Val(ph, phoneType(in, ContactsContract.Intents.Insert.PHONE_TYPE)));
            String ph2 = nzExtra(in, ContactsContract.Intents.Insert.SECONDARY_PHONE);
            if (!ph2.isEmpty()) d.phones.add(new People.Val(ph2, phoneType(in, ContactsContract.Intents.Insert.SECONDARY_PHONE_TYPE)));
            String em = nzExtra(in, ContactsContract.Intents.Insert.EMAIL);
            if (!em.isEmpty()) d.emails.add(new People.Val(em, "Other"));
            edit(d, true);
            return;
        }
        if ((Intent.ACTION_VIEW.equals(act) || Intent.ACTION_EDIT.equals(act)) && in.getData() != null) {
            long id = People.idFromUri(this, in.getData());
            if (id >= 0 && People.load(this, id) != null) {
                external = true;
                detailPage(id);
                if (Intent.ACTION_EDIT.equals(act)) { People.Detail d = People.load(this, id); if (d != null) edit(d, true); }
                return;
            }
            Toast.makeText(this, "That contact isn't on this phone any more", Toast.LENGTH_SHORT).show();
        }
        if (showing >= 0) detailPage(showing); else listPage();
    }

    /** Text another app put in its "add to contacts" request; a bad or styled extra must not crash the app. */
    private static String nzExtra(Intent in, String key) {
        try {
            CharSequence s = in.getCharSequenceExtra(key);
            return s == null ? "" : s.toString().trim();
        } catch (Throwable t) { return ""; }
    }

    private static String phoneType(Intent in, String key) {
        try {
            Object t = in.getExtras() == null ? null : in.getExtras().get(key);
            int type = t instanceof Integer ? (Integer) t : t instanceof String ? People.typeFor((String) t) : -1;
            if (type == ContactsContract.CommonDataKinds.Phone.TYPE_WORK) return "Work";
            if (type == ContactsContract.CommonDataKinds.Phone.TYPE_HOME) return "Home";
        } catch (Throwable ignored) {}
        return "Mobile";
    }

    @Override protected void onResume() {
        super.onResume();
        if (!allowed()) return;
        if (pending != null) start(); // for example back from Settings after allowing contacts
        else if (showing >= 0) detailPage(showing);
        else listPage();
    }

    @Override public void onBackPressed() {
        if (showing >= 0 && !external) { showing = -1; listPage(); } else super.onBackPressed();
    }

    private void closeDetail() {
        if (external) { finish(); return; }
        showing = -1;
        listPage();
    }

    // ------------------------------------------------------------------ permission
    private void askPage() {
        page.removeAllViews();
        LinearLayout c = SymbioteViews.column(this);
        c.setGravity(Gravity.CENTER);
        int p = Symbiote.dp(this, 28);
        c.setPadding(p, p, p, p);
        TextView t = SymbioteViews.text(this, "Symbiote Contacts", 30, Symbiote.INK, Symbiote.DISPLAY);
        t.setGravity(Gravity.CENTER);
        c.addView(t);
        TextView s = SymbioteViews.text(this, "To show and edit the people on your phone, Symbiote Contacts needs access to your contacts. "
                + "They stay on the phone; the app has no internet access.", 16, Symbiote.MUTED, Symbiote.BODY);
        s.setGravity(Gravity.CENTER);
        s.setPadding(0, Symbiote.dp(this, 14), 0, Symbiote.dp(this, 22));
        c.addView(s);
        TextView b = SymbioteViews.button(this, "Allow contacts", true, Symbiote.COLONY);
        b.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                requestPermissions(new String[]{Manifest.permission.READ_CONTACTS, Manifest.permission.WRITE_CONTACTS}, ASK);
            }
        });
        c.addView(b);
        page.addView(c, new FrameLayout.LayoutParams(MATCH, MATCH));
    }

    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        if (code != ASK) return;
        if (allowed()) { start(); return; }
        boolean never = !shouldShowRequestPermissionRationale(Manifest.permission.READ_CONTACTS);
        if (never) {
            Toast.makeText(this, "Allow Contacts for Symbiote Contacts in the app's settings", Toast.LENGTH_LONG).show();
            startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
        }
    }

    // ------------------------------------------------------------------ list
    private void listPage() {
        showing = -1;
        page.removeAllViews();
        LinearLayout col = SymbioteViews.column(this);
        LinearLayout head = SymbioteViews.row(this);
        head.addView(SymbioteViews.header(this, "Contacts", null), new LinearLayout.LayoutParams(0, WRAP, 1));
        View add = round(Icon.PLUS, Symbiote.COLONY, "New contact", new View.OnClickListener() {
            @Override public void onClick(View v) { edit(new People.Detail(), false); }
        });
        head.addView(add, SymbioteViews.margins(this, new LinearLayout.LayoutParams(Symbiote.dp(this, 48), Symbiote.dp(this, 48)), 0, 0, 16, 0));
        col.addView(head);
        final EditText search = SymbioteViews.field(this, "Search names", query);
        col.addView(search, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 16, 0, 16, 8));
        final ScrollView sv = new ScrollView(this);
        final LinearLayout list = SymbioteViews.column(this);
        sv.addView(list);
        col.addView(sv, new LinearLayout.LayoutParams(MATCH, 0, 1));
        final List<People.Row> all = People.list(this);
        fill(list, all);
        search.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) {}
            @Override public void onTextChanged(CharSequence s, int a, int b, int c) {}
            @Override public void afterTextChanged(Editable e) { query = e.toString(); fill(list, all); }
        });
        page.addView(col, new FrameLayout.LayoutParams(MATCH, MATCH));
    }

    private void fill(LinearLayout list, List<People.Row> all) {
        list.removeAllViews();
        String q = query.trim().toLowerCase(Locale.getDefault());
        List<People.Row> rows = new ArrayList<People.Row>();
        for (People.Row r : all) if (q.isEmpty() || r.name.toLowerCase(Locale.getDefault()).contains(q)) rows.add(r);
        if (all.isEmpty()) {
            TextView t = SymbioteViews.text(this, "No contacts yet. Tap + to add someone.", 16, Symbiote.MUTED, Symbiote.BODY);
            t.setPadding(Symbiote.dp(this, 22), Symbiote.dp(this, 20), Symbiote.dp(this, 22), 0);
            list.addView(t);
            return;
        }
        if (q.isEmpty()) {
            boolean any = false;
            for (People.Row r : rows) if (r.starred) {
                if (!any) { list.addView(label("Favorites", Symbiote.GOLD)); any = true; }
                list.addView(rowView(r));
            }
        }
        String last = null;
        int shown = 0;
        for (People.Row r : rows) {
            String l = People.letter(r.name);
            if (!l.equals(last)) { list.addView(label(l, Symbiote.COLONY)); last = l; }
            list.addView(rowView(r));
            if (++shown >= 1500) break; // keeps a huge address book quick; search finds the rest
        }
        if (rows.isEmpty()) {
            TextView t = SymbioteViews.text(this, "No one by that name.", 16, Symbiote.MUTED, Symbiote.BODY);
            t.setPadding(Symbiote.dp(this, 22), Symbiote.dp(this, 20), Symbiote.dp(this, 22), 0);
            list.addView(t);
        }
        list.addView(SymbioteViews.space(this, 24));
    }

    private TextView label(String s, int color) {
        TextView t = SymbioteViews.text(this, s, 13, color, Symbiote.BODY_BOLD);
        t.setLetterSpacing(0.1f);
        t.setPadding(Symbiote.dp(this, 22), Symbiote.dp(this, 16), Symbiote.dp(this, 22), Symbiote.dp(this, 6));
        return t;
    }

    private View badge(String name, int sizeDp) {
        int color = BADGE[(name.hashCode() & 0x7fffffff) % BADGE.length]; // Math.abs can stay negative
        TextView b = SymbioteViews.text(this, People.initials(name), sizeDp * 0.36f, color, Symbiote.BODY_BOLD);
        b.setGravity(Gravity.CENTER);
        int black = color == Symbiote.WORK ? Symbiote.WORK_BLACK : color == Symbiote.GOLD ? Symbiote.GOLD_BLACK : Symbiote.COLONY_BLACK;
        b.setBackground(Symbiote.circle(black, Symbiote.dp(this, 1.5f), Symbiote.alpha(color, 0.6f)));
        b.setLayoutParams(new LinearLayout.LayoutParams(Symbiote.dp(this, sizeDp), Symbiote.dp(this, sizeDp)));
        b.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        return b;
    }

    private View rowView(final People.Row r) {
        LinearLayout row = SymbioteViews.row(this);
        row.setPadding(Symbiote.dp(this, 18), Symbiote.dp(this, 8), Symbiote.dp(this, 18), Symbiote.dp(this, 8));
        row.setMinimumHeight(Symbiote.dp(this, 60));
        row.setBackground(Symbiote.press(this, new android.graphics.drawable.ColorDrawable(0), Symbiote.COLONY, 0));
        row.addView(badge(r.name, 42));
        TextView n = SymbioteViews.text(this, r.name, 17, Symbiote.INK, Symbiote.BODY);
        n.setPadding(Symbiote.dp(this, 14), 0, 0, 0);
        n.setSingleLine(true);
        row.addView(n, new LinearLayout.LayoutParams(0, WRAP, 1));
        row.setClickable(true);
        row.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { detailPage(r.id); } });
        return row;
    }

    private View round(int icon, int color, String desc, View.OnClickListener l) {
        FrameLayout f = new FrameLayout(this);
        f.setBackground(Symbiote.press(this, Symbiote.circle(Symbiote.RAISED, Symbiote.dp(this, 1), Symbiote.LINE), color, 999));
        f.setContentDescription(desc);
        f.setClickable(true);
        f.setFocusable(true);
        f.setOnClickListener(l);
        int s = Symbiote.dp(this, 22);
        f.addView(new Icon(this, icon, color), new FrameLayout.LayoutParams(s, s, Gravity.CENTER));
        return f;
    }

    // ------------------------------------------------------------------ detail
    private void detailPage(final long id) {
        final People.Detail d = People.load(this, id);
        if (d == null) { showing = -1; listPage(); return; }
        showing = id;
        page.removeAllViews();
        LinearLayout col = SymbioteViews.column(this);
        col.setPadding(0, 0, 0, Symbiote.dp(this, 24));
        LinearLayout top = SymbioteViews.row(this);
        top.setPadding(Symbiote.dp(this, 12), Symbiote.dp(this, 12), Symbiote.dp(this, 12), 0);
        top.addView(round(Icon.CLOSE, Symbiote.MUTED, "Back", new View.OnClickListener() {
            @Override public void onClick(View v) { closeDetail(); }
        }), new LinearLayout.LayoutParams(Symbiote.dp(this, 48), Symbiote.dp(this, 48)));
        top.addView(new View(this), new LinearLayout.LayoutParams(0, 1, 1));
        final TextView star = tall(SymbioteViews.chip(this, d.starred ? "★ Favorite" : "☆ Favorite", d.starred, Symbiote.GOLD));
        star.setContentDescription(d.starred ? "Favorite. Tap to remove from favorites" : "Not a favorite. Tap to add to favorites");
        star.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                try { People.star(MainActivity.this, id, !d.starred); } catch (Throwable t) { failed("Couldn't change favorites"); }
                detailPage(id);
            }
        });
        top.addView(star);
        TextView edit = tall(SymbioteViews.chip(this, "Edit", false, Symbiote.COLONY));
        edit.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { edit(d, false); } });
        top.addView(edit, SymbioteViews.margins(this, SymbioteViews.lp(WRAP, WRAP), 8, 0, 0, 0));
        col.addView(top);

        LinearLayout who = SymbioteViews.column(this);
        who.setGravity(Gravity.CENTER_HORIZONTAL);
        who.setPadding(Symbiote.dp(this, 20), Symbiote.dp(this, 10), Symbiote.dp(this, 20), Symbiote.dp(this, 18));
        who.addView(badge(d.name.isEmpty() ? "#" : d.name, 96));
        TextView name = SymbioteViews.text(this, d.name.isEmpty() ? "No name" : d.name, 28, Symbiote.INK, Symbiote.DISPLAY);
        name.setGravity(Gravity.CENTER);
        name.setPadding(0, Symbiote.dp(this, 14), 0, 0);
        who.addView(name);
        if (!d.org.value.isEmpty()) {
            TextView o = SymbioteViews.text(this, d.org.value, 15, Symbiote.MUTED, Symbiote.BODY);
            o.setPadding(0, Symbiote.dp(this, 6), 0, 0);
            who.addView(o);
        }
        col.addView(who, SymbioteViews.lp(MATCH, WRAP));

        // quick actions for the first number
        if (!d.phones.isEmpty()) {
            final String first = d.phones.get(0).value;
            LinearLayout acts = SymbioteViews.row(this);
            acts.setPadding(Symbiote.dp(this, 16), 0, Symbiote.dp(this, 16), Symbiote.dp(this, 14));
            TextView call = SymbioteViews.button(this, "Call", true, Symbiote.COLONY);
            call.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { dial(first); } });
            TextView msg = SymbioteViews.button(this, "Message", false, Symbiote.WORK);
            msg.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { text(first); } });
            acts.addView(call, new LinearLayout.LayoutParams(0, WRAP, 1));
            acts.addView(msg, SymbioteViews.margins(this, new LinearLayout.LayoutParams(0, WRAP, 1), 10, 0, 0, 0));
            col.addView(acts);
        }

        for (final People.Val p : d.phones) {
            col.addView(fieldCard(p.value, p.label, new View.OnClickListener() { @Override public void onClick(View v) { dial(p.value); } },
                    Icon.PLUS, "Message " + p.value, new View.OnClickListener() { @Override public void onClick(View v) { text(p.value); } }));
        }
        for (final People.Val e : d.emails) {
            col.addView(fieldCard(e.value, e.label + " email", new View.OnClickListener() {
                @Override public void onClick(View v) { open(new Intent(Intent.ACTION_SENDTO, Uri.fromParts("mailto", e.value, null))); }
            }, -1, null, null));
        }
        if (!d.note.value.isEmpty()) col.addView(fieldCard(d.note.value, "Note", null, -1, null, null));

        LinearLayout more = SymbioteViews.row(this);
        more.setPadding(Symbiote.dp(this, 16), Symbiote.dp(this, 16), Symbiote.dp(this, 16), 0);
        TextView share = SymbioteViews.button(this, "Share", false, Symbiote.COLONY);
        share.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                if (d.lookup.isEmpty()) { failed("Couldn't share this contact"); return; }
                Intent s = new Intent(Intent.ACTION_SEND).setType(ContactsContract.Contacts.CONTENT_VCARD_TYPE)
                        .putExtra(Intent.EXTRA_STREAM, People.vcardUri(d.lookup)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                open(Intent.createChooser(s, "Share " + d.name));
            }
        });
        TextView del = SymbioteViews.button(this, "Delete", false, Symbiote.GOLD);
        del.setTextColor(Symbiote.GOLD);
        del.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("Delete " + (d.name.isEmpty() ? "this contact" : d.name) + "?")
                        .setMessage("This removes them from your phone and from any account that syncs this contact.")
                        .setNegativeButton("Cancel", null)
                        .setPositiveButton("Delete", new DialogInterface.OnClickListener() {
                            @Override public void onClick(DialogInterface di, int w) {
                                try { People.delete(MainActivity.this, d.lookup, d.id); }
                                catch (Throwable t) { failed("Couldn't delete the contact"); detailPage(id); return; }
                                closeDetail();
                            }
                        }).show();
            }
        });
        more.addView(share, new LinearLayout.LayoutParams(0, WRAP, 1));
        more.addView(del, SymbioteViews.margins(this, new LinearLayout.LayoutParams(0, WRAP, 1), 10, 0, 0, 0));
        col.addView(more);

        ScrollView sv = new ScrollView(this);
        sv.addView(col);
        page.addView(sv, new FrameLayout.LayoutParams(MATCH, MATCH));
    }

    private View fieldCard(String value, String label, View.OnClickListener tap, int icon, String iconDesc, View.OnClickListener iconTap) {
        LinearLayout card = SymbioteViews.card(this);
        card.setOrientation(LinearLayout.HORIZONTAL);
        card.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout left = SymbioteViews.column(this);
        TextView v = SymbioteViews.text(this, value, 17, Symbiote.INK, Symbiote.BODY);
        TextView l = SymbioteViews.text(this, label, 13, Symbiote.MUTED, Symbiote.BODY);
        l.setPadding(0, Symbiote.dp(this, 4), 0, 0);
        left.addView(v);
        left.addView(l);
        card.addView(left, new LinearLayout.LayoutParams(0, WRAP, 1));
        if (tap != null) {
            card.setBackground(Symbiote.press(this, Symbiote.round(this, Symbiote.SURFACE, 20, Symbiote.LINE), Symbiote.COLONY, 20));
            card.setClickable(true);
            card.setOnClickListener(tap);
        }
        if (iconTap != null) {
            TextView m = tall(SymbioteViews.chip(this, "Text", false, Symbiote.WORK));
            m.setContentDescription(iconDesc);
            m.setOnClickListener(iconTap);
            card.addView(m);
        }
        return wrap(card);
    }

    /** Chips that act as buttons get the full 48dp touch height. */
    private TextView tall(TextView chip) {
        chip.setMinHeight(Symbiote.dp(this, 48));
        chip.setMinimumHeight(Symbiote.dp(this, 48));
        return chip;
    }

    private void failed(String what) { Toast.makeText(this, what, Toast.LENGTH_LONG).show(); }

    private View wrap(View v) {
        v.setLayoutParams(SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 16, 0, 16, 8));
        return v;
    }

    /** Opens the phone app with the number filled in; Symbiote Contacts can't place calls itself. */
    private void dial(String number) { open(new Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", number, null))); }

    private void text(String number) { open(new Intent(Intent.ACTION_SENDTO, Uri.fromParts("smsto", number, null))); }

    private void open(Intent i) {
        try { startActivity(i); } catch (Throwable t) { Toast.makeText(this, "No app on this phone can do that", Toast.LENGTH_SHORT).show(); }
    }

    // ------------------------------------------------------------------ edit
    /** finishAfter: another app asked to add or edit this person, so saving or closing the sheet goes back to it. */
    private void edit(final People.Detail d, final boolean finishAfter) {
        final Sheet sh = new Sheet(this);
        sh.body.addView(SymbioteViews.text(this, d.id >= 0 ? "Edit contact" : "New contact", 22, Symbiote.INK, Symbiote.HEAD));
        final EditText name = SymbioteViews.field(this, "Name", d.ownName.value);
        name.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PERSON_NAME | InputType.TYPE_TEXT_FLAG_CAP_WORDS);
        sh.body.addView(name, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 0, 14, 0, 0));
        final EditText org = SymbioteViews.field(this, "Company (optional)", d.org.value);
        sh.body.addView(org, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 0, 8, 0, 0));

        final List<EditText> phones = new ArrayList<EditText>();
        final List<String> phoneTypes = new ArrayList<String>();
        final LinearLayout phoneBox = SymbioteViews.column(this);
        sh.body.addView(phoneBox);
        final Runnable[] addPhone = new Runnable[1];
        addPhone[0] = new Runnable() {
            @Override public void run() { addPhoneRow(phoneBox, phones, phoneTypes, "", "Mobile"); }
        };
        // Rows keep the order of d.phones, so People.save can tell an edited number from a new one.
        for (People.Val p : d.phones) addPhoneRow(phoneBox, phones, phoneTypes, p.value, p.label);
        if (d.phones.isEmpty()) addPhone[0].run();
        TextView more = tall(SymbioteViews.chip(this, "+ Another number", false, Symbiote.COLONY));
        more.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { addPhone[0].run(); } });
        sh.body.addView(more, SymbioteViews.margins(this, SymbioteViews.lp(WRAP, WRAP), 0, 8, 0, 0));

        final EditText email = SymbioteViews.field(this, "Email (optional)", d.emails.isEmpty() ? "" : d.emails.get(0).value);
        email.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
        sh.body.addView(email, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 0, 14, 0, 0));
        final EditText note = SymbioteViews.field(this, "Note (optional)", d.note.value);
        note.setSingleLine(false);
        note.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        sh.body.addView(note, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 0, 8, 0, 0));

        LinearLayout btns = SymbioteViews.row(this);
        btns.addView(new View(this), new LinearLayout.LayoutParams(0, 1, 1));
        TextView cancel = SymbioteViews.button(this, "Cancel", false, Symbiote.COLONY);
        cancel.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { sh.dismiss(); } });
        final TextView save = SymbioteViews.button(this, "Save", true, Symbiote.COLONY);
        save.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                String nm = name.getText().toString().trim(), em = email.getText().toString().trim();
                List<String[]> nums = new ArrayList<String[]>();
                boolean anyNumber = false;
                for (int i = 0; i < phones.size(); i++) {
                    String n = phones.get(i).getText().toString().trim();
                    nums.add(new String[]{n, phoneTypes.get(i)});
                    if (!n.isEmpty()) anyNumber = true;
                }
                if (nm.isEmpty() && !anyNumber && em.isEmpty() && d.emails.size() < 2) {
                    Toast.makeText(MainActivity.this, "Add a name, number or email first", Toast.LENGTH_SHORT).show();
                    return;
                }
                save.setEnabled(false); // one tap, one contact
                try {
                    People.Saved r = People.save(MainActivity.this, d, nm, org.getText().toString().trim(),
                            note.getText().toString().trim(), nums, em);
                    if (r.keptSome) Toast.makeText(MainActivity.this, "Saved. Some details come from an app that doesn't allow changes, "
                            + "so they stay as they were", Toast.LENGTH_LONG).show();
                    if (finishAfter) {
                        Intent res = new Intent();
                        if (r.id >= 0) res.setData(ContentUris.withAppendedId(ContactsContract.Contacts.CONTENT_URI, r.id));
                        setResult(RESULT_OK, res);
                        finish();
                        sh.dismiss();
                        return;
                    }
                    sh.dismiss();
                    if (r.id >= 0) detailPage(r.id); else listPage();
                } catch (Throwable t) {
                    save.setEnabled(true);
                    Toast.makeText(MainActivity.this, "Couldn't save the contact", Toast.LENGTH_LONG).show();
                }
            }
        });
        if (finishAfter) sh.setOnDismissListener(new DialogInterface.OnDismissListener() {
            @Override public void onDismiss(DialogInterface di) { if (!isFinishing()) finish(); }
        });
        btns.addView(cancel);
        btns.addView(save, SymbioteViews.margins(this, SymbioteViews.lp(WRAP, WRAP), 8, 0, 0, 0));
        sh.body.addView(btns, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 0, 20, 0, 0));
        sh.show();
    }

    private void addPhoneRow(LinearLayout box, List<EditText> phones, final List<String> types, String number, String type) {
        LinearLayout r = SymbioteViews.row(this);
        EditText f = SymbioteViews.field(this, "Phone number", number);
        f.setInputType(InputType.TYPE_CLASS_PHONE);
        r.addView(f, new LinearLayout.LayoutParams(0, WRAP, 1));
        final int idx = phones.size();
        // Keep a type the chip doesn't offer (Main, Fax, or the phone's own language) as it is; tapping cycles the three.
        String t = "Work".equalsIgnoreCase(type) ? "Work" : "Home".equalsIgnoreCase(type) ? "Home"
                : type == null || type.isEmpty() ? "Mobile" : type;
        types.add(t);
        final TextView chip = tall(SymbioteViews.chip(this, t, true, "Work".equals(t) ? Symbiote.WORK : Symbiote.COLONY));
        chip.setContentDescription("Number type " + t);
        chip.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                String now = types.get(idx);
                String next = "Mobile".equals(now) ? "Work" : "Work".equals(now) ? "Home" : "Mobile";
                types.set(idx, next);
                chip.setText(next);
                chip.setContentDescription("Number type " + next);
                SymbioteViews.styleChip(MainActivity.this, chip, true, "Work".equals(next) ? Symbiote.WORK : Symbiote.COLONY);
            }
        });
        r.addView(chip, SymbioteViews.margins(this, SymbioteViews.lp(WRAP, WRAP), 8, 0, 0, 0));
        phones.add(f);
        box.addView(r, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 0, 14, 0, 0));
    }
}
