package os.symbiote.launcher;

import android.app.Activity;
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
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.Settings;
import android.provider.Telephony;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.AdapterView;
import android.widget.BaseAdapter;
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
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;

/**
 * SymbioteOS launcher: a Linux-desktop style home screen in the SymbioteOS brand look
 * (dark base, three vaults, gold Hostcore). Top bar (vaults, clock, VPN and battery),
 * a desktop of pinned icons per vault,
 * and a taskbar with a Symbiote start menu (search + all apps) and pinned apps.
 * The launcher has no INTERNET permission and keeps everything on the phone.
 */
public class MainActivity extends Activity {

    // SymbioteOS brand system: dark foundation plus one colour per vault and gold for the Hostcore.
    static final int VOID = 0xff070709, SURFACE = 0xff101014, RAISED = 0xff1A1A21, LINE = 0xff2A2A33,
            SYMBIOTE = 0xff9D5CFF, PERSONAL = 0xffFF4FA0, MOBILE = 0xff5FE36B, GOLD = 0xffF2C230,
            RED = 0xffff4d5e, INK = 0xfff2f2f5, MUTED = 0xff9a9aa8;

    /** The three desktops are the three vaults, each with its own colour. */
    static final int WORKSPACES = 3;
    static final String[] VAULT_NAMES = {"Symbiote", "Personal//Work", "Mobile"};
    static final int[] VAULT_COLORS = {SYMBIOTE, PERSONAL, MOBILE};
    static int vaultColor(int w) { return VAULT_COLORS[(w - 1) % VAULT_COLORS.length]; }
    /** Labels and system text use a monospace face; body text the default sans. */
    static final Typeface MONO = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD);
    static final String SVC = "svc:";

    /** SymbioteOS services: key, label, Android app package (if any), settings key for its address. */
    static final String[][] SERVICES = {
            {"immich", "Photos", "app.alextran.immich", "url_immich"},
            {"jellyfin", "Media", "org.jellyfin.mobile", "url_jellyfin"},
            {"openwebui", "Local AI", "", "url_openwebui"},
    };
    /** Apps that belong to SymbioteOS and are listed under "Symbiote" in the start menu. */
    static final String[] SYMBIOTE_PACKAGES = {"me.toxin.", "md.obsidian", "com.tailscale.ipn",
            "app.alextran.immich", "org.jellyfin.mobile", "me.proton.android.mail", "ch.protonmail.android",
            "me.proton.android.drive", "me.proton.android.calendar", "com.protonvpn.android",
            "com.github.catfriend1.syncthingandroid", "com.nutomic.syncthingandroid"};

    static class Entry {
        String key, label;
        ComponentName component; // null for a service
        String service;          // service key or null
        Drawable icon;
        boolean symbiote;
    }

    SharedPreferences prefs;
    final List<Entry> apps = new ArrayList<Entry>();
    final HashMap<String, Entry> byKey = new HashMap<String, Entry>();
    int workspace = 1;
    float dp;

    FrameLayout frame;
    LinearLayout root, wsBar, dock, menuPanel;
    TextView vpnPill, battery, menuHint;
    GridView desktop;
    EditText search;
    ListView menuList;
    final List<Entry> desktopItems = new ArrayList<Entry>();
    final List<Object> menuRows = new ArrayList<Object>(); // String = section header, Entry = app
    DesktopAdapter desktopAdapter;
    MenuAdapter menuAdapter;
    ConnectivityManager cm;
    ConnectivityManager.NetworkCallback netCb;
    final Handler ui = new Handler(Looper.getMainLooper());

    final BroadcastReceiver packagesChanged = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) { loadApps(); refreshAll(); }
    };
    final BroadcastReceiver batteryChanged = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) { showBattery(i); }
    };

    // ---------------------------------------------------------------- lifecycle

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        dp = getResources().getDisplayMetrics().density;
        prefs = getSharedPreferences("symbiote", MODE_PRIVATE);
        workspace = prefs.getInt("workspace", 1);
        cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        buildUi();
        loadApps();
        firstRun();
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

    @Override protected void onResume() { super.onResume(); showVpn(); }

    @Override protected void onDestroy() {
        try { unregisterReceiver(packagesChanged); } catch (Exception e) { }
        try { unregisterReceiver(batteryChanged); } catch (Exception e) { }
        if (netCb != null) try { cm.unregisterNetworkCallback(netCb); } catch (Exception e) { }
        super.onDestroy();
    }

    /** Pressing Home while on the launcher closes the start menu. */
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); closeMenu(); }

    @Override public void onBackPressed() { closeMenu(); }

    // ---------------------------------------------------------------- layout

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

    void buildUi() {
        frame = new FrameLayout(this);
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setFitsSystemWindows(true);
        frame.addView(root, new FrameLayout.LayoutParams(-1, -1));

        // Top bar, like Waybar: workspaces | clock | VPN + battery
        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(px(10), px(6), px(10), px(6));
        top.setBackgroundColor(0xf2101014);
        wsBar = new LinearLayout(this);
        top.addView(wsBar, new LinearLayout.LayoutParams(0, -2, 1));
        TextClock clock = new TextClock(this);
        clock.setFormat12Hour("EEE MMM d  h:mm a");
        clock.setFormat24Hour("EEE MMM d  HH:mm");
        clock.setTextColor(INK);
        clock.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        clock.setTypeface(MONO);
        clock.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { openClockApp(); }
        });
        top.addView(clock);
        LinearLayout right = new LinearLayout(this);
        right.setGravity(Gravity.END | Gravity.CENTER_VERTICAL);
        vpnPill = text("VPN OFF", 11, INK, true);
        vpnPill.setTypeface(MONO);
        vpnPill.setPadding(px(10), px(3), px(10), px(3));
        vpnPill.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                if (!launchPackage("com.tailscale.ipn"))
                    startSafely(new Intent("android.settings.VPN_SETTINGS"));
            }
        });
        right.addView(vpnPill);
        battery = text("", 12, MUTED, false);
        battery.setPadding(px(8), 0, 0, 0);
        right.addView(battery);
        top.addView(right, new LinearLayout.LayoutParams(0, -2, 1));
        root.addView(top, new LinearLayout.LayoutParams(-1, -2));

        // Desktop: pinned icons for this workspace
        desktop = new GridView(this);
        desktop.setNumColumns(GridView.AUTO_FIT);
        desktop.setColumnWidth(px(84));
        desktop.setVerticalSpacing(px(14));
        desktop.setStretchMode(GridView.STRETCH_COLUMN_WIDTH);
        desktop.setPadding(px(8), px(16), px(8), px(16));
        desktop.setClipToPadding(false);
        desktop.setSelector(new android.graphics.drawable.ColorDrawable(0));
        desktopAdapter = new DesktopAdapter();
        desktop.setAdapter(desktopAdapter);
        desktop.setOnItemClickListener(new AdapterView.OnItemClickListener() {
            @Override public void onItemClick(AdapterView<?> p, View v, int pos, long id) { open(desktopItems.get(pos)); }
        });
        desktop.setOnItemLongClickListener(new AdapterView.OnItemLongClickListener() {
            @Override public boolean onItemLongClick(AdapterView<?> p, View v, int pos, long id) {
                appMenu(v, desktopItems.get(pos)); return true;
            }
        });
        desktop.setOnTouchListener(new View.OnTouchListener() {
            @Override public boolean onTouch(View v, android.view.MotionEvent e) {
                if (e.getAction() == android.view.MotionEvent.ACTION_DOWN && isMenuOpen()) closeMenu();
                return false;
            }
        });
        root.addView(desktop, new LinearLayout.LayoutParams(-1, 0, 1));

        // Start menu panel (hidden), sits above the taskbar
        menuPanel = new LinearLayout(this);
        menuPanel.setOrientation(LinearLayout.VERTICAL);
        menuPanel.setBackground(round(0xfa101014, 14, LINE));
        menuPanel.setPadding(px(10), px(10), px(10), px(10));
        menuPanel.setVisibility(View.GONE);
        LinearLayout head = new LinearLayout(this);
        head.setGravity(Gravity.CENTER_VERTICAL);
        TextView brand = text("Symbiote", 18, INK, true);
        TextView os = text("OS", 18, GOLD, true);
        head.addView(brand);
        head.addView(os, new LinearLayout.LayoutParams(0, -2, 1));
        TextView gear = text("SETTINGS", 11, GOLD, true);
        gear.setTypeface(MONO);
        gear.setPadding(px(8), px(6), px(8), px(6));
        gear.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { settingsDialog(); }
        });
        head.addView(gear);
        menuPanel.addView(head);
        search = new EditText(this);
        search.setHint("Search apps");
        search.setHintTextColor(MUTED);
        search.setTextColor(INK);
        search.setSingleLine(true);
        search.setImeOptions(EditorInfo.IME_ACTION_GO);
        search.setBackground(round(RAISED, 10, LINE));
        search.setPadding(px(12), px(8), px(12), px(8));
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
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(-1, -2);
        slp.topMargin = px(8);
        menuPanel.addView(search, slp);
        menuHint = text("Long-press an app to pin it to the desktop or taskbar.", 11, MUTED, false);
        menuHint.setPadding(px(2), px(6), px(2), px(4));
        menuPanel.addView(menuHint);
        menuList = new ListView(this);
        menuList.setDivider(null);
        menuList.setSelector(new android.graphics.drawable.ColorDrawable(0x339D5CFF));
        menuAdapter = new MenuAdapter();
        menuList.setAdapter(menuAdapter);
        menuList.setOnItemClickListener(new AdapterView.OnItemClickListener() {
            @Override public void onItemClick(AdapterView<?> p, View v, int pos, long id) {
                Object o = menuRows.get(pos);
                if (o instanceof Entry) open((Entry) o);
            }
        });
        menuList.setOnItemLongClickListener(new AdapterView.OnItemLongClickListener() {
            @Override public boolean onItemLongClick(AdapterView<?> p, View v, int pos, long id) {
                Object o = menuRows.get(pos);
                if (o instanceof Entry) appMenu(v, (Entry) o);
                return true;
            }
        });
        menuPanel.addView(menuList, new LinearLayout.LayoutParams(-1, 0, 1));
        LinearLayout.LayoutParams mlp = new LinearLayout.LayoutParams(-1, 0, 0);
        mlp.setMargins(px(8), 0, px(8), px(6));
        root.addView(menuPanel, mlp);

        // Taskbar: start button + pinned apps + settings
        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(0xf2101014);
        bar.setPadding(px(6), px(6), px(6), px(6));
        ImageView start = new ImageView(this);
        start.setImageDrawable(markDrawable(px(40)));
        start.setContentDescription("Symbiote menu");
        start.setPadding(px(4), px(4), px(4), px(4));
        start.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { if (isMenuOpen()) closeMenu(); else openMenu(); }
        });
        start.setOnLongClickListener(new View.OnLongClickListener() {
            @Override public boolean onLongClick(View v) { settingsDialog(); return true; }
        });
        bar.addView(start, new LinearLayout.LayoutParams(px(48), px(48)));
        View sep = new View(this);
        sep.setBackgroundColor(LINE);
        LinearLayout.LayoutParams sepl = new LinearLayout.LayoutParams(px(1), px(30));
        sepl.setMargins(px(6), 0, px(6), 0);
        bar.addView(sep, sepl);
        HorizontalScrollView hs = new HorizontalScrollView(this);
        hs.setHorizontalScrollBarEnabled(false);
        dock = new LinearLayout(this);
        dock.setGravity(Gravity.CENTER_VERTICAL);
        hs.addView(dock);
        bar.addView(hs, new LinearLayout.LayoutParams(0, -2, 1));
        root.addView(bar, new LinearLayout.LayoutParams(-1, -2));

        setContentView(frame);
        applyBackground();
    }

    // ---------------------------------------------------------------- apps

    void loadApps() {
        apps.clear();
        byKey.clear();
        PackageManager pm = getPackageManager();
        Intent i = new Intent(Intent.ACTION_MAIN);
        i.addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> list = pm.queryIntentActivities(i, 0);
        for (ResolveInfo r : list) {
            if (getPackageName().equals(r.activityInfo.packageName)) continue;
            Entry e = new Entry();
            e.component = new ComponentName(r.activityInfo.packageName, r.activityInfo.name);
            e.key = e.component.flattenToShortString();
            CharSequence l = r.loadLabel(pm);
            e.label = l == null ? r.activityInfo.packageName : l.toString();
            try { e.icon = r.loadIcon(pm); } catch (Exception ex) { e.icon = null; }
            e.symbiote = isSymbiotePackage(r.activityInfo.packageName);
            apps.add(e);
        }
        Collections.sort(apps, new Comparator<Entry>() {
            @Override public int compare(Entry a, Entry b) { return a.label.compareToIgnoreCase(b.label); }
        });
        for (Entry e : apps) byKey.put(e.key, e);
        for (String[] s : SERVICES) {
            Entry e = new Entry();
            e.key = SVC + s[0];
            e.label = s[1];
            e.service = s[0];
            e.symbiote = true;
            e.icon = letterIcon(s[1].substring(0, 1), SYMBIOTE);
            byKey.put(e.key, e);
        }
    }

    static boolean isSymbiotePackage(String pkg) {
        for (String p : SYMBIOTE_PACKAGES) if (pkg.equals(p) || (p.endsWith(".") && pkg.startsWith(p))) return true;
        return false;
    }

    String[] service(String key) {
        for (String[] s : SERVICES) if (s[0].equals(key)) return s;
        return null;
    }

    boolean installed(String pkg) {
        if (pkg == null || pkg.length() == 0) return false;
        return getPackageManager().getLaunchIntentForPackage(pkg) != null;
    }

    void open(Entry e) {
        closeMenu();
        if (e.service != null) { openService(e.service); return; }
        Intent i = new Intent(Intent.ACTION_MAIN);
        i.addCategory(Intent.CATEGORY_LAUNCHER);
        i.setComponent(e.component);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
        startSafely(i);
    }

    /** A service opens its own Android app if installed, else its address in the browser. */
    void openService(String key) {
        String[] s = service(key);
        if (s == null) return;
        if (installed(s[2])) { launchPackage(s[2]); return; }
        String url = prefs.getString(s[3], "");
        if (url.length() == 0) {
            Toast.makeText(this, "Add the " + s[1] + " address in Settings first.", Toast.LENGTH_LONG).show();
            settingsDialog();
            return;
        }
        if (!safeServiceUrl(url)) {
            Toast.makeText(this, "The " + s[1] + " address isn't allowed any more. Set it again in Settings.", Toast.LENGTH_LONG).show();
            settingsDialog();
            return;
        }
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        i.addCategory(Intent.CATEGORY_BROWSABLE);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startSafely(i);
    }

    /** A service address must be https, or plain http only inside the tailnet (100.64.0.0/10 or *.ts.net),
     *  where the VPN already encrypts it. No user name or password in the address. */
    static boolean safeServiceUrl(String url) {
        Uri u;
        try { u = Uri.parse(url); } catch (Exception e) { return false; }
        String scheme = u.getScheme(), host = u.getHost();
        if (scheme == null || host == null || host.length() == 0 || u.getUserInfo() != null) return false;
        scheme = scheme.toLowerCase(Locale.ROOT);
        host = host.toLowerCase(Locale.ROOT);
        if (scheme.equals("https")) return true;
        if (!scheme.equals("http")) return false;
        if (host.endsWith(".ts.net")) return true;
        String[] q = host.split("\\.");
        if (q.length != 4) return false;
        try {
            int a = Integer.parseInt(q[0]), b = Integer.parseInt(q[1]);
            for (String part : q) { int n = Integer.parseInt(part); if (n < 0 || n > 255) return false; }
            return a == 100 && b >= 64 && b <= 127;
        } catch (NumberFormatException e) { return false; }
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
        Intent i = new Intent(android.provider.AlarmClock.ACTION_SHOW_ALARMS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startSafely(i);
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

    String wsKey(int n) { return "desktop_" + n; }

    /** First run: services and SymbioteOS apps on workspace 1, everyday apps on the taskbar. */
    void firstRun() {
        if (prefs.getBoolean("set_up", false)) return;
        List<String> d1 = new ArrayList<String>();
        for (String[] s : SERVICES) d1.add(SVC + s[0]);
        for (Entry e : apps) if (e.symbiote && !d1.contains(e.key)) d1.add(e.key);
        writeList(wsKey(1), d1);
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

    void moveToWorkspace(Entry e, int n) {
        for (int w = 1; w <= WORKSPACES; w++) {
            List<String> l = readList(wsKey(w));
            l.remove(e.key);
            if (w == n) l.add(e.key);
            writeList(wsKey(w), l);
        }
        refreshAll();
    }

    void appMenu(View anchor, final Entry e) {
        final List<String> here = readList(wsKey(workspace));
        final List<String> dockList = readList("dock");
        final List<String> labels = new ArrayList<String>();
        final List<Integer> ids = new ArrayList<Integer>();
        labels.add("Open"); ids.add(1);
        labels.add(here.contains(e.key) ? "Remove from " + VAULT_NAMES[workspace - 1] : "Pin to " + VAULT_NAMES[workspace - 1]); ids.add(2);
        labels.add(dockList.contains(e.key) ? "Remove from taskbar" : "Add to taskbar"); ids.add(3);
        for (int w = 1; w <= WORKSPACES; w++) if (w != workspace) { labels.add("Move to " + VAULT_NAMES[w - 1]); ids.add(10 + w); }
        if (e.component != null) {
            labels.add("App info"); ids.add(4);
            labels.add("Uninstall"); ids.add(5);
        } else {
            labels.add("Set address"); ids.add(6);
        }
        new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
                .setTitle(e.label)
                .setItems(labels.toArray(new String[0]), new DialogInterface.OnClickListener() {
                    @Override public void onClick(DialogInterface d, int which) {
                        int id = ids.get(which);
                        if (id == 1) open(e);
                        else if (id == 2) pin(wsKey(workspace), e, !here.contains(e.key));
                        else if (id == 3) pin("dock", e, !dockList.contains(e.key));
                        else if (id == 4) startSafely(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                Uri.fromParts("package", e.component.getPackageName(), null)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                        else if (id == 5) startSafely(new Intent(Intent.ACTION_DELETE,
                                Uri.fromParts("package", e.component.getPackageName(), null)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                        else if (id == 6) settingsDialog();
                        else if (id > 10) moveToWorkspace(e, id - 10);
                    }
                })
                .show();
    }

    /** Dark mode by default: a plain Void background with a soft glow in the current vault's colour.
     *  Settings can show the phone's own wallpaper instead. */
    void applyBackground() {
        if (prefs.getBoolean("wallpaper", false)) { frame.setBackground(null); return; }
        GradientDrawable g = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{(vaultColor(workspace) & 0x00ffffff) | 0x22000000, VOID, VOID});
        frame.setBackground(g);
    }

    // ---------------------------------------------------------------- refresh

    void refreshAll() {
        // workspaces
        wsBar.removeAllViews();
        for (int w = 1; w <= WORKSPACES; w++) {
            final int n = w;
            boolean here = w == workspace;
            int vc = vaultColor(w);
            // The vault you're in shows its name; the others show a dot in their colour.
            TextView t = text(here ? VAULT_NAMES[w - 1].toUpperCase(Locale.ROOT) : "\u25CF", here ? 10 : 11, here ? VOID : vc, true);
            t.setTypeface(MONO);
            t.setSingleLine(true);
            t.setGravity(Gravity.CENTER);
            t.setContentDescription(VAULT_NAMES[w - 1] + " vault");
            t.setPadding(px(here ? 8 : 0), 0, px(here ? 8 : 0), 0);
            t.setBackground(here ? round(vc, 9, 0) : round(0x00000000, 9, LINE));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(here ? -2 : px(22), px(22));
            lp.rightMargin = px(5);
            t.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) { setWorkspace(n); }
            });
            wsBar.addView(t, lp);
        }
        // desktop
        desktopItems.clear();
        for (String k : readList(wsKey(workspace))) { Entry e = byKey.get(k); if (e != null) desktopItems.add(e); }
        desktopAdapter.notifyDataSetChanged();
        // taskbar
        dock.removeAllViews();
        for (String k : readList("dock")) {
            final Entry e = byKey.get(k);
            if (e == null) continue;
            ImageView iv = new ImageView(this);
            iv.setImageDrawable(e.icon);
            iv.setContentDescription(e.label);
            iv.setPadding(px(5), px(5), px(5), px(5));
            iv.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) { open(e); }
            });
            iv.setOnLongClickListener(new View.OnLongClickListener() {
                @Override public boolean onLongClick(View v) { appMenu(v, e); return true; }
            });
            dock.addView(iv, new LinearLayout.LayoutParams(px(46), px(46)));
        }
        if (isMenuOpen()) fillMenu();
        if (frame != null) applyBackground();
        showVpn();
    }

    void setWorkspace(int n) {
        workspace = n;
        prefs.edit().putInt("workspace", n).apply();
        refreshAll();
    }

    boolean isMenuOpen() { return menuPanel.getVisibility() == View.VISIBLE; }

    void openMenu() {
        search.setText("");
        fillMenu();
        LinearLayout.LayoutParams lp = (LinearLayout.LayoutParams) menuPanel.getLayoutParams();
        lp.height = 0; lp.weight = 2.2f;
        menuPanel.setLayoutParams(lp);
        menuPanel.setVisibility(View.VISIBLE);
        menuList.setSelection(0);
    }

    void closeMenu() {
        if (menuPanel == null || !isMenuOpen()) return;
        InputMethodManager im = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
        if (im != null) im.hideSoftInputFromWindow(search.getWindowToken(), 0);
        menuPanel.setVisibility(View.GONE);
    }

    void fillMenu() {
        menuRows.clear();
        String q = search.getText().toString().trim().toLowerCase(Locale.ROOT);
        List<Entry> sym = new ArrayList<Entry>(), rest = new ArrayList<Entry>();
        for (String[] s : SERVICES) { Entry e = byKey.get(SVC + s[0]); if (e != null && matches(e, q)) sym.add(e); }
        for (Entry e : apps) if (matches(e, q)) (e.symbiote ? sym : rest).add(e);
        if (!sym.isEmpty()) { menuRows.add("Symbiote"); menuRows.addAll(sym); }
        if (!rest.isEmpty()) { menuRows.add(q.length() > 0 ? "Apps" : "All apps"); menuRows.addAll(rest); }
        if (menuRows.isEmpty()) menuRows.add("No apps match");
        menuAdapter.notifyDataSetChanged();
    }

    static boolean matches(Entry e, String q) {
        return q.length() == 0 || e.label.toLowerCase(Locale.ROOT).contains(q);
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
        vpnPill.setBackground(on ? round(GOLD, 11, 0) : round(RAISED, 11, LINE));
    }

    void showBattery(Intent i) {
        if (i == null) return;
        int level = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1), scale = i.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
        int st = i.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
        if (level < 0 || scale <= 0) return;
        int pct = Math.round(level * 100f / scale);
        boolean charging = st == BatteryManager.BATTERY_STATUS_CHARGING || st == BatteryManager.BATTERY_STATUS_FULL;
        battery.setText(pct + "%" + (charging ? " +" : ""));
        battery.setTextColor(pct <= 15 && !charging ? RED : MUTED);
    }

    // ---------------------------------------------------------------- settings

    void settingsDialog() {
        closeMenu();
        ScrollView sv = new ScrollView(this);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(px(20), px(8), px(20), px(8));
        sv.addView(box);
        TextView note = text("Addresses stay on this phone only. Use your private (tailnet) addresses. "
                + "If the service's own app is installed, the launcher opens that instead.", 13, MUTED, false);
        box.addView(note);
        final EditText[] fields = new EditText[SERVICES.length];
        for (int k = 0; k < SERVICES.length; k++) {
            String[] s = SERVICES[k];
            TextView l = text(s[1] + (installed(s[2]) ? " (app installed)" : ""), 14, INK, true);
            l.setPadding(0, px(12), 0, px(2));
            box.addView(l);
            EditText f = new EditText(this);
            f.setSingleLine(true);
            f.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
            f.setHint("https://…");
            f.setText(prefs.getString(s[3], ""));
            f.setTextColor(INK);
            f.setHintTextColor(MUTED);
            fields[k] = f;
            box.addView(f);
        }
        final CheckBox wallBox = new CheckBox(this);
        wallBox.setText("Show my phone wallpaper (off: plain dark background)");
        wallBox.setTextColor(INK);
        wallBox.setChecked(prefs.getBoolean("wallpaper", false));
        wallBox.setPadding(0, px(14), 0, px(4));
        box.addView(wallBox);
        TextView home = text("Make SymbioteOS my home screen", 14, GOLD, true);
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

        AlertDialog d = new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
                .setTitle("SymbioteOS settings")
                .setView(sv)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Save", new DialogInterface.OnClickListener() {
                    @Override public void onClick(DialogInterface di, int w) {
                        SharedPreferences.Editor ed = prefs.edit();
                        boolean bad = false;
                        for (int k = 0; k < SERVICES.length; k++) {
                            String v = fields[k].getText().toString().trim();
                            if (v.length() > 0 && !v.matches("(?i)^https?://[^\\s]+$")) {
                                if (v.matches("^[^\\s/:@]+(:\\d+)?(/.*)?$")) v = "http://" + v; else { bad = true; continue; }
                            }
                            if (v.length() > 0 && !safeServiceUrl(v)) { bad = true; continue; }
                            ed.putString(SERVICES[k][3], v);
                        }
                        ed.putBoolean("wallpaper", wallBox.isChecked());
                        ed.apply();
                        applyBackground();
                        if (bad) Toast.makeText(MainActivity.this, "One address wasn't saved. Use https, or http only for a tailnet address (100.x or .ts.net), with no name or password in it.", Toast.LENGTH_LONG).show();
                    }
                })
                .create();
        d.show();
    }

    // ---------------------------------------------------------------- drawing

    Drawable letterIcon(String letter, int color) {
        int s = px(56);
        Bitmap b = Bitmap.createBitmap(s, s, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(RAISED);
        c.drawRoundRect(new RectF(0, 0, s, s), s * 0.28f, s * 0.28f, p);
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(px(1.5f));
        p.setColor(color);
        c.drawRoundRect(new RectF(px(1), px(1), s - px(1), s - px(1)), s * 0.27f, s * 0.27f, p);
        p.setStyle(Paint.Style.FILL);
        p.setColor(color);
        p.setTextSize(s * 0.48f);
        p.setTypeface(Typeface.DEFAULT_BOLD);
        p.setTextAlign(Paint.Align.CENTER);
        Paint.FontMetrics fm = p.getFontMetrics();
        c.drawText(letter, s / 2f, s / 2f - (fm.ascent + fm.descent) / 2f, p);
        return new BitmapDrawable(getResources(), b);
    }

    /** The start button: the app's own icon. */
    Drawable markDrawable(int size) {
        try { return getPackageManager().getApplicationIcon(getPackageName()); }
        catch (Exception e) { return letterIcon("S", GOLD); }
    }

    // ---------------------------------------------------------------- adapters

    class DesktopAdapter extends BaseAdapter {
        public int getCount() { return desktopItems.size(); }
        public Object getItem(int i) { return desktopItems.get(i); }
        public long getItemId(int i) { return i; }
        public View getView(int i, View v, ViewGroup parent) {
            LinearLayout cell;
            ImageView iv;
            TextView tv;
            if (v == null) {
                cell = new LinearLayout(MainActivity.this);
                cell.setOrientation(LinearLayout.VERTICAL);
                cell.setGravity(Gravity.CENTER_HORIZONTAL);
                cell.setPadding(px(4), px(4), px(4), px(4));
                iv = new ImageView(MainActivity.this);
                cell.addView(iv, new LinearLayout.LayoutParams(px(52), px(52)));
                tv = text("", 12, INK, false);
                tv.setGravity(Gravity.CENTER);
                tv.setMaxLines(2);
                tv.setShadowLayer(px(3), 0, px(1), Color.BLACK);
                tv.setPadding(0, px(4), 0, 0);
                cell.addView(tv, new LinearLayout.LayoutParams(-1, -2));
            } else {
                cell = (LinearLayout) v;
                iv = (ImageView) cell.getChildAt(0);
                tv = (TextView) cell.getChildAt(1);
            }
            Entry e = desktopItems.get(i);
            iv.setImageDrawable(e.icon);
            tv.setText(e.label);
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
                TextView h = v instanceof TextView ? (TextView) v : text("", 11, GOLD, true);
                h.setTypeface(MONO);
                h.setText(((String) o).toUpperCase(Locale.ROOT));
                h.setPadding(px(4), px(10), px(4), px(4));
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
                iv = new ImageView(MainActivity.this);
                row.addView(iv, new LinearLayout.LayoutParams(px(34), px(34)));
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
