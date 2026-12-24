/*
 * Symbiote Recorder: voice memos in the Symbiote look.
 * Copyright (C) 2026 the SymbioteOS authors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.recorder;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.text.format.DateUtils;
import android.view.Gravity;
import android.view.View;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.io.File;
import java.util.ArrayList;
import java.util.List;
import os.symbiote.base.Symbiote;
import os.symbiote.base.SymbioteViews;

public class MainActivity extends Activity {
    private static final int MATCH = SymbioteViews.MATCH, WRAP = SymbioteViews.WRAP, ASK = 4;
    private static volatile MainActivity current;
    private final Handler h = new Handler(Looper.getMainLooper());
    private TextView time;
    private Meter meter;
    private MediaPlayer player;
    private Uri playing;

    static final class Rec { Uri uri; File file; String name; long size, date, dur; }

    static void refreshLater() { final MainActivity a = current; if (a != null) a.h.post(new Runnable() { @Override public void run() { a.render(); } }); }

    static void toastLater(final String s) {
        final MainActivity a = current;
        if (a != null) a.h.post(new Runnable() { @Override public void run() { Toast.makeText(a, s, Toast.LENGTH_SHORT).show(); } });
    }

    @Override protected void onCreate(Bundle b) { super.onCreate(b); }

    @Override protected void onResume() { super.onResume(); current = this; render(); h.post(tick); }

    @Override protected void onPause() {
        super.onPause();
        if (current == this) current = null;
        h.removeCallbacks(tick);
        stopPlaying();
    }

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            RecordService s = RecordService.instance;
            if (time != null) time.setText(clock(s == null ? 0 : s.elapsed()));
            if (meter != null) meter.push(s == null ? 0 : s.level() / 32767f);
            h.postDelayed(this, 80);
        }
    };

    static String clock(long ms) {
        long s = ms / 1000;
        return String.format(java.util.Locale.US, "%02d:%02d.%d", s / 60, s % 60, (ms % 1000) / 100);
    }

    private boolean has(String p) { return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }

    private String[] needed() {
        List<String> n = new ArrayList<String>();
        if (!has(Manifest.permission.RECORD_AUDIO)) n.add(Manifest.permission.RECORD_AUDIO);
        if (Build.VERSION.SDK_INT < 29 && !has(Manifest.permission.WRITE_EXTERNAL_STORAGE)) n.add(Manifest.permission.WRITE_EXTERNAL_STORAGE);
        if (Build.VERSION.SDK_INT < 29 && !has(Manifest.permission.READ_EXTERNAL_STORAGE)) n.add(Manifest.permission.READ_EXTERNAL_STORAGE);
        return n.toArray(new String[0]);
    }

    @Override public void onRequestPermissionsResult(int c, String[] p, int[] r) { render(); }

    void render() {
        FrameLayout page = new FrameLayout(this);
        page.setBackgroundColor(Symbiote.VOID);
        LinearLayout col = SymbioteViews.column(this);
        col.addView(SymbioteViews.header(this, "Recorder", null));
        boolean recording = RecordService.recording();
        RecordService s = RecordService.instance;

        LinearLayout stage = SymbioteViews.column(this);
        stage.setGravity(Gravity.CENTER_HORIZONTAL);
        stage.setBackground(Symbiote.round(this, recording ? Symbiote.WORK_BLACK : Symbiote.SURFACE, 28, recording ? Symbiote.alpha(Symbiote.WORK, 0.6f) : Symbiote.LINE));
        stage.setPadding(Symbiote.dp(this, 16), Symbiote.dp(this, 20), Symbiote.dp(this, 16), Symbiote.dp(this, 20));
        meter = new Meter(this);
        stage.addView(meter, new LinearLayout.LayoutParams(MATCH, Symbiote.dp(this, 84)));
        time = SymbioteViews.text(this, clock(s == null ? 0 : s.elapsed()), 44, Symbiote.INK, Symbiote.NUMERALS);
        time.setPadding(0, Symbiote.dp(this, 12), 0, Symbiote.dp(this, 16));
        stage.addView(time);
        LinearLayout btns = SymbioteViews.row(this);
        btns.setGravity(Gravity.CENTER);
        if (!recording) {
            TextView rec = SymbioteViews.button(this, "● Record", true, Symbiote.WORK);
            rec.setTextSize(19);
            rec.setMinHeight(Symbiote.dp(this, 64));
            rec.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) {
                    String[] n = needed();
                    if (n.length > 0) { requestPermissions(n, ASK); return; }
                    stopPlaying();
                    RecordService.send(MainActivity.this, RecordService.START);
                }
            });
            btns.addView(rec, new LinearLayout.LayoutParams(MATCH, WRAP));
        } else {
            if (Build.VERSION.SDK_INT >= 24) {
                final boolean paused = s != null && s.paused;
                TextView p = SymbioteViews.button(this, paused ? "Resume" : "Pause", false, Symbiote.WORK);
                p.setOnClickListener(new View.OnClickListener() {
                    @Override public void onClick(View v) { RecordService.send(MainActivity.this, paused ? RecordService.RESUME : RecordService.PAUSE); }
                });
                btns.addView(p, new LinearLayout.LayoutParams(0, Symbiote.dp(this, 60), 1));
            }
            TextView stop = SymbioteViews.button(this, "Stop and save", true, Symbiote.WORK);
            stop.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { RecordService.send(MainActivity.this, RecordService.STOP); } });
            btns.addView(stop, SymbioteViews.margins(this, new LinearLayout.LayoutParams(0, Symbiote.dp(this, 60), 1.4f), 10, 0, 0, 0));
        }
        stage.addView(btns, SymbioteViews.lp(MATCH, WRAP));
        col.addView(stage, SymbioteViews.margins(this, SymbioteViews.lp(MATCH, WRAP), 16, 0, 16, 8));

        TextView where = SymbioteViews.text(this, "Saved to " + (Build.VERSION.SDK_INT >= 29 ? RecordService.folder() : "Music/Symbiote Recordings/")
                + " on the phone", 12, Symbiote.MUTED, Symbiote.BODY);
        where.setPadding(Symbiote.dp(this, 22), 0, Symbiote.dp(this, 22), Symbiote.dp(this, 6));
        col.addView(where);

        LinearLayout list = SymbioteViews.column(this);
        List<Rec> recs = needed().length > 0 && !has(Manifest.permission.RECORD_AUDIO) && Build.VERSION.SDK_INT < 29 ? new ArrayList<Rec>() : recordings();
        if (recs.isEmpty()) {
            TextView t = SymbioteViews.text(this, "Your recordings show here.", 15, Symbiote.MUTED, Symbiote.BODY);
            t.setPadding(Symbiote.dp(this, 22), Symbiote.dp(this, 8), 0, 0);
            list.addView(t);
        }
        for (final Rec r : recs) list.addView(row(r));
        ScrollView sv = new ScrollView(this);
        sv.addView(list);
        col.addView(sv, new LinearLayout.LayoutParams(MATCH, 0, 1));
        page.addView(col, new FrameLayout.LayoutParams(MATCH, MATCH));
        setContentView(page);
    }

    private View row(final Rec r) {
        boolean isPlaying = player != null && r.uri.equals(playing);
        LinearLayout row = SymbioteViews.row(this);
        row.setPadding(Symbiote.dp(this, 18), Symbiote.dp(this, 10), Symbiote.dp(this, 12), Symbiote.dp(this, 10));
        row.setBackground(Symbiote.press(this, new android.graphics.drawable.ColorDrawable(isPlaying ? Symbiote.WORK_BLACK : 0), Symbiote.WORK, 0));
        TextView play = SymbioteViews.text(this, isPlaying ? "❚❚" : "▶", 16, Symbiote.WORK, Symbiote.BODY_BOLD);
        play.setGravity(Gravity.CENTER);
        play.setBackground(Symbiote.circle(Symbiote.RAISED, Symbiote.dp(this, 1), Symbiote.LINE));
        row.addView(play, new LinearLayout.LayoutParams(Symbiote.dp(this, 44), Symbiote.dp(this, 44)));
        LinearLayout mid = SymbioteViews.column(this);
        mid.setPadding(Symbiote.dp(this, 12), 0, 0, 0);
        TextView n = SymbioteViews.text(this, r.name.replaceAll("\\.m4a$", ""), 16, Symbiote.INK, Symbiote.BODY);
        n.setSingleLine(true);
        mid.addView(n);
        TextView sub = SymbioteViews.text(this, (r.dur > 0 ? clock(r.dur).substring(0, 5) + "  ·  " : "")
                + DateUtils.getRelativeTimeSpanString(r.date, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS), 12, Symbiote.MUTED, Symbiote.BODY);
        sub.setPadding(0, Symbiote.dp(this, 3), 0, 0);
        mid.addView(sub);
        row.addView(mid, new LinearLayout.LayoutParams(0, WRAP, 1));
        TextView more = SymbioteViews.chip(this, "⋯", false, Symbiote.WORK);
        more.setContentDescription("More for " + r.name);
        more.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { actions(r); } });
        row.addView(more);
        row.setClickable(true);
        row.setContentDescription((isPlaying ? "Pause " : "Play ") + r.name);
        row.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { toggle(r); } });
        return row;
    }

    private List<Rec> recordings() {
        List<Rec> out = new ArrayList<Rec>();
        if (Build.VERSION.SDK_INT >= 29) {
            Cursor c = null;
            try {
                c = getContentResolver().query(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
                        new String[]{MediaStore.Audio.Media._ID, MediaStore.Audio.Media.DISPLAY_NAME, MediaStore.Audio.Media.SIZE,
                                MediaStore.Audio.Media.DATE_ADDED, MediaStore.Audio.Media.DURATION},
                        "relative_path=?", new String[]{RecordService.folder()}, MediaStore.Audio.Media.DATE_ADDED + " DESC");
                while (c != null && c.moveToNext()) {
                    Rec r = new Rec();
                    r.uri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, c.getLong(0));
                    r.name = c.getString(1) == null ? "Recording" : c.getString(1);
                    r.size = c.getLong(2);
                    r.date = c.getLong(3) * 1000L;
                    r.dur = c.getLong(4);
                    out.add(r);
                }
            } catch (Throwable ignored) {
            } finally { if (c != null) c.close(); }
        } else {
            File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC), "Symbiote Recordings");
            File[] k = dir.listFiles();
            if (k != null) {
                java.util.Arrays.sort(k, new java.util.Comparator<File>() {
                    @Override public int compare(File a, File b) { return Long.compare(b.lastModified(), a.lastModified()); }
                });
                for (File f : k) {
                    Rec r = new Rec();
                    r.file = f; r.uri = Uri.fromFile(f); r.name = f.getName(); r.size = f.length(); r.date = f.lastModified();
                    out.add(r);
                }
            }
        }
        return out;
    }

    private void toggle(Rec r) {
        if (RecordService.recording()) { Toast.makeText(this, "Stop recording first", Toast.LENGTH_SHORT).show(); return; }
        if (player != null && r.uri.equals(playing)) { stopPlaying(); render(); return; }
        stopPlaying();
        try {
            player = new MediaPlayer();
            player.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
            if (r.file != null) player.setDataSource(r.file.getAbsolutePath()); else player.setDataSource(this, r.uri);
            player.setOnCompletionListener(new MediaPlayer.OnCompletionListener() {
                @Override public void onCompletion(MediaPlayer mp) { stopPlaying(); render(); }
            });
            player.prepare();
            player.start();
            playing = r.uri;
        } catch (Throwable t) {
            stopPlaying();
            Toast.makeText(this, "Couldn't play that recording", Toast.LENGTH_SHORT).show();
        }
        render();
    }

    private void stopPlaying() {
        if (player != null) { try { player.stop(); } catch (Throwable ignored) {} player.release(); }
        player = null;
        playing = null;
    }

    private void actions(final Rec r) {
        final String[] items = {"Share", "Rename", "Delete"};
        new AlertDialog.Builder(this).setTitle(r.name).setItems(items, new DialogInterface.OnClickListener() {
            @Override public void onClick(DialogInterface d, int which) {
                if (which == 0) share(r);
                else if (which == 1) rename(r);
                else delete(r);
            }
        }).show();
    }

    private void share(Rec r) {
        if (r.file != null) { Toast.makeText(this, "Share it from the Files app on this Android version", Toast.LENGTH_LONG).show(); return; }
        Intent s = new Intent(Intent.ACTION_SEND).setType("audio/mp4").putExtra(Intent.EXTRA_STREAM, r.uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try { startActivity(Intent.createChooser(s, "Share recording")); } catch (Throwable ignored) {}
    }

    private void rename(final Rec r) {
        final EditText f = SymbioteViews.field(this, "Name", r.name.replaceAll("\\.m4a$", ""));
        FrameLayout pad = new FrameLayout(this);
        pad.setPadding(Symbiote.dp(this, 20), Symbiote.dp(this, 8), Symbiote.dp(this, 20), 0);
        pad.addView(f);
        new AlertDialog.Builder(this).setTitle("Rename").setView(pad).setNegativeButton("Cancel", null)
                .setPositiveButton("Rename", new DialogInterface.OnClickListener() {
                    @Override public void onClick(DialogInterface d, int w) {
                        String n = f.getText().toString().trim().replace("/", "-");
                        if (n.isEmpty()) return;
                        boolean ok;
                        try {
                            if (r.file != null) ok = r.file.renameTo(new File(r.file.getParentFile(), n + ".m4a"));
                            else {
                                ContentValues v = new ContentValues();
                                v.put(MediaStore.MediaColumns.DISPLAY_NAME, n + ".m4a");
                                ok = getContentResolver().update(r.uri, v, null, null) > 0;
                            }
                        } catch (Throwable t) { ok = false; }
                        if (!ok) Toast.makeText(MainActivity.this, "Android didn't let Symbiote Recorder rename that one", Toast.LENGTH_LONG).show();
                        render();
                    }
                }).show();
    }

    private void delete(final Rec r) {
        new AlertDialog.Builder(this).setTitle("Delete " + r.name + "?").setMessage("This can't be undone.")
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Delete", new DialogInterface.OnClickListener() {
                    @Override public void onClick(DialogInterface d, int w) {
                        if (r.uri.equals(playing)) stopPlaying();
                        boolean ok;
                        try { ok = r.file != null ? r.file.delete() : getContentResolver().delete(r.uri, null, null) > 0; } catch (Throwable t) { ok = false; }
                        if (!ok) Toast.makeText(MainActivity.this, "Android didn't let Symbiote Recorder delete that one; use the Files app", Toast.LENGTH_LONG).show();
                        render();
                    }
                }).show();
    }

    /** A scrolling bar meter of the microphone level. */
    static class Meter extends View {
        private final float[] vals = new float[64];
        private int head;
        private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);

        Meter(android.content.Context c) { super(c); p.setStrokeCap(Paint.Cap.ROUND); setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO); }

        void push(float v) { vals[head] = (float) Math.sqrt(Math.max(0, Math.min(1, v))); head = (head + 1) % vals.length; invalidate(); }

        @Override protected void onDraw(Canvas cv) {
            float w = getWidth(), hh = getHeight(), step = w / vals.length;
            p.setStrokeWidth(step * 0.55f);
            for (int i = 0; i < vals.length; i++) {
                float v = vals[(head + i) % vals.length];
                float bar = Math.max(Symbiote.dp(getContext(), 2), v * hh * 0.9f);
                p.setColor(v > 0.85f ? Symbiote.GOLD : Symbiote.alpha(Symbiote.WORK, 0.35f + 0.65f * v));
                float x = i * step + step / 2;
                cv.drawLine(x, hh / 2 - bar / 2, x, hh / 2 + bar / 2, p);
            }
        }
    }
}
