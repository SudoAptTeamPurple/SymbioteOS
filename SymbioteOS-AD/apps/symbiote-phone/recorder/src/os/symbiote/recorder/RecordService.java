/*
 * Symbiote Recorder: keeps recording with the screen off (foreground service with a notification).
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.recorder;

import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.media.MediaRecorder;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.IBinder;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.provider.MediaStore;
import java.io.File;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import os.symbiote.base.Compat;
import os.symbiote.base.Symbiote;

public class RecordService extends Service {
    static final String START = "start", STOP = "stop", PAUSE = "pause", RESUME = "resume", CH = "recording";
    /** Android 12+ has a Recordings folder for audio; Android 10 and 11 only allow Music and the like. */
    static String folder() { return Build.VERSION.SDK_INT >= 31 ? "Recordings/Symbiote/" : "Music/Symbiote Recordings/"; }
    static volatile RecordService instance;

    private MediaRecorder rec;
    private ParcelFileDescriptor pfd;
    private Uri item;     // Android 10+: MediaStore row
    private File file;    // Android 6-9: plain file
    long startedAt, pausedAt, pausedTotal;
    boolean paused;
    String name;

    static boolean recording() { return instance != null && instance.rec != null; }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public int onStartCommand(Intent in, int flags, int id) {
        String a = in == null ? null : in.getAction();
        if (START.equals(a) && rec == null) start();
        else if (PAUSE.equals(a)) pause(true);
        else if (RESUME.equals(a)) pause(false);
        else if (STOP.equals(a)) { if (rec != null) stop(); else stopSelf(); } // a stray Stop with nothing recording
        return START_NOT_STICKY;
    }

    private void start() {
        instance = this;
        Compat.channel(this, CH, "Recording", 2, true);
        startForeground(3, note("Recording"));
        name = "Recording " + new SimpleDateFormat("yyyy-MM-dd HH.mm.ss", Locale.US).format(new Date()) + ".m4a";
        try {
            rec = new MediaRecorder();
            rec.setAudioSource(MediaRecorder.AudioSource.MIC);
            rec.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            rec.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            rec.setAudioEncodingBitRate(128_000);
            rec.setAudioSamplingRate(44_100);
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                v.put(MediaStore.MediaColumns.MIME_TYPE, "audio/mp4");
                v.put("relative_path", folder());   // MediaStore.MediaColumns.RELATIVE_PATH
                v.put("is_pending", 1);           // MediaStore.MediaColumns.IS_PENDING
                item = getContentResolver().insert(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, v);
                pfd = getContentResolver().openFileDescriptor(item, "w");
                rec.setOutputFile(pfd.getFileDescriptor());
            } else {
                File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC), "Symbiote Recordings");
                dir.mkdirs();
                file = new File(dir, name);
                rec.setOutputFile(file.getAbsolutePath());
            }
            rec.prepare();
            rec.start();
            startedAt = SystemClock.elapsedRealtime();
            pausedTotal = 0;
            paused = false;
        } catch (Throwable t) {
            cleanup(true);
            MainActivity.toastLater("Couldn't start recording. Another app may be using the microphone.");
        }
        MainActivity.refreshLater();
    }

    long elapsed() {
        if (rec == null) return 0;
        long now = paused ? pausedAt : SystemClock.elapsedRealtime();
        return now - startedAt - pausedTotal;
    }

    int level() {
        try { return rec == null || paused ? 0 : rec.getMaxAmplitude(); } catch (Throwable t) { return 0; }
    }

    private void pause(boolean p) {
        if (rec == null || Build.VERSION.SDK_INT < 24 || p == paused) return;
        try {
            MediaRecorder.class.getMethod(p ? "pause" : "resume").invoke(rec);
            if (p) pausedAt = SystemClock.elapsedRealtime(); else pausedTotal += SystemClock.elapsedRealtime() - pausedAt;
            paused = p;
            startForeground(3, note(p ? "Paused" : "Recording"));
        } catch (Throwable ignored) {}
        MainActivity.refreshLater();
    }

    private void stop() {
        boolean ok = true;
        if (rec != null) {
            try { if (paused && Build.VERSION.SDK_INT >= 24) MediaRecorder.class.getMethod("resume").invoke(rec); } catch (Throwable ignored) {}
            try { rec.stop(); } catch (Throwable t) { ok = false; } // too short to save
        }
        cleanup(!ok);
        MainActivity.toastLater(ok ? "Saved " + name : "Too short to save");
        MainActivity.refreshLater();
    }

    private void cleanup(boolean discard) {
        try { if (rec != null) rec.release(); } catch (Throwable ignored) {}
        rec = null;
        try { if (pfd != null) pfd.close(); } catch (Throwable ignored) {}
        pfd = null;
        if (item != null) {
            if (discard) { try { getContentResolver().delete(item, null, null); } catch (Throwable ignored) {} }
            else { ContentValues v = new ContentValues(); v.put("is_pending", 0); try { getContentResolver().update(item, v, null, null); } catch (Throwable ignored) {} }
        }
        if (file != null) {
            if (discard) file.delete();
            else android.media.MediaScannerConnection.scanFile(this, new String[]{file.getAbsolutePath()}, null, null);
        }
        item = null;
        file = null;
        stopForeground(true);
        stopSelf();
        instance = null;
    }

    private Notification note(String text) {
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, RecordService.class).setAction(STOP),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return Compat.builder(this, CH).setSmallIcon(R.drawable.ic_stat_mic).setColor(Symbiote.WORK)
                .setContentTitle("Symbiote Recorder").setContentText(text).setOngoing(true)
                .setUsesChronometer(!paused).setWhen(System.currentTimeMillis() - elapsed())
                .setContentIntent(open).addAction(0, "Stop and save", stop).build();
    }

    static void send(Context c, String action) {
        Intent i = new Intent(c, RecordService.class).setAction(action);
        if (START.equals(action)) Compat.startForeground(c, i); else c.startService(i);
    }
}
