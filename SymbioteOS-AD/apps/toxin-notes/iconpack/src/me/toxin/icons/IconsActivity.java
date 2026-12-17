package me.toxin.icons;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.GridView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.util.ArrayList;
import java.util.List;

/** Shows every icon in the pack. When a launcher asks for an icon (pick intents), tapping one returns it. */
public class IconsActivity extends Activity {
    final List<String> names = new ArrayList<String>();
    boolean picking;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        String a = getIntent().getAction();
        picking = a != null && (a.equals("org.adw.launcher.icons.ACTION_PICK_ICON") || a.equals("com.novalauncher.ICONPICKER") || a.equals(Intent.ACTION_GET_CONTENT));
        getWindow().setStatusBarColor(Color.parseColor("#1f1330"));
        getWindow().setNavigationBarColor(Color.parseColor("#140a1c"));
        try {
            BufferedReader r = new BufferedReader(new InputStreamReader(getAssets().open("icons.txt"), "UTF-8"));
            String l; while ((l = r.readLine()) != null) if (l.trim().length() > 0) names.add(l.trim());
            r.close();
        } catch (Exception e) { }
        float dp = getResources().getDisplayMetrics().density;
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable bg = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{Color.parseColor("#2a0f2e"), Color.parseColor("#140a1c")});
        root.setBackground(bg);
        TextView t = new TextView(this);
        t.setText(picking ? "Pick an icon" : "Toxin OS Icons");
        t.setTextColor(Color.parseColor("#ff8fc8")); t.setTextSize(24); t.setPadding((int) (20 * dp), (int) (24 * dp), (int) (20 * dp), (int) (4 * dp));
        root.addView(t);
        TextView s = new TextView(this);
        s.setText(picking ? "Tap an icon to use it." : names.size() + " orchid icons. In Lawnchair: Settings > General > Icon pack > Toxin OS Icons. The Toxin launcher uses them on its own once this app is installed.");
        s.setTextColor(Color.parseColor("#d9b8cc")); s.setTextSize(14); s.setPadding((int) (20 * dp), 0, (int) (20 * dp), (int) (12 * dp));
        root.addView(s);
        GridView g = new GridView(this);
        g.setNumColumns(GridView.AUTO_FIT); g.setColumnWidth((int) (76 * dp)); g.setVerticalSpacing((int) (14 * dp));
        g.setStretchMode(GridView.STRETCH_COLUMN_WIDTH); g.setPadding((int) (8 * dp), 0, (int) (8 * dp), (int) (24 * dp)); g.setClipToPadding(false);
        g.setAdapter(new BaseAdapter() {
            public int getCount() { return names.size(); }
            public Object getItem(int i) { return names.get(i); }
            public long getItemId(int i) { return i; }
            public View getView(int i, View v, ViewGroup p) {
                final float dp = getResources().getDisplayMetrics().density;
                ImageView iv = v instanceof ImageView ? (ImageView) v : new ImageView(IconsActivity.this);
                int sz = (int) (64 * dp);
                iv.setLayoutParams(new GridView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, sz));
                iv.setScaleType(ImageView.ScaleType.FIT_CENTER);
                iv.setImageResource(id(names.get(i)));
                iv.setContentDescription(names.get(i));
                return iv;
            }
        });
        g.setOnItemClickListener(new android.widget.AdapterView.OnItemClickListener() {
            public void onItemClick(android.widget.AdapterView<?> p, View v, int i, long l) { if (picking) pick(names.get(i)); }
        });
        root.addView(g, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        setContentView(root);
    }

    int id(String n) { return getResources().getIdentifier(n, "drawable", getPackageName()); }

    void pick(String n) {
        int rid = id(n);
        Intent r = new Intent();
        try {
            Bitmap bm = BitmapFactory.decodeResource(getResources(), rid);
            r.putExtra("icon", bm);
        } catch (Exception e) { }
        r.putExtra(Intent.EXTRA_SHORTCUT_ICON_RESOURCE, Intent.ShortcutIconResource.fromContext(this, rid));
        r.setData(android.net.Uri.parse("android.resource://" + getPackageName() + "/" + rid));
        setResult(RESULT_OK, r); finish();
    }
}
