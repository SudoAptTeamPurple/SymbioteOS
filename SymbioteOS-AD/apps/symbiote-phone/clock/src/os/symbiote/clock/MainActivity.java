/*
 * Symbiote Cicada: clock, world clocks, alarms, timer and stopwatch for Remora.
 * Copyright (C) 2026 the SymbioteOS authors
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of
 * the GNU General Public License as published by the Free Software Foundation, either version 3
 * of the License, or (at your option) any later version. See LICENSE.
 */
package os.symbiote.clock;

import android.app.Activity;
import android.app.NotificationManager;
import android.app.TimePickerDialog;
import android.content.Intent;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.AlarmClock;
import android.provider.Settings;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.TimePicker;
import android.widget.Toast;
import java.text.DateFormatSymbols;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONException;
import os.symbiote.base.Compat;
import os.symbiote.base.Icon;
import os.symbiote.base.Symbiote;
import os.symbiote.base.SymbioteViews;
import os.symbiote.base.SymbioteViews.Sheet;
import os.symbiote.base.SymbioteViews.TabBar;
import os.symbiote.base.SymbioteViews.Toggle;

public class MainActivity extends Activity {
    static final String EXTRA_TAB = "tab";
    static final int TAB_CLOCK = 0, TAB_ALARMS = 1, TAB_TIMER = 2, TAB_STOPWATCH = 3;
    private static final int[] ACCENT = {Symbiote.COLONY, Symbiote.COLONY, Symbiote.GOLD, Symbiote.WORK};
    private static final int PICK_SOUND = 42;
    private static final int MATCH = SymbioteViews.MATCH, WRAP = SymbioteViews.WRAP;

    private Store store;
    private FrameLayout page;
    private TabBar tabs;
    private int tab = -1;
    private final Handler h = new Handler(Looper.getMainLooper());
    private Runnable ticker;

    // views the ticker updates
    private TextView bigTime, bigAmPm, bigSecs, bigDate, nextLine, swTime, timerTime;
    private Dial dial;
    private LinearLayout worldList, lapList;
    private final List<TextView[]> worldRows = new ArrayList<TextView[]>();
    private String timerDigits = "";

    // alarm being edited, for the sound picker
    private Alarm editing;
    private TextView editingSound;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        store = new Store(this);
        RingService.channels(this); // on Android 13 this also brings up the notifications question once
        LinearLayout root = SymbioteViews.column(this);
        root.setBackgroundColor(Symbiote.VOID);
        page = new FrameLayout(this);
        root.addView(page, new LinearLayout.LayoutParams(MATCH, 0, 1));
        tabs = new TabBar(this, new String[]{"Clock", "Alarms", "Timer", "Stopwatch"},
                new int[]{Icon.CLOCK, Icon.ALARM, Icon.TIMER, Icon.STOPWATCH}, ACCENT);
        tabs.setListener(new TabBar.Listener() { @Override public void picked(int i) { show(i); } });
        root.addView(tabs, new LinearLayout.LayoutParams(MATCH, WRAP));
        setContentView(root);
        handle(getIntent(), b == null);
    }

    @Override protected void onNewIntent(Intent in) {
        super.onNewIntent(in);
        setIntent(in);
        handle(in, true);
    }

    /** Opens the right tab, and handles "set an alarm / timer" requests from other apps. */
    private void handle(Intent in, boolean fresh) {
        String act = in == null ? null : in.getAction();
        // Reopened from Recents: Android replays the old request, which would make the alarm or timer again.
        if (in != null && (in.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) act = null;
        // Set requests only count through the SetAlarm alias, which needs the SET_ALARM permission.
        boolean allowed = in != null && in.getComponent() != null && in.getComponent().getClassName().endsWith(".SetAlarm");
        int want = in != null && in.hasExtra(EXTRA_TAB) ? in.getIntExtra(EXTRA_TAB, 0) : (fresh ? store.lastTab() : Math.max(tab, 0));
        if (AlarmClock.ACTION_SHOW_ALARMS.equals(act)) want = TAB_ALARMS;
        if ("android.intent.action.SHOW_TIMERS".equals(act)) want = TAB_TIMER;
        if (AlarmClock.ACTION_SET_ALARM.equals(act)) want = TAB_ALARMS;
        if (AlarmClock.ACTION_SET_TIMER.equals(act)) want = TAB_TIMER;
        tabs.select(want, false);
        show(want);
        if (AlarmClock.ACTION_SET_ALARM.equals(act) && fresh && allowed) setAlarmRequest(in);
        if (AlarmClock.ACTION_SET_TIMER.equals(act) && fresh && allowed) setTimerRequest(in);
    }

    private void setAlarmRequest(Intent in) {
        if (!in.hasExtra(AlarmClock.EXTRA_HOUR)) { editAlarm(null); return; }
        Alarm a = new Alarm();
        a.hour = Alarm.clamp(in.getIntExtra(AlarmClock.EXTRA_HOUR, 7), 0, 23);
        a.minute = Alarm.clamp(in.getIntExtra(AlarmClock.EXTRA_MINUTES, 0), 0, 59);
        String msg = in.getStringExtra(AlarmClock.EXTRA_MESSAGE);
        a.label = msg == null ? "" : msg.trim();
        ArrayList<Integer> days = in.getIntegerArrayListExtra(AlarmClock.EXTRA_DAYS);
        if (days != null) for (Integer d : days) if (d != null && d >= 1 && d <= 7) a.days |= 1 << (d - 1);
        a.vibrate = in.getBooleanExtra(AlarmClock.EXTRA_VIBRATE, true);
        if (in.getBooleanExtra(AlarmClock.EXTRA_SKIP_UI, false)) {
            saveAlarm(a);
            toast("Alarm set " + Alarm.untilText(System.currentTimeMillis(), a.next(System.currentTimeMillis())));
        } else {
            editAlarm(a);
        }
    }

    private void setTimerRequest(Intent in) {
        int secs = in.getIntExtra(AlarmClock.EXTRA_LENGTH, 0);
        if (secs <= 0 || secs > 24 * 3600) return;
        startTimer(secs * 1000L);
        show(TAB_TIMER);
    }

    @Override protected void onResume() {
        super.onResume();
        if (tab >= 0) show(tab);
    }

    @Override protected void onPause() {
        super.onPause();
        h.removeCallbacksAndMessages(null);
    }

    private void show(int i) {
        tab = i;
        store.setLastTab(i);
        h.removeCallbacksAndMessages(null);
        page.removeAllViews();
        bigTime = bigAmPm = bigSecs = bigDate = nextLine = swTime = timerTime = null;
        dial = null;
        worldList = lapList = null;
        View v;
        switch (i) {
            case TAB_ALARMS: v = alarmsPage(); break;
            case TAB_TIMER: v = timerPage(); break;
            case TAB_STOPWATCH: v = stopwatchPage(); break;
            default: v = clockPage();
        }
        page.addView(v, new FrameLayout.LayoutParams(MATCH, MATCH));
        startTicking();
    }

    private void startTicking() {
        ticker = new Runnable() {
            @Override public void run() {
                long delay = tick();
                h.postDelayed(this, delay);
            }
        };
        h.post(ticker);
    }

    /** Updates what's on screen; returns how long to wait before the next update. */
    private long tick() {
        long now = System.currentTimeMillis();
        switch (tab) {
            case TAB_CLOCK: tickClock(now); return 1000 - now % 1000;
            case TAB_ALARMS: if (nextLine != null) nextLine.setText(nextAlarmText(now)); return 30_000;
            case TAB_TIMER: return tickTimer(now);
            case TAB_STOPWATCH: return tickStopwatch();
        }
        return 1000;
    }

    // ------------------------------------------------------------------ helpers
    private boolean is24() { return android.text.format.DateFormat.is24HourFormat(this); }

    private String hm(Calendar c) { return android.text.format.DateFormat.format(is24() ? "H:mm" : "h:mm", c).toString(); }

    private String hm(int hour, int minute) {
        Calendar c = Calendar.getInstance();
        c.set(Calendar.HOUR_OF_DAY, hour);
        c.set(Calendar.MINUTE, minute);
        return hm(c);
    }

    private String ampm(int hour) { return is24() ? "" : new DateFormatSymbols().getAmPmStrings()[hour < 12 ? 0 : 1]; }

    private String fullTime(long at) { return android.text.format.DateFormat.getTimeFormat(this).format(new Date(at)); }

    private String[] shortDays() {
        String[] w = new DateFormatSymbols().getShortWeekdays(); // index 1 = Sunday
        String[] out = new String[7];
        for (int i = 0; i < 7; i++) out[i] = w[i + 1];
        return out;
    }

    private int firstDay() { return Calendar.getInstance().getFirstDayOfWeek(); }

    private void toast(String s) { Toast.makeText(this, s, Toast.LENGTH_SHORT).show(); }

    private ScrollView scroll(View inner) {
        ScrollView sv = new ScrollView(this);
        sv.setFillViewport(true);
        sv.addView(inner);
        return sv;
    }

    private View iconButton(int icon, int color, String desc, View.OnClickListener l) {
        FrameLayout f = new FrameLayout(this);
        f.setBackground(Symbiote.press(this, Symbiote.circle(Symbiote.RAISED, Symbiote.dp(this, 1), Symbiote.LINE), color, 999));
        f.setContentDescription(desc);
        f.setClickable(true);
        f.setFocusable(true);
        f.setOnClickListener(l);
        int s = Symbiote.dp(this, 24);
        FrameLayout.LayoutParams ip = new FrameLayout.LayoutParams(s, s, Gravity.CENTER);
        f.addView(new Icon(this, icon, color), ip);
        f.setLayoutParams(new LinearLayout.LayoutParams(Symbiote.dp(this, 48), Symbiote.dp(this, 48)));
        return f;
    }

    /** Title row with an optional round button on the right. */
    private LinearLayout titleRow(String title, String sub, View right) {
        LinearLayout row = SymbioteViews.row(this);
        LinearLayout head = SymbioteViews.header(this, title, sub);
        row.addView(head, new LinearLayout.LayoutParams(0, WRAP, 1));
        if (right != null) {
            LinearLayout.LayoutParams lp = (LinearLayout.LayoutParams) right.getLayoutParams();
            lp.rightMargin = Symbiote.dp(this, 16);
            row.addView(right, lp);
        }
        return row;
    }

    private TextView sectionLabel(String s) {
        TextView t = SymbioteViews.text(this, s.toUpperCase(Locale.getDefault()), 12, Symbiote.MUTED, Symbiote.BODY_BOLD);
        t.setLetterSpacing(0.12f);
        t.setPadding(Symbiote.dp(this, 22), Symbiote.dp(this, 22), Symbiote.dp(this, 22), Symbiote.dp(this, 10));
        return t;
    }

    private LinearLayout.LayoutParams cardLp() {
        return SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 16, 0, 16, 10);
    }

    private String nextAlarmText(long now) {
        long at = Scheduler.nextAlarm(this);
        if (at <= 0) return "No alarms set";
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(at);
        String day = android.text.format.DateFormat.format("EEE", c).toString();
        return "Next alarm " + day + " " + fullTime(at) + ", " + Alarm.untilText(now, at);
    }

    // ------------------------------------------------------------------ Clock
    private View clockPage() {
        LinearLayout col = SymbioteViews.column(this);
        col.addView(titleRow("Clock", null, iconButton(Icon.GEAR, Symbiote.MUTED, "Settings", new View.OnClickListener() {
            @Override public void onClick(View v) { settings(); }
        })));

        FrameLayout face = new FrameLayout(this);
        dial = new Dial(this);
        face.addView(dial, new FrameLayout.LayoutParams(WRAP, WRAP, Gravity.CENTER));
        LinearLayout mid = SymbioteViews.column(this);
        mid.setGravity(Gravity.CENTER);
        LinearLayout tr = SymbioteViews.row(this);
        tr.setGravity(Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        bigTime = SymbioteViews.text(this, "", 64, Symbiote.INK, Symbiote.NUMERALS);
        bigAmPm = SymbioteViews.text(this, "", 18, Symbiote.MUTED, Symbiote.BODY_BOLD);
        bigAmPm.setPadding(Symbiote.dp(this, 6), 0, 0, Symbiote.dp(this, 10));
        tr.addView(bigTime);
        tr.addView(bigAmPm);
        mid.addView(tr);
        bigSecs = SymbioteViews.text(this, "", 16, Symbiote.COLONY, Symbiote.MONO);
        bigSecs.setPadding(0, Symbiote.dp(this, 6), 0, 0);
        mid.addView(bigSecs);
        face.addView(mid, new FrameLayout.LayoutParams(WRAP, WRAP, Gravity.CENTER));
        col.addView(face, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 16, 4, 16, 0));

        bigDate = SymbioteViews.text(this, "", 18, Symbiote.INK, Symbiote.BODY_BOLD);
        bigDate.setGravity(Gravity.CENTER);
        bigDate.setPadding(0, Symbiote.dp(this, 14), 0, 0);
        col.addView(bigDate, SymbioteViews.lp(MATCH, WRAP));

        LinearLayout next = SymbioteViews.row(this);
        next.setBackground(Symbiote.press(this, Symbiote.round(this, Symbiote.GOLD_BLACK, 999, Symbiote.alpha(Symbiote.GOLD, 0.5f)), Symbiote.GOLD, 999));
        next.setPadding(Symbiote.dp(this, 16), Symbiote.dp(this, 10), Symbiote.dp(this, 16), Symbiote.dp(this, 10));
        next.addView(new Icon(this, Icon.ALARM, Symbiote.GOLD), new LinearLayout.LayoutParams(Symbiote.dp(this, 18), Symbiote.dp(this, 18)));
        nextLine = SymbioteViews.text(this, "", 14, Symbiote.GOLD, Symbiote.BODY_BOLD);
        nextLine.setPadding(Symbiote.dp(this, 8), 0, 0, 0);
        next.addView(nextLine);
        next.setClickable(true);
        next.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { tabs.select(TAB_ALARMS, true); }
        });
        LinearLayout.LayoutParams np = SymbioteViews.margins(this, SymbioteViews.lp(WRAP, WRAP), 0, 14, 0, 0);
        np.gravity = Gravity.CENTER_HORIZONTAL;
        col.addView(next, np);

        LinearLayout wh = SymbioteViews.row(this);
        wh.addView(sectionLabel("World clocks"), new LinearLayout.LayoutParams(0, WRAP, 1));
        TextView add = SymbioteViews.chip(this, "+ Add city", false, Symbiote.COLONY);
        add.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { pickCity(); } });
        wh.addView(add, SymbioteViews.margins(this, SymbioteViews.lp(WRAP, WRAP), 0, 12, 16, 0));
        col.addView(wh);
        worldList = SymbioteViews.column(this);
        col.addView(worldList);
        buildWorld();
        col.addView(SymbioteViews.space(this, 16));
        return scroll(col);
    }

    private void tickClock(long now) {
        if (bigTime == null) return;
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(now);
        bigTime.setText(hm(c));
        bigAmPm.setText(ampm(c.get(Calendar.HOUR_OF_DAY)));
        int s = c.get(Calendar.SECOND);
        bigSecs.setText(String.format(Locale.getDefault(), ":%02d", s));
        bigDate.setText(android.text.format.DateFormat.format("EEEE, MMMM d", c));
        dial.set(s / 60f, Symbiote.COLONY, true);
        nextLine.setText(nextAlarmText(now));
        TimeZone here = TimeZone.getDefault();
        int today = c.get(Calendar.DAY_OF_YEAR);
        for (TextView[] row : worldRows) {
            TimeZone tz = TimeZone.getTimeZone((String) row[0].getTag());
            Calendar o = Calendar.getInstance(tz);
            o.setTimeInMillis(now);
            SimpleDateFormat f = new SimpleDateFormat(is24() ? "H:mm" : "h:mm a", Locale.getDefault());
            f.setTimeZone(tz);
            row[2].setText(f.format(new Date(now)));
            int diffMin = (tz.getOffset(now) - here.getOffset(now)) / 60_000;
            Calendar local = Calendar.getInstance(here);
            local.setTimeInMillis(now);
            int dayDiff = (o.get(Calendar.YEAR) * 400 + o.get(Calendar.DAY_OF_YEAR)) - (local.get(Calendar.YEAR) * 400 + today);
            String day = dayDiff > 0 ? "Tomorrow" : dayDiff < 0 ? "Yesterday" : "Today";
            row[1].setText(day + ", " + offsetText(diffMin));
        }
    }

    public static String offsetText(int diffMin) {
        if (diffMin == 0) return "same time";
        int a = Math.abs(diffMin), hh = a / 60, mm = a % 60;
        String amount = hh + (mm == 0 ? "" : ":" + (mm < 10 ? "0" : "") + mm) + " h";
        return amount + (diffMin > 0 ? " ahead" : " behind");
    }

    private void buildWorld() {
        worldList.removeAllViews();
        worldRows.clear();
        final List<String> list = store.cities();
        if (list.isEmpty()) {
            TextView t = SymbioteViews.text(this, "Add a city to see its time next to yours.", 15, Symbiote.MUTED, Symbiote.BODY);
            t.setPadding(Symbiote.dp(this, 22), 0, Symbiote.dp(this, 22), 0);
            worldList.addView(t);
            return;
        }
        for (final String key : list) {
            LinearLayout card = SymbioteViews.card(this);
            card.setOrientation(LinearLayout.HORIZONTAL);
            card.setGravity(Gravity.CENTER_VERTICAL);
            LinearLayout left = SymbioteViews.column(this);
            TextView name = SymbioteViews.text(this, Cities.name(key), 18, Symbiote.INK, Symbiote.HEAD);
            name.setTag(Cities.zone(key));
            TextView sub = SymbioteViews.text(this, "", 13, Symbiote.MUTED, Symbiote.BODY);
            sub.setPadding(0, Symbiote.dp(this, 4), 0, 0);
            left.addView(name);
            left.addView(sub);
            card.addView(left, new LinearLayout.LayoutParams(0, WRAP, 1));
            TextView t = SymbioteViews.text(this, "", 26, Symbiote.INK, Symbiote.NUMERALS);
            card.addView(t);
            card.addView(iconButton(Icon.CLOSE, Symbiote.MUTED, "Remove " + Cities.name(key), new View.OnClickListener() {
                @Override public void onClick(View v) {
                    List<String> l = store.cities();
                    l.remove(key);
                    store.saveCities(l);
                    buildWorld();
                    tickClock(System.currentTimeMillis());
                }
            }), SymbioteViews.margins(this, new LinearLayout.LayoutParams(Symbiote.dp(this, 40), Symbiote.dp(this, 40)), 10, 0, 0, 0));
            worldList.addView(card, cardLp());
            worldRows.add(new TextView[]{name, sub, t});
        }
    }

    private void pickCity() {
        final Sheet sh = new Sheet(this);
        sh.body.addView(SymbioteViews.text(this, "Add a city", 22, Symbiote.INK, Symbiote.HEAD));
        final EditText search = SymbioteViews.field(this, "Search cities", "");
        sh.body.addView(search, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 0, 14, 0, 10));
        final LinearLayout results = SymbioteViews.column(this);
        sh.body.addView(results);
        final Runnable fill = new Runnable() {
            @Override public void run() {
                results.removeAllViews();
                String q = search.getText().toString().trim().toLowerCase(Locale.getDefault());
                List<String> have = store.cities();
                int shown = 0;
                for (final String[] c : Cities.ALL) {
                    if (have.contains(Cities.key(c))) continue;
                    if (!q.isEmpty() && !c[0].toLowerCase(Locale.getDefault()).contains(q)
                            && !c[1].toLowerCase(Locale.getDefault()).contains(q)) continue;
                    if (++shown > 40) break;
                    LinearLayout r = SymbioteViews.row(this0());
                    r.setMinimumHeight(Symbiote.dp(this0(), 52));
                    r.setPadding(Symbiote.dp(this0(), 8), 0, Symbiote.dp(this0(), 8), 0);
                    r.setBackground(Symbiote.press(this0(), new android.graphics.drawable.ColorDrawable(0), Symbiote.COLONY, 12));
                    TextView n = SymbioteViews.text(this0(), c[0], 16, Symbiote.INK, Symbiote.BODY_BOLD);
                    TextView k = SymbioteViews.text(this0(), c[1], 13, Symbiote.MUTED, Symbiote.BODY);
                    LinearLayout l = SymbioteViews.column(this0());
                    l.addView(n);
                    k.setPadding(0, Symbiote.dp(this0(), 3), 0, 0);
                    l.addView(k);
                    r.addView(l, new LinearLayout.LayoutParams(0, WRAP, 1));
                    r.setClickable(true);
                    r.setOnClickListener(new View.OnClickListener() {
                        @Override public void onClick(View v) {
                            List<String> lst = store.cities();
                            lst.add(Cities.key(c));
                            store.saveCities(lst);
                            sh.dismiss();
                            show(TAB_CLOCK);
                        }
                    });
                    results.addView(r, SymbioteViews.lp(MATCH, WRAP));
                }
                if (shown == 0) results.addView(SymbioteViews.text(this0(), "No city by that name in the list yet.", 15, Symbiote.MUTED, Symbiote.BODY));
            }
        };
        search.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) {}
            @Override public void onTextChanged(CharSequence s, int a, int b, int c) {}
            @Override public void afterTextChanged(Editable e) { fill.run(); }
        });
        fill.run();
        sh.show();
    }

    private MainActivity this0() { return this; }

    // ------------------------------------------------------------------ Alarms
    private View alarmsPage() {
        LinearLayout col = SymbioteViews.column(this);
        col.addView(titleRow("Alarms", null, iconButton(Icon.PLUS, Symbiote.COLONY, "New alarm", new View.OnClickListener() {
            @Override public void onClick(View v) { editAlarm(null); }
        })));
        nextLine = SymbioteViews.text(this, nextAlarmText(System.currentTimeMillis()), 14, Symbiote.GOLD, Symbiote.BODY_BOLD);
        nextLine.setPadding(Symbiote.dp(this, 20), 0, Symbiote.dp(this, 20), Symbiote.dp(this, 12));
        col.addView(nextLine);

        View warn = permissionWarning();
        if (warn != null) col.addView(warn, cardLp());

        List<Alarm> list = store.alarms();
        Collections.sort(list, new Comparator<Alarm>() {
            @Override public int compare(Alarm x, Alarm y) { return (x.hour * 60 + x.minute) - (y.hour * 60 + y.minute); }
        });
        if (list.isEmpty()) {
            LinearLayout empty = SymbioteViews.card(this);
            empty.setGravity(Gravity.CENTER_HORIZONTAL);
            empty.addView(new Icon(this, Icon.ALARM, Symbiote.COLONY), new LinearLayout.LayoutParams(Symbiote.dp(this, 40), Symbiote.dp(this, 40)));
            TextView t = SymbioteViews.text(this, "No alarms yet", 18, Symbiote.INK, Symbiote.HEAD);
            t.setPadding(0, Symbiote.dp(this, 12), 0, Symbiote.dp(this, 14));
            empty.addView(t);
            TextView b = SymbioteViews.button(this, "New alarm", true, Symbiote.COLONY);
            b.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { editAlarm(null); } });
            empty.addView(b);
            col.addView(empty, cardLp());
        }
        for (final Alarm a : list) col.addView(alarmCard(a), cardLp());
        col.addView(SymbioteViews.space(this, 16));
        return scroll(col);
    }

    /** A gold card when Android would stop alarms from showing or ringing properly. */
    private View permissionWarning() {
        boolean notes = true;
        if (Build.VERSION.SDK_INT >= 24) {
            try {
                notes = (Boolean) NotificationManager.class.getMethod("areNotificationsEnabled")
                        .invoke(getSystemService(NOTIFICATION_SERVICE));
            } catch (Throwable ignored) {}
        }
        final boolean full = Compat.canFullScreen(this);
        if (notes && full) return null;
        LinearLayout c = SymbioteViews.card(this);
        c.setBackground(Symbiote.round(this, Symbiote.GOLD_BLACK, 20, Symbiote.GOLD));
        String msg = !notes ? "Notifications are off for Symbiote Cicada, so alarms can't show when they ring."
                : "Full-screen alarms are off, so a ringing alarm shows only as a notification on the lock screen.";
        c.addView(SymbioteViews.text(this, msg, 15, Symbiote.GOLD_SOFT, Symbiote.BODY));
        TextView b = SymbioteViews.button(this, "Open settings", true, Symbiote.GOLD);
        final boolean notesOff = !notes;
        b.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                Intent i = notesOff ? new Intent("android.settings.APP_NOTIFICATION_SETTINGS")
                        .putExtra("android.provider.extra.APP_PACKAGE", getPackageName())
                        : new Intent("android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT", Uri.parse("package:" + getPackageName()));
                try { startActivity(i); } catch (Throwable t) {
                    startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
                }
            }
        });
        c.addView(b, SymbioteViews.margins(this, SymbioteViews.lp(WRAP, WRAP), 0, 12, 0, 0));
        return c;
    }

    private View alarmCard(final Alarm a) {
        final int accent = Symbiote.vaultColor(a.vault);
        LinearLayout card = SymbioteViews.row(this);
        card.setBackground(Symbiote.press(this, Symbiote.round(this, a.enabled ? Symbiote.SURFACE : Symbiote.VOID, 20,
                a.enabled ? Symbiote.LINE : Symbiote.RAISED), accent, 20));
        card.setPadding(0, 0, Symbiote.dp(this, 12), 0);
        View stripe = new View(this);
        stripe.setBackground(Symbiote.round(this, a.enabled ? accent : Symbiote.LINE, 999, 0));
        card.addView(stripe, SymbioteViews.margins(this, new LinearLayout.LayoutParams(Symbiote.dp(this, 5), Symbiote.dp(this, 56)), 12, 0, 12, 0));
        LinearLayout mid = SymbioteViews.column(this);
        mid.setPadding(0, Symbiote.dp(this, 16), 0, Symbiote.dp(this, 16));
        LinearLayout tr = SymbioteViews.row(this);
        tr.setGravity(Gravity.BOTTOM);
        TextView t = SymbioteViews.text(this, hm(a.hour, a.minute), 40, a.enabled ? Symbiote.INK : Symbiote.FAINT, Symbiote.NUMERALS);
        TextView ap = SymbioteViews.text(this, ampm(a.hour), 15, Symbiote.MUTED, Symbiote.BODY_BOLD);
        ap.setPadding(Symbiote.dp(this, 5), 0, 0, Symbiote.dp(this, 6));
        tr.addView(t);
        tr.addView(ap);
        mid.addView(tr);
        String days = Alarm.daysText(a.days, firstDay(), shortDays());
        long now = System.currentTimeMillis();
        String extra = a.snoozeUntil > now ? "Snoozed until " + fullTime(a.snoozeUntil) : (a.label.isEmpty() ? "" : a.label);
        TextView sub = SymbioteViews.text(this, days + (extra.isEmpty() ? "" : "  ·  " + extra), 14,
                a.snoozeUntil > now ? Symbiote.GOLD : Symbiote.MUTED, Symbiote.BODY);
        sub.setPadding(0, Symbiote.dp(this, 6), 0, 0);
        mid.addView(sub);
        TextView vault = SymbioteViews.text(this, Symbiote.vaultName(a.vault), 12, a.enabled ? accent : Symbiote.FAINT, Symbiote.BODY_BOLD);
        vault.setPadding(0, Symbiote.dp(this, 6), 0, 0);
        mid.addView(vault);
        card.addView(mid, new LinearLayout.LayoutParams(0, WRAP, 1));
        final Toggle tg = new Toggle(this);
        tg.setAccent(accent);
        tg.setOn(a.enabled, false);
        tg.setContentDescription("Alarm " + hm(a.hour, a.minute) + (a.enabled ? " on" : " off"));
        tg.setListener(new Toggle.Listener() {
            @Override public void changed(boolean on) {
                a.enabled = on;
                a.snoozeUntil = 0;
                saveAlarm(a);
                if (on) toast("Alarm set " + Alarm.untilText(System.currentTimeMillis(), a.next(System.currentTimeMillis())));
                show(TAB_ALARMS);
            }
        });
        card.addView(tg);
        card.setClickable(true);
        card.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { editAlarm(a); } });
        return card;
    }

    private void saveAlarm(Alarm a) {
        store.put(a);
        a.scheduledAt = Scheduler.schedule(this, a, System.currentTimeMillis());
        store.put(a);
    }

    /** The alarm sheet; null makes a new alarm. */
    private void editAlarm(Alarm src) {
        final boolean isNew = src == null || src.id <= 0;
        final Alarm a = src == null ? new Alarm() : src.copy();
        if (src == null) {
            Calendar c = Calendar.getInstance();
            c.add(Calendar.HOUR_OF_DAY, 1);
            a.hour = c.get(Calendar.HOUR_OF_DAY);
            a.minute = 0;
        }
        editing = a;
        final Sheet sh = new Sheet(this);
        final TextView time = SymbioteViews.text(this, "", 64, Symbiote.INK, Symbiote.NUMERALS);
        time.setGravity(Gravity.CENTER);
        time.setPadding(0, Symbiote.dp(this, 4), 0, Symbiote.dp(this, 4));
        time.setClickable(true);
        time.setContentDescription("Change time");
        final TextView until = SymbioteViews.text(this, "", 14, Symbiote.GOLD, Symbiote.BODY_BOLD);
        until.setGravity(Gravity.CENTER);
        final Runnable refreshTime = new Runnable() {
            @Override public void run() {
                time.setText(hm(a.hour, a.minute) + (is24() ? "" : " " + ampm(a.hour)));
                boolean was = a.enabled;
                a.enabled = true;
                long now = System.currentTimeMillis();
                long saveSnooze = a.snoozeUntil;
                a.snoozeUntil = 0;
                until.setText("Rings " + Alarm.untilText(now, a.next(now)));
                a.snoozeUntil = saveSnooze;
                a.enabled = was;
            }
        };
        time.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                new TimePickerDialog(MainActivity.this, R.style.Symbiote_Dialog, new TimePickerDialog.OnTimeSetListener() {
                    @Override public void onTimeSet(TimePicker p, int hh, int mm) { a.hour = hh; a.minute = mm; refreshTime.run(); }
                }, a.hour, a.minute, is24()).show();
            }
        });
        sh.body.addView(time, SymbioteViews.lp(MATCH, WRAP));
        sh.body.addView(until, SymbioteViews.lp(MATCH, WRAP));

        // repeat days
        sh.body.addView(label("Repeat"));
        LinearLayout days = SymbioteViews.row(this);
        final String[] names = shortDays();
        final int first = firstDay();
        final TextView[] dayChips = new TextView[7];
        final Runnable refreshDays = new Runnable() {
            @Override public void run() {
                for (int i = 0; i < 7; i++) {
                    int dow = (first - 1 + i) % 7 + 1;
                    SymbioteViews.styleChip(MainActivity.this, dayChips[i], a.ringsOn(dow), Symbiote.vaultColor(a.vault));
                }
                refreshTime.run();
            }
        };
        for (int i = 0; i < 7; i++) {
            final int dow = (first - 1 + i) % 7 + 1;
            String n = names[dow - 1];
            TextView chip = SymbioteViews.chip(this, n.length() > 2 ? n.substring(0, 2) : n, a.ringsOn(dow), Symbiote.vaultColor(a.vault));
            chip.setPadding(0, 0, 0, 0);
            chip.setContentDescription(new DateFormatSymbols().getWeekdays()[dow]);
            chip.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) { a.days ^= 1 << (dow - 1); refreshDays.run(); }
            });
            dayChips[i] = chip;
            days.addView(chip, SymbioteViews.margins(this, new LinearLayout.LayoutParams(0, Symbiote.dp(this, 44), 1), 2, 0, 2, 0));
        }
        sh.body.addView(days, SymbioteViews.lp(MATCH, WRAP));
        TextView once = SymbioteViews.text(this, "No days picked: rings once.", 13, Symbiote.MUTED, Symbiote.BODY);
        once.setPadding(Symbiote.dp(this, 4), Symbiote.dp(this, 8), 0, 0);
        sh.body.addView(once);

        // label
        sh.body.addView(label("Label"));
        final EditText lbl = SymbioteViews.field(this, "Wake up, gym, meds...", a.label);
        sh.body.addView(lbl, SymbioteViews.lp(MATCH, WRAP));

        // vault
        sh.body.addView(label("Vault"));
        LinearLayout vaults = SymbioteViews.row(this);
        final TextView vm = SymbioteViews.chip(this, Symbiote.vaultShort(0), a.vault == 0, Symbiote.COLONY);
        final TextView vw = SymbioteViews.chip(this, Symbiote.vaultShort(1), a.vault == 1, Symbiote.WORK);
        View.OnClickListener pickVault = new View.OnClickListener() {
            @Override public void onClick(View v) {
                a.vault = v == vw ? 1 : 0;
                SymbioteViews.styleChip(MainActivity.this, vm, a.vault == 0, Symbiote.COLONY);
                SymbioteViews.styleChip(MainActivity.this, vw, a.vault == 1, Symbiote.WORK);
                refreshDays.run();
            }
        };
        vm.setOnClickListener(pickVault);
        vw.setOnClickListener(pickVault);
        vaults.addView(vm);
        vaults.addView(vw, SymbioteViews.margins(this, SymbioteViews.lp(WRAP, WRAP), 8, 0, 0, 0));
        sh.body.addView(vaults);

        // sound and vibration
        sh.body.addView(label("Sound"));
        LinearLayout snd = SymbioteViews.row(this);
        snd.setBackground(Symbiote.press(this, Symbiote.round(this, Symbiote.RAISED, 14, Symbiote.LINE), Symbiote.COLONY, 14));
        snd.setPadding(Symbiote.dp(this, 14), 0, Symbiote.dp(this, 14), 0);
        snd.setMinimumHeight(Symbiote.dp(this, 52));
        editingSound = SymbioteViews.text(this, soundName(a.sound), 16, Symbiote.INK, Symbiote.BODY);
        snd.addView(editingSound, new LinearLayout.LayoutParams(0, WRAP, 1));
        snd.addView(SymbioteViews.text(this, "Change", 14, Symbiote.COLONY, Symbiote.BODY_BOLD));
        snd.setClickable(true);
        snd.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                Intent i = new Intent(RingtoneManager.ACTION_RINGTONE_PICKER)
                        .putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_ALARM)
                        .putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true)
                        .putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false)
                        .putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI,
                                a.sound.isEmpty() ? RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM) : Uri.parse(a.sound));
                try { startActivityForResult(i, PICK_SOUND); } catch (Throwable t) { toast("This phone has no sound picker"); }
            }
        });
        sh.body.addView(snd, SymbioteViews.lp(MATCH, WRAP));
        LinearLayout vr = SymbioteViews.row(this);
        vr.addView(SymbioteViews.text(this, "Vibrate", 16, Symbiote.INK, Symbiote.BODY), new LinearLayout.LayoutParams(0, WRAP, 1));
        final Toggle vt = new Toggle(this);
        vt.setAccent(Symbiote.COLONY);
        vt.setOn(a.vibrate, false);
        vt.setContentDescription("Vibrate");
        vr.addView(vt);
        sh.body.addView(vr, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 0, 8, 0, 0));

        // buttons
        LinearLayout btns = SymbioteViews.row(this);
        if (!isNew) {
            View del = iconButton(Icon.TRASH, Symbiote.GOLD, "Delete alarm", new View.OnClickListener() {
                @Override public void onClick(View v) {
                    Scheduler.cancel(MainActivity.this, a.id);
                    store.remove(a.id);
                    sh.dismiss();
                    toast("Alarm deleted");
                    show(TAB_ALARMS);
                }
            });
            btns.addView(del);
        }
        btns.addView(new View(this), new LinearLayout.LayoutParams(0, 1, 1));
        TextView cancel = SymbioteViews.button(this, "Cancel", false, Symbiote.COLONY);
        cancel.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { sh.dismiss(); } });
        btns.addView(cancel);
        TextView save = SymbioteViews.button(this, "Save", true, Symbiote.COLONY);
        save.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                a.label = lbl.getText().toString().trim();
                a.vibrate = vt.isOn();
                a.enabled = true;
                a.snoozeUntil = 0;
                saveAlarm(a);
                sh.dismiss();
                toast("Alarm set " + Alarm.untilText(System.currentTimeMillis(), a.next(System.currentTimeMillis())));
                show(TAB_ALARMS);
            }
        });
        btns.addView(save, SymbioteViews.margins(this, SymbioteViews.lp(WRAP, WRAP), 8, 0, 0, 0));
        sh.body.addView(btns, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 0, 20, 0, 0));
        refreshDays.run();
        sh.setOnDismissListener(new android.content.DialogInterface.OnDismissListener() {
            @Override public void onDismiss(android.content.DialogInterface d) { editing = null; editingSound = null; }
        });
        sh.show();
    }

    private TextView label(String s) {
        TextView t = SymbioteViews.text(this, s, 13, Symbiote.MUTED, Symbiote.BODY_BOLD);
        t.setPadding(Symbiote.dp(this, 4), Symbiote.dp(this, 18), 0, Symbiote.dp(this, 8));
        return t;
    }

    private String soundName(String uri) {
        if (uri == null || uri.isEmpty()) return "Phone's default alarm";
        try {
            Ringtone r = RingtoneManager.getRingtone(this, Uri.parse(uri));
            if (r != null) return r.getTitle(this);
        } catch (Throwable ignored) {}
        return "Chosen sound";
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == PICK_SOUND && res == RESULT_OK && data != null && editing != null) {
            Uri u = data.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI);
            Uri def = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            editing.sound = u == null || u.equals(def) ? "" : u.toString();
            if (editingSound != null) editingSound.setText(soundName(editing.sound));
        }
    }

    // ------------------------------------------------------------------ Timer
    private View timerPage() {
        LinearLayout col = SymbioteViews.column(this);
        col.addView(titleRow("Timer", null, null));
        long end = store.timerEndAt(), left = store.timerRemaining();
        if (end > 0 || left > 0) {
            FrameLayout face = new FrameLayout(this);
            dial = new Dial(this);
            face.addView(dial, new FrameLayout.LayoutParams(WRAP, WRAP, Gravity.CENTER));
            timerTime = SymbioteViews.text(this, "", 56, Symbiote.INK, Symbiote.NUMERALS);
            face.addView(timerTime, new FrameLayout.LayoutParams(WRAP, WRAP, Gravity.CENTER));
            col.addView(face, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 16, 8, 16, 0));
            if (end == 0) {
                TextView paused = SymbioteViews.text(this, "Paused", 16, Symbiote.GOLD, Symbiote.BODY_BOLD);
                paused.setGravity(Gravity.CENTER);
                col.addView(paused, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 0, 10, 0, 0));
            } else {
                TextView at = SymbioteViews.text(this, "Ends at " + fullTime(end), 15, Symbiote.MUTED, Symbiote.BODY);
                at.setGravity(Gravity.CENTER);
                col.addView(at, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 0, 10, 0, 0));
            }
            col.addView(new View(this), new LinearLayout.LayoutParams(1, 0, 1));
            LinearLayout b = SymbioteViews.row(this);
            b.setPadding(Symbiote.dp(this, 16), Symbiote.dp(this, 16), Symbiote.dp(this, 16), Symbiote.dp(this, 20));
            TextView reset = SymbioteViews.button(this, "Reset", false, Symbiote.GOLD);
            reset.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) { Scheduler.cancelTimer(MainActivity.this); store.setTimer(0, 0, 0); show(TAB_TIMER); }
            });
            TextView plus = SymbioteViews.button(this, "+1 min", false, Symbiote.GOLD);
            plus.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { addMinute(); } });
            TextView go = SymbioteViews.button(this, end > 0 ? "Pause" : "Resume", true, Symbiote.GOLD);
            go.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { pauseResume(); } });
            b.addView(reset, new LinearLayout.LayoutParams(0, WRAP, 1));
            b.addView(plus, SymbioteViews.margins(this, new LinearLayout.LayoutParams(0, WRAP, 1), 8, 0, 8, 0));
            b.addView(go, new LinearLayout.LayoutParams(0, WRAP, 1.3f));
            col.addView(b);
            return col;
        }
        // set a new timer
        timerTime = SymbioteViews.text(this, "", 56, Symbiote.INK, Symbiote.NUMERALS);
        timerTime.setGravity(Gravity.CENTER);
        col.addView(timerTime, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 0, 6, 0, 6));
        showDigits();

        LinearLayout presets = SymbioteViews.row(this);
        presets.setGravity(Gravity.CENTER);
        int[] mins = {1, 3, 5, 10, 15, 25};
        android.widget.HorizontalScrollView hs = new android.widget.HorizontalScrollView(this);
        hs.setHorizontalScrollBarEnabled(false);
        for (final int m : mins) {
            TextView c = SymbioteViews.chip(this, m + " min", false, Symbiote.GOLD);
            c.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { startTimer(m * 60_000L); } });
            presets.addView(c, SymbioteViews.margins(this, SymbioteViews.lp(WRAP, WRAP), 4, 0, 4, 0));
        }
        hs.addView(presets);
        LinearLayout.LayoutParams hp = SymbioteViews.margins(this, SymbioteViews.lp(WRAP, WRAP), 12, 4, 12, 8);
        hp.gravity = Gravity.CENTER_HORIZONTAL;
        col.addView(hs, hp);

        String[] keys = {"1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "⌫"};
        LinearLayout pad = SymbioteViews.column(this);
        pad.setPadding(Symbiote.dp(this, 28), 0, Symbiote.dp(this, 28), 0);
        for (int r = 0; r < 4; r++) {
            LinearLayout row = SymbioteViews.row(this);
            for (int k = 0; k < 3; k++) {
                final String key = keys[r * 3 + k];
                TextView kb = SymbioteViews.text(this, key, 26, Symbiote.INK, Symbiote.NUMERALS);
                kb.setGravity(Gravity.CENTER);
                kb.setBackground(Symbiote.press(this, Symbiote.round(this, Symbiote.SURFACE, 20, Symbiote.LINE), Symbiote.GOLD, 20));
                kb.setClickable(true);
                kb.setContentDescription(key.equals("⌫") ? "Delete digit" : key);
                kb.setOnClickListener(new View.OnClickListener() {
                    @Override public void onClick(View v) {
                        if (key.equals("⌫")) { if (!timerDigits.isEmpty()) timerDigits = timerDigits.substring(0, timerDigits.length() - 1); }
                        else if (!(timerDigits.isEmpty() && key.startsWith("0"))) timerDigits = (timerDigits + key).length() > 6 ? timerDigits : timerDigits + key;
                        showDigits();
                    }
                });
                row.addView(kb, SymbioteViews.margins(this, new LinearLayout.LayoutParams(0, Symbiote.dp(this, 58), 1), 5, 5, 5, 5));
            }
            pad.addView(row, SymbioteViews.lp(MATCH, WRAP));
        }
        col.addView(pad);
        col.addView(new View(this), new LinearLayout.LayoutParams(1, 0, 1));
        TextView start = SymbioteViews.button(this, "Start", true, Symbiote.GOLD);
        start.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                long ms = digitsToMs(timerDigits);
                if (ms <= 0) ms = store.timerLastLength();
                timerDigits = "";
                startTimer(ms);
            }
        });
        col.addView(start, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 20, 8, 20, 20));
        return scroll(col);
    }

    private void showDigits() {
        if (timerTime == null) return;
        String d = timerDigits;
        if (d.isEmpty()) {
            timerTime.setText(clockText(store.timerLastLength(), false));
            timerTime.setTextColor(Symbiote.FAINT);
            return;
        }
        String p = ("000000" + d).substring(d.length());
        timerTime.setText(p.substring(0, 2) + "h " + p.substring(2, 4) + "m " + p.substring(4) + "s");
        timerTime.setTextColor(Symbiote.INK);
    }

    public static long digitsToMs(String d) {
        if (d == null || d.isEmpty()) return 0;
        String p = ("000000" + d).substring(d.length());
        int hh = Integer.parseInt(p.substring(0, 2)), mm = Integer.parseInt(p.substring(2, 4)), ss = Integer.parseInt(p.substring(4));
        return (hh * 3600L + mm * 60L + ss) * 1000L;
    }

    /** 1:05:09 or 5:09 (ms rounded up to the second). */
    public static String clockText(long ms, boolean hundredths) {
        long totalSec = hundredths ? ms / 1000 : (ms + 999) / 1000;
        long hh = totalSec / 3600, mm = (totalSec % 3600) / 60, ss = totalSec % 60;
        String s = hh > 0 ? String.format(Locale.US, "%d:%02d:%02d", hh, mm, ss) : String.format(Locale.US, "%d:%02d", mm, ss);
        if (hundredths) s += String.format(Locale.US, ".%02d", (ms % 1000) / 10);
        return s;
    }

    private void startTimer(long ms) {
        if (ms <= 0) return;
        long end = System.currentTimeMillis() + ms;
        store.setTimer(end, 0, ms);
        Scheduler.scheduleTimer(this, end);
        show(TAB_TIMER);
    }

    private void pauseResume() {
        long now = System.currentTimeMillis(), end = store.timerEndAt();
        if (end > 0) {
            Scheduler.cancelTimer(this);
            store.setTimer(0, Math.max(1000, end - now), store.timerTotal());
        } else {
            long e = now + store.timerRemaining();
            store.setTimer(e, 0, store.timerTotal());
            Scheduler.scheduleTimer(this, e);
        }
        show(TAB_TIMER);
    }

    private void addMinute() {
        long end = store.timerEndAt();
        if (end > 0) {
            store.setTimer(end + 60_000, 0, store.timerTotal() + 60_000);
            Scheduler.scheduleTimer(this, end + 60_000);
        } else {
            store.setTimer(0, store.timerRemaining() + 60_000, store.timerTotal() + 60_000);
        }
        show(TAB_TIMER);
    }

    private long tickTimer(long now) {
        if (dial == null || timerTime == null) return 1000;
        long end = store.timerEndAt();
        if (end == 0 && store.timerRemaining() == 0) { show(TAB_TIMER); return 1000; } // rang and cleared
        long left = end > 0 ? Math.max(0, end - now) : store.timerRemaining();
        long total = Math.max(store.timerTotal(), left);
        timerTime.setText(clockText(left, false));
        dial.set(total > 0 ? left / (float) total : 0, Symbiote.GOLD, true);
        return end > 0 ? 100 : 1000;
    }

    // ------------------------------------------------------------------ Stopwatch
    private long swElapsed() {
        long base = store.swBase(), now = SystemClock.elapsedRealtime();
        if (base > now) { store.setStopwatch(0, 0, "[]"); return 0; } // phone restarted
        return base > 0 ? now - base : store.swHeld();
    }

    private View stopwatchPage() {
        LinearLayout col = SymbioteViews.column(this);
        col.addView(titleRow("Stopwatch", null, null));
        FrameLayout face = new FrameLayout(this);
        dial = new Dial(this);
        face.addView(dial, new FrameLayout.LayoutParams(WRAP, WRAP, Gravity.CENTER));
        swTime = SymbioteViews.text(this, "", 48, Symbiote.INK, Symbiote.NUMERALS);
        face.addView(swTime, new FrameLayout.LayoutParams(WRAP, WRAP, Gravity.CENTER));
        col.addView(face, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 16, 8, 16, 0));

        final boolean running = store.swBase() > 0;
        final long elapsed = swElapsed();
        LinearLayout b = SymbioteViews.row(this);
        b.setPadding(Symbiote.dp(this, 16), Symbiote.dp(this, 16), Symbiote.dp(this, 16), Symbiote.dp(this, 8));
        TextView left = SymbioteViews.button(this, running ? "Lap" : "Reset", false, Symbiote.WORK);
        left.setEnabled(running || elapsed > 0);
        left.setAlpha(running || elapsed > 0 ? 1f : 0.4f);
        left.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                if (store.swBase() > 0) {
                    try {
                        JSONArray laps = new JSONArray(store.swLaps());
                        laps.put(swElapsed());
                        store.setStopwatch(store.swBase(), 0, laps.toString());
                    } catch (JSONException ignored) {}
                } else {
                    store.setStopwatch(0, 0, "[]");
                }
                show(TAB_STOPWATCH);
            }
        });
        TextView go = SymbioteViews.button(this, running ? "Pause" : (elapsed > 0 ? "Resume" : "Start"), true, Symbiote.WORK);
        go.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                long now = SystemClock.elapsedRealtime();
                if (store.swBase() > 0) store.setStopwatch(0, now - store.swBase(), store.swLaps());
                else store.setStopwatch(now - store.swHeld(), 0, store.swLaps());
                show(TAB_STOPWATCH);
            }
        });
        b.addView(left, new LinearLayout.LayoutParams(0, WRAP, 1));
        b.addView(go, SymbioteViews.margins(this, new LinearLayout.LayoutParams(0, WRAP, 1.3f), 10, 0, 0, 0));
        col.addView(b);

        lapList = SymbioteViews.column(this);
        col.addView(lapList);
        buildLaps();
        col.addView(SymbioteViews.space(this, 16));
        return scroll(col);
    }

    private void buildLaps() {
        lapList.removeAllViews();
        long[] totals;
        try {
            JSONArray a = new JSONArray(store.swLaps());
            totals = new long[a.length()];
            for (int i = 0; i < a.length(); i++) totals[i] = a.getLong(i);
        } catch (JSONException e) { totals = new long[0]; }
        if (totals.length == 0) return;
        long[] splits = new long[totals.length];
        int best = 0, worst = 0;
        for (int i = 0; i < totals.length; i++) {
            splits[i] = totals[i] - (i == 0 ? 0 : totals[i - 1]);
            if (splits[i] < splits[best]) best = i;
            if (splits[i] > splits[worst]) worst = i;
        }
        lapList.addView(sectionLabel("Laps"));
        for (int i = totals.length - 1; i >= 0; i--) {
            LinearLayout r = SymbioteViews.row(this);
            r.setPadding(Symbiote.dp(this, 22), Symbiote.dp(this, 10), Symbiote.dp(this, 22), Symbiote.dp(this, 10));
            int color = totals.length > 1 && best != worst && i == best ? Symbiote.COLONY : totals.length > 1 && best != worst && i == worst ? Symbiote.GOLD : Symbiote.INK;
            // The color is backed by a word, so fastest and slowest don't rely on color alone.
            String tag = totals.length > 1 && best != worst && i == best ? " · fastest" : totals.length > 1 && best != worst && i == worst ? " · slowest" : "";
            r.addView(SymbioteViews.text(this, "Lap " + (i + 1) + tag, 15, Symbiote.MUTED, Symbiote.BODY), new LinearLayout.LayoutParams(0, WRAP, 1));
            r.addView(SymbioteViews.text(this, clockText(splits[i], true), 17, color, Symbiote.MONO), new LinearLayout.LayoutParams(0, WRAP, 1.2f));
            TextView tot = SymbioteViews.text(this, clockText(totals[i], true), 15, Symbiote.MUTED, Symbiote.MONO);
            tot.setGravity(Gravity.END);
            r.addView(tot, new LinearLayout.LayoutParams(0, WRAP, 1.2f));
            lapList.addView(r, SymbioteViews.lp(MATCH, WRAP));
            View line = new View(this);
            line.setBackgroundColor(Symbiote.LINE);
            lapList.addView(line, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, Math.max(1, Symbiote.dp(this, 1))), 22, 0, 22, 0));
        }
    }

    private long tickStopwatch() {
        if (swTime == null) return 1000;
        long e = swElapsed();
        swTime.setText(clockText(e, true));
        dial.set((e % 60_000) / 60_000f, Symbiote.WORK, store.swBase() > 0 || e > 0);
        return store.swBase() > 0 ? 33 : 1000;
    }

    // ------------------------------------------------------------------ Settings
    private void settings() {
        final Sheet sh = new Sheet(this);
        sh.body.addView(SymbioteViews.text(this, "Settings", 22, Symbiote.INK, Symbiote.HEAD));
        sh.body.addView(label("Snooze length"));
        sh.body.addView(choice(new int[]{5, 10, 15, 20}, store.snoozeMinutes(), new Pick() {
            @Override public void picked(int v) { store.setSnoozeMinutes(v); }
        }));
        sh.body.addView(label("Stop ringing after"));
        sh.body.addView(choice(new int[]{5, 10, 15, 30}, store.silenceMinutes(), new Pick() {
            @Override public void picked(int v) { store.setSilenceMinutes(v); }
        }));
        LinearLayout g = SymbioteViews.row(this);
        LinearLayout gl = SymbioteViews.column(this);
        gl.addView(SymbioteViews.text(this, "Gentle start", 16, Symbiote.INK, Symbiote.BODY));
        TextView gs = SymbioteViews.text(this, "Alarms start soft and reach full volume in about 30 seconds.", 13, Symbiote.MUTED, Symbiote.BODY);
        gs.setPadding(0, Symbiote.dp(this, 4), Symbiote.dp(this, 8), 0);
        gl.addView(gs);
        g.addView(gl, new LinearLayout.LayoutParams(0, WRAP, 1));
        final Toggle gt = new Toggle(this);
        gt.setOn(store.gentleStart(), false);
        gt.setContentDescription("Gentle start");
        gt.setListener(new Toggle.Listener() { @Override public void changed(boolean on) { store.setGentleStart(on); } });
        g.addView(gt);
        sh.body.addView(g, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 0, 18, 0, 0));

        String version = "";
        try { version = getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Throwable ignored) {}
        TextView about = SymbioteViews.text(this, "Symbiote Cicada " + version + ". Works offline: no internet access, nothing leaves the phone. "
                + "Free software under the GNU GPL version 3 or later.", 13, Symbiote.MUTED, Symbiote.BODY);
        about.setPadding(Symbiote.dp(this, 4), Symbiote.dp(this, 22), 0, 0);
        sh.body.addView(about);
        TextView done = SymbioteViews.button(this, "Done", true, Symbiote.COLONY);
        done.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { sh.dismiss(); } });
        sh.body.addView(done, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 0, 18, 0, 0));
        sh.show();
    }

    interface Pick { void picked(int v); }

    private View choice(final int[] values, int current, final Pick pick) {
        LinearLayout row = SymbioteViews.row(this);
        final TextView[] chips = new TextView[values.length];
        for (int i = 0; i < values.length; i++) {
            final int v = values[i];
            chips[i] = SymbioteViews.chip(this, v + " min", v == current, Symbiote.COLONY);
            chips[i].setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View view) {
                    for (int k = 0; k < values.length; k++) SymbioteViews.styleChip(MainActivity.this, chips[k], values[k] == v, Symbiote.COLONY);
                    pick.picked(v);
                }
            });
            row.addView(chips[i], SymbioteViews.margins(this, SymbioteViews.lp(WRAP, WRAP), 0, 0, 8, 0));
        }
        return row;
    }
}
