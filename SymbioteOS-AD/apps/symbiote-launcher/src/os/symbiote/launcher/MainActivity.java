package os.symbiote.launcher;

import android.app.Activity;
import android.app.AlarmManager;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.StatFs;
import android.provider.MediaStore;
import android.provider.Settings;
import android.provider.Telephony;
import android.text.Editable;
import android.text.TextUtils;
import android.text.TextWatcher;
import android.text.format.DateFormat;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.AdapterView;
import android.widget.BaseAdapter;
import android.webkit.ValueCallback;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.GridView;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.ScrollView;
import android.widget.TextClock;
import android.widget.TextView;
import android.widget.Toast;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;

/**
 * Remora launcher: the home screen for Remora, the phone in The Hive.
 * Three slides, swiped left to right: a home screen (big clock, two small widgets, the vault's apps
 * and a dock), a dashboard of cards (tailnet, battery, storage, next alarm, vault, quick capture,
 * Remora apps) and Nucleus, the pocket version of Symbiote Nucleus for the Work/Personal vault
 * (Notes, Missions, Capture, Schedule, Settings), bundled as local web files in a WebView.
 * The app list opens over the slides from the dock or the search bar.
 * Styled to the SymbioteOS brand kit: dark first, each vault on its own black variant, gold only
 * for the membrane (the private network) and warnings.
 * Only the Symbiote Colony and Work/Personal vaults live here; the Symbiote OS vault stays off the phone.
 * The launcher has no INTERNET permission and keeps everything on the phone.
 */
public class MainActivity extends Activity {

    // SymbioteOS brand system: dark foundation plus one colour per vault and gold for the Hostcore.
    static final int VOID = 0xff070709, SURFACE = 0xff101014, RAISED = 0xff1A1A21, LINE = 0xff2A2A33,
            WORK = 0xffF08A24, COLONY = 0xffE24A4A, GOLD = 0xffF2C230,
            INK = 0xffF3EFF8, MUTED = 0xffA9A3B5;

    static final int VAULTS = 2, PAGES = 3;
    static final String[] VAULT_NAMES = {"Symbiote Colony", "Work/Personal"};
    /** Each vault: bright, deep and black variant, from the brand kit (Symbiote Colony red, Work/Personal orange). */
    static final int[] VAULT_COLORS = {COLONY, WORK};
    static final int[] VAULT_DEEP = {0xff6E1A1A, 0xff6A3A0A};
    static final int[] VAULT_BLACK = {0xff1A0909, 0xff1A1006};
    static int vaultColor(int v) { return VAULT_COLORS[(v - 1) % VAULTS]; }
    static int vaultDeep(int v) { return VAULT_DEEP[(v - 1) % VAULTS]; }
    static int vaultBlack(int v) { return VAULT_BLACK[(v - 1) % VAULTS]; }
    static int alpha(int c, int a) { return (c & 0x00ffffff) | (a << 24); }
    /** Labels and system text use a monospace face; the big clock a light sans. */
    static final Typeface MONO = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD);
    static final Typeface LIGHT = Typeface.create("sans-serif-light", Typeface.NORMAL);

    /** Every Symbiote phone app's package starts with this, so an app added to the suite later needs no change here. */
    static final String SYMBIOTE = "os.symbiote.";
    /** Symbiote apps that belong to Work/Personal; the others start out in Symbiote Colony. */
    static final String[] WORK_APPS = {"os.symbiote.toxin"};

    /** Apps that belong to the phone side of SymbioteOS, listed under "Remora" in the app list and on the dashboard. */
    static final String[] REMORA_PACKAGES = {SYMBIOTE, "me.toxin.", "md.obsidian", "com.tailscale.ipn",
            "me.proton.android.mail", "ch.protonmail.android",
            "me.proton.android.drive", "me.proton.android.calendar", "com.protonvpn.android",
            "com.github.catfriend1.syncthingandroid", "com.nutomic.syncthingandroid"};

    static class Entry {
        /** shortLabel is for the tight spots (vault grid, dashboard row), where "Symbiote " would crowd out the name. */
        String key, label, shortLabel, pkg;
        ComponentName component;
        Drawable icon;
        boolean remora;
    }

    SharedPreferences prefs;
    final List<Entry> apps = new ArrayList<Entry>();
    final HashMap<String, Entry> byKey = new HashMap<String, Entry>();
    int vault = 1, page = 0;
    float dp;

    FrameLayout frame;
    Pager pager;
    LinearLayout home, wsBar, dock, remoraRow;
    FrameLayout drawer;
    View dash;
    LinearLayout nucleusPage;
    WebView nucleus;
    boolean nucleusLoaded;
    ValueCallback<Uri[]> fileCallback;
    String pendingSaveContent;
    static final int REQ_FILES = 41, REQ_SAVE = 42;
    static final String POCKET = "file:///android_asset/pocket/index.html";
    TextView vpnPill, battery, greet, alarmSmall, storageSmall, emptyHint, dashOs;
    TextView dVpn, dVpnSub, dBat, dSto, dAlarm, dVault;
    View dBatFill, dStoFill;
    /** One row of page dots on each slide. */
    final List<View[]> dotRows = new ArrayList<View[]>();
    GridView grid;
    EditText search;
    ListView menuList;
    final List<Entry> gridItems = new ArrayList<Entry>();
    final List<Object> menuRows = new ArrayList<Object>(); // String = section header, Entry = app
    /** Sideways scrolling rows: a swipe that starts on one of these scrolls the row, not the page. */
    final List<HorizontalScrollView> rows = new ArrayList<HorizontalScrollView>();
    GridAdapter gridAdapter;
    MenuAdapter menuAdapter;
    ConnectivityManager cm;
    ConnectivityManager.NetworkCallback netCb;
    final Handler ui = new Handler(Looper.getMainLooper());
    int batteryPct = -1;
    boolean charging;

    final BroadcastReceiver packagesChanged = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) { loadApps(); placeNewApps(); refreshAll(); }
    };
    final BroadcastReceiver batteryChanged = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) { showBattery(i); }
    };
    final Runnable minute = new Runnable() {
        @Override public void run() { showGreeting(); showAlarm(); showStorage(); ui.postDelayed(this, 60000); }
    };

    // ---------------------------------------------------------------- lifecycle

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        dp = getResources().getDisplayMetrics().density;
        prefs = getSharedPreferences("symbiote", MODE_PRIVATE);
        vault = Math.max(1, Math.min(VAULTS, prefs.getInt("workspace", 1)));
        cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        buildUi();
        loadApps();
        firstRun();
        placeNewApps();
        refreshAll();

        IntentFilter pf = new IntentFilter();
        pf.addAction(Intent.ACTION_PACKAGE_ADDED);
        pf.addAction(Intent.ACTION_PACKAGE_REMOVED);
        pf.addAction(Intent.ACTION_PACKAGE_CHANGED);
        pf.addAction(Intent.ACTION_PACKAGE_REPLACED);
        pf.addDataScheme("package");
        registerReceiver(packagesChanged, pf);
        showBattery(registerReceiver(batteryChanged, new IntentFilter(Intent.ACTION_BATTERY_CHANGED)));

        netCb = new ConnectivityManager.NetworkCallback() {
            @Override public void onAvailable(Network n) { postVpn(); }
            @Override public void onLost(Network n) { postVpn(); }
            @Override public void onCapabilitiesChanged(Network n, NetworkCapabilities c) { postVpn(); }
        };
        try {
            cm.registerNetworkCallback(new NetworkRequest.Builder()
                    .removeCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN).build(), netCb);
        } catch (Exception e) { netCb = null; }
    }

    @Override protected void onResume() {
        super.onResume();
        showVpn();
        ui.removeCallbacks(minute);
        minute.run();
    }

    @Override protected void onPause() { ui.removeCallbacks(minute); super.onPause(); }

    @Override protected void onDestroy() {
        try { unregisterReceiver(packagesChanged); } catch (Exception e) { }
        try { unregisterReceiver(batteryChanged); } catch (Exception e) { }
        if (netCb != null) try { cm.unregisterNetworkCallback(netCb); } catch (Exception e) { }
        super.onDestroy();
    }

    /** Pressing Home while on the launcher goes back to the home slide. */
    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        closeDrawer();
        setPage(0, true);
    }

    @Override public void onBackPressed() {
        if (isDrawerOpen()) closeDrawer(); else if (page != 0) setPage(0, true);
    }

    // ---------------------------------------------------------------- helpers

    int px(float v) { return Math.round(v * dp); }

    GradientDrawable round(int color, float radiusDp, int strokeColor) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(px(radiusDp));
        if (strokeColor != 0) g.setStroke(px(1), strokeColor);
        return g;
    }

    TextView text(String s, float sp, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    TextView label(String s, int color) {
        TextView t = text(s, 10, color, true);
        t.setTypeface(MONO);
        t.setLetterSpacing(0.08f);
        return t;
    }

    LinearLayout vbox() { LinearLayout l = new LinearLayout(this); l.setOrientation(LinearLayout.VERTICAL); return l; }

    LinearLayout.LayoutParams lp(int w, int h, float weight) { return new LinearLayout.LayoutParams(w, h, weight); }

    /** An app icon on a dark plate, the Remora icon style. */
    ImageView plate(Drawable icon, int sizeDp, int stroke) {
        ImageView iv = new ImageView(this);
        iv.setImageDrawable(icon);
        iv.setScaleType(ImageView.ScaleType.FIT_CENTER);
        int pad = px(sizeDp * 0.16f);
        iv.setPadding(pad, pad, pad, pad);
        iv.setBackground(round(RAISED, sizeDp * 0.3f, stroke));
        return iv;
    }

    // ---------------------------------------------------------------- layout

    void buildUi() {
        frame = new FrameLayout(this);
        // Insets go on the root once. (0.4 set them on each slide, and only the first slide got them,
        // so the dashboard and the app drawer ran under the status bar.)
        frame.setFitsSystemWindows(true);
        pager = new Pager(this);
        home = buildHome();
        dash = buildDash();
        nucleusPage = buildNucleus();
        pager.addView(home, new FrameLayout.LayoutParams(-1, -1));
        pager.addView(dash, new FrameLayout.LayoutParams(-1, -1));
        pager.addView(nucleusPage, new FrameLayout.LayoutParams(-1, -1));
        frame.addView(pager, new FrameLayout.LayoutParams(-1, -1));
        drawer = buildDrawer();
        frame.addView(drawer, new FrameLayout.LayoutParams(-1, -1));
        setContentView(frame);
        applyBackground();
    }

    LinearLayout buildHome() {
        LinearLayout h = vbox();
        h.setPadding(px(18), px(10), px(18), px(8));

        // Top row: vault chips | VPN pill + battery
        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        wsBar = new LinearLayout(this);
        top.addView(wsBar, lp(0, -2, 1));
        vpnPill = label("VPN OFF", MUTED);
        vpnPill.setPadding(px(10), px(4), px(10), px(4));
        vpnPill.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { openTailnet(); }
        });
        top.addView(vpnPill);
        battery = label("", MUTED);
        battery.setPadding(px(10), 0, 0, 0);
        top.addView(battery);
        h.addView(top, lp(-1, -2, 0));

        // Big clock, date and greeting
        TextClock clock = new TextClock(this);
        clock.setFormat12Hour("h:mm");
        clock.setFormat24Hour("HH:mm");
        clock.setTextColor(INK);
        clock.setTextSize(TypedValue.COMPLEX_UNIT_SP, 76);
        clock.setTypeface(LIGHT);
        clock.setIncludeFontPadding(false);
        clock.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { openClockApp(); }
        });
        LinearLayout.LayoutParams clp = lp(-2, -2, 0);
        clp.topMargin = px(26);
        h.addView(clock, clp);
        TextClock date = new TextClock(this);
        // The phone's own order for weekday, month and day (0.4 always used the US order).
        String dpat = DateFormat.getBestDateTimePattern(Locale.getDefault(), "EEEEMMMMd");
        date.setFormat12Hour(dpat);
        date.setFormat24Hour(dpat);
        date.setTextColor(INK);
        date.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        h.addView(date);
        greet = label("", COLONY);
        greet.setPadding(0, px(6), 0, 0);
        h.addView(greet);

        // Search bar: opens the app list with the keyboard up
        TextView sb = text("Search apps", 15, MUTED, false);
        sb.setPadding(px(16), px(12), px(16), px(12));
        sb.setBackground(round(RAISED, 14, LINE));
        sb.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { openApps(true); }
        });
        LinearLayout.LayoutParams sbl = lp(-1, -2, 0);
        sbl.topMargin = px(20);
        h.addView(sb, sbl);

        // Two small widgets: next alarm and free storage
        LinearLayout wid = new LinearLayout(this);
        LinearLayout a = vbox(), s = vbox();
        alarmSmall = text("", 15, INK, true);
        storageSmall = text("", 15, INK, true);
        widget(a, "NEXT ALARM", alarmSmall);
        widget(s, "STORAGE FREE", storageSmall);
        a.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { openClockApp(); }
        });
        LinearLayout.LayoutParams wl = lp(0, -2, 1);
        wl.rightMargin = px(10);
        wid.addView(a, wl);
        wid.addView(s, lp(0, -2, 1));
        LinearLayout.LayoutParams wdl = lp(-1, -2, 0);
        wdl.topMargin = px(12);
        h.addView(wid, wdl);

        // The vault's apps
        grid = new GridView(this);
        grid.setNumColumns(4);
        grid.setVerticalSpacing(px(16));
        grid.setStretchMode(GridView.STRETCH_COLUMN_WIDTH);
        grid.setPadding(0, px(20), 0, px(8));
        grid.setClipToPadding(false);
        grid.setSelector(new android.graphics.drawable.ColorDrawable(0));
        gridAdapter = new GridAdapter();
        grid.setAdapter(gridAdapter);
        grid.setOnItemClickListener(new AdapterView.OnItemClickListener() {
            @Override public void onItemClick(AdapterView<?> p, View v, int pos, long id) { open(gridItems.get(pos)); }
        });
        grid.setOnItemLongClickListener(new AdapterView.OnItemLongClickListener() {
            @Override public boolean onItemLongClick(AdapterView<?> p, View v, int pos, long id) {
                appMenu(gridItems.get(pos)); return true;
            }
        });
        FrameLayout gridBox = new FrameLayout(this);
        gridBox.addView(grid, new FrameLayout.LayoutParams(-1, -1));
        emptyHint = text("", 13, MUTED, false);
        emptyHint.setGravity(Gravity.CENTER);
        emptyHint.setPadding(px(24), 0, px(24), 0);
        gridBox.addView(emptyHint, new FrameLayout.LayoutParams(-1, -1));
        h.addView(gridBox, lp(-1, 0, 1));

        h.addView(dotsRow(), lp(-1, -2, 0));

        // Dock: the all-apps button, then pinned apps
        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(px(8), px(8), px(8), px(8));
        bar.setBackground(round(alpha(SURFACE, 0xee), 22, LINE));
        ImageView start = new ImageView(this);
        start.setImageDrawable(markDrawable());
        start.setContentDescription("All apps");
        start.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { openApps(false); }
        });
        start.setOnLongClickListener(new View.OnLongClickListener() {
            @Override public boolean onLongClick(View v) { settingsDialog(); return true; }
        });
        bar.addView(start, new LinearLayout.LayoutParams(px(48), px(48)));
        HorizontalScrollView hs = new HorizontalScrollView(this);
        hs.setHorizontalScrollBarEnabled(false);
        dock = new LinearLayout(this);
        dock.setGravity(Gravity.CENTER_VERTICAL);
        hs.addView(dock);
        rows.add(hs);
        bar.addView(hs, lp(0, -2, 1));
        LinearLayout.LayoutParams bl = lp(-1, -2, 0);
        bl.topMargin = px(6);
        h.addView(bar, bl);
        return h;
    }

    void widget(LinearLayout box, String title, TextView value) {
        box.setBackground(round(alpha(RAISED, 0xcc), 14, LINE));
        box.setPadding(px(14), px(10), px(14), px(12));
        box.addView(label(title, MUTED));
        value.setPadding(0, px(4), 0, 0);
        value.setSingleLine(true);
        box.addView(value);
    }

    static final String[] PAGE_NAMES = {"Home", "Dashboard", "Nucleus"};

    /** Page dots. Each dot sits in a 32dp tap target (0.4's 7dp dots were too small to hit). */
    LinearLayout dotsRow() {
        LinearLayout row = new LinearLayout(this);
        row.setGravity(Gravity.CENTER);
        View[] into = new View[PAGES];
        for (int k = 0; k < PAGES; k++) {
            final int p = k;
            FrameLayout hit = new FrameLayout(this);
            hit.setContentDescription(PAGE_NAMES[k]);
            hit.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) { setPage(p, true); }
            });
            View d = new View(this);
            hit.addView(d, new FrameLayout.LayoutParams(px(7), px(7), Gravity.CENTER));
            row.addView(hit, new LinearLayout.LayoutParams(px(32), px(32)));
            into[k] = d;
        }
        dotRows.add(into);
        return row;
    }

    View buildDash() {
        LinearLayout outer = vbox();
        ScrollView sv = new ScrollView(this);
        sv.setVerticalScrollBarEnabled(false);
        LinearLayout d = vbox();
        d.setPadding(px(18), px(14), px(18), px(12));
        sv.addView(d);

        LinearLayout head = new LinearLayout(this);
        head.setGravity(Gravity.BOTTOM);
        TextView t1 = text("Remo", 26, INK, true);
        dashOs = text("ra", 26, COLONY, true);
        head.addView(t1);
        head.addView(dashOs, lp(0, -2, 1));
        TextView sub = label("DASHBOARD", MUTED);
        sub.setPadding(0, 0, 0, px(5));
        head.addView(sub);
        d.addView(head);

        // Tailnet (wide)
        LinearLayout tn = card(d, "TAILNET", true);
        dVpn = text("", 22, INK, true);
        dVpnSub = text("", 13, MUTED, false);
        tn.addView(dVpn);
        tn.addView(dVpnSub);
        tn.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { openTailnet(); }
        });

        // Battery | Storage
        LinearLayout r1 = row(d);
        LinearLayout bc = card(r1, "BATTERY", false);
        dBat = text("", 26, INK, true);
        bc.addView(dBat);
        dBatFill = meter(bc);
        LinearLayout sc = card(r1, "STORAGE FREE", false);
        dSto = text("", 26, INK, true);
        sc.addView(dSto);
        dStoFill = meter(sc);

        // Next alarm | Vault
        LinearLayout r2 = row(d);
        LinearLayout ac = card(r2, "NEXT ALARM", false);
        dAlarm = text("", 18, INK, true);
        ac.addView(dAlarm);
        ac.addView(text("Tap for alarms", 12, MUTED, false));
        ac.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { openClockApp(); }
        });
        LinearLayout vc = card(r2, "VAULT", false);
        dVault = text("", 18, INK, true);
        vc.addView(dVault);
        vc.addView(text("Tap to switch", 12, MUTED, false));
        vc.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { setVault(vault % VAULTS + 1); }
        });

        // Quick capture (wide)
        LinearLayout qc = card(d, "QUICK CAPTURE", true);
        LinearLayout chips = new LinearLayout(this);
        chips.setPadding(0, px(6), 0, 0);
        chip(chips, "Note", new Runnable() { public void run() { nucleusTab("capture"); } });
        chip(chips, "Photo", new Runnable() { public void run() { openWith("os.symbiote.camera", MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA); } });
        chip(chips, "Voice", new Runnable() { public void run() { openWith("os.symbiote.recorder", MediaStore.Audio.Media.RECORD_SOUND_ACTION); } });
        chip(chips, "Alarm", new Runnable() { public void run() { openClockApp(); } });
        chip(chips, "Search", new Runnable() { public void run() { openApps(true); } });
        HorizontalScrollView chs = new HorizontalScrollView(this);
        chs.setHorizontalScrollBarEnabled(false);
        chs.addView(chips);
        rows.add(chs);
        qc.addView(chs);

        // Remora apps (wide)
        LinearLayout ta = card(d, "REMORA APPS", true);
        HorizontalScrollView ths = new HorizontalScrollView(this);
        ths.setHorizontalScrollBarEnabled(false);
        remoraRow = new LinearLayout(this);
        remoraRow.setPadding(0, px(8), 0, 0);
        ths.addView(remoraRow);
        rows.add(ths);
        ta.addView(ths);

        outer.addView(sv, lp(-1, 0, 1));
        outer.addView(dotsRow(), lp(-1, -2, 0));
        return outer;
    }

    LinearLayout row(LinearLayout parent) {
        LinearLayout r = new LinearLayout(this);
        LinearLayout.LayoutParams l = lp(-1, -2, 0);
        l.topMargin = px(10);
        parent.addView(r, l);
        return r;
    }

    LinearLayout card(LinearLayout parent, String title, boolean wide) {
        LinearLayout c = vbox();
        c.setBackground(round(RAISED, 16, LINE));
        c.setPadding(px(14), px(12), px(14), px(14));
        // Gold is kept for the membrane and warnings, so card titles are muted.
        c.addView(label(title, MUTED));
        LinearLayout.LayoutParams l;
        if (wide) { l = lp(-1, -2, 0); l.topMargin = px(14); }
        else {
            l = lp(0, -2, 1);
            if (parent.getChildCount() > 0) l.leftMargin = px(10);
        }
        parent.addView(c, l);
        return c;
    }

    View meter(LinearLayout card) {
        FrameLayout track = new FrameLayout(this);
        track.setBackground(round(LINE, 3, 0));
        View fill = new View(this);
        track.addView(fill, new FrameLayout.LayoutParams(0, -1));
        LinearLayout.LayoutParams l = lp(-1, px(6), 0);
        l.topMargin = px(8);
        card.addView(track, l);
        return fill;
    }

    void setMeter(final View fill, final float frac, int color) {
        fill.setBackground(round(color, 3, 0));
        final View track = (View) fill.getParent();
        track.post(new Runnable() {
            @Override public void run() {
                ViewGroup.LayoutParams l = fill.getLayoutParams();
                l.width = Math.round(track.getWidth() * Math.max(0f, Math.min(1f, frac)));
                fill.setLayoutParams(l);
            }
        });
    }

    void chip(LinearLayout row, String name, final Runnable r) {
        TextView c = text(name, 13, INK, true);
        c.setPadding(px(14), px(7), px(14), px(7));
        c.setBackground(round(SURFACE, 16, LINE));
        c.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { r.run(); }
        });
        LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(-2, -2);
        l.rightMargin = px(8);
        row.addView(c, l);
    }

    /** The third slide: Nucleus Pocket, the phone side of Symbiote Nucleus, loaded on first visit. */
    LinearLayout buildNucleus() {
        LinearLayout p = vbox();
        nucleus = new WebView(this);
        nucleus.setBackgroundColor(VAULT_BLACK[1]);
        WebSettings ws = nucleus.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);           // Pocket keeps its notes, missions and schedule here
        ws.setAllowFileAccess(true);             // only to read the bundled pages under android_asset
        ws.setAllowContentAccess(false);
        ws.setAllowFileAccessFromFileURLs(false);
        ws.setAllowUniversalAccessFromFileURLs(false);
        ws.setGeolocationEnabled(false);
        ws.setSaveFormData(false);
        ws.setCacheMode(WebSettings.LOAD_NO_CACHE);
        nucleus.addJavascriptInterface(new PocketBridge(), "RemoraPocket");
        nucleus.setWebViewClient(new WebViewClient() {
            // Nucleus never leaves its bundled pages: links out are refused, not opened.
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return !isPocketUrl(url); }
        });
        nucleus.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(i, REQ_FILES); }
                catch (ActivityNotFoundException e) { fileCallback = null; return false; }
                return true;
            }
        });
        p.addView(nucleus, lp(-1, 0, 1));
        p.addView(dotsRow(), lp(-1, -2, 0));
        return p;
    }

    static boolean isPocketUrl(String url) { return url != null && url.startsWith("file:///android_asset/pocket/"); }

    /** What Nucleus's page may ask of Android: only to save a file it made, to a place the user picks. */
    class PocketBridge {
        @JavascriptInterface public void save(final String filename, final String content, final String mime) {
            ui.post(new Runnable() {
                @Override public void run() {
                    pendingSaveContent = content;
                    Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType(mime == null || mime.length() == 0 ? "application/octet-stream" : mime);
                    i.putExtra(Intent.EXTRA_TITLE, filename.replaceAll("[\\\\/:*?\"<>|]", "_"));
                    try { startActivityForResult(i, REQ_SAVE); }
                    catch (ActivityNotFoundException e) {
                        pendingSaveContent = null;
                        Toast.makeText(MainActivity.this, "Nothing on this phone can save files.", Toast.LENGTH_SHORT).show();
                    }
                }
            });
        }
    }

    @Override protected void onActivityResult(int req, int result, Intent data) {
        super.onActivityResult(req, result, data);
        if (req == REQ_FILES) {
            if (fileCallback == null) return;
            Uri[] picked = null;
            if (result == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    picked = new Uri[data.getClipData().getItemCount()];
                    for (int k = 0; k < picked.length; k++) picked[k] = data.getClipData().getItemAt(k).getUri();
                } else if (data.getData() != null) picked = new Uri[]{data.getData()};
            }
            fileCallback.onReceiveValue(picked);
            fileCallback = null;
        } else if (req == REQ_SAVE) {
            String content = pendingSaveContent;
            pendingSaveContent = null;
            if (result != RESULT_OK || data == null || data.getData() == null || content == null) return;
            java.io.OutputStream out = null;
            try {
                out = getContentResolver().openOutputStream(data.getData());
                out.write(content.getBytes("UTF-8"));
                Toast.makeText(this, "Saved.", Toast.LENGTH_SHORT).show();
            } catch (Exception e) {
                Toast.makeText(this, "That didn't save.", Toast.LENGTH_SHORT).show();
            } finally {
                if (out != null) try { out.close(); } catch (Exception e) { }
            }
        }
    }

    void loadNucleus() {
        if (nucleusLoaded) return;
        nucleusLoaded = true;
        nucleus.loadUrl(POCKET);
    }

    /** The app list, over the slides: every app, Remora apps first, with a search box. */
    FrameLayout buildDrawer() {
        FrameLayout f = new FrameLayout(this);
        f.setBackgroundColor(alpha(VOID, 0xf5));
        f.setVisibility(View.GONE);
        f.setClickable(true);
        LinearLayout p = vbox();
        p.setPadding(px(16), px(12), px(16), px(8));
        LinearLayout head = new LinearLayout(this);
        head.setGravity(Gravity.CENTER_VERTICAL);
        head.addView(text("Apps", 26, INK, true), lp(0, -2, 1));
        TextView gear = label("SETTINGS", MUTED);
        gear.setPadding(px(10), px(8), px(10), px(8));
        gear.setBackground(round(RAISED, 12, LINE));
        gear.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { settingsDialog(); }
        });
        head.addView(gear);
        p.addView(head);
        search = new EditText(this);
        search.setHint("Search apps");
        search.setHintTextColor(MUTED);
        search.setTextColor(INK);
        search.setSingleLine(true);
        search.setImeOptions(EditorInfo.IME_ACTION_GO);
        search.setBackground(round(RAISED, 14, LINE));
        search.setPadding(px(16), px(11), px(16), px(11));
        search.addTextChangedListener(new TextWatcher() {
            public void beforeTextChanged(CharSequence s, int a, int b, int c) { }
            public void onTextChanged(CharSequence s, int a, int b, int c) { }
            public void afterTextChanged(Editable e) { fillMenu(); }
        });
        search.setOnEditorActionListener(new TextView.OnEditorActionListener() {
            @Override public boolean onEditorAction(TextView v, int id, KeyEvent e) {
                for (Object o : menuRows) if (o instanceof Entry) { open((Entry) o); return true; }
                return true;
            }
        });
        LinearLayout.LayoutParams sl = lp(-1, -2, 0);
        sl.topMargin = px(12);
        p.addView(search, sl);
        TextView hint = text("Long-press an app to pin it to a vault or the dock.", 11, MUTED, false);
        hint.setPadding(px(2), px(8), px(2), px(4));
        p.addView(hint);
        menuList = new ListView(this);
        menuList.setDivider(null);
        menuList.setSelector(new android.graphics.drawable.ColorDrawable(alpha(COLONY, 0x22)));
        menuAdapter = new MenuAdapter();
        menuList.setAdapter(menuAdapter);
        menuList.setOnItemClickListener(new AdapterView.OnItemClickListener() {
            @Override public void onItemClick(AdapterView<?> a, View v, int pos, long id) {
                Object o = menuRows.get(pos);
                if (o instanceof Entry) open((Entry) o);
            }
        });
        menuList.setOnItemLongClickListener(new AdapterView.OnItemLongClickListener() {
            @Override public boolean onItemLongClick(AdapterView<?> a, View v, int pos, long id) {
                Object o = menuRows.get(pos);
                if (o instanceof Entry) appMenu((Entry) o);
                return true;
            }
        });
        p.addView(menuList, lp(-1, 0, 1));
        f.addView(p, new FrameLayout.LayoutParams(-1, -1));
        return f;
    }

    /** Three slides side by side: drag or swipe sideways to move between them. */
    class Pager extends FrameLayout {
        float downX, downY, dx;
        boolean onRow;
        final int slop;

        boolean startsOnScrollingRow(MotionEvent e) {
            android.graphics.Rect r = new android.graphics.Rect();
            for (HorizontalScrollView h : rows) {
                if (!h.isShown() || !h.getGlobalVisibleRect(r)) continue;
                if (!(h.canScrollHorizontally(1) || h.canScrollHorizontally(-1))) continue;
                if (r.contains((int) e.getRawX(), (int) e.getRawY())) return true;
            }
            return false;
        }

        Pager(Context c) { super(c); slop = ViewConfiguration.get(c).getScaledTouchSlop(); }

        @Override protected void onLayout(boolean changed, int l, int t, int r, int b) {
            super.onLayout(changed, l, t, r, b);
            place(0);
        }

        void place(float offset) {
            int w = getWidth();
            if (w == 0) return;
            for (int k = 0; k < getChildCount(); k++) getChildAt(k).setTranslationX((k - page) * w + offset);
        }

        @Override public boolean onInterceptTouchEvent(MotionEvent e) {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    downX = e.getX(); downY = e.getY(); dx = 0;
                    onRow = startsOnScrollingRow(e);
                    return false;
                case MotionEvent.ACTION_MOVE:
                    if (onRow) return false;
                    float mx = e.getX() - downX, my = e.getY() - downY;
                    return Math.abs(mx) > slop * 2 && Math.abs(mx) > Math.abs(my) * 1.5f;
                default:
                    return false;
            }
        }

        @Override public boolean onTouchEvent(MotionEvent e) {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    downX = e.getX(); downY = e.getY(); dx = 0;
                    return true;
                case MotionEvent.ACTION_MOVE:
                    dx = e.getX() - downX;
                    if (page == 0) dx = Math.min(0, dx);
                    if (page == PAGES - 1) dx = Math.max(0, dx);
                    place(dx);
                    return true;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    int target = page;
                    if (Math.abs(dx) > getWidth() / 5f) target = dx < 0 ? page + 1 : page - 1;
                    setPage(target, true);
                    return true;
                default:
                    return super.onTouchEvent(e);
            }
        }
    }

    void setPage(int p, boolean animate) {
        page = Math.max(0, Math.min(PAGES - 1, p));
        hideKeyboard();
        if (page == 2) loadNucleus();
        int w = pager.getWidth();
        if (animate && w > 0) {
            for (int k = 0; k < pager.getChildCount(); k++)
                pager.getChildAt(k).animate().translationX((k - page) * w).setDuration(180).start();
        } else pager.place(0);
        showDots();
        if (page == 1) { showStorage(); showAlarm(); }
    }

    void showDots() {
        for (View[] row : dotRows)
            for (int k = 0; k < row.length; k++)
                row[k].setBackground(round(k == page ? vaultColor(vault) : LINE, 4, 0));
    }

    // ---------------------------------------------------------------- apps

    void loadApps() {
        apps.clear();
        byKey.clear();
        PackageManager pm = getPackageManager();
        Intent i = new Intent(Intent.ACTION_MAIN);
        i.addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> list = pm.queryIntentActivities(i, 0);
        HashMap<String, Integer> icons = new HashMap<String, Integer>();
        for (ResolveInfo r : list) {
            Integer n = icons.get(r.activityInfo.packageName);
            icons.put(r.activityInfo.packageName, n == null ? 1 : n + 1);
        }
        for (ResolveInfo r : list) {
            if (getPackageName().equals(r.activityInfo.packageName)) continue;
            Entry e = new Entry();
            e.pkg = r.activityInfo.packageName;
            e.component = new ComponentName(e.pkg, r.activityInfo.name);
            e.key = e.component.flattenToShortString();
            CharSequence l = r.loadLabel(pm);
            // Some Symbiote apps name their main screen "Camera" and others "Symbiote Clock"; the app's own name is alike for all.
            if (e.pkg.startsWith(SYMBIOTE) && icons.get(e.pkg) == 1) {
                CharSequence al = r.activityInfo.applicationInfo == null ? null : r.activityInfo.applicationInfo.loadLabel(pm);
                if (al != null && al.length() > 0) l = al;
            }
            e.label = l == null ? e.pkg : l.toString();
            e.shortLabel = shortLabel(e.pkg, e.label);
            try { e.icon = r.loadIcon(pm); } catch (Exception ex) { e.icon = null; }
            e.remora = isRemoraPackage(e.pkg);
            apps.add(e);
        }
        Collections.sort(apps, new Comparator<Entry>() {
            @Override public int compare(Entry a, Entry b) { return a.label.compareToIgnoreCase(b.label); }
        });
        for (Entry e : apps) byKey.put(e.key, e);
    }

    static boolean isRemoraPackage(String pkg) {
        for (String p : REMORA_PACKAGES) if (pkg.equals(p) || (p.endsWith(".") && pkg.startsWith(p))) return true;
        return false;
    }

    /** "Symbiote Clock" is "Clock" where space is tight; other apps keep their name. */
    static String shortLabel(String pkg, String label) {
        String p = "Symbiote ";
        return pkg.startsWith(SYMBIOTE) && label.startsWith(p) && label.length() > p.length() ? label.substring(p.length()) : label;
    }

    void open(Entry e) {
        closeDrawer();
        Intent i = new Intent(Intent.ACTION_MAIN);
        i.addCategory(Intent.CATEGORY_LAUNCHER);
        i.setComponent(e.component);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
        startSafely(i);
    }

    boolean launchPackage(String pkg) {
        Intent i = getPackageManager().getLaunchIntentForPackage(pkg);
        if (i == null) return false;
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return startSafely(i);
    }

    boolean startSafely(Intent i) {
        try { startActivity(i); return true; }
        catch (ActivityNotFoundException ex) { Toast.makeText(this, "Nothing on this phone can open that.", Toast.LENGTH_SHORT).show(); }
        catch (SecurityException ex) { Toast.makeText(this, "Android didn't allow that.", Toast.LENGTH_SHORT).show(); }
        return false;
    }

    void openClockApp() {
        openWith("os.symbiote.clock", android.provider.AlarmClock.ACTION_SHOW_ALARMS);
    }

    /** Does an everyday action with the suite's own app when it is installed, so Android doesn't ask which app each
     *  time. If you set another app as the default for that action, yours is used; without the suite app, Android decides. */
    void openWith(String pkg, String action) {
        PackageManager pm = getPackageManager();
        Intent i = new Intent(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        boolean ours = pm.resolveActivity(new Intent(i).setPackage(pkg), PackageManager.MATCH_DEFAULT_ONLY) != null;
        if (!ours) {
            // Not installed, or installed without this action (Symbiote Recorder): then just open the app.
            if (!launchPackage(pkg)) startSafely(i);
            return;
        }
        ResolveInfo chosen = pm.resolveActivity(i, PackageManager.MATCH_DEFAULT_ONLY);
        boolean otherDefault = false;
        // When nothing is set as the default, Android answers with its own chooser, which is not one of the apps below.
        if (chosen != null && chosen.activityInfo != null && !pkg.equals(chosen.activityInfo.packageName))
            for (ResolveInfo r : pm.queryIntentActivities(i, PackageManager.MATCH_DEFAULT_ONLY))
                if (r.activityInfo != null && r.activityInfo.packageName.equals(chosen.activityInfo.packageName)) otherDefault = true;
        startSafely(otherDefault ? i : i.setPackage(pkg));
    }

    void openTailnet() {
        if (!launchPackage("com.tailscale.ipn")) startSafely(new Intent("android.settings.VPN_SETTINGS"));
    }

    /** Opens a Nucleus tab (notes, missions, capture, schedule or settings) on the third slide. */
    void nucleusTab(final String tab) {
        setPage(2, true);
        final String js = "(function(){var b=document.querySelector('.tab[data-tab=\\'" + tab + "\\']');if(b)b.click();})()";
        // On first visit the page is still loading, so wait for it before switching tabs.
        nucleus.postDelayed(new Runnable() {
            @Override public void run() { nucleus.evaluateJavascript(js, null); }
        }, 400);
    }

    // ---------------------------------------------------------------- pins

    List<String> readList(String name) {
        List<String> out = new ArrayList<String>();
        String v = prefs.getString(name, "");
        for (String s : v.split("\n")) if (s.length() > 0 && !out.contains(s)) out.add(s);
        return out;
    }

    void writeList(String name, List<String> l) {
        StringBuilder sb = new StringBuilder();
        for (String s : l) { if (sb.length() > 0) sb.append('\n'); sb.append(s); }
        prefs.edit().putString(name, sb.toString()).apply();
    }

    String vaultKey(int n) { return "desktop_" + n; }

    static int homeVault(String pkg) {
        for (String w : WORK_APPS) if (w.equals(pkg)) return 2;
        return 1;
    }

    /** Pins each Symbiote app to its vault the first time it shows up, whether it was there before this update or gets
     *  installed later. Each app is placed only once, so one you unpin or move stays where you put it. */
    void placeNewApps() {
        List<String> placed = readList("placed");
        boolean changed = false;
        for (Entry e : apps) {
            if (!e.pkg.startsWith(SYMBIOTE) || placed.contains(e.pkg)) continue;
            placed.add(e.pkg);
            changed = true;
            boolean pinned = readList("dock").contains(e.key);
            for (int w = 1; w <= VAULTS; w++) pinned |= readList(vaultKey(w)).contains(e.key);
            if (pinned) continue;
            List<String> l = readList(vaultKey(homeVault(e.pkg)));
            l.add(e.key);
            writeList(vaultKey(homeVault(e.pkg)), l);
        }
        if (changed) writeList("placed", placed);
    }

    /** First run: other Remora apps in the Symbiote Colony vault, everyday apps in the dock. placeNewApps() then adds the Symbiote apps. */
    void firstRun() {
        if (prefs.getBoolean("set_up", false)) return;
        List<String> v1 = new ArrayList<String>();
        for (Entry e : apps) if (e.remora && !e.pkg.startsWith(SYMBIOTE) && !v1.contains(e.key)) v1.add(e.key);
        writeList(vaultKey(1), v1);
        List<String> dockList = new ArrayList<String>();
        addDefault(dockList, new Intent(Intent.ACTION_DIAL));
        String sms = null;
        try { sms = Telephony.Sms.getDefaultSmsPackage(this); } catch (Exception e) { }
        if (sms != null) {
            Intent si = getPackageManager().getLaunchIntentForPackage(sms);
            if (si != null && si.getComponent() != null) addKey(dockList, si.getComponent().flattenToShortString());
        }
        addDefault(dockList, new Intent(Intent.ACTION_VIEW, Uri.parse("https://example.org")));
        addDefault(dockList, new Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA));
        writeList("dock", dockList);
        prefs.edit().putBoolean("set_up", true).apply();
    }

    void addDefault(List<String> l, Intent i) {
        ResolveInfo r = getPackageManager().resolveActivity(i, PackageManager.MATCH_DEFAULT_ONLY);
        if (r == null || r.activityInfo == null) return;
        Intent li = getPackageManager().getLaunchIntentForPackage(r.activityInfo.packageName);
        if (li != null && li.getComponent() != null) addKey(l, li.getComponent().flattenToShortString());
    }

    void addKey(List<String> l, String key) { if (byKey.containsKey(key) && !l.contains(key)) l.add(key); }

    void pin(String list, Entry e, boolean on) {
        List<String> l = readList(list);
        if (on) { if (!l.contains(e.key)) l.add(e.key); } else l.remove(e.key);
        writeList(list, l);
        refreshAll();
    }

    void moveToVault(Entry e, int n) {
        for (int w = 1; w <= VAULTS; w++) {
            List<String> l = readList(vaultKey(w));
            l.remove(e.key);
            if (w == n) l.add(e.key);
            writeList(vaultKey(w), l);
        }
        refreshAll();
    }

    void appMenu(final Entry e) {
        final List<String> here = readList(vaultKey(vault));
        final List<String> dockList = readList("dock");
        final List<String> labels = new ArrayList<String>();
        final List<Integer> ids = new ArrayList<Integer>();
        labels.add("Open"); ids.add(1);
        labels.add(here.contains(e.key) ? "Remove from " + VAULT_NAMES[vault - 1] : "Pin to " + VAULT_NAMES[vault - 1]); ids.add(2);
        labels.add(dockList.contains(e.key) ? "Remove from dock" : "Add to dock"); ids.add(3);
        for (int w = 1; w <= VAULTS; w++) if (w != vault) { labels.add("Move to " + VAULT_NAMES[w - 1]); ids.add(10 + w); }
        labels.add("App info"); ids.add(4);
        labels.add("Uninstall"); ids.add(5);
        new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
                .setTitle(e.label)
                .setItems(labels.toArray(new String[0]), new DialogInterface.OnClickListener() {
                    @Override public void onClick(DialogInterface d, int which) {
                        int id = ids.get(which);
                        if (id == 1) open(e);
                        else if (id == 2) pin(vaultKey(vault), e, !here.contains(e.key));
                        else if (id == 3) pin("dock", e, !dockList.contains(e.key));
                        else if (id == 4) startSafely(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                Uri.fromParts("package", e.pkg, null)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                        else if (id == 5) startSafely(new Intent(Intent.ACTION_DELETE,
                                Uri.fromParts("package", e.pkg, null)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                        else if (id > 10) moveToVault(e, id - 10);
                    }
                })
                .show();
    }

    // ---------------------------------------------------------------- refresh

    /** Dark first: each vault sits on its own black variant (brand kit), with a faint glow of its deep
     *  colour at the top. The status and navigation bars match. Settings can show the wallpaper instead. */
    void applyBackground() {
        int black = vaultBlack(vault);
        try {
            getWindow().setStatusBarColor(prefs.getBoolean("wallpaper", false) ? alpha(VOID, 0xcc) : black);
            getWindow().setNavigationBarColor(prefs.getBoolean("wallpaper", false) ? alpha(VOID, 0xee) : VOID);
        } catch (Exception e) { }
        if (prefs.getBoolean("wallpaper", false)) { frame.setBackground(null); return; }
        GradientDrawable g = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{blend(vaultDeep(vault), black, 0.35f), black, black});
        frame.setBackground(g);
    }

    static int blend(int a, int b, float t) {
        int r = Math.round(((a >> 16) & 255) * t + ((b >> 16) & 255) * (1 - t));
        int g = Math.round(((a >> 8) & 255) * t + ((b >> 8) & 255) * (1 - t));
        int bl = Math.round((a & 255) * t + (b & 255) * (1 - t));
        return 0xff000000 | (r << 16) | (g << 8) | bl;
    }

    void refreshAll() {
        int vc = vaultColor(vault);
        wsBar.removeAllViews();
        for (int w = 1; w <= VAULTS; w++) {
            final int n = w;
            boolean here = w == vault;
            int c = vaultColor(w);
            // The vault you're in shows its name; the other shows a dot in its colour.
            TextView t = label(here ? VAULT_NAMES[w - 1].toUpperCase(Locale.ROOT) : "\u25CF", here ? VOID : c);
            t.setSingleLine(true);
            t.setGravity(Gravity.CENTER);
            t.setContentDescription(VAULT_NAMES[w - 1] + " vault");
            t.setPadding(px(here ? 10 : 0), 0, px(here ? 10 : 0), 0);
            t.setBackground(here ? round(c, 11, 0) : round(0x00000000, 11, LINE));
            LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(here ? -2 : px(24), px(24));
            l.rightMargin = px(6);
            t.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) { setVault(n); }
            });
            wsBar.addView(t, l);
        }
        greet.setTextColor(vc);
        gridItems.clear();
        for (String k : readList(vaultKey(vault))) { Entry e = byKey.get(k); if (e != null) gridItems.add(e); }
        gridAdapter.notifyDataSetChanged();
        // An empty vault said nothing in 0.4; now it says how to fill it.
        emptyHint.setText(gridItems.isEmpty() ? "Nothing pinned to " + VAULT_NAMES[vault - 1]
                + " yet. Tap the Remora button in the dock and long-press an app to pin it here." : "");
        emptyHint.setVisibility(gridItems.isEmpty() ? View.VISIBLE : View.GONE);

        dock.removeAllViews();
        for (String k : readList("dock")) {
            final Entry e = byKey.get(k);
            if (e == null) continue;
            ImageView iv = plate(e.icon, 46, 0);
            iv.setContentDescription(e.label);
            iv.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) { open(e); }
            });
            iv.setOnLongClickListener(new View.OnLongClickListener() {
                @Override public boolean onLongClick(View v) { appMenu(e); return true; }
            });
            LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(px(46), px(46));
            l.leftMargin = px(8);
            dock.addView(iv, l);
        }

        remoraRow.removeAllViews();
        int n = 0;
        for (final Entry e : apps) {
            if (!e.remora) continue;
            LinearLayout cell = vbox();
            cell.setGravity(Gravity.CENTER_HORIZONTAL);
            cell.addView(plate(e.icon, 48, alpha(COLONY, 0x99)), new LinearLayout.LayoutParams(px(48), px(48)));
            TextView tl = text(e.shortLabel, 11, INK, false);
            tl.setSingleLine(true);
            tl.setEllipsize(TextUtils.TruncateAt.END);
            tl.setMaxWidth(px(80));
            tl.setGravity(Gravity.CENTER);
            tl.setPadding(0, px(4), 0, 0);
            cell.addView(tl);
            cell.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) { open(e); }
            });
            remoraRow.addView(cell, new LinearLayout.LayoutParams(px(84), -2));
            n++;
        }
        if (n == 0) remoraRow.addView(text("No Remora apps installed yet.", 13, MUTED, false));

        dVault.setText(VAULT_NAMES[vault - 1]);
        dVault.setTextColor(vc);
        dashOs.setTextColor(vc);
        fillMenu();
        applyBackground();
        showDots();
        showGreeting();
        showVpn();
    }

    void setVault(int n) {
        vault = n;
        prefs.edit().putInt("workspace", n).apply();
        refreshAll();
    }

    boolean isDrawerOpen() { return drawer != null && drawer.getVisibility() == View.VISIBLE; }

    /** Opens the app list, optionally with the keyboard up for a search. */
    void openApps(boolean keyboard) {
        search.setText("");
        fillMenu();
        menuList.setSelection(0);
        drawer.setVisibility(View.VISIBLE);
        if (keyboard) {
            search.requestFocus();
            InputMethodManager im = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
            if (im != null) im.showSoftInput(search, InputMethodManager.SHOW_IMPLICIT);
        }
    }

    void closeDrawer() {
        hideKeyboard();
        if (isDrawerOpen()) drawer.setVisibility(View.GONE);
    }

    void hideKeyboard() {
        if (search == null) return;
        InputMethodManager im = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
        if (im != null) im.hideSoftInputFromWindow(search.getWindowToken(), 0);
        search.clearFocus();
    }

    void fillMenu() {
        menuRows.clear();
        String q = search.getText().toString().trim().toLowerCase(Locale.ROOT);
        List<Entry> tox = new ArrayList<Entry>(), rest = new ArrayList<Entry>();
        for (Entry e : apps) if (q.length() == 0 || e.label.toLowerCase(Locale.ROOT).contains(q)) (e.remora ? tox : rest).add(e);
        if (!tox.isEmpty()) { menuRows.add("Remora"); menuRows.addAll(tox); }
        if (!rest.isEmpty()) { menuRows.add(q.length() > 0 ? "Apps" : "All apps"); menuRows.addAll(rest); }
        if (menuRows.isEmpty()) menuRows.add("No apps match");
        menuAdapter.notifyDataSetChanged();
    }

    // ---------------------------------------------------------------- status

    void postVpn() { ui.post(new Runnable() { public void run() { showVpn(); } }); }

    void showVpn() {
        boolean on = false;
        try {
            for (Network n : cm.getAllNetworks()) {
                NetworkCapabilities c = cm.getNetworkCapabilities(n);
                if (c != null && c.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) { on = true; break; }
            }
        } catch (Exception e) { }
        // Gold is the Hostcore membrane: lit when the phone is inside the private network.
        vpnPill.setText(on ? "VPN ON" : "VPN OFF");
        vpnPill.setTextColor(on ? VOID : MUTED);
        vpnPill.setBackground(on ? round(GOLD, 12, 0) : round(RAISED, 12, LINE));
        dVpn.setText(on ? "Connected" : "Off");
        dVpn.setTextColor(on ? GOLD : INK);
        dVpnSub.setText(on ? "A VPN is up, so your tailnet is in reach. Tap to open Tailscale."
                : "No VPN is up. Tap to open Tailscale and connect.");
    }

    void showBattery(Intent i) {
        if (i == null) return;
        int level = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1), scale = i.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
        int st = i.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
        if (level < 0 || scale <= 0) return;
        batteryPct = Math.round(level * 100f / scale);
        charging = st == BatteryManager.BATTERY_STATUS_CHARGING || st == BatteryManager.BATTERY_STATUS_FULL;
        boolean low = batteryPct <= 15 && !charging;
        battery.setText(batteryPct + "%" + (charging ? " +" : ""));
        battery.setTextColor(low ? GOLD : MUTED);
        dBat.setText(batteryPct + "%" + (charging ? " +" : ""));
        setMeter(dBatFill, batteryPct / 100f, low ? GOLD : vaultColor(vault));
    }

    void showStorage() {
        try {
            StatFs s = new StatFs(Environment.getDataDirectory().getPath());
            long free = s.getAvailableBytes(), total = s.getTotalBytes();
            double gb = free / 1e9;
            String txt = gb < 10 ? String.format(Locale.ROOT, "%.1f GB", gb) : String.format(Locale.ROOT, "%.0f GB", gb);
            storageSmall.setText(txt);
            dSto.setText(txt);
            setMeter(dStoFill, total > 0 ? 1f - (float) free / total : 0f, free < total / 10 ? GOLD : vaultColor(vault));
        } catch (Exception e) {
            storageSmall.setText("?");
            dSto.setText("?");
        }
    }

    void showAlarm() {
        String txt = "None set";
        try {
            AlarmManager am = (AlarmManager) getSystemService(ALARM_SERVICE);
            AlarmManager.AlarmClockInfo next = am == null ? null : am.getNextAlarmClock();
            if (next != null) {
                Date d = new Date(next.getTriggerTime());
                Calendar now = Calendar.getInstance(), at = Calendar.getInstance();
                at.setTime(d);
                String time = DateFormat.getTimeFormat(this).format(d);
                boolean today = now.get(Calendar.YEAR) == at.get(Calendar.YEAR) && now.get(Calendar.DAY_OF_YEAR) == at.get(Calendar.DAY_OF_YEAR);
                txt = today ? time : DateFormat.format("EEE", d) + " " + time;
            }
        } catch (Exception e) { }
        alarmSmall.setText(txt);
        dAlarm.setText(txt);
    }

    void showGreeting() {
        int h = Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
        greet.setText(h < 5 ? "GOOD NIGHT" : h < 12 ? "GOOD MORNING" : h < 18 ? "GOOD AFTERNOON" : "GOOD EVENING");
    }

    // ---------------------------------------------------------------- settings

    void settingsDialog() {
        closeDrawer();
        ScrollView sv = new ScrollView(this);
        LinearLayout box = vbox();
        box.setPadding(px(20), px(8), px(20), px(8));
        sv.addView(box);
        final CheckBox wallBox = new CheckBox(this);
        wallBox.setText("Show my phone wallpaper (off: plain dark background)");
        wallBox.setTextColor(INK);
        wallBox.setChecked(prefs.getBoolean("wallpaper", false));
        wallBox.setPadding(0, px(8), 0, px(4));
        box.addView(wallBox);
        TextView home = text("Make Remora my home screen", 14, GOLD, true);
        home.setPadding(0, px(18), 0, px(6));
        home.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { startSafely(new Intent(Settings.ACTION_HOME_SETTINGS)); }
        });
        box.addView(home);
        TextView wall = text("Change wallpaper", 14, GOLD, true);
        wall.setPadding(0, px(6), 0, px(6));
        wall.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                startSafely(Intent.createChooser(new Intent(Intent.ACTION_SET_WALLPAPER), "Wallpaper"));
            }
        });
        box.addView(wall);
        new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
                .setTitle("Remora settings")
                .setView(sv)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Save", new DialogInterface.OnClickListener() {
                    @Override public void onClick(DialogInterface di, int w) {
                        prefs.edit().putBoolean("wallpaper", wallBox.isChecked()).apply();
                        applyBackground();
                    }
                })
                .show();
    }

    /** The all-apps button: the app's own icon. */
    Drawable markDrawable() {
        try { return getPackageManager().getApplicationIcon(getPackageName()); }
        catch (Exception e) { return new android.graphics.drawable.ColorDrawable(GOLD); }
    }

    // ---------------------------------------------------------------- adapters

    class GridAdapter extends BaseAdapter {
        public int getCount() { return gridItems.size(); }
        public Object getItem(int i) { return gridItems.get(i); }
        public long getItemId(int i) { return i; }
        public View getView(int i, View v, ViewGroup parent) {
            LinearLayout cell;
            ImageView iv;
            TextView tv;
            if (v == null) {
                cell = vbox();
                cell.setGravity(Gravity.CENTER_HORIZONTAL);
                iv = plate(null, 56, 0);
                cell.addView(iv, new LinearLayout.LayoutParams(px(56), px(56)));
                tv = text("", 12, INK, false);
                tv.setGravity(Gravity.CENTER);
                tv.setSingleLine(true);
                tv.setEllipsize(TextUtils.TruncateAt.END);
                tv.setShadowLayer(px(3), 0, px(1), Color.BLACK);
                tv.setPadding(0, px(6), 0, 0);
                cell.addView(tv, new LinearLayout.LayoutParams(-1, -2));
            } else {
                cell = (LinearLayout) v;
                iv = (ImageView) cell.getChildAt(0);
                tv = (TextView) cell.getChildAt(1);
            }
            Entry e = gridItems.get(i);
            iv.setImageDrawable(e.icon);
            iv.setBackground(round(RAISED, 56 * 0.3f, alpha(vaultColor(vault), 0x88)));
            tv.setText(e.shortLabel);
            return cell;
        }
    }

    class MenuAdapter extends BaseAdapter {
        public int getCount() { return menuRows.size(); }
        public Object getItem(int i) { return menuRows.get(i); }
        public long getItemId(int i) { return i; }
        public int getViewTypeCount() { return 2; }
        public int getItemViewType(int i) { return menuRows.get(i) instanceof Entry ? 1 : 0; }
        public boolean isEnabled(int i) { return menuRows.get(i) instanceof Entry; }
        public View getView(int i, View v, ViewGroup parent) {
            Object o = menuRows.get(i);
            if (!(o instanceof Entry)) {
                TextView h = v instanceof TextView ? (TextView) v : label("", GOLD);
                h.setText(((String) o).toUpperCase(Locale.ROOT));
                h.setPadding(px(4), px(12), px(4), px(4));
                return h;
            }
            LinearLayout row;
            ImageView iv;
            TextView tv;
            if (v instanceof LinearLayout) {
                row = (LinearLayout) v;
                iv = (ImageView) row.getChildAt(0);
                tv = (TextView) row.getChildAt(1);
            } else {
                row = new LinearLayout(MainActivity.this);
                row.setGravity(Gravity.CENTER_VERTICAL);
                row.setPadding(px(4), px(6), px(4), px(6));
                iv = plate(null, 38, 0);
                row.addView(iv, new LinearLayout.LayoutParams(px(38), px(38)));
                tv = text("", 15, INK, false);
                tv.setPadding(px(12), 0, 0, 0);
                row.addView(tv, new LinearLayout.LayoutParams(0, -2, 1));
            }
            Entry e = (Entry) o;
            iv.setImageDrawable(e.icon);
            tv.setText(e.label);
            return row;
        }
    }
}
